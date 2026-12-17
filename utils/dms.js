import { ObjectId } from 'mongodb';
import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';
import { authenticateUser, tokenRevoked } from './auth.js';
import { isHouse } from './house.js';
import { countHit } from './rate-limit.js';
import { logAdmin } from './admin-log.js';
import { notifyAdmins } from './notifications.js';
import {
  DM, threadId, cleanThreadId, otherOf, cleanMessageId, cleanMessage, cleanReason, preview, decide, shownStatus,
  canStart, startableAt,
} from '../scripts/core/dms.js';

// Direct messages (rules in scripts/core/dms.js; the page is pages/messages.html), served from api/leaderboard.js as
// ?action=dms so they don't take up another Vercel function. Everything needs a login.
//   GET: your conversations, newest first ({ chats, requests, unread, settings }): requests are people asking to
//     message you; `unread` is how many conversations have something new (the header's mail button shows it too,
//     from GET ?action=notifications).
//   GET &with=<name>[&before=<message id>]: your conversation with them, the newest DM.page messages (or the page
//     before `before`), whether you can send them one now and why not. Reading it marks it read.
//   GET &thread=<id>&after=<message id>: what's new since `after`, for an open conversation to ask every few
//     seconds (DM.poll): a single read when nothing is.
//   POST { do: 'send', to, text }: sends a message (decide() in scripts/core/dms.js says whether it can).
//   POST { do: 'accept' | 'decline', with }: answers someone's message request.
//   POST { do: 'block' | 'unblock', name }: neither of you can message the other while one has blocked them.
//   POST { do: 'report', with, reason, block }: sends the admins the conversation's last DM.reportShown messages (and
//     blocks them, with `block`).
//   POST { do: 'settings', requests }: whether anyone can send you message requests.
// Collections (all in the game db):
//   dm_threads: one per pair of players (see scripts/core/dms.js), deleted DM.keepDays after its last message.
//   dm_messages: { _id, thread, from, text, at }, each deleted DM.keepDays after it was sent.
//   dm_settings: { _id: userId, userId, off, ban: { at, by }, blocked: [userIds] }.
//   dm_reports: { thread, reporter, reported, reason, messages: [{ from, text, at }], at, status, handledBy,
//     handledAt }, deleted DM.reportKeepDays after they were made. The admins only ever see what's reported, as it
//     was when it was reported (listDmReports(), the admin panel's Reported messages panel).
// Names aren't stored: every answer looks the other player up in the users db by id, so renames need nothing and a
// deleted account (utils/account-deletion.js) just stops showing up anywhere. Its conversations stay for the other
// player's sake (like HayPay payments) until they expire, and come back with it if it's restored.

const THREADS = 'dm_threads';
const MESSAGES = 'dm_messages';
const SETTINGS = 'dm_settings';
const REPORTS = 'dm_reports';
const CASE_INSENSITIVE = { locale: 'en', strength: 2 };
const DAY_MS = 24 * 60 * 60 * 1000;
const unwrap = (result) => (result && 'value' in result ? result.value : result);
const iso = (d) => (d instanceof Date ? d.toISOString() : d);

/* ---------- Accounts ---------- */

// The logged-in account, or null if the login no longer counts (deleted, or from before a password reset).
async function accountOf(user, usersDb) {
  if (!ObjectId.isValid(String(user.userId))) return null;
  const account = await usersDb.collection('users').findOne(
    { _id: new ObjectId(String(user.userId)) },
    { projection: { username: 1, createdAt: 1, passwordChangedAt: 1, deletedAt: 1 } }
  );
  if (!account || account.deletedAt || tokenRevoked(user, account)) return null;
  return { id: String(account._id), name: account.username, joined: account.createdAt || account._id.getTimestamp() };
}

// Someone by name (capitals aside), unless their account was deleted.
async function byName(usersDb, name) {
  if (typeof name !== 'string' || !name.trim() || name.length > 64) return null;
  const account = await usersDb.collection('users').findOne(
    { username: name.trim(), deletedAt: { $exists: false } },
    { collation: CASE_INSENSITIVE, projection: { username: 1 } }
  );
  return account ? { id: String(account._id), name: account.username } : null;
}

// The current names of these accounts, leaving out deleted ones.
async function namesOf(usersDb, ids) {
  const wanted = [...new Set(ids)].filter((id) => ObjectId.isValid(id));
  if (!wanted.length) return new Map();
  const accounts = await usersDb.collection('users').find(
    { _id: { $in: wanted.map((id) => new ObjectId(id)) }, deletedAt: { $exists: false } },
    { projection: { username: 1 } }
  ).toArray();
  return new Map(accounts.map((a) => [String(a._id), a.username]));
}

async function settingsFor(db, ids) {
  const docs = await db.collection(SETTINGS).find({ _id: { $in: ids } }).toArray();
  return new Map(docs.map((d) => [d._id, d]));
}

/* ---------- What pages get ---------- */

const shownMessage = (m, me) => ({ id: String(m._id), me: m.from === me, text: m.text, at: iso(m.at) });

const seenBy = (thread, me, them) => Boolean(thread && thread.last && thread.last.by === me && !(thread.unread && thread.unread[them]));

async function inbox(db, usersDb, account) {
  const me = account.id;
  const threads = db.collection(THREADS);
  const [list, settings] = await Promise.all([
    threads.find({ users: me }).sort({ lastAt: -1 }).limit(DM.listed * 2).toArray(),
    settingsFor(db, [me]),
  ]);
  const mine = settings.get(me) || {};
  const blocked = Array.isArray(mine.blocked) ? mine.blocked : [];
  const names = await namesOf(usersDb, [...list.map((t) => otherOf(t._id, me)), ...blocked]);
  const shown = [];
  const quiet = [];
  for (const t of list) {
    const them = otherOf(t._id, me);
    const status = shownStatus(t, me);
    // Left out: deleted accounts, people you blocked, and requests you declined.
    if (!names.has(them) || blocked.includes(them) || status === 'declined') {
      if (t.unread && t.unread[me]) quiet.push(t._id);
      continue;
    }
    shown.push({
      id: t._id,
      with: names.get(them),
      status,
      unread: (t.unread && t.unread[me]) || 0,
      seen: seenBy(t, me, them),
      last: t.last ? { me: t.last.by === me, text: t.last.text, at: iso(t.last.at) } : null,
    });
  }
  // Nothing new can be read in those, so they stop counting in the header.
  if (quiet.length) await threads.updateMany({ _id: { $in: quiet } }, { $set: { [`unread.${me}`]: 0 } });
  const requests = shown.filter((t) => t.status === 'request');
  const chats = shown.filter((t) => t.status !== 'request').slice(0, DM.listed);
  return {
    chats,
    requests,
    unread: shown.filter((t) => t.unread > 0).length,
    settings: {
      requests: !mine.off,
      banned: Boolean(mine.ban),
      canStart: canStart(account.joined),
      startableAt: startableAt(account.joined),
      blocked: blocked.filter((id) => names.has(id)).map((id) => names.get(id)).sort((a, b) => a.localeCompare(b)),
    },
  };
}

async function conversation(req, db, usersDb, account) {
  const me = account.id;
  const them = await byName(usersDb, req.query.with);
  if (!them || isHouse(them.name)) return [404, { error: `There’s no one called “${String(req.query.with).slice(0, 40)}” to message.` }];
  if (them.id === me) return [400, { error: 'That’s you!' }];
  const before = req.query.before == null ? null : cleanMessageId(req.query.before);
  if (req.query.before != null && !before) return [400, { error: 'Invalid request' }];
  const id = threadId(me, them.id);
  const [thread, settings, reported] = await Promise.all([
    db.collection(THREADS).findOne({ _id: id }),
    settingsFor(db, [me, them.id]),
    db.collection(REPORTS).findOne({ thread: id, reporter: me, status: 'open' }, { projection: { _id: 1 } }),
  ]);
  const list = thread ? await db.collection(MESSAGES)
    .find({ thread: id, ...(before ? { _id: { $lt: new ObjectId(before) } } : {}) })
    .sort({ _id: -1 }).limit(DM.page + 1).toArray() : [];
  if (thread && thread.unread && thread.unread[me]) {
    await db.collection(THREADS).updateOne({ _id: id }, { $set: { [`unread.${me}`]: 0 } });
  }
  const mine = settings.get(me) || {};
  const verdict = decide({ thread, me, them: them.id, name: them.name, mine, theirs: settings.get(them.id), joined: account.joined });
  return [200, {
    with: them.name,
    thread: thread ? { id, status: shownStatus(thread, me), seen: seenBy(thread, me, them.id) } : null,
    messages: list.slice(0, DM.page).reverse().map((m) => shownMessage(m, me)),
    more: list.length > DM.page,
    canSend: Boolean(verdict.ok),
    why: verdict.ok ? null : verdict.why,
    reason: verdict.ok ? null : verdict.error,
    startableAt: verdict.startableAt,
    blocked: Array.isArray(mine.blocked) && mine.blocked.includes(them.id),
    reported: Boolean(reported),
  }];
}

// For an open conversation asking every few seconds: one read when nothing's new. The login isn't looked up again
// here (as for notifications): sending always is.
/** A poll's thread and last message id, checked: { id, after } or null. */
function pollOf(query, me) {
  const id = cleanThreadId(query.thread, me);
  const after = query.after == null || query.after === '' ? null : cleanMessageId(query.after);
  return id && (after || query.after == null || query.after === '') ? { id, after } : null;
}

async function since({ id, after }, db, me) {
  const thread = await db.collection(THREADS).findOne({ _id: id });
  if (!thread) return [200, { gone: true, messages: [] }];
  const them = otherOf(id, me);
  const answer = { status: shownStatus(thread, me), seen: seenBy(thread, me, them), messages: [] };
  if (thread.last && thread.last.id === after) return [200, answer];
  const list = await db.collection(MESSAGES)
    .find({ thread: id, ...(after ? { _id: { $gt: new ObjectId(after) } } : {}) })
    .sort({ _id: after ? 1 : -1 }).limit(DM.page).toArray();
  if (!after) list.reverse();
  if (thread.unread && thread.unread[me]) await db.collection(THREADS).updateOne({ _id: id }, { $set: { [`unread.${me}`]: 0 } });
  return [200, { ...answer, messages: list.map((m) => shownMessage(m, me)) }];
}

/* ---------- Sending ---------- */

async function send(body, db, usersDb, account) {
  const me = account.id;
  if (isHouse(account.name)) return [403, { error: 'Trusty’s account is the house: it doesn’t send messages.' }];
  const text = cleanMessage(body.text);
  if (!text) return [400, { error: `Write a message of up to ${DM.textMax} characters.` }];
  const them = await byName(usersDb, body.to);
  if (!them || isHouse(them.name)) return [404, { error: `There’s no one called “${String(body.to).slice(0, 40)}” to message.` }];
  if (them.id === me) return [400, { error: 'You can’t message yourself.' }];

  const id = threadId(me, them.id);
  const threads = db.collection(THREADS);
  const [thread, settings] = await Promise.all([threads.findOne({ _id: id }), settingsFor(db, [me, them.id])]);
  const verdict = decide({ thread, me, them: them.id, name: them.name, mine: settings.get(me), theirs: settings.get(them.id), joined: account.joined });
  if (!verdict.ok) return [verdict.code, { error: verdict.error, why: verdict.why, startableAt: verdict.startableAt }];

  if (await countHit(`dm-minute:${me}`, 60 * 1000) > DM.perMinute || await countHit(`dm-hour:${me}`, 60 * 60 * 1000) > DM.perHour) {
    return [429, { error: 'That’s a lot of messages! Wait a minute and try again.' }];
  }
  if ((verdict.ok === 'start' || verdict.ok === 'restart') && await countHit(`dm-new:${me}`, DAY_MS) > DM.newPerDay) {
    return [429, { error: `That’s ${DM.newPerDay} new conversations today. Start another tomorrow!` }];
  }

  const now = new Date();
  const _id = new ObjectId();
  const last = { id: String(_id), by: me, text: preview(text), at: now };
  const set = { lastAt: now, last, [`unread.${me}`]: 0 };
  const inc = { [`unread.${them.id}`]: 1 };
  let changed;
  if (verdict.ok === 'start') {
    try {
      await threads.insertOne({ _id: id, users: id.split(':'), from: me, status: 'request', at: now, lastAt: now, last, unread: { [me]: 0, [them.id]: 1 } });
      changed = true;
    } catch (error) {
      if (!error || error.code !== 11000) throw error;
      changed = false; // they wrote first, at the same moment
    }
  } else {
    // Only if the conversation is still what decide() saw, so two tabs (or both people at once) can't cross.
    const filter = {
      restart: { _id: id, status: 'declined', from: me },
      accept: { _id: id, status: 'request', from: them.id },
      reopen: { _id: id, status: 'declined', from: them.id },
      send: { _id: id, status: 'open' },
    }[verdict.ok];
    const update = verdict.ok === 'restart'
      ? { $set: { ...set, status: 'request', at: now }, $unset: { declinedAt: '' }, $inc: inc }
      : verdict.ok === 'send' ? { $set: set, $inc: inc }
      : { $set: { ...set, status: 'open' }, $unset: { declinedAt: '' }, $inc: inc };
    changed = (await threads.updateOne(filter, update)).matchedCount > 0;
  }
  if (!changed) return [409, { error: 'That conversation just changed. Try sending it again.' }];
  await db.collection(MESSAGES).insertOne({ _id, thread: id, from: me, text, at: now });
  const status = verdict.ok === 'start' || verdict.ok === 'restart' ? 'sent' : 'open';
  return [200, { message: shownMessage({ _id, from: me, text, at: now }, me), thread: { id, status, seen: false } }];
}

/* ---------- Requests, blocks, reports and settings ---------- */

async function answerRequest(body, db, usersDb, account) {
  const them = await byName(usersDb, body.with);
  if (!them) return [404, { error: 'That request isn’t there any more.' }];
  const id = threadId(account.id, them.id);
  const now = new Date();
  const update = body.do === 'accept'
    ? { $set: { status: 'open' } }
    : { $set: { status: 'declined', declinedAt: now, [`unread.${account.id}`]: 0 } };
  const done = await db.collection(THREADS).updateOne({ _id: id, status: 'request', from: them.id }, update);
  if (!done.matchedCount) return [409, { error: 'That request isn’t waiting any more. Reload to see it.' }];
  return [200, { ok: true, status: body.do === 'accept' ? 'open' : 'declined' }];
}

async function block(db, me, themId) {
  const settings = db.collection(SETTINGS);
  const mine = await settings.findOne({ _id: me }, { projection: { blocked: 1 } });
  const blocked = (mine && Array.isArray(mine.blocked)) ? mine.blocked : [];
  if (blocked.includes(themId)) return true;
  if (blocked.length >= DM.blockMax) return false;
  await settings.updateOne({ _id: me }, { $addToSet: { blocked: themId }, $setOnInsert: { userId: me } }, { upsert: true });
  // Nothing new from them can be read now, so the conversation stops counting in the header.
  await db.collection(THREADS).updateOne({ _id: threadId(me, themId) }, { $set: { [`unread.${me}`]: 0 } });
  return true;
}

async function blockAction(body, db, usersDb, account) {
  const them = await byName(usersDb, body.name);
  if (!them) return [404, { error: 'There’s no one by that name.' }];
  if (them.id === account.id) return [400, { error: 'You can’t block yourself.' }];
  if (body.do === 'unblock') {
    await db.collection(SETTINGS).updateOne({ _id: account.id }, { $pull: { blocked: them.id } });
    return [200, { ok: true, blocked: false }];
  }
  if (!await block(db, account.id, them.id)) return [400, { error: `You can block at most ${DM.blockMax} players.` }];
  return [200, { ok: true, blocked: true }];
}

async function report(body, db, usersDb, account) {
  const me = account.id;
  const them = await byName(usersDb, body.with);
  if (!them) return [404, { error: 'There’s no one by that name.' }];
  const id = threadId(me, them.id);
  const reports = db.collection(REPORTS);
  if (body.block === true) await block(db, me, them.id);
  if (await reports.findOne({ thread: id, reporter: me, status: 'open' }, { projection: { _id: 1 } })) {
    return [200, { message: 'Already reported' }];
  }
  const messages = await db.collection(MESSAGES).find({ thread: id }).sort({ _id: -1 }).limit(DM.reportShown).toArray();
  if (!messages.some((m) => m.from === them.id)) return [400, { error: `${them.name} hasn’t sent you anything to report.` }];
  if (await countHit(`dm-report:${me}`, DAY_MS) > 10) return [429, { error: 'That’s a lot of reports today. The admins will get to them!' }];
  await reports.insertOne({
    thread: id, reporter: me, reported: them.id, reason: cleanReason(body.reason),
    messages: messages.reverse().map((m) => ({ from: m.from, text: m.text, at: m.at })),
    at: new Date(), status: 'open',
  });
  console.log(`DMs: ${account.name} reported a conversation with ${them.name}`);
  await notifyAdmins({ what: 'messages', name: them.name }, { db, except: me });
  return [201, { message: 'Reported' }];
}

/* ---------- The endpoint ---------- */

export default async function dms(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const user = authenticateUser(req);
  if (!user || user.userId == null) return res.status(401).json({ error: 'Log in to send messages.' });
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ message: 'Method Not Allowed' });
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const action = req.method === 'POST' ? body.do : null;
  // Everything a request says is checked before the database is touched.
  const poll = req.method === 'GET' && req.query.thread != null ? pollOf(req.query, String(user.userId)) : null;
  if (req.method === 'GET' && req.query.thread != null && !poll) return res.status(400).json({ error: 'Invalid request' });
  if (req.method === 'POST' && !['send', 'accept', 'decline', 'block', 'unblock', 'report', 'settings'].includes(action)) {
    return res.status(400).json({ error: 'Invalid request' });
  }
  if (action === 'settings' && typeof body.requests !== 'boolean') return res.status(400).json({ error: 'Invalid request' });
  const named = { send: 'to', accept: 'with', decline: 'with', report: 'with', block: 'name', unblock: 'name' }[action];
  const who = named ? body[named] : req.query.with;
  if ((named || who != null) && (typeof who !== 'string' || !who.trim() || who.length > 64)) return res.status(400).json({ error: 'Invalid request' });
  if (req.method === 'GET' && req.query.before != null && !cleanMessageId(req.query.before)) return res.status(400).json({ error: 'Invalid request' });
  if (action === 'send' && !cleanMessage(body.text)) return res.status(400).json({ error: `Write a message of up to ${DM.textMax} characters.` });
  try {
    const db = await connectToDatabase();
    if (poll) {
      const [code, answer] = await since(poll, db, String(user.userId));
      return res.status(code).json(answer);
    }
    const { db: usersDb } = await connectToUsersDatabase();
    const account = await accountOf(user, usersDb);
    if (!account) return res.status(401).json({ error: 'Log in to send messages.' });

    let result;
    if (req.method === 'GET') {
      result = req.query.with != null ? await conversation(req, db, usersDb, account) : [200, await inbox(db, usersDb, account)];
    } else if (action === 'send') {
      result = await send(body, db, usersDb, account);
    } else if (action === 'accept' || action === 'decline') {
      result = await answerRequest(body, db, usersDb, account);
    } else if (action === 'block' || action === 'unblock') {
      result = await blockAction(body, db, usersDb, account);
    } else if (action === 'report') {
      result = await report(body, db, usersDb, account);
    } else {
      await db.collection(SETTINGS).updateOne({ _id: account.id }, { $set: { off: !body.requests }, $setOnInsert: { userId: account.id } }, { upsert: true });
      result = [200, { ok: true, requests: body.requests }];
    }
    return res.status(result[0]).json(result[1]);
  } catch (error) {
    console.error('DMs API Error:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

/**
 * How many conversations have something new for `userId`, for the header's mail button (utils/notifications.js).
 * Never throws.
 */
export async function unreadCount(db, userId) {
  if (typeof userId !== 'string' || !/^[\w-]{1,64}$/.test(userId)) return 0;
  try {
    return await db.collection(THREADS).countDocuments({ users: userId, [`unread.${userId}`]: { $gt: 0 } });
  } catch (error) {
    console.error('DM unread count error:', error);
    return 0;
  }
}

/* ---------- The admin panel's Reported messages panel (utils/moderation.js) ---------- */

/** Open reports, newest first, the last few that were dealt with, and the accounts stopped from sending messages. */
export async function listDmReports(res) {
  const db = await connectToDatabase();
  const reports = db.collection(REPORTS);
  const [open, done, banned] = await Promise.all([
    reports.find({ status: 'open' }).sort({ at: -1 }).limit(100).toArray(),
    reports.find({ status: { $ne: 'open' } }).sort({ handledAt: -1 }).limit(20).toArray(),
    db.collection(SETTINGS).find({ ban: { $exists: true } }).limit(200).toArray(),
  ]);
  const ids = [
    ...[...open, ...done].flatMap((r) => [r.reporter, r.reported]),
    ...banned.map((s) => s._id),
  ];
  const { db: usersDb } = await connectToUsersDatabase();
  // Deleted accounts too: the admins need to see who it was.
  const wanted = [...new Set(ids)].filter((id) => ObjectId.isValid(id));
  const accounts = wanted.length ? await usersDb.collection('users').find(
    { _id: { $in: wanted.map((id) => new ObjectId(id)) } }, { projection: { username: 1 } }
  ).toArray() : [];
  const names = new Map(accounts.map((a) => [String(a._id), a.username]));
  const nameOf = (id) => names.get(id) || '(deleted account)';
  const shown = (r) => ({
    id: String(r._id),
    reporter: nameOf(r.reporter),
    reported: nameOf(r.reported),
    reportedId: r.reported,
    reason: r.reason || '',
    at: iso(r.at),
    status: r.status,
    handledBy: r.handledBy || null,
    handledAt: iso(r.handledAt) || null,
    messages: (r.messages || []).map((m) => ({ name: nameOf(m.from), reported: m.from === r.reported, text: m.text, at: iso(m.at) })),
  });
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    open: open.map(shown),
    done: done.map(({ messages, ...r }) => shown({ ...r, messages: [] })),
    banned: banned.map((s) => ({ userId: s._id, name: nameOf(s._id), at: iso(s.ban.at), by: s.ban.by })),
  });
}

/**
 * POST { kind: 'dm', do, id | userId } for admins:
 *   dismiss: the report is closed and nothing else happens. ban: the reported account can't send messages any more,
 *   and every open report about it is closed. unban { userId }: it can again.
 */
export async function moderateDm(req, res, admin) {
  const body = req.body || {};
  const db = await connectToDatabase();
  const settings = db.collection(SETTINGS);
  const reports = db.collection(REPORTS);
  const now = new Date();

  if (body.do === 'unban') {
    if (typeof body.userId !== 'string' || !/^[\w-]{1,64}$/.test(body.userId)) return res.status(400).json({ error: 'Invalid request' });
    const done = await settings.updateOne({ _id: body.userId, ban: { $exists: true } }, { $unset: { ban: '' } });
    if (!done.modifiedCount) return res.status(409).json({ error: 'That account can already send messages.' });
    const names = await namesOf((await connectToUsersDatabase()).db, [body.userId]);
    await logAdmin(admin, 'dm.unban', names.get(body.userId) || body.userId);
    return res.status(200).json({ ok: true });
  }

  if ((body.do !== 'dismiss' && body.do !== 'ban') || typeof body.id !== 'string' || !/^[0-9a-f]{24}$/i.test(body.id)) {
    return res.status(400).json({ error: 'Invalid request' });
  }
  const r = unwrap(await reports.findOneAndUpdate(
    { _id: new ObjectId(body.id), status: 'open' },
    { $set: { status: body.do === 'ban' ? 'banned' : 'dismissed', handledBy: admin.username, handledAt: now } },
    { projection: { reporter: 1, reported: 1 } }
  ));
  if (!r) return res.status(409).json({ error: 'Another admin already dealt with that report. Reload the panel.' });
  const names = await namesOf((await connectToUsersDatabase()).db, [r.reporter, r.reported]);
  const about = `${names.get(r.reported) || 'a deleted account'}, reported by ${names.get(r.reporter) || 'a deleted account'}`;
  if (body.do === 'ban') {
    await settings.updateOne({ _id: r.reported }, { $set: { ban: { at: now, by: admin.username } }, $setOnInsert: { userId: r.reported } }, { upsert: true });
    await reports.updateMany({ reported: r.reported, status: 'open' }, { $set: { status: 'banned', handledBy: admin.username, handledAt: now } });
  }
  await logAdmin(admin, body.do === 'ban' ? 'dm.ban' : 'dm.dismiss', about);
  return res.status(200).json({ ok: true });
}

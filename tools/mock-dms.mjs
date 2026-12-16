// Direct messages for the pretend API (tools/dev-server.mjs), kept in memory and forgotten on restart, with the real
// rules (scripts/core/dms.js). Players are the dev server's sample accounts, by name, and everyone here is old enough
// to start conversations. carson starts with an open conversation with hayhound (something new from hayhound) and
// one with stickfig, a message request from neigh_sayer and one of his own waiting on margins; margins has reported
// neigh_sayer and tractorfan was stopped from sending messages, so the admin panel's Reported messages panel has
// something to show. The cookie mockuser=<name> picks who you are, so two browsers can message each other.
import { DM, threadId, cleanThreadId, otherOf, cleanMessageId, cleanMessage, cleanReason, preview, decide, shownStatus, startableAt } from '../scripts/core/dms.js';

const JOINED = '2025-11-20T00:00:00Z';
const idOf = (name) => `mock-${name}`;
const nameOf = (id) => String(id).replace(/^mock-/, '');

/**
 * @param {{ known: (name: string) => string|null, logAdmin: Function }} options - `known` turns a name as typed into
 *   the account's name (null for nobody, or a deleted account).
 */
export function mockDms({ known, logAdmin }) {
  let count = 0;
  const newId = () => (++count).toString(16).padStart(24, '0');
  const threads = new Map();
  const messages = [];
  const settings = new Map();
  const reports = [];
  const settingsOf = (id) => settings.get(id) || {};
  const setSettings = (id, patch) => settings.set(id, { ...settingsOf(id), ...patch });

  function say(from, to, text, minutesAgo, status) {
    const id = threadId(idOf(from), idOf(to));
    const at = new Date(Date.now() - minutesAgo * 60 * 1000);
    const m = { id: newId(), thread: id, from: idOf(from), text, at };
    messages.push(m);
    let t = threads.get(id);
    if (!t) {
      t = { _id: id, users: id.split(':'), from: idOf(from), status: status || 'open', at, unread: {} };
      threads.set(id, t);
    }
    t.lastAt = at;
    t.last = { id: m.id, by: m.from, text: preview(text), at };
    t.unread[idOf(from)] = 0;
    t.unread[idOf(to)] = (t.unread[idOf(to)] || 0) + 1;
    return t;
  }
  const read = (name, other) => { threads.get(threadId(idOf(name), idOf(other))).unread[idOf(name)] = 0; };

  say('stickfig', 'carson', 'did you see the new comic episode', 60 * 30);
  say('carson', 'stickfig', 'yes!! the tractor part got me', 60 * 30 - 4);
  say('stickfig', 'carson', 'trusty is so evil lmao', 60 * 30 - 6);
  read('carson', 'stickfig');
  read('stickfig', 'carson');
  say('hayhound', 'carson', 'yo you up for a fever game later?', 70);
  say('carson', 'hayhound', 'sure, after dinner', 64);
  say('hayhound', 'carson', 'bet. i’ll make a room', 3);
  say('hayhound', 'carson', 'stakes are 50 clicks, bring your A game\nno computers this time', 2);
  say('neigh_sayer', 'carson', 'hey can i borrow 500 clicks lol', 25, 'request');
  say('carson', 'margins', 'hey! loved your drawing on the board', 90, 'request');
  say('neigh_sayer', 'margins', 'your drawing is bad and you should feel bad', 60 * 5, 'request');
  reports.push({
    id: newId(), thread: threadId(idOf('margins'), idOf('neigh_sayer')), reporter: idOf('margins'), reported: idOf('neigh_sayer'),
    reason: 'just being mean', at: new Date(Date.now() - 60 * 60 * 1000), status: 'open',
    messages: messages.filter((m) => m.thread === threadId(idOf('margins'), idOf('neigh_sayer'))).map(({ from, text, at }) => ({ from, text, at })),
  });
  setSettings(idOf('tractorfan'), { ban: { at: new Date(Date.now() - 2 * 864e5), by: 'luke' } });

  const iso = (d) => (d instanceof Date ? d.toISOString() : d);
  const shown = (m, me) => ({ id: m.id, me: m.from === me, text: m.text, at: iso(m.at) });
  const seenBy = (t, me, them) => Boolean(t && t.last && t.last.by === me && !t.unread[them]);
  const alive = (id) => Boolean(known(nameOf(id)));

  function inbox(me) {
    const mine = settingsOf(me);
    const blocked = mine.blocked || [];
    const list = [...threads.values()].filter((t) => t.users.includes(me)).sort((a, b) => b.lastAt - a.lastAt);
    const rows = [];
    for (const t of list) {
      const them = otherOf(t._id, me);
      const status = shownStatus(t, me);
      if (!alive(them) || blocked.includes(them) || status === 'declined') { t.unread[me] = 0; continue; }
      rows.push({
        id: t._id, with: known(nameOf(them)), status, unread: t.unread[me] || 0, seen: seenBy(t, me, them),
        last: t.last ? { me: t.last.by === me, text: t.last.text, at: iso(t.last.at) } : null,
      });
    }
    return {
      chats: rows.filter((r) => r.status !== 'request').slice(0, DM.listed),
      requests: rows.filter((r) => r.status === 'request'),
      unread: rows.filter((r) => r.unread > 0).length,
      settings: {
        requests: !mine.off, banned: Boolean(mine.ban), canStart: true, startableAt: startableAt(JOINED),
        blocked: blocked.filter(alive).map((id) => known(nameOf(id))).sort(),
      },
    };
  }

  function conversation(me, url) {
    const name = known(String(url.searchParams.get('with')));
    if (!name) return [404, { error: `There’s no one called “${url.searchParams.get('with')}” to message.` }];
    const them = idOf(name);
    if (them === me) return [400, { error: 'That’s you!' }];
    const before = url.searchParams.get('before');
    if (before != null && !cleanMessageId(before)) return [400, { error: 'Invalid request' }];
    const id = threadId(me, them);
    const t = threads.get(id) || null;
    const all = messages.filter((m) => m.thread === id && (!before || m.id < before));
    const page = all.slice(-DM.page);
    if (t) t.unread[me] = 0;
    const mine = settingsOf(me);
    const verdict = decide({ thread: t, me, them, name, mine, theirs: settingsOf(them), joined: JOINED });
    return [200, {
      with: name,
      thread: t ? { id, status: shownStatus(t, me), seen: seenBy(t, me, them) } : null,
      messages: page.map((m) => shown(m, me)),
      more: all.length > page.length,
      canSend: Boolean(verdict.ok), why: verdict.ok ? null : verdict.why, reason: verdict.ok ? null : verdict.error,
      blocked: (mine.blocked || []).includes(them),
      reported: reports.some((r) => r.thread === id && r.reporter === me && r.status === 'open'),
    }];
  }

  function since(me, url) {
    const id = cleanThreadId(url.searchParams.get('thread'), me);
    const afterRaw = url.searchParams.get('after');
    const after = afterRaw ? cleanMessageId(afterRaw) : null;
    if (!id || (afterRaw && !after)) return [400, { error: 'Invalid request' }];
    const t = threads.get(id);
    if (!t) return [200, { gone: true, messages: [] }];
    const them = otherOf(id, me);
    const fresh = messages.filter((m) => m.thread === id && (!after || m.id > after)).slice(-DM.page);
    if (fresh.length) t.unread[me] = 0;
    return [200, { status: shownStatus(t, me), seen: seenBy(t, me, them), messages: fresh.map((m) => shown(m, me)) }];
  }

  function send(me, body) {
    const text = cleanMessage(body.text);
    if (!text) return [400, { error: `Write a message of up to ${DM.textMax} characters.` }];
    const name = known(String(body.to));
    if (!name || name.toLowerCase() === 'trusty') return [404, { error: `There’s no one called “${body.to}” to message.` }];
    const them = idOf(name);
    if (them === me) return [400, { error: 'You can’t message yourself.' }];
    const id = threadId(me, them);
    let t = threads.get(id) || null;
    const verdict = decide({ thread: t, me, them, name, mine: settingsOf(me), theirs: settingsOf(them), joined: JOINED });
    if (!verdict.ok) return [verdict.code, { error: verdict.error, why: verdict.why }];
    const at = new Date();
    const m = { id: newId(), thread: id, from: me, text, at };
    if (!t) {
      t = { _id: id, users: id.split(':'), from: me, status: 'request', at, unread: {} };
      threads.set(id, t);
    }
    if (verdict.ok === 'restart') Object.assign(t, { status: 'request', at });
    if (verdict.ok === 'accept' || verdict.ok === 'reopen') t.status = 'open';
    delete t.declinedAt;
    messages.push(m);
    t.lastAt = at;
    t.last = { id: m.id, by: me, text: preview(text), at };
    t.unread[me] = 0;
    t.unread[them] = (t.unread[them] || 0) + 1;
    return [200, { message: shown(m, me), thread: { id, status: shownStatus(t, me), seen: false } }];
  }

  function act(me, body) {
    const name = known(String(body.with ?? body.name ?? ''));
    if (!name) return [404, { error: 'There’s no one by that name.' }];
    const them = idOf(name);
    if (them === me) return [400, { error: 'That’s you!' }];
    const id = threadId(me, them);
    const t = threads.get(id);
    if (body.do === 'accept' || body.do === 'decline') {
      if (!t || t.status !== 'request' || t.from !== them) return [409, { error: 'That request isn’t waiting any more. Reload to see it.' }];
      if (body.do === 'accept') t.status = 'open';
      else Object.assign(t, { status: 'declined', declinedAt: new Date() }, { unread: { ...t.unread, [me]: 0 } });
      return [200, { ok: true, status: t.status }];
    }
    const blocked = settingsOf(me).blocked || [];
    if (body.do === 'block' || (body.do === 'report' && body.block === true)) {
      if (!blocked.includes(them)) setSettings(me, { blocked: [...blocked, them] });
      if (t) t.unread[me] = 0;
      if (body.do === 'block') return [200, { ok: true, blocked: true }];
    }
    if (body.do === 'unblock') {
      setSettings(me, { blocked: blocked.filter((b) => b !== them) });
      return [200, { ok: true, blocked: false }];
    }
    // A report.
    if (reports.some((r) => r.thread === id && r.reporter === me && r.status === 'open')) return [200, { message: 'Already reported' }];
    const list = messages.filter((m) => m.thread === id).slice(-DM.reportShown);
    if (!list.some((m) => m.from === them)) return [400, { error: `${name} hasn’t sent you anything to report.` }];
    reports.push({ id: newId(), thread: id, reporter: me, reported: them, reason: cleanReason(body.reason), at: new Date(), status: 'open', messages: list.map(({ from, text, at }) => ({ from, text, at })) });
    return [201, { message: 'Reported' }];
  }

  return {
    /** ?action=dms, for `name` (the cookie's player) or null when logged out. */
    api(req, url, body, name) {
      if (!name) return [401, { error: 'Log in to send messages.' }];
      const me = idOf(name);
      if (req.method === 'GET') {
        if (url.searchParams.get('thread') != null) return since(me, url);
        if (url.searchParams.get('with') != null) return conversation(me, url);
        return [200, inbox(me)];
      }
      if (!body || typeof body !== 'object') return [400, { error: 'Invalid request' }];
      if (body.do === 'send') return send(me, body);
      if (body.do === 'settings') {
        if (typeof body.requests !== 'boolean') return [400, { error: 'Invalid request' }];
        setSettings(me, { off: !body.requests });
        return [200, { ok: true, requests: body.requests }];
      }
      if (['accept', 'decline', 'block', 'unblock', 'report'].includes(body.do)) return act(me, body);
      return [400, { error: 'Invalid request' }];
    },

    /** How many conversations have something new for `name` (the header's mail button). */
    unread(name) {
      return inbox(idOf(name)).unread;
    },

    /** The admin panel's Reported messages panel: GET &view=dms. */
    list() {
      const who = (id) => nameOf(id);
      const shownReport = (r) => ({
        id: r.id, reporter: who(r.reporter), reported: who(r.reported), reportedId: r.reported, reason: r.reason, at: iso(r.at),
        status: r.status, handledBy: r.handledBy || null, handledAt: iso(r.handledAt) || null,
        messages: r.messages.map((m) => ({ name: who(m.from), reported: m.from === r.reported, text: m.text, at: iso(m.at) })),
      });
      return {
        open: reports.filter((r) => r.status === 'open').reverse().map(shownReport),
        done: reports.filter((r) => r.status !== 'open').reverse().slice(0, 20).map((r) => ({ ...shownReport(r), messages: [] })),
        banned: [...settings.entries()].filter(([, s]) => s.ban).map(([id, s]) => ({ userId: id, name: who(id), at: iso(s.ban.at), by: s.ban.by })),
      };
    },

    /** POST { kind: 'dm', do, id | userId } on ?action=admin. */
    moderate(body, admin) {
      if (body.do === 'unban') {
        const s = settings.get(body.userId);
        if (!s || !s.ban) return [409, { error: 'That account can already send messages.' }];
        delete s.ban;
        logAdmin('dm.unban', 'Let an account send messages again', who(body.userId));
        return [200, { ok: true }];
      }
      const r = reports.find((x) => x.id === body.id);
      if (!r || !['dismiss', 'ban'].includes(body.do)) return [400, { error: 'Invalid request' }];
      if (r.status !== 'open') return [409, { error: 'Another admin already dealt with that report. Reload the panel.' }];
      const at = new Date();
      if (body.do === 'ban') {
        setSettings(r.reported, { ban: { at, by: admin } });
        for (const x of reports) if (x.reported === r.reported && x.status === 'open') Object.assign(x, { status: 'banned', handledBy: admin, handledAt: at });
      } else {
        Object.assign(r, { status: 'dismissed', handledBy: admin, handledAt: at });
      }
      logAdmin(body.do === 'ban' ? 'dm.ban' : 'dm.dismiss', body.do === 'ban' ? 'Stopped an account sending messages' : 'Closed a report about messages', `${who(r.reported)}, reported by ${who(r.reporter)}`);
      return [200, { ok: true }];
    },
  };
  function who(id) { return nameOf(id); }
}

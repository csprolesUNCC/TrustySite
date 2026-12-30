import { ObjectId } from 'mongodb';
import { connectToDatabase } from './db.js';
import connectToUsersDatabase from './connect.js';
import { authenticateUser } from './auth.js';
import { cachePublic } from './cache.js';
import { dayOf } from './bank.js';
import { isHouse } from './house.js';
import { currentEvent } from './events.js';
import { FOUNDERS, isFounder } from './founders.js';
import { cleanAvatarId } from '../scripts/core/avatars.js';
import { GRADER_VERSION } from '../scripts/games/draw-grader.js';
import { priceOf, isOn } from '../scripts/rewards/events.js';
import { ITEMS, EXTRA_GOALS, ownedSet, equippedOf, nameStyleOf, cleanOrder, isFree, goalsOf, unlocked, needText, CHRISTMAS, isChristmas } from '../scripts/rewards/shop.js';

// The Item Shop (pages/shop.html), served from api/leaderboard.js as ?action=shop so it doesn't take up another
// Vercel function. What's for sale is scripts/rewards/shop.js. What an account bought is kept on its `click_game` document,
// next to the clicks that pay for it: `shop: { owned: [id], equipped: { theme, font, color, highlight }, spent, day,
// today }` (`spent` is every click spent there, `today` what was spent on `day`, Eastern, for the bank's limits).
//   GET &n=<name>&n=<name>... (public): how those players' names look, { styles: { [name]: { font, color,
//     highlight, founder, avatar } } }, only for names that aren't all the defaults, are a founder's (`founder: true`,
//     utils/founders.js, which shows the founder badge) or have a profile picture up (`avatar`, its id,
//     utils/avatars.js). Every page that shows names asks for them (styleName() and avatarFor() in
//     scripts/core/site.js); themes are never in it, since only their owner sees them.
//   GET (logged in): { clicks, owned, equipped, spent, goals, house, sale }: your clicks, what you have, how far you
//     are towards the items that have to be earned first (`goals`, goalsOf() in scripts/rewards/shop.js) and the
//     event that's on if it's an Item Shop sale (`sale`, the event, or null).
//   POST { do: 'buy', id, price? }: buys an item and puts it on. One atomic update takes the price off your clicks
//     and adds the item, and only if you have the clicks and don't own it yet, so two tabs can never pay twice. An item
//     with `needs` is refused until its goal is reached (goals only go up, so checking first is enough). While an
//     admin's Item Shop sale is on (an event's `sale`, scripts/rewards/events.js), the price is the sale price
//     (priceOf()); `price` is what the page showed, and a buy that would cost more than that (the sale ended in the
//     meantime) is refused instead of charging more.
//   POST { do: 'claim', id }: an earned item (price 0 with a `needs`, isEarned() in scripts/rewards/shop.js), free
//     once its goal is reached, and put on. One atomic update that only adds it if you don't have it yet; no clicks
//     are taken and nothing counts as spent.
//   POST { do: 'equip', id }: puts on an item you own (or a kind's free one, taking the paid one off).
// Trusty's account is the house (utils/house.js) and can't shop.

const MAX_NAMES = 60;
const STYLE_SECONDS = 60;
const unwrap = (result) => (result && 'value' in result ? result.value : result);
const fmt = (n) => new Intl.NumberFormat('en-US').format(n);
// What mine() needs from a click_game document (goalsOf() in scripts/rewards/shop.js reads the rest).
const MINE = { clicks: 1, shop: 1, tvSeconds: 1, 'bank.lost': 1, lifetime: 1, weeklyPrizes: 1, 'daily.streak': 1 };
const DAY_MS = 24 * 60 * 60 * 1000;

// The goals that aren't on the click_game document (EXTRA_GOALS): days since the account was made, the best
// current-grader Draw Trusty score and Daily Games results posted. Any that can't be read count as 0.
export async function extraGoals(db, userId, now = new Date()) {
  const account = async () => {
    if (!ObjectId.isValid(userId)) return null;
    const { db: usersDb } = await connectToUsersDatabase();
    return usersDb.collection('users').findOne({ _id: new ObjectId(userId) }, { projection: { createdAt: 1 } });
  };
  const [user, drawing, posts] = await Promise.all([
    account().catch(() => null),
    db.collection('draw_scores').findOne({ userId, grader: GRADER_VERSION }, { sort: { score: -1 }, projection: { score: 1 } }).catch(() => null),
    db.collection('daily_scores').countDocuments({ userId, removed: { $ne: true } }).catch(() => 0),
  ]);
  const joined = user ? new Date(user.createdAt || user._id.getTimestamp()).getTime() : NaN;
  return {
    age: Number.isFinite(joined) ? Math.floor((now.getTime() - joined) / DAY_MS) : 0,
    draw: drawing && Number.isFinite(drawing.score) ? drawing.score : 0,
    posts,
  };
}
// The event that's on, if it's an Item Shop sale. A problem reading it never stops the shop: there's just no sale.
async function saleEvent(now = new Date()) {
  try {
    const event = await currentEvent();
    return event && event.sale && isOn(event, dayOf(now)) ? event : null;
  } catch (error) {
    console.error('Shop sale lookup error:', error);
    return null;
  }
}
const needsExtra = (item) => Boolean(item.needs && EXTRA_GOALS.includes(item.needs.goal));
const noExtra = async () => ({});

// On Christmas Eve and Day being here is the goal, so the shop doesn't wait for the header's GET /api/clicks to have
// written it down: on a visit's first page the two are asked for at the same moment.
function goalsNow(doc, extra, now = new Date()) {
  const goals = goalsOf(doc, extra);
  if (doc && isChristmas(dayOf(now))) goals[CHRISTMAS.goal] = 1;
  return goals;
}

// Without `extra` (a buy or an equip, which don't look them up), the goals in EXTRA_GOALS are left out rather than
// sent as 0, and the page keeps the ones it already has.
function mine(doc, extra = null) {
  const shop = (doc && doc.shop) || {};
  const goals = goalsNow(doc, extra || {});
  const known = extra || {};
  for (const key of EXTRA_GOALS) if (!(key in known)) delete goals[key];
  return {
    clicks: (doc && doc.clicks) || 0,
    owned: [...ownedSet(shop.owned)],
    equipped: equippedOf(shop),
    spent: Number.isSafeInteger(shop.spent) ? shop.spent : 0,
    goals,
  };
}

// How these players' names look, by name, with `founder: true` on the founding members' (utils/founders.js) and
// `avatar`, the id of their profile picture (utils/avatars.js), on everyone who has one up.
async function styles(col, names) {
  const docs = await col.find(
    { username: { $in: names }, $or: [{ 'shop.equipped': { $exists: true } }, { userId: { $in: [...FOUNDERS] } }, { avatar: { $exists: true } }] },
    { projection: { _id: 0, userId: 1, username: 1, 'shop.owned': 1, 'shop.equipped': 1, avatar: 1 } }
  ).toArray();
  const out = {};
  for (const doc of docs) {
    const style = { ...nameStyleOf(doc.shop) };
    if (isFounder(doc.userId)) style.founder = true;
    const avatar = cleanAvatarId(doc.avatar);
    if (avatar) style.avatar = avatar;
    if (Object.keys(style).length && typeof doc.username === 'string') out[doc.username] = style;
  }
  return out;
}

// `extra` looks up the goals that aren't on the click_game document (extraGoals()), only asked when the item needs one.
// `event` is the event that's on (utils/events.js), for an Item Shop sale; `expected` is the price the page showed.
export async function buy(col, user, item, now = new Date(), extra = noExtra, event = null, expected = null) {
  const today = dayOf(now);
  const price = priceOf(item, event, today);
  if (expected != null && price > expected) {
    const doc = await col.findOne({ userId: user.userId }, { projection: MINE });
    return [409, { error: `The sale on ${item.name} is over: it costs ${fmt(price)} clicks now.`, ...mine(doc) }];
  }
  if (item.needs) {
    const doc = await col.findOne({ userId: user.userId }, { projection: MINE });
    const more = needsExtra(item) ? await extra() : {};
    if (!unlocked(item, goalsOf(doc, more))) return [403, { error: `${item.name} isn’t for sale to you yet. ${needText(item)}`, ...mine(doc, more) }];
  }
  // The first purchase of a new day starts the day's count from zero.
  await col.updateOne({ userId: user.userId, 'shop.day': { $ne: today } }, { $set: { 'shop.day': today, 'shop.today': 0 } });
  const done = unwrap(await col.findOneAndUpdate(
    { userId: user.userId, clicks: { $gte: price }, 'shop.owned': { $ne: item.id }, 'shop.day': today },
    {
      $inc: { clicks: -price, 'shop.spent': price, 'shop.today': price },
      $push: { 'shop.owned': item.id },
      $set: { [`shop.equipped.${item.kind}`]: item.id, 'shop.boughtAt': now },
    },
    { returnDocument: 'after', projection: MINE }
  ));
  if (done) return [200, { ...mine(done), bought: item.id, paid: price }];

  // Why not?
  const doc = await col.findOne({ userId: user.userId }, { projection: MINE });
  if (!doc) return [400, { error: 'You don’t have any clicks yet: click Trusty at the top of the page to earn some.' }];
  if (ownedSet(doc.shop && doc.shop.owned).has(item.id)) return [409, { error: `You already have ${item.name}.`, ...mine(doc) }];
  const short = price - (doc.clicks || 0);
  if (short > 0) return [400, { error: `${item.name} costs ${fmt(price)} clicks: you need ${fmt(short)} more.`, ...mine(doc) }];
  return [409, { error: 'Something changed in the meantime. Try again?', ...mine(doc) }];
}

// Claims an earned item: free, once its goal is reached, and puts it on. The goal is checked before the update,
// which is enough since goals only go up (and `clicks`, the one that can go down, was reached when it was checked).
export async function claim(col, user, item, now = new Date(), extra = noExtra) {
  const doc = await col.findOne({ userId: user.userId }, { projection: MINE });
  const more = needsExtra(item) ? await extra() : {};
  if (!doc) return [400, { error: 'Click Trusty at the top of the page first, then come back for it.' }];
  if (ownedSet(doc.shop && doc.shop.owned).has(item.id)) return [409, { error: `You already have ${item.name}.`, ...mine(doc, more) }];
  if (!unlocked(item, goalsNow(doc, more, now))) return [403, { error: `You haven’t earned ${item.name} yet. ${needText(item)}`, ...mine(doc, more) }];
  const done = unwrap(await col.findOneAndUpdate(
    { userId: user.userId, 'shop.owned': { $ne: item.id } },
    { $push: { 'shop.owned': item.id }, $set: { [`shop.equipped.${item.kind}`]: item.id, [`shop.claimedAt.${item.id}`]: now } },
    { returnDocument: 'after', projection: MINE }
  ));
  if (done) return [200, { ...mine(done, more), claimed: item.id }];
  // Another tab claimed it first.
  const after = await col.findOne({ userId: user.userId }, { projection: MINE });
  return [409, { error: `You already have ${item.name}.`, ...mine(after, more) }];
}

export async function equip(col, user, item) {
  const field = `shop.equipped.${item.kind}`;
  // A kind's free item just takes the paid one off.
  const result = isFree(item)
    ? await col.updateOne({ userId: user.userId }, { $unset: { [field]: '' } })
    : await col.updateOne({ userId: user.userId, 'shop.owned': item.id }, { $set: { [field]: item.id } });
  const doc = await col.findOne({ userId: user.userId }, { projection: MINE });
  if (!result.matchedCount && !isFree(item)) return [403, { error: `You don’t own ${item.name} yet.`, ...mine(doc) }];
  return [200, mine(doc)];
}

export default async function shop(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const db = await connectToDatabase();
    const col = db.collection('click_game');

    if (req.method === 'GET' && req.query.n != null) {
      const sent = [].concat(req.query.n);
      const names = [...new Set(sent.filter((n) => typeof n === 'string' && n && n.length <= 100))].slice(0, MAX_NAMES);
      const answer = { styles: names.length ? await styles(col, names) : {} };
      cachePublic(req, res, STYLE_SECONDS);
      return res.status(200).json(answer);
    }

    const login = authenticateUser(req);
    if (!login || login.userId == null) return res.status(401).json({ error: 'Log in to shop.' });
    const user = { ...login, userId: String(login.userId) };

    const extra = () => extraGoals(db, user.userId);
    if (req.method === 'GET') {
      const [doc, more, sale] = await Promise.all([col.findOne({ userId: user.userId }, { projection: MINE }), extra(), saleEvent()]);
      return res.status(200).json({ ...mine(doc, more), house: isHouse(user.username), items: ITEMS.length, sale });
    }
    if (req.method !== 'POST') return res.status(405).json({ message: 'Method Not Allowed' });

    const order = cleanOrder(req.body);
    if (!order) return res.status(400).json({ error: 'That’s not something the shop sells.' });
    if (isHouse(user.username)) return res.status(403).json({ error: 'Trusty’s account is the house: it can’t shop.' });
    const expected = Number.isSafeInteger(req.body.price) && req.body.price >= 0 ? req.body.price : null;
    const [status, answer] = order.do === 'buy' ? await buy(col, user, order.item, new Date(), extra, await saleEvent(), expected)
      : order.do === 'claim' ? await claim(col, user, order.item, new Date(), extra)
        : await equip(col, user, order.item);
    return res.status(status).json(answer);
  } catch (error) {
    console.error('Shop API Error:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}

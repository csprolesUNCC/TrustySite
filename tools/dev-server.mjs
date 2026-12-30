// A local stand-in for Vercel with a pretend API, so every page renders (leaderboards, profiles, the Latest
// Update...) without MongoDB or any keys. For looking at the frontend and for tools/smoke.mjs; `vercel dev`
// is still the way to run the real API.
//   node tools/dev-server.mjs [port]        (npm run dev:mock)
// Log in by setting the cookie mock=in (tools/smoke.mjs does) plus the site's usual localStorage flag; the cookie
// mockuser=<name> picks who you are in the online rooms and at the Blackjack tables (carson otherwise), which
// run right here (tools/local-rooms.mjs) with a pretend click bank that forgets everything on restart
// (tools/mock-bank.mjs; everyone starts with 12,345 clicks). To try the real room server instead, run
// `npm run dev` in realtime/ and start this with FEVER_ROOMS_URL=ws://localhost:8790 and the FEVER_SECRET from
// realtime/.dev.vars: the room server then sends its bets here (SITE_URL, see realtime/package.json).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { attachRooms, localLobby, LOCAL_ROOMS_PATH } from './local-rooms.mjs';
import { mockBank } from './mock-bank.mjs';
import { signTicket } from '../utils/fever-ticket.js';
import { signedOp } from '../utils/bank-rules.js';
import { play as soloPlay, cleanMove, memoryGames, defaults as soloDefaults } from '../utils/solo-blackjack-game.js';
import { play as crapsPlay, cleanMove as crapsMove } from '../utils/solo-craps-game.js';
import { play as slotsPlay, cleanMove as slotsMove } from '../utils/solo-slots-game.js';
import { play as pokerPlay, cleanMove as pokerMove } from '../utils/solo-poker-game.js';
import { play as roulettePlay, cleanMove as rouletteMove } from '../utils/solo-roulette-game.js';
import { play as plinkoPlay, cleanMove as plinkoMove } from '../utils/solo-plinko-game.js';
import { POCKETS } from '../scripts/casino/roulette.js';
import { MACHINE as SLOT_MACHINE } from '../scripts/casino/slots.js';
import { memoryJackpot } from '../utils/slots-jackpot.js';
import { puzzleNumber, cleanGame, rewardFor, rewardable } from '../scripts/games/trustle.js';
import { dayOf, dailyClaim, dailyStatus, CLICKER, CLICKER_LAST, pressesPaid, pressesToday, cleanPresses } from '../scripts/rewards/milestones.js';
import { WATCH_REWARD } from '../scripts/media/tv-schedule.js';
import { GAME_REWARDS, payable } from '../scripts/games/game-rewards.js';
import { isHouse } from '../utils/house.js';
import { GAME_KEYS, POST_REWARD, parseShare, puzzleOn, rankOf, flagsFor } from '../scripts/games/daily-games.js';
import { puzzleWord } from '../scripts/games/trustle.js';
import { ITEMS, cleanOrder, equippedOf, nameStyleOf, ownedSet, isFree, goalsOf, unlocked, needText, earnedOf, itemById, CHRISTMAS, isChristmas } from '../scripts/rewards/shop.js';
import { cleanEvent, boostFor, isBannerOnly, hasBoosts, isOn, priceOf } from '../scripts/rewards/events.js';
import { QUEST_REWARD, ALL_BONUS, factsOf, paidToday, questStatus, toClaim } from '../scripts/rewards/quests.js';
import { GOLDEN, TOKEN, decide as goldenDecide, prize as goldenPrize, leftOf as goldenLeft } from '../scripts/rewards/golden.js';
import { WEEKLY_BOARDS, DEFAULT_SETTINGS as WEEKLY_DEFAULTS, cleanSettings as cleanWeekly, weekOf, weekBefore, weekEnds, winnersOf } from '../scripts/games/weekly.js';
import { TRANSFER, cleanTransfer, sendableAt, sendLeft } from '../scripts/rewards/transfer.js';
import { NOTES, ANNOUNCE_MAX } from '../scripts/core/notifications.js';
import { INFO, DEFAULT_QUESTION, cleanAnswer } from '../scripts/core/info-requests.js';
import { NAME_ORDER, DEFAULT_REASON, cleanDays, dueFrom } from '../scripts/core/name-orders.js';
import { usernameProblem } from '../scripts/core/username.js';
import { REQUEST, STATUSES, cleanRequest, cleanPayout, canTag } from '../scripts/core/feature-requests.js';
import { DELETION, restoreUntil, daysLeft, cleanReason, waitingFor } from '../scripts/core/account-deletion.js';
import { randomBytes } from 'node:crypto';
import { RANGES, DIMENSION_KEYS, KEEP_DAYS, cleanQuery, bucketsFor, bounceRate } from '../scripts/core/analytics.js';
import { mockAvatars } from './mock-avatars.mjs';
import { mockDms } from './mock-dms.mjs';
import { PLAYERS, cleanPage, cleanQuery as cleanPlayerQuery, matches } from '../scripts/core/players.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The headers vercel.json sends with every file.
const SECURITY_HEADERS = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'))
  .headers.find((rule) => rule.source === '/(.*)').headers.map(({ key, value }) => [key, value]));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.glb': 'model/gltf-binary', '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.md': 'text/plain; charset=utf-8',
};

const NAMES = ['carson', 'luke', 'hayhound', 'neigh_sayer', 'stickfig', 'pencilpusher', 'margins', 'tractorfan', 'mane_event', 'gallop'];
const board = (scoreKey, nameKey, top) => NAMES.map((name, i) => ({ [nameKey]: name, [scoreKey]: top - i * Math.round(top / 14) }));
const loggedIn = (req) => /(?:^|;\s*)mock=in(?:;|$)/.test(req.headers.cookie || '');
const mockUser = (req) => (/(?:^|;\s*)mockuser=([\w-]{1,32})(?:;|$)/.exec(req.headers.cookie || '') || [])[1] || 'carson';
const today = () => new Date().toISOString().slice(0, 10);
const FEVER_SECRET = process.env.FEVER_SECRET || 'pretend-api-secret-for-local-rooms-only';
const lobby = localLobby();
const bank = mockBank({ onWins: (wins) => lobby.win(wins) });
const accountOf = (req) => `mock-${mockUser(req)}`;
// Trusty Blackjack for one player (utils/solo-blackjack.js, the real game), kept in memory and betting the
// pretend bank.
const solo = { ...soloDefaults, ...memoryGames(), bank };
// The cookie mockblackjack=aces deals every hand a pair of Aces against Trusty's 17 (then a 9 and an 8 for the
// split), so there's a way to look at a split without dealing until a pair comes.
const RIGGED_ACES = ['A♠', '10♦', 'A♣', '7♥', '9♠', '8♣'].map((c) => ({ rank: c.slice(0, -1), suit: c.slice(-1) })).reverse();
function blackjackFor(req, move) {
  if (!move || move.do !== 'deal' || !/(?:^|;\s*)mockblackjack=aces(?:;|$)/.test(req.headers.cookie || '')) return solo;
  return {
    ...solo,
    async load(id) {
      const doc = await solo.load(id);
      if (doc && doc.shoe) doc.shoe.push(...structuredClone(RIGGED_ACES));
      return doc;
    },
  };
}
// Trusty Craps (utils/solo-craps.js, the real game), the same way.
const craps = { ...soloDefaults, ...memoryGames(), bank };
// Trusty Poker against the bots (utils/solo-poker.js, the real game), the same way.
const poker = { ...soloDefaults, ...memoryGames(), bank };
// Trusty Slots (utils/solo-slots.js, the real game), the same way. The cookie mockslots=bonus makes every spin
// win the Golden Horse bonus (the reels stop with a gold tile showing on each: stops 5, 6 and 7 of the Hay Day's
// strip), so there's a way to look at it without spinning 80 times; the free spins themselves stay random.
// mockslots=jackpot makes every spin win the Grand Jackpot, which starts here with a few thousand clicks in it.
const slots = { ...soloDefaults, ...memoryGames(), bank, jackpot: memoryJackpot() };
slots.jackpot.pot.cents = 743219;
const BONUS_STOPS = [5, 6, 7];
function slotsFor(req) {
  if (/(?:^|;\s*)mockslots=jackpot(?:;|$)/.test(req.headers.cookie || '')) return { ...slots, luck: () => 0 };
  if (!/(?:^|;\s*)mockslots=bonus(?:;|$)/.test(req.headers.cookie || '')) return slots;
  const stops = BONUS_STOPS.map((stop) => (stop + 0.5) / SLOT_MACHINE.strip.length);
  return { ...slots, random: () => (stops.length ? stops.shift() : slots.random()) };
}
// Trusty Roulette and Horseshoe Plinko (utils/solo-roulette.js and utils/solo-plinko.js, the real games), the same
// way. The cookie mockroulette=<0-36> lands every spin on that number; mockplinko=edge drops every horseshoe all
// the way to the right-hand edge, the top prize.
const roulette = { ...soloDefaults, ...memoryGames(), bank };
const plinko = { ...soloDefaults, ...memoryGames(), bank };
function rouletteFor(req) {
  const m = /(?:^|;\s*)mockroulette=(\d{1,2})(?:;|$)/.exec(req.headers.cookie || '');
  const n = m ? Number(m[1]) : -1;
  return n >= 0 && n < POCKETS ? { ...roulette, random: () => (n + 0.5) / POCKETS } : roulette;
}
const plinkoFor = (req) => (/(?:^|;\s*)mockplinko=edge(?:;|$)/.test(req.headers.cookie || '') ? { ...plinko, random: () => 0.99 } : plinko);

// Trustle's clicks, paid like api/trustle-api.js pays them (once a puzzle, within a day of today's) into the
// pretend bank. It keeps no games, so only the ones a page sends can pay.
const trustlePaid = new Map();
function trustleSync(userId, body) {
  const sent = body && typeof body.games === 'object' && body.games ? body.games : {};
  if (!trustlePaid.has(userId)) trustlePaid.set(userId, {});
  const rewards = trustlePaid.get(userId);
  const account = bank.account(userId);
  let added = 0;
  for (const [key, game] of Object.entries(sent)) {
    const n = Number(key);
    const clicks = rewardable(n, puzzleNumber()) && !rewards[n] ? rewardFor(n, cleanGame(n, game)) : 0;
    if (!clicks) continue;
    rewards[n] = clicks;
    account.clicks += clicks;
    added += clicks;
    lifetimeOf(account).trustle = (lifetimeOf(account).trustle || 0) + 1;
  }
  return { games: {}, rewards, added, clicks: account.clicks };
}

// The Daily Games board (utils/daily.js), kept in memory and started with a few made-up results for today, read
// by the real parser (scripts/games/daily-games.js) so the samples are checked like anyone's paste.
const dailyScores = [];
let dailyId = 0;
function dailyPost(name, text) {
  const read = parseShare(text);
  if (read.error) return [400, { error: read.error }];
  if (dailyScores.some((s) => s.name === name && s.game === read.game && s.day === read.day)) {
    return [409, { error: 'You’ve already posted that one. The first result you post is the one that counts.' }];
  }
  const history = dailyScores.filter((s) => s.name === name && s.game === read.game).reverse().map((s) => s.result);
  const entry = { id: String(++dailyId).padStart(24, '0'), name, ...read, rank: rankOf(read.game, read.result), flags: flagsFor(read.game, read.result, history), reports: 0, postedOn: dayOf() };
  dailyScores.push(entry);
  return [201, { day: entry.day, entry }];
}
{
  const n = (game) => puzzleOn(game, dayOf());
  const W = { 3: '⬜🟨⬜⬜⬜\n🟩🟩⬜🟨⬜\n🟩🟩🟩🟩🟩', 4: '⬜⬜⬜⬜🟨\n⬜🟨⬜⬜⬜\n🟩🟩⬜🟩⬜\n🟩🟩🟩🟩🟩', 1: '🟩🟩🟩🟩🟩' };
  [['luke', 3], ['hayhound', 4], ['stickfig', 1], ['margins', 4]].forEach(([name, g]) => dailyPost(name, `Wordle ${n('wordle')} ${g}/6\n\n${W[g]}`));
  dailyPost('luke', `Connections\nPuzzle #${n('connections')}\n🟨🟨🟨🟨\n🟩🟦🟩🟩\n🟩🟩🟩🟩\n🟦🟦🟦🟦\n🟪🟪🟪🟪`);
  dailyPost('gallop', `Connections\nPuzzle #${n('connections')}\n🟪🟪🟪🟪\n🟦🟦🟦🟦\n🟩🟩🟩🟩\n🟨🟨🟨🟨`);
  dailyPost('hayhound', `Krillion #${n('krillion')} 🦐\n300\n\n🌟🦑🐟🏮⬛🫧🤡`);
  dailyPost('neigh_sayer', `Krillion #${n('krillion')} 🦐\n🐟🐟🫧🦑⬛🤡🫧`);
  dailyPost('pencilpusher', 'RNGdle 🎲 805393\n\n⬜ COMMON • Bottom 7.5%\n\n⬜ 🏞️ Hills\n⬜ 🐫 Dunes\n⬜ 🦘 Hopscotch\n+8 more\n\n2,831 EP\nhttps://rngdle.com');
  {
    const [y, m, d] = dayOf().split('-').map(Number);
    const date = `${d} ${new Date(Date.UTC(y, m - 1, d)).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' })}, ${y}`;
    const clue = `Minute Cryptic - ${date}\n"Unexpectedly, there's only the red, orange, yellow, green, indigo and violet left?" (3,2,3,4)\n`;
    dailyPost('stickfig', `${clue}${'🟣'.repeat(14)}\n🏆 0 hints – 2 under the community par (63,514 solvers so far). Time: 41s.\nhttps://www.minutecryptic.com/?utm_source=share`);
    dailyPost('margins', `${clue}⚪️🟡🟡${'🟣'.repeat(11)}\n🏋 3 hints – 1 over the community par (63,514 solvers so far). Time: 3m 12s.\nhttps://www.minutecryptic.com/?utm_source=share`);
  }
  dailyPost('gallop', 'RNGdle 🎲 777777\n\n🟪 EPIC • Top 0.05%\n\n🟪 🎰 Jackpot\n🟪 🪞 Mirror\n\n9,120 EP\nhttps://rngdle.com');
}
function dailyBoards() {
  const day = dayOf();
  const trustleN = puzzleNumber();
  const length = puzzleWord(trustleN).word.length;
  const row = (tiles) => tiles.padEnd(length, 'a').slice(0, length);
  const trustle = [
    { name: 'carson', result: { won: true, tries: 3, grid: [row('apa'), row('ccap'), 'c'.repeat(length)] } },
    { name: 'tractorfan', result: { won: true, tries: 5, grid: [row('a'), row('pa'), row('cpa'), row('ccpa'), 'c'.repeat(length)] } },
    { name: 'mane_event', result: { won: false, tries: 6, grid: Array.from({ length: 6 }, () => row('pc')) } },
  ];
  const boards = { trustle: { n: trustleN, entries: trustle } };
  for (const game of GAME_KEYS) {
    boards[game] = {
      n: puzzleOn(game, day),
      entries: dailyScores.filter((s) => s.game === game && s.day === day).sort((a, b) => a.rank - b.rank)
        .map(({ id, name, result, flags }) => ({ id, name, result, flags })),
    };
  }
  return { day, today: day, boards };
}

// The Item Shop (utils/shop.js), buying with the pretend bank's clicks. A few of the sample players have styled
// names, so the boards show some.
const SAMPLE_STYLES = {
  luke: { font: 'calligraphy', color: 'gilded' },
  hayhound: { highlight: 'yellow' },
  neigh_sayer: { font: 'blackletter', color: 'red' },
  stickfig: { color: 'rainbow', highlight: 'sparkle' },
  margins: { font: 'quill', color: 'blue', highlight: 'washi' },
  gallop: { font: 'bubble', color: 'hl-pink' },
  tractorfan: { font: 'ransom', highlight: 'circled' },
  mane_event: { font: 'upside-down', color: 'fire', highlight: 'pegasus-wings' },
};
// The pretend founding members (utils/founders.js goes by account id; these go by name), whose names get the badge.
const MOCK_FOUNDERS = new Set(['carson', 'luke']);
const shopOf = (account) => (account.shop ||= { owned: [], equipped: {}, spent: 0 });
// The click_game document's lifetime counters (the Item Shop's earned items, goalsOf() in scripts/rewards/shop.js).
const lifetimeOf = (account) => (account.lifetime ||= {});
// The goals utils/shop.js looks up elsewhere: everyone here is a year and a bit old (so Old Timer can be claimed),
// has a 72% drawing (so Steady Hand shows how far along it is) and has posted what they've posted on Daily Games.
const shopGoals = (account, name) => goalsOf(
  { clicks: account.clicks, bank: { lost: account.lost }, tvSeconds: account.tvSeconds, daily: account.daily, lifetime: account.lifetime },
  { age: 400, draw: 72, posts: dailyScores.filter((s) => s.name === name).length },
);
const shopAnswer = (account, name) => {
  const shop = shopOf(account);
  return { clicks: account.clicks, owned: [...ownedSet(shop.owned)], equipped: equippedOf(shop), spent: shop.spent, goals: shopGoals(account, name) };
};
function shopApi(req, url, body) {
  const names = url.searchParams.getAll('n');
  if (req.method === 'GET' && names.length) {
    const styles = {};
    for (const name of names) {
      const style = { ...(SAMPLE_STYLES[name] || nameStyleOf(bank.account(`mock-${name}`).shop)) };
      if (MOCK_FOUNDERS.has(name)) style.founder = true;
      if (avatars.avatarOf(name)) style.avatar = avatars.avatarOf(name);
      if (Object.keys(style).length) styles[name] = style;
    }
    return [200, { styles }];
  }
  if (!loggedIn(req)) return [401, { error: 'Log in to shop.' }];
  const account = bank.account(accountOf(req));
  const name = mockUser(req);
  const event = eventFor(req);
  const sale = event && event.sale && isOn(event, dayOf()) ? event : null;
  if (req.method === 'GET') return [200, { ...shopAnswer(account, name), house: isHouse(mockUser(req)), items: ITEMS.length, sale }];
  const order = cleanOrder(body);
  if (!order) return [400, { error: 'That’s not something the shop sells.' }];
  if (isHouse(mockUser(req))) return [403, { error: 'Trusty’s account is the house: it can’t shop.' }];
  const shop = shopOf(account);
  const { item } = order;
  if (order.do === 'equip') {
    if (!isFree(item) && !shop.owned.includes(item.id)) return [403, { error: `You don’t own ${item.name} yet.`, ...shopAnswer(account, name) }];
    if (isFree(item)) delete shop.equipped[item.kind];
    else shop.equipped[item.kind] = item.id;
    return [200, shopAnswer(account, name)];
  }
  if (shop.owned.includes(item.id)) return [409, { error: `You already have ${item.name}.`, ...shopAnswer(account, name) }];
  if (order.do === 'claim') {
    if (!unlocked(item, shopGoals(account, name))) return [403, { error: `You haven’t earned ${item.name} yet. ${needText(item)}`, ...shopAnswer(account, name) }];
    shop.owned.push(item.id);
    shop.equipped[item.kind] = item.id;
    return [200, { ...shopAnswer(account, name), claimed: item.id }];
  }
  if (!unlocked(item, shopGoals(account, name))) return [403, { error: `${item.name} isn’t for sale to you yet. ${needText(item)}`, ...shopAnswer(account, name) }];
  // An Item Shop sale (an event's `sale`) takes its percentage off; `price` is what the page showed.
  const price = priceOf(item, sale, dayOf());
  if (Number.isSafeInteger(body.price) && price > body.price) return [409, { error: `The sale on ${item.name} is over: it costs ${price} clicks now.`, ...shopAnswer(account, name) }];
  if (account.clicks < price) return [400, { error: `${item.name} costs ${price} clicks: you need ${price - account.clicks} more.`, ...shopAnswer(account, name) }];
  account.clicks -= price;
  shop.spent += price;
  shop.owned.push(item.id);
  shop.equipped[item.kind] = item.id;
  return [200, { ...shopAnswer(account, name), bought: item.id, paid: price }];
}

// Events and boosts (utils/events.js): whatever an admin saves here lasts until a restart. The cookie mockevent=on
// shows a sample event that's on today (2x TV and Radio, Daily Quests and Golden Trusties), to look at the banner;
// mockevent=sale a sample Item Shop sale (25% off name colors and highlights, Common to Epic).
let savedEvent = null;
const plusDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
function eventFor(req) {
  if (/(?:^|;\s*)mockevent=on(?:;|$)/.test(req.headers.cookie || '')) {
    return { name: 'Pretend Weekend', text: 'This is tools/dev-server.mjs talking.', boosts: ['watch', 'quests', 'golden'], times: 2, from: dayOf(), to: plusDays(dayOf(), 2) };
  }
  if (/(?:^|;\s*)mockevent=sale(?:;|$)/.test(req.headers.cookie || '')) {
    return { name: 'Pretend Sale', text: '', boosts: [], times: 1, from: dayOf(), to: plusDays(dayOf(), 2), sale: { off: 25, kinds: ['color', 'highlight'], tiers: ['common', 'rare', 'epic'] } };
  }
  return savedEvent;
}
const boostOf = (req, key) => boostFor(eventFor(req), key, dayOf());
function eventApi(req, body) {
  if (req.method === 'GET') {
    const event = eventFor(req);
    return [200, { event: event && event.to >= dayOf() ? event : null }];
  }
  if (!loggedIn(req)) return [401, { error: 'Authentication required' }];
  if (body && body.do === 'end') {
    if (savedEvent) logAdmin('event.end', 'Ended the event or banner', `“${savedEvent.name}”`);
    savedEvent = null;
    return [200, { event: null }];
  }
  const event = cleanEvent(body);
  if (!event) return [400, { error: 'That’s not an event.' }];
  savedEvent = event;
  if (isBannerOnly(event)) logAdmin('banner.start', 'Put up a banner', `“${event.name}”, ${event.from} to ${event.to}`);
  else if (event.sale && !hasBoosts(event)) logAdmin('sale.start', 'Started an Item Shop sale', `“${event.name}”, ${event.from} to ${event.to}`);
  else logAdmin('event.start', 'Started an event', `“${event.name}”, ${event.from} to ${event.to}`);
  return [200, { event }];
}

// Daily Quests (utils/quests.js), worked out from the pretend bank's accounts the same way: the clicker's presses,
// TV and Radio's day, the games' days, Trustle's paid puzzles and today's Daily Games posts.
function questsApi(req, body) {
  if (!loggedIn(req)) return [401, { error: 'Log in to do Daily Quests.' }];
  const account = bank.account(accountOf(req));
  const today = dayOf();
  const times = boostOf(req, 'quests');
  const look = () => {
    const trustle = Boolean(trustlePaid.get(accountOf(req))?.[puzzleNumber()]);
    const posts = dailyScores.filter((s) => s.name === mockUser(req) && s.postedOn === today).length;
    const doc = { clicker: account.clicker, mediaDaily: account.watch, gameDaily: account.games };
    const paid = paidToday(account.quests, today);
    return { paid, status: questStatus(today, factsOf(doc, today, { trustle, posts }), paid) };
  };
  const answer = (status, paid, extra = {}) => ({ day: today, quests: status, reward: QUEST_REWARD * times, bonus: ALL_BONUS * times, bonusPaid: paid.bonus, times, ...extra });
  const { paid, status } = look();
  if (req.method === 'GET') return [200, answer(status, paid)];
  if (!body || body.do !== 'claim') return [400, { error: 'That’s not something quests do.' }];
  const owed = toClaim(status, paid);
  if (!owed.added) return [200, answer(status, paid, { added: 0, clicks: account.clicks })];
  const added = owed.added * times;
  if (owed.bonus && !paid.bonus) lifetimeOf(account).quests = (lifetimeOf(account).quests || 0) + 1;
  account.quests = { day: today, done: [...paid.done, ...owed.ids], bonus: paid.bonus || owed.bonus };
  account.clicks += added;
  const done = status.map((q) => ({ ...q, paid: q.paid || owed.ids.includes(q.id) }));
  return [200, answer(done, account.quests, { added, clicks: account.clicks })];
}

// Golden Trusties (utils/golden.js) with the real rules. The cookie mockgolden=now makes one due whenever a page
// asks (forgetting the day's limit), to look at him without waiting.
function goldenApi(req, body) {
  const account = bank.account(accountOf(req));
  const today = dayOf();
  const now = Date.now();
  if (req.method === 'GET') {
    const token = () => randomBytes(16).toString('hex');
    let next = goldenDecide(account.golden, today, now, Math.random, token);
    if (next.state) account.golden = next.state;
    if (/(?:^|;\s*)mockgolden=now(?:;|$)/.test(req.headers.cookie || '') && !next.show) {
      account.golden = { ...account.golden, n: 0, shown: 0, next: now };
      next = goldenDecide(account.golden, today, now, Math.random, token);
      if (next.state) account.golden = next.state;
    }
    return [200, { show: next.show, wait: next.wait, left: next.left }];
  }
  const g = account.golden;
  const token = body && body.token;
  if (typeof token !== 'string' || !TOKEN.test(token)) return [400, { error: 'That’s not a Golden Trusty.' }];
  if (!g || g.day !== today || g.token !== token || !(g.until > now) || g.n >= GOLDEN.perDay) return [410, { error: 'Too slow! That Golden Trusty got away.' }];
  const added = goldenPrize(Math.random) * boostOf(req, 'golden');
  delete g.token;
  delete g.until;
  g.n += 1;
  account.clicks += added;
  lifetimeOf(account).golden = (lifetimeOf(account).golden || 0) + 1;
  return [200, { added, clicks: account.clicks, left: goldenLeft(g) }];
}

// The weekly boards (utils/weekly.js): sample boards, with last week paid out by the same rules, and prizes
// that admins can change (forgotten on restart). Taking a score down drops it from the sample board.
const WEEKLY_TOPS = { flappy: 40, draw: 88, trustis: 60000, snake: 90, run: 1800 };
let weeklySettings = { ...WEEKLY_DEFAULTS, prizes: [...WEEKLY_DEFAULTS.prizes] };
const weeklyDown = new Set();

function weeklyApi(req, url, body) {
  const me = loggedIn(req);
  const week = weekOf();
  if (req.method === 'POST') {
    if (!me) return [401, { error: 'Authentication required' }];
    if (body?.do === 'remove' && typeof body.id === 'string') {
      if (weeklyDown.has(body.id)) return [409, { error: 'That score was already taken down, or its week is over.' }];
      weeklyDown.add(body.id);
      return [200, { ok: true }];
    }
    const settings = body?.do === 'settings' ? cleanWeekly(body) : null;
    if (!settings) return [400, { error: 'Invalid request' }];
    weeklySettings = settings;
    return [200, { settings }];
  }
  if (url.searchParams.get('admin') && !me) return [401, { error: 'Authentication required' }];
  const boards = {};
  for (const game of WEEKLY_BOARDS) {
    const top = WEEKLY_TOPS[game];
    const entries = board('score', 'name', top)
      .map((e, i) => ({ ...e, id: `${game}${i}`.padEnd(24, '0'), at: new Date().toISOString() }))
      .filter((e) => !weeklyDown.has(e.id));
    const winners = winnersOf(board('score', 'name', top).slice(2), 8, weeklySettings)
      .map(({ name, score, place, prize }) => ({ name, score, place, prize }));
    boards[game] = {
      players: entries.length,
      entries: url.searchParams.get('admin') ? entries : entries.map(({ name, score }) => ({ name, score })),
      last: { week: weekBefore(week), players: 8, on: weeklySettings.on, minPlayers: weeklySettings.minPlayers, winners },
    };
  }
  return [200, { week, ends: weekEnds(week), settings: weeklySettings, boards }];
}

// HayPay (utils/transfer.js) with the real rules, between the pretend bank's accounts. Everyone here joined
// long enough ago to send; payments are forgotten on restart.
// The Players page (utils/players.js): the sample players plus enough made-up ones for a second page of everyone.
// The newest accounts joined a day apart, starting today.
const PLAYER_LIST = [...NAMES, ...Array.from({ length: 64 }, (_, i) => `colt_${String(i + 1).padStart(2, '0')}`)]
  .map((name, i) => ({ name, clicks: i < NAMES.length ? 50000 - i * 3571 : (i * 7919) % 30000, joined: new Date(Date.now() - i * 864e5).toISOString() }));
const byName = [...PLAYER_LIST].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
function playersApi(req, url) {
  if (req.method !== 'GET') return [405, { message: 'Method Not Allowed' }];
  const page = cleanPage(url.searchParams.get('page') ?? undefined);
  if (page === null) return [400, { error: 'Invalid page' }];
  const asked = url.searchParams.get('q');
  if (asked != null) {
    const q = cleanPlayerQuery(asked);
    return [200, { names: q ? byName.filter((p) => matches(p.name, q)).slice(0, PLAYERS.search).map(({ name, clicks }) => ({ name, clicks })) : [] }];
  }
  const everyone = byName.slice(page * PLAYERS.perPage, (page + 1) * PLAYERS.perPage).map(({ name, clicks }) => ({ name, clicks }));
  return [200, {
    newest: page ? [] : PLAYER_LIST.slice(0, PLAYERS.newest).map(({ name, joined }) => ({ name, joined })),
    everyone, total: byName.length, page, more: (page + 1) * PLAYERS.perPage < byName.length,
  }];
}

const payments = [];
const MOCK_JOINED = '2025-11-20T00:00:00Z';
function transferApi(req, url, body) {
  if (!loggedIn(req)) return [401, { error: 'Log in to send clicks.' }];
  const me = mockUser(req);
  const account = bank.account(accountOf(req));
  const day = dayOf();
  const q = url.searchParams.get('q');
  if (req.method === 'GET' && q != null) {
    const start = q.trim().toLowerCase();
    return [200, { names: start ? NAMES.filter((n) => n !== me && n.toLowerCase().startsWith(start)).slice(0, 8) : [] }];
  }
  const mine = () => ({ clicks: account.clicks, left: sendLeft(account.transfer, day) });
  if (req.method === 'GET') {
    const recent = payments.filter((t) => t.from === me || t.to === me).slice(-10).reverse()
      .map((t) => ({ sent: t.from === me, name: t.from === me ? t.to : t.from, amount: t.amount, note: t.note, at: t.at }));
    return [200, { ...mine(), joined: MOCK_JOINED, sendableAt: sendableAt(MOCK_JOINED), canSend: true, house: isHouse(me), recent }];
  }
  const order = cleanTransfer(body);
  if (!order) return [400, { error: 'That’s not a payment.' }];
  if (isHouse(me)) return [403, { error: 'Trusty’s account is the house: it can’t send clicks.' }];
  const to = NAMES.find((n) => n.toLowerCase() === order.to.toLowerCase());
  if (!to) return [404, { error: `There’s no one called “${order.to}”.` }];
  if (to === me) return [400, { error: 'You can’t send clicks to yourself.' }];
  if (account.clicks < order.amount) return [400, { error: `You only have ${account.clicks} clicks.`, ...mine() }];
  if (sendLeft(account.transfer, day) < order.amount) return [429, { error: 'That’s more than you can send today.', ...mine() }];
  const today = (t) => (t && t.day === day ? t : { day, sent: 0, received: 0 });
  const other = bank.account(`mock-${to}`);
  account.transfer = today(account.transfer);
  other.transfer = today(other.transfer);
  account.clicks -= order.amount;
  account.transfer.sent += order.amount;
  other.clicks += order.amount;
  other.transfer.received += order.amount;
  payments.push({ id: String(payments.length + 1).padStart(24, '0'), from: me, to, amount: order.amount, note: order.note, at: new Date().toISOString(), status: 'done' });
  leaveNote(to, { kind: 'payment', from: me, amount: order.amount, note: order.note });
  return [200, { sent: { to, amount: order.amount, note: order.note }, ...mine() }];
}

// The header's notifications (utils/notifications.js), kept by name in memory: everyone starts with a sample of
// each kind, and HayPay payments between the pretend accounts leave real ones.
const notes = new Map();
let noteCount = 0;
const noteId = () => (++noteCount).toString(16).padStart(24, '0');
function notesOf(name) {
  if (!notes.has(name)) {
    const ago = (min) => new Date(Date.now() - min * 60 * 1000).toISOString();
    const other = NAMES.find((n) => n !== name);
    notes.set(name, [
      { kind: 'weekly', game: 'snake', week: weekBefore(weekOf()), place: 2, prize: 1500, at: ago(60 * 26), read: true },
      { kind: 'passed', game: 'flappy', by: other, rank: 4, at: ago(90), read: false },
      { kind: 'payment', from: other, amount: 250, note: 'for the hay', at: ago(12), read: false },
    ].map((n) => ({ ...n, id: noteId() })));
  }
  return notes.get(name);
}
function leaveNote(name, fields) {
  notesOf(name).push({ ...fields, id: noteId(), at: new Date().toISOString(), read: false });
}
// The admins asking a player for their real name (utils/info-requests.js), kept in memory: stickfig hasn't
// answered theirs, hayhound has, and the cookie mockask=on gives whoever you are an open one to answer.
const infoRequests = [
  { name: 'hayhound', status: 'answered', answer: 'Hayden Hound', answeredAt: new Date(Date.now() - 3 * 36e5).toISOString() },
  { name: 'stickfig', status: 'open' },
].map((r, i) => ({ id: (0xa500 + i).toString(16).padStart(24, '0'), by: 'luke', message: DEFAULT_QUESTION, at: new Date(Date.now() - (i + 1) * 864e5).toISOString(), ...r }));
const openAsksOf = (name) => infoRequests.filter((r) => r.name === name && r.status === 'open').reverse().slice(0, INFO.open)
  .map((r) => ({ id: r.id, message: r.message, at: r.at }));
function asksFor(req) {
  const me = mockUser(req);
  if (/(?:^|;\s*)mockask=on(?:;|$)/.test(req.headers.cookie || '') && !infoRequests.some((r) => r.name === me)) {
    infoRequests.push({ id: (0xa500 + infoRequests.length).toString(16).padStart(24, '0'), name: me, by: 'luke', message: DEFAULT_QUESTION, status: 'open', at: new Date().toISOString() });
  }
  return openAsksOf(me);
}
function adminInfo(body, admin) {
  if (body.do === 'ask') {
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message || message.length > INFO.messageMax) return [400, { error: `Write a message of up to ${INFO.messageMax} characters.` }];
    const name = NAMES.find((n) => typeof body.to === 'string' && n.toLowerCase() === body.to.trim().toLowerCase());
    if (!name) return [404, { error: `Nobody is called ${body.to}.` }];
    if (infoRequests.some((r) => r.name === name && r.status === 'open')) return [409, { error: `${name} hasn’t answered the last one yet.` }];
    infoRequests.push({ id: (0xa500 + infoRequests.length).toString(16).padStart(24, '0'), name, by: admin, message, status: 'open', at: new Date().toISOString() });
    logAdmin('info.ask', 'Asked a player for their real name', `Asked ${name}: “${message}”`);
    return [200, { ok: true, to: name }];
  }
  if (body.do === 'close') {
    const r = infoRequests.find((x) => x.id === body.id && x.status !== 'closed');
    if (!r) return [409, { error: 'That one was already closed.' }];
    logAdmin('info.close', 'Closed a request for a player’s real name', `${r.name}’s (${r.status === 'open' ? 'not answered' : 'answered'})`);
    Object.assign(r, { status: 'closed', closedAt: new Date().toISOString(), closedBy: admin });
    return [200, { ok: true }];
  }
  return [400, { error: 'Invalid request' }];
}
function adminInfoList() {
  const order = { open: 0, answered: 1, closed: 2 };
  return { max: INFO.messageMax, requests: [...infoRequests].reverse().sort((a, b) => order[a.status] - order[b.status]).map((r) => ({ answer: null, answeredAt: null, closedAt: null, closedBy: null, ...r })) };
}

// The admins making a player change their username (utils/name-orders.js), kept in memory: neigh_sayer has an open
// one, gallop's ran out (they were old_gallop), and the cookie mockrename=on gives whoever you are an open one. Nothing
// is really renamed or emailed: picking a name just closes the order, and the admins' changes only mark it done.
const nameOrders = [
  { name: 'neigh_sayer', from: 'neigh_sayer', fallback: 'friendly_horse_17', status: 'open', due: dueFrom(3).toISOString() },
  { name: 'gallop', from: 'old_gallop', fallback: 'gallop', status: 'done', how: 'deadline', to: 'gallop', doneAt: new Date(Date.now() - 864e5).toISOString(), due: new Date(Date.now() - 864e5).toISOString() },
].map((o, i) => ({ id: (0xb500 + i).toString(16).padStart(24, '0'), by: 'luke', reason: DEFAULT_REASON, at: new Date(Date.now() - (i + 2) * 864e5).toISOString(), ...o }));
const orderId = () => (0xb500 + nameOrders.length).toString(16).padStart(24, '0');
function renamesFor(req) {
  const me = mockUser(req);
  if (/(?:^|;\s*)mockrename=on(?:;|$)/.test(req.headers.cookie || '') && !nameOrders.some((o) => o.name === me)) {
    nameOrders.push({ id: orderId(), name: me, from: me, fallback: `${me}_2`, by: 'luke', reason: DEFAULT_REASON, status: 'open', at: new Date().toISOString(), due: dueFrom(NAME_ORDER.defaultDays).toISOString() });
  }
  return nameOrders.filter((o) => o.name === me && o.status === 'open').slice(-1).map((o) => ({ id: o.id, reason: o.reason, due: o.due }));
}
function renameApi(req, body) {
  if (!loggedIn(req)) return [401, { error: 'Authentication required' }];
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  const problem = usernameProblem(username);
  if (problem) return [400, { error: problem }];
  const order = nameOrders.find((o) => o.name === mockUser(req) && o.status === 'open');
  if (!order) return [400, { error: 'The pretend API doesn’t rename accounts.' }];
  Object.assign(order, { status: 'done', how: 'player', to: username, doneAt: new Date().toISOString() });
  return [200, { username, nextRename: new Date(Date.now() + 90 * 864e5).toISOString() }];
}
function adminRenames(body, admin) {
  if (body.do === 'order') {
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!reason || reason.length > NAME_ORDER.reasonMax) return [400, { error: `Write a reason of up to ${NAME_ORDER.reasonMax} characters.` }];
    const days = cleanDays(body.days);
    if (days === null) return [400, { error: `Give them 0 to ${NAME_ORDER.maxDays} days.` }];
    const fallback = typeof body.name === 'string' ? body.name.trim() : '';
    const problem = usernameProblem(fallback);
    if (problem) return [400, { error: `The new name: ${problem}` }];
    const name = NAMES.find((n) => typeof body.to === 'string' && n.toLowerCase() === body.to.trim().toLowerCase());
    if (!name) return [404, { error: `Nobody is called ${body.to}.` }];
    if (NAMES.some((n) => n.toLowerCase() === fallback.toLowerCase())) return [409, { error: `${fallback} is taken. Pick another name for them.` }];
    if (nameOrders.some((o) => o.name === name && o.status === 'open')) return [409, { error: `${name} already has to change their username. Cancel that one first.` }];
    const now = new Date().toISOString();
    const order = { id: orderId(), name, from: name, fallback, by: admin, reason, at: now, due: dueFrom(days).toISOString(), status: 'open' };
    nameOrders.push(order);
    if (days === 0) {
      Object.assign(order, { status: 'done', how: 'now', to: fallback, doneAt: now });
      leaveNote(name, { kind: 'rename', from: name, to: fallback, reason });
      logAdmin('rename.now', 'Changed a player’s username', `${name} → ${fallback}: “${reason}”`);
      return [200, { ok: true, to: name, renamed: fallback }];
    }
    logAdmin('rename.order', 'Asked a player to change their username', `${name}, ${days} day${days === 1 ? '' : 's'} (or ${fallback}): “${reason}”`);
    return [200, { ok: true, to: name, due: order.due, emailed: true }];
  }
  const order = nameOrders.find((o) => o.id === body.id && o.status === 'open');
  if (!order) return [409, { error: 'That one isn’t open any more.' }];
  if (body.do === 'cancel') {
    Object.assign(order, { status: 'cancelled', cancelledAt: new Date().toISOString(), cancelledBy: admin });
    logAdmin('rename.cancel', 'Called off a username change', `${order.name}’s`);
    return [200, { ok: true }];
  }
  if (body.do === 'now') {
    Object.assign(order, { status: 'done', how: 'now', to: order.fallback, doneAt: new Date().toISOString() });
    leaveNote(order.name, { kind: 'rename', from: order.from, to: order.fallback, reason: order.reason });
    logAdmin('rename.now', 'Changed a player’s username', `${order.from} → ${order.fallback}: “${order.reason}”`);
    return [200, { ok: true, renamed: order.fallback }];
  }
  return [400, { error: 'Invalid request' }];
}
function adminRenameList() {
  const order = { open: 0, done: 1, cancelled: 2 };
  return { max: NAME_ORDER.reasonMax, orders: [...nameOrders].reverse().sort((a, b) => order[a.status] - order[b.status]).map((o) => ({ how: null, to: null, doneAt: null, cancelledAt: null, cancelledBy: null, error: null, ...o })) };
}

function notificationsApi(req, body) {
  if (!loggedIn(req)) return [401, { error: 'Authentication required' }];
  const list = notesOf(mockUser(req));
  const unread = () => list.filter((n) => !n.read).length;
  if (req.method === 'POST') {
    if (body && body.do === 'answer') {
      const answer = cleanAnswer(body.answer);
      if (!answer) return [400, { error: `Write your name (${INFO.answerMin} to ${INFO.answerMax} characters).` }];
      const r = infoRequests.find((x) => x.id === body.id && x.name === mockUser(req) && x.status === 'open');
      if (!r) return [409, { error: 'That question was already answered or closed.' }];
      Object.assign(r, { status: 'answered', answer, answeredAt: new Date().toISOString() });
      return [200, { ok: true, asks: openAsksOf(mockUser(req)) }];
    }
    if (!body || body.do !== 'read') return [400, { error: 'Invalid request' }];
    for (const n of list) if (typeof body.upTo !== 'string' || n.id <= body.upTo) n.read = true;
    return [200, { unread: unread() }];
  }
  return [200, { unread: unread(), notes: [...list].reverse().slice(0, NOTES.shown), messages: dms.unread(mockUser(req)), asks: asksFor(req), renames: renamesFor(req) }];
}

// Feature requests (utils/feature-requests.js) with the real rules, kept in memory: a couple of samples to start,
// and tagging one in the admin panel leaves its player a real notification (and pays them once it's built).
const featureRequests = [
  { name: 'hayhound', title: 'A Trusty bowling game', text: 'Trusty rolls a hay bale at ten pencils.', status: 'new' },
  { name: 'margins', title: 'Dark mode for the comics reader', text: '', status: 'review' },
].map((r, i) => {
  const at = new Date(Date.now() - (i + 1) * 864e5).toISOString();
  return { ...r, id: (0xf000 + i).toString(16).padStart(24, '0'), at, updatedAt: at, history: [] };
});
const shownRequest = ({ name, history, ...r }) => ({ ...r, payout: r.status === 'done' ? r.payout || 0 : undefined });
function requestsApi(req, body) {
  if (!loggedIn(req)) return [401, { error: 'Log in to request a feature.' }];
  const me = mockUser(req);
  if (req.method === 'GET') return [200, { requests: featureRequests.filter((r) => r.name === me).reverse().slice(0, REQUEST.shown).map(shownRequest) }];
  const request = cleanRequest(body);
  if (request.error) return [400, { error: request.error }];
  const at = new Date().toISOString();
  const r = { id: (0xf000 + featureRequests.length).toString(16).padStart(24, '0'), name: me, ...request, status: 'new', at, updatedAt: at, history: [] };
  featureRequests.push(r);
  return [201, { request: shownRequest(r) }];
}
function adminTagRequest(body) {
  const r = featureRequests.find((x) => x.id === body?.id);
  if (!r) return [404, { error: 'That request isn’t there any more.' }];
  if (!canTag(r.status, body.status)) return [409, { error: 'It can’t be tagged that now.' }];
  const payout = body.status === 'done' ? cleanPayout(body.payout) : 0;
  if (payout === null) return [400, { error: `Pick a payout of 0 to ${REQUEST.maxPayout} clicks.` }];
  r.status = body.status;
  r.updatedAt = new Date().toISOString();
  r.history.push({ status: body.status, by: 'carson', at: r.updatedAt });
  if (body.status === 'done') {
    r.payout = payout;
    bank.account(`mock-${r.name}`).clicks += payout;
  }
  leaveNote(r.name, { kind: 'request', title: r.title, status: r.status, ...(r.status === 'done' ? { payout } : {}) });
  logAdmin('request.tag', 'Tagged a feature request', `${r.name}’s “${r.title}”: ${STATUSES[r.status]}`);
  return [200, { ok: true, status: r.status }];
}

// Flappy's, Trustis's and Snake's clicks for a finished game, paid like utils/game-rewards.js pays them (up to
// each game's daily cap) into the pretend bank. Saving a score is pretend: every game is a "new best".
function gameReward(req, game, body) {
  const score = body && body.score;
  if (!Number.isSafeInteger(score) || score < 0) return [400, { error: 'Invalid score' }];
  const account = bank.account(accountOf(req));
  const day = dayOf();
  account.games ||= {};
  const counted = account.games[game]?.day === day ? account.games[game].clicks : 0;
  const added = payable(game, score, counted);
  account.games[game] = { day, clicks: counted + added };
  const paid = added * boostOf(req, 'games');
  account.clicks += paid;
  return [201, { message: 'Score saved!', reward: { added: paid, clicks: account.clicks, today: counted + added, cap: GAME_REWARDS[game].daily } }];
}

const adminEmails = []; // the admin panel's Email tab

// The admin panel's audit log (utils/admin-log.js), forgotten on restart: what admins did here.
const adminLog = [];
function logAdmin(action, label, detail = '') {
  adminLog.push({ by: 'carson', action, label, detail, at: new Date().toISOString() });
}

// Bios (utils/profile.js), forgotten on restart: everyone starts with the same one, and the admins can delete them
// (utils/bios.js). One sample has a word from the bad-word list, so the Bios panel has something to check.
const SAMPLE_BIO = 'Professional Trusty enjoyer.';
const mockBios = new Map(NAMES.map((name, i) => [name, name === 'neigh_sayer' ? 'Trusty is a stupid horse and I hate him.' : SAMPLE_BIO]));
const bioOf = (name) => (mockBios.has(name) ? mockBios.get(name) : SAMPLE_BIO);

// Profile pictures (utils/avatars.js), in memory (tools/mock-avatars.mjs).
const avatars = mockAvatars({ logAdmin });

// Direct messages (utils/dms.js), in memory (tools/mock-dms.mjs), between the sample players (and anyone the
// mockuser cookie makes up), minus deleted accounts.
const dms = mockDms({
  logAdmin,
  known(name) {
    const lower = String(name).trim().toLowerCase();
    if (!lower || lower.length > 32 || !/^[\w-]+$/.test(lower)) return null;
    const found = PLAYER_LIST.find((p) => p.name.toLowerCase() === lower);
    const real = found ? found.name : lower;
    return deletedNames().has(real) ? null : real;
  },
});

// The admin panel's Account deletions (utils/account-deletion.js), forgotten on restart. It starts with a request
// from luke waiting for your OK and an account deleted a few days ago; mockuser=luke plays the other admin.
// Deleting only takes the name off the Usernames list here.
const MOCK_ADMINS = ['carson', 'luke'];
const accountDeletions = [
  { id: 'd'.repeat(24), name: 'neigh_sayer', email: 'neigh_sayer@example.com', reason: 'Asked us to delete it', requestedBy: 'luke', at: new Date(Date.now() - 3600e3).toISOString(), approvals: ['luke'], status: 'pending' },
  { id: 'e'.repeat(24), name: 'old_nag', email: 'old_nag@example.com', reason: 'Spam account', requestedBy: 'carson', at: new Date(Date.now() - 4 * 864e5).toISOString(), approvals: ['carson', 'luke'], status: 'deleted', deletedAt: new Date(Date.now() - 4 * 864e5 + 3600e3).toISOString() },
];
const deletedNames = () => new Set(accountDeletions.filter((d) => d.status === 'deleted').map((d) => d.name));

function adminDeletions(me) {
  const shown = (d) => (d.status === 'pending'
    ? { ...d, waitingFor: waitingFor(d.approvals, MOCK_ADMINS), canApprove: waitingFor(d.approvals, MOCK_ADMINS).includes(me) }
    : { ...d, restoreUntil: restoreUntil(d.deletedAt).toISOString(), daysLeft: daysLeft(restoreUntil(d.deletedAt)) });
  return {
    restoreDays: DELETION.restoreDays,
    pending: accountDeletions.filter((d) => d.status === 'pending').reverse().map(shown),
    deleted: accountDeletions.filter((d) => d.status === 'deleted' && daysLeft(restoreUntil(d.deletedAt)) > 0).reverse().map(shown),
  };
}

function adminAccount(body, me) {
  if (body.do === 'request') {
    const name = typeof body.username === 'string' ? body.username.trim() : '';
    const real = NAMES.find((n) => n.toLowerCase() === name.toLowerCase());
    if (!real || deletedNames().has(real)) return [404, { error: `Nobody is called ${name}.` }];
    if (MOCK_ADMINS.includes(real)) return [403, { error: 'Admin accounts can’t be deleted from here.' }];
    if (isHouse(real)) return [403, { error: 'Trusty’s account is the house: it can’t be deleted.' }];
    if (accountDeletions.some((d) => d.name === real && (d.status === 'pending' || d.status === 'deleted'))) {
      return [409, { error: `${real}’s account already has a deletion request, or was just deleted.` }];
    }
    const reason = cleanReason(body.reason);
    accountDeletions.push({ id: randomBytes(12).toString('hex'), name: real, email: `${real}@example.com`, reason, requestedBy: me, at: new Date().toISOString(), approvals: [me], status: 'pending' });
    logAdmin('account.request', 'Asked to delete an account', `${real}${reason ? `: ${reason}` : ''}`);
    return [201, { ok: true, deleted: false }];
  }
  const d = accountDeletions.find((x) => x.id === body.id);
  if (!d) return [404, { error: 'No such request' }];
  if (body.do === 'approve') {
    if (d.status !== 'pending') return [409, { error: 'That request was already decided.' }];
    if (d.approvals.includes(me)) return [409, { error: 'You already said yes. The other admin has to OK it too.' }];
    d.approvals.push(me);
    logAdmin('account.approve', 'Said yes to deleting an account', d.name);
    if (waitingFor(d.approvals, MOCK_ADMINS).length) return [200, { ok: true, deleted: false }];
    Object.assign(d, { status: 'deleted', deletedAt: new Date().toISOString() });
    logAdmin('account.delete', 'Deleted an account', d.name);
    return [200, { ok: true, deleted: true }];
  }
  if (body.do === 'cancel') {
    if (d.status !== 'pending') return [409, { error: 'That request was already decided.' }];
    d.status = 'cancelled';
    logAdmin('account.cancel', 'Turned down deleting an account', d.name);
    return [200, { ok: true }];
  }
  if (body.do === 'restore') {
    if (d.status !== 'deleted' || !daysLeft(restoreUntil(d.deletedAt))) return [409, { error: 'That account can’t be restored any more.' }];
    d.status = 'restored';
    logAdmin('account.restore', 'Restored a deleted account', d.name);
    return [200, { ok: true }];
  }
  return [400, { error: 'Invalid request' }];
}

// The admin panel's Site and Economy overviews (utils/admin-site.js), made up from the pretend accounts.
function adminStats() {
  const days = Array.from({ length: 30 }, (_, i) => ({ day: dayOf(Date.now() - i * 864e5), n: (i * 7 + 3) % 5 }));
  const sum = (n) => days.slice(0, n).reduce((all, d) => all + d.n, 0);
  return {
    today: dayOf(),
    accounts: { total: NAMES.length + 40, players: NAMES.length, today: sum(1), week: sum(7), month: sum(30) },
    days,
    active: { clickers: 7, bonus: 6, watchers: 3, gamers: 4, golden: 2, quests: 3, bettors: 5, shoppers: 1, senders: 1, posts: dailyScores.length },
    weeks: Array.from({ length: 12 }, (_, i) => i).reduce((list, i) => [...list, { week: i ? weekBefore(list[i - 1].week) : weekOf(), n: (i * 11 + 9) % 17 }], []),
    week: {
      from: dayOf(Date.now() - 6 * 864e5),
      active: { clickers: 19, bonus: 15, watchers: 8, gamers: 11, golden: 5, quests: 9, bettors: 12, shoppers: 3, senders: 4, posts: dailyScores.length + 14 },
      atLeast: ['golden', 'shoppers'],
    },
  };
}
// The admin panel's Web analytics (utils/analytics.js), made up: the same sample every time for a range, smaller
// with each filter on. Page views from site.js are answered and forgotten.
const SAMPLE_TOP = {
  path: ['/', '/pages/games/trustle.html', '/pages/casino.html', '/pages/games/slots.html', '/pages/leaderboard.html', '/pages/daily.html', '/pages/tv.html', '/pages/profile.html'],
  ref: [null, 'google.com', 'discord.com', 'reddit.com', 'bing.com', 't.co'],
  country: ['US', 'CA', 'GB', null, 'DE', 'AU'],
  device: ['Mobile', 'Desktop', 'Tablet'],
  browser: ['Chrome', 'Safari', 'Edge', 'Firefox', 'Samsung Internet'],
  os: ['iOS', 'Windows', 'Android', 'macOS', 'ChromeOS'],
};
function adminAnalytics(url) {
  const { range, filters } = cleanQuery(Object.fromEntries(url.searchParams));
  const scale = 0.4 ** Object.keys(filters).length;
  const series = bucketsFor(range).map((t, i) => {
    const visitors = Math.round(((i * 37) % 23 + 8 + (RANGES[range].bucket === 'hour' ? 0 : 30)) * scale);
    return { t, visitors, views: Math.round(visitors * (2 + (i % 3) * 0.4)) };
  });
  const visitors = series.reduce((all, s) => all + s.visitors, 0);
  const views = series.reduce((all, s) => all + s.views, 0);
  const top = Object.fromEntries(DIMENSION_KEYS.map((key) => [key, SAMPLE_TOP[key].map((k, i) => {
    const n = Math.max(1, Math.round(visitors / (i + 1.6)));
    return { key: k, visitors: n, views: n * 2 + i };
  }).filter((row) => !filters[key] || String(row.key ?? '(none)') === filters[key])]));
  return {
    range, bucket: RANGES[range].bucket, filters,
    totals: { visitors, views, bounce: bounceRate(Math.round(visitors * 0.42), visitors) },
    previous: { visitors: Math.round(visitors * 0.86), views: Math.round(views * 1.05), bounce: 45 },
    series, top,
    members: { in: Math.round(visitors * 0.3), out: visitors - Math.round(visitors * 0.3) },
    since: new Date(Date.now() - 20 * 864e5).toISOString(),
    keepDays: KEEP_DAYS,
  };
}
function adminHealth() {
  const check = (key, label, ok, detail, ms) => ({ key, label, ok, detail, ms });
  return {
    at: new Date().toISOString(),
    checks: [
      check('db', 'Game database', true, 'Pretend (tools/dev-server.mjs)', 1),
      check('users', 'Accounts database', true, 'Pretend (tools/dev-server.mjs)', 1),
      check('settings', 'Settings', false, 'Missing: GEMINI_API_KEY (TrustyGPT), RESEND_API_KEY (emails) (this is the dev server)', 0),
      check('rooms', 'Room server (Cloudflare)', true, 'The dev server runs the rooms itself (tools/local-rooms.mjs)', 2),
      check('event', 'Events and boosts', true, savedEvent ? `Read fine; “${savedEvent.name}”` : 'Read fine; nothing on or coming up', 0),
      check('gemini', 'TrustyGPT use', true, '0 messages from 0 visitors in the last 10 minutes', 1),
    ],
  };
}
function adminShop() {
  const priced = ITEMS.filter((item) => item.price > 0);
  const earned = ITEMS.filter((item) => item.price === 0 && item.needs);
  const row = (item, i) => ({ id: item.id, name: item.name, kind: item.kind, price: item.price, n: Math.max(1, 9 - i) });
  const last = weekBefore(weekOf());
  return {
    spent: { total: 184500, buyers: 7, today: 2500 },
    bought: priced.slice(0, 12).map(row),
    earned: earned.slice(0, 6).map(row),
    payouts: ['flappy', 'draw', 'trustis', 'snake', 'run'].map((game, i) => ({
      game, week: last, players: 8 - i, done: true,
      winners: i === 3 ? [] : NAMES.slice(i, i + 3).map((name, j) => ({ name, place: j + 1, prize: weeklySettings.prizes[j] })),
    })),
  };
}
function adminAnnounce(body) {
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > ANNOUNCE_MAX) return [400, { error: `Write a message of up to ${ANNOUNCE_MAX} characters.` }];
  if (typeof body.to !== 'string' || !body.to.trim()) return [400, { error: 'Say who it’s for.' }];
  if (body.to === 'everyone') {
    for (const name of NAMES) leaveNote(name, { kind: 'announce', text });
    logAdmin('announce.everyone', 'Sent a notification to everyone', `To ${NAMES.length} accounts: “${text}”`);
    return [200, { ok: true, sent: NAMES.length }];
  }
  const name = NAMES.find((n) => n.toLowerCase() === body.to.trim().toLowerCase());
  if (!name) return [404, { error: `Nobody is called ${body.to.trim()}.` }];
  leaveNote(name, { kind: 'announce', text });
  logAdmin('announce.player', 'Sent a notification to a player', `To ${name}: “${text}”`);
  return [200, { ok: true, sent: 1, to: name }];
}

// The cookie mocktheme=<theme id> puts that Item Shop theme on (as if bought and equipped), to look at a page in it.
function themeCookie(req) {
  const m = /(?:^|;\s*)mocktheme=([a-z-]+)(?:;|$)/.exec(req.headers.cookie || '');
  return m && itemById(m[1]) && itemById(m[1]).kind === 'theme' ? m[1] : null;
}

async function api(req, url, body) {
  const p = url.pathname;
  const action = url.searchParams.get('action');
  const me = loggedIn(req);
  if (p === '/api/auth/login') return me ? [200, { isLoggedIn: true, username: 'carson', isAdmin: true }] : [401, { isLoggedIn: false }];
  if (p === '/api/auth/logout') return [200, { message: 'Logged out' }];
  if (p.startsWith('/api/auth/')) return [400, { message: 'The pretend API doesn’t do accounts.' }];
  if (p === '/api/clicks') {
    if (!me) return [401, { error: 'Authentication required' }];
    const account = bank.account(accountOf(req));
    if (action === 'golden') return goldenApi(req, body);
    if (req.method !== 'POST') {
      // As api/clicks.js does: a look on Christmas Eve or Day 2026 unlocks the Christmas items.
      if (isChristmas(dayOf())) lifetimeOf(account)[CHRISTMAS.goal] = 1;
      const shop = shopOf(account);
      return [200, { clicks: account.clicks, clicker: { day: dayOf(), n: pressesToday(account.clicker, dayOf()) }, daily: dailyStatus(account.daily, dayOf()), shop: { theme: themeCookie(req) || equippedOf(shop).theme, style: nameStyleOf(shop), founder: MOCK_FOUNDERS.has(mockUser(req)), avatar: avatars.avatarOf(mockUser(req)) } }];
    }
    if (action === 'tv' || action === 'radio') {
      // Trusty TV's and Trusty Radio's rewards, sharing one daily cap, as api/clicks.js pays them.
      const { clicks, daily: cap } = WATCH_REWARD;
      const day = dayOf();
      const counted = account.watch?.day === day ? account.watch.clicks : 0;
      if (counted + clicks > cap) return [429, { error: 'That’s today’s clicks.', capped: true, day, today: counted, cap }];
      account.watch = { day, clicks: counted + clicks };
      const paid = clicks * boostOf(req, 'watch');
      account.clicks += paid;
      if (action === 'tv' && typeof body?.channel === 'string') {
        account.tvSeconds ||= {};
        account.tvSeconds[body.channel] = (account.tvSeconds[body.channel] || 0) + WATCH_REWARD.every;
      }
      return [200, { clicks: account.clicks, added: paid, today: counted + clicks, cap }];
    }
    // Presses, and the daily bonus with the day's first one, as api/clicks.js pays them: a click while Trusty's
    // fresh, one in CLICKER.every once he's tired, none once he's done for the day.
    const day = dayOf();
    // The cookie mockclicker=tired or =done starts the day's count where Trusty gets tired or is done, to look at them.
    const preset = /(?:^|;\s*)mockclicker=(tired|done)(?:;|$)/.exec(req.headers.cookie || '');
    if (preset && !pressesToday(account.clicker, day)) account.clicker = { day, n: preset[1] === 'done' ? CLICKER_LAST : CLICKER.full };
    // A batch of presses ({ count }, PRESSES in scripts/rewards/milestones.js).
    const count = cleanPresses(body);
    if (count === null) return [400, { error: 'That’s not a number of clicks.' }];
    const before = pressesToday(account.clicker, day);
    const n = before + count;
    account.clicker = { day, n };
    const added = pressesPaid(n) - pressesPaid(before);
    account.clicks += added;
    const press = { added, clicker: account.clicker };
    const claim = dailyClaim(account.daily, day);
    if (!claim) return [200, { clicks: account.clicks, ...press }];
    account.daily = { day, streak: claim.streak };
    lifetimeOf(account).streak = Math.max(lifetimeOf(account).streak || 0, claim.streak);
    account.clicks += claim.added;
    return [200, { clicks: account.clicks, daily: claim, ...press }];
  }
  if (p === '/api/leaderboard') {
    if (action === 'shop') return shopApi(req, url, body);
    if (action === 'event') return eventApi(req, body);
    if (action === 'quests') return questsApi(req, body);
    if (action === 'weekly') return weeklyApi(req, url, body);
    if (action === 'transfer') return transferApi(req, url, body);
    if (action === 'players') return playersApi(req, url);
    if (action === 'house') {
      // Trusty's balance on the Casino page (utils/house-api.js): the pretend bank's house side.
      const { total, games } = bank.house();
      return [200, { total, games, own: 0, balance: total }];
    }
    if (action === 'notifications') return notificationsApi(req, body);
    if (action === 'rename') return renameApi(req, body);
    if (action === 'requests') return requestsApi(req, body);
    if (action === 'dms') return dms.api(req, url, body, me ? mockUser(req) : null);
    if (action === 'update') return [200, { date: today(), headline: 'Pretend update!', text: 'This is tools/dev-server.mjs talking, not the real API.' }];
    if (action === 'fever') {
      const rooms = process.env.FEVER_ROOMS_URL || `ws://${req.headers.host}${LOCAL_ROOMS_PATH}`;
      if (req.method === 'GET') return [200, { rooms }];
      if (!me) return [401, { error: 'Authentication required' }];
      return [200, { rooms, ticket: await signTicket({ id: accountOf(req), name: mockUser(req) }, FEVER_SECRET) }];
    }
    if (action === 'bank') {
      if (req.method === 'GET') return me ? [200, bank.status(accountOf(req))] : [401, { error: 'Authentication required' }];
      // Bets from the real room server (realtime/, under `npm run dev`), signed like the real ones.
      const op = await signedOp(body, FEVER_SECRET);
      if (!op) return [403, { error: 'Not a request from the room server' }];
      if (op.op === 'stake') return [200, await bank.stake(op)];
      if (op.op === 'settle') return [200, await bank.settle(op.bets)];
      return [200, await bank.pot(op)];
    }
    if (action === 'blackjack') {
      if (!me) return [401, { error: 'Authentication required' }];
      const move = req.method === 'POST' ? cleanMove(body) : null;
      if (req.method === 'POST' && !move) return [400, { error: 'That’s not a move.' }];
      const game = await soloPlay(blackjackFor(req, move), accountOf(req), move);
      if (!move) {
        const mine = bank.status(accountOf(req));
        Object.assign(game, { bank: { clicks: mine.clicks, net: mine.net }, limits: mine.limits, refunded: 0 });
      }
      return [200, game];
    }
    if (action === 'craps') {
      if (!me) return [401, { error: 'Authentication required' }];
      const move = req.method === 'POST' ? crapsMove(body) : null;
      if (req.method === 'POST' && !move) return [400, { error: 'That’s not a bet.' }];
      const game = await crapsPlay(craps, accountOf(req), move);
      if (!move) {
        const mine = bank.status(accountOf(req));
        Object.assign(game, { bank: { clicks: mine.clicks, net: mine.net }, limits: mine.limits, refunded: 0 });
      }
      return [200, game];
    }
    if (action === 'slots') {
      if (!me) return [401, { error: 'Authentication required' }];
      const move = req.method === 'POST' ? slotsMove(body) : null;
      if (req.method === 'POST' && !move) return [400, { error: 'That’s not a spin.' }];
      const game = await slotsPlay(slotsFor(req), accountOf(req), move);
      if (!move) {
        const mine = bank.status(accountOf(req));
        Object.assign(game, { bank: { clicks: mine.clicks, net: mine.net }, limits: mine.limits, refunded: 0 });
      }
      return [200, game];
    }
    if (action === 'poker') {
      if (!me) return [401, { error: 'Authentication required' }];
      const move = req.method === 'POST' ? pokerMove(body) : null;
      if (req.method === 'POST' && !move) return [400, { error: 'That’s not a move.' }];
      const game = await pokerPlay(poker, accountOf(req), move);
      if (!move) {
        const mine = bank.status(accountOf(req));
        Object.assign(game, { bank: { clicks: mine.clicks, net: mine.net }, limits: mine.limits, refunded: 0 });
      }
      return [200, game];
    }
    if (action === 'view') return [200, {}]; // a page view for the web analytics, forgotten here
    if (action === 'avatar') return avatars.api(req, url, body, me ? mockUser(req) : null);
    if (action === 'roulette') {
      if (!me) return [401, { error: 'Authentication required' }];
      const move = req.method === 'POST' ? rouletteMove(body) : null;
      if (req.method === 'POST' && !move) return [400, { error: 'That’s not a bet.' }];
      const game = await roulettePlay(rouletteFor(req), accountOf(req), move);
      if (!move) {
        const mine = bank.status(accountOf(req));
        Object.assign(game, { bank: { clicks: mine.clicks, net: mine.net }, limits: mine.limits, refunded: 0 });
      }
      return [200, game];
    }
    if (action === 'plinko') {
      if (!me) return [401, { error: 'Authentication required' }];
      const move = req.method === 'POST' ? plinkoMove(body) : null;
      if (req.method === 'POST' && !move) return [400, { error: 'That’s not a drop.' }];
      const game = await plinkoPlay(plinkoFor(req), accountOf(req), move);
      if (!move) {
        const mine = bank.status(accountOf(req));
        Object.assign(game, { bank: { clicks: mine.clicks, net: mine.net }, limits: mine.limits, refunded: 0 });
      }
      return [200, game];
    }
    if (action === 'daily') {
      if (req.method === 'GET') return [200, dailyBoards()];
      if (!me) return [401, { error: 'Log in to post your results.' }];
      if (body && body.do === 'report') return [201, { message: 'Reported' }];
      const [status, answer] = dailyPost(mockUser(req), body && body.text);
      if (status !== 201) return [status, answer];
      // Posting pays its clicks into the pretend bank, as utils/daily.js does.
      const account = bank.account(accountOf(req));
      const added = POST_REWARD * boostOf(req, 'dailyGames');
      account.clicks += added;
      return [status, { ...answer, reward: { added, clicks: account.clicks } }];
    }
    if ((action === 'trustis' || action === 'snake' || action === 'run') && req.method === 'POST') {
      return me ? gameReward(req, action, body) : [401, { error: 'Authentication required' }];
    }
    if (action === 'trustis') return [200, url.searchParams.get('personal') ? { highScore: 5000 } : board('score', 'name', 90000)];
    if (action === 'snake') return [200, url.searchParams.get('personal') ? { highScore: 12 } : board('score', 'name', 140)];
    if (action === 'run') return [200, url.searchParams.get('personal') ? { highScore: 640 } : board('score', 'name', 2400)];
    if (action === 'profile' && req.method === 'POST') {
      if (!me) return [401, { error: 'Authentication required' }];
      if (typeof body?.bio !== 'string' || body.bio.trim().length > 300) return [400, { error: 'Keep your bio to 300 characters.' }];
      mockBios.set(mockUser(req), body.bio.trim());
      return [200, { bio: body.bio.trim() }];
    }
    if (action === 'profile' && req.method === 'GET') {
      const u = url.searchParams.get('u') || 'carson';
      return [200, {
        username: u, memberSince: '2025-11-20T00:00:00Z', isMe: me && u === 'carson', rename: me && u === 'carson' ? { next: null } : null,
        avatar: avatars.avatarOf(u), picture: me && u === 'carson' ? avatars.status(u) : null,
        bio: bioOf(u), clicks: isHouse(u) ? null : { total: 12345, rank: 3, streak: 4 }, flappy: { score: 42, rank: 2 }, draw: null,
        trustis: { score: 90000, rank: 1, lines: 120, level: 13 }, snake: { score: 40, rank: 4 }, run: { score: 1250, rank: 5 },
        trustle: { played: 20, won: 18, streak: 4, best: 9, dist: [0, 2, 5, 6, 4, 1] }, tv: { trusty: 3600, snn: 600 },
        daily: { wordle: { played: 30, streak: 6, won: 29, average: 3.9, best: 2 }, connections: { played: 12, streak: 2, won: 10, perfect: 4 }, krillion: { played: 5, streak: 0, average: 310, best: 455 }, rngdle: { played: 8, streak: 3, average: 3410, best: 6020 }, minutecryptic: { played: 14, streak: 4, average: 1.3, clean: 6, par: -0.6 } },
        bets: Object.fromEntries(Object.entries(bank.status(`mock-${u}`).month).filter(([, n]) => n)),
        house: isHouse(u) ? bank.house() : null,
        // What they've claimed of the Item Shop's earned items, or a couple of samples for the trophy shelf.
        earned: isHouse(u) ? [] : earnedOf(bank.account(`mock-${u}`).shop?.owned).length ? earnedOf(bank.account(`mock-${u}`).shop.owned) : ['old-timer', 'podium'],
      }];
    }
    if (action === 'admin') {
      if (!me) return [401, { error: 'Authentication required' }];
      const view = url.searchParams.get('view');
      if (view === 'daily') return [200, { results: dailyScores.filter((s) => s.flags.length).map((s) => ({ ...s, at: new Date().toISOString() })) }];
      if (view === 'transfers') {
        return [200, { payments: payments.filter((t) => t.amount >= TRANSFER.review).reverse().map(({ id, from, to, amount, note, at, status }) => ({ id, from, to, amount, note, at, status })) }];
      }
      if (view === 'users') {
        const users = NAMES.map((name, i) => ({ id: `64f0c0ffee${String(i).padStart(14, '0')}`, name, email: `${name}@example.com`, joined: new Date(Date.now() - i * 864e5).toISOString(), flags: [] }))
          .filter((u) => !deletedNames().has(u.name));
        return [200, { total: users.length, users }];
      }
      if (view === 'bios') {
        const bios = [...mockBios].filter(([name, bio]) => bio && !deletedNames().has(name)).map(([name, bio], i) => ({
          userId: `64f0c0ffee${String(NAMES.indexOf(name)).padStart(14, '0')}`, name, bio, at: new Date(Date.now() - i * 864e5).toISOString(),
          flags: bio.includes('stupid') ? ['stupid'] : [],
        }));
        return [200, { total: bios.length, bios }];
      }
      if (req.method === 'POST' && body?.kind === 'bio') {
        const name = typeof body.username === 'string' ? NAMES.find((n) => n.toLowerCase() === body.username.trim().toLowerCase())
          : NAMES[Number(String(body.userId || '').slice(10))];
        if (!name) return [404, { error: 'No one by that name' }];
        if (body.do !== 'remove' || typeof body.bio !== 'string' || bioOf(name) !== body.bio) return [409, { error: 'That bio was changed or taken down since the page loaded.' }];
        mockBios.set(name, '');
        logAdmin('bio.remove', 'Removed a bio', `${name}’s bio: “${body.bio}”`);
        return [200, { ok: true }];
      }
      if (view === 'deletions') return [200, adminDeletions(mockUser(req))];
      if (view === 'avatars') return [200, avatars.list()];
      if (view === 'avatar') return avatars.adminPicture(url);
      if (req.method === 'POST' && body?.kind === 'avatar') return avatars.moderate(body, mockUser(req));
      if (view === 'dms') return [200, dms.list()];
      if (req.method === 'POST' && body?.kind === 'dm') return dms.moderate(body, mockUser(req));
      if (req.method === 'POST' && body?.kind === 'account') return adminAccount(body, mockUser(req));
      // The Email tab (utils/admin-email.js): nothing is really sent, it's just written down here.
      if (view === 'email') return [200, { recipients: NAMES.length, unsubscribed: 1, recent: adminEmails.slice(-10).reverse() }];
      if (view === 'info') return [200, adminInfoList()];
      if (req.method === 'POST' && body?.kind === 'info') return adminInfo(body, mockUser(req));
      if (view === 'renames') return [200, adminRenameList()];
      if (req.method === 'POST' && body?.kind === 'rename') return adminRenames(body, mockUser(req));
      if (view === 'announce') return [200, { max: ANNOUNCE_MAX, recent: adminLog.filter((e) => e.action.startsWith('announce.')).reverse().slice(0, 15) }];
      if (view === 'log') return [200, { log: [...adminLog].reverse() }];
      if (view === 'requests') return [200, { requests: [...featureRequests].reverse().map((r) => ({ ...shownRequest(r), name: r.name, history: r.history })) }];
      if (req.method === 'POST' && body?.kind === 'request') return adminTagRequest(body);
      if (view === 'stats') return [200, adminStats()];
      if (view === 'health') return [200, adminHealth()];
      if (view === 'shop') return [200, adminShop()];
      if (view === 'analytics') return [200, adminAnalytics(url)];
      if (req.method === 'POST' && body?.kind === 'announce') return adminAnnounce(body);
      if (req.method === 'POST' && body?.kind === 'email') {
        if (typeof body.subject !== 'string' || !body.subject.trim() || typeof body.message !== 'string' || !body.message.trim()) {
          return [400, { error: 'Write a subject (up to 120 characters) and a message (up to 5000).' }];
        }
        if (body.do === 'test') return [200, { ok: true, to: 'you@example.com' }];
        adminEmails.push({ subject: body.subject.trim(), by: 'carson', at: new Date().toISOString(), recipients: NAMES.length, sent: NAMES.length, failed: 0, status: 'sent' });
        logAdmin('email.send', 'Emailed everyone', `“${body.subject.trim()}”: ${NAMES.length} of ${NAMES.length} sent`);
        return [200, { ok: true, recipients: NAMES.length, sent: NAMES.length, failed: 0, stopped: null }];
      }
      return [200, { drawings: [] }];
    }
    if (req.method !== 'GET') return [200, {}];
    return [200, board('clicks', 'username', 50000)];
  }
  if (p === '/api/flappy-api' && req.method === 'POST') return me ? gameReward(req, 'flappy', body) : [401, { error: 'Auth required' }];
  if (p === '/api/flappy-api') return [200, action === 'personal' ? { highScore: 12 } : board('score', 'name', 60)];
  if (p === '/api/draw-api') {
    if (action === 'get_personal') return [200, { highScore: 70 }];
    if (action === 'get_leaderboard') return [200, board('score', 'name', 92).map((e, i) => ({ ...e, drawing: null, id: `${i}`.padStart(24, '0'), at: new Date().toISOString() }))];
    return [200, { message: 'Score saved!', score: 50 }];
  }
  if (p === '/api/trustle-api') {
    if (req.method === 'GET') return [200, { players: 40, dist: [1, 4, 10, 12, 8, 3], lost: 2 }];
    return [200, me ? trustleSync(accountOf(req), body) : { games: {} }];
  }
  if (p === '/api/gemini') return [200, { reply: 'whaddup. (This is the pretend API: run `vercel dev` to talk to the real Trusty.)' }];
  return [404, { error: 'Not found' }];
}

export function startServer(port = 8787) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    res.setHeader('Date', new Date().toUTCString());
    if (url.pathname.startsWith('/api/')) {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', async () => {
        let parsed = null;
        try { parsed = raw ? JSON.parse(raw) : null; } catch { /* not JSON */ }
        const [status, body, headers] = await api(req, url, parsed);
        // A picture (profile pictures, tools/mock-avatars.mjs) goes out as it is, with its own headers.
        if (Buffer.isBuffer(body)) {
          res.writeHead(status, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
          res.end(body);
          return;
        }
        res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(body));
      });
      return;
    }
    if (url.pathname.startsWith('/_vercel/')) { // Vercel Analytics only exists on Vercel
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      res.end('');
      return;
    }
    let file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!file.startsWith(ROOT + path.sep) && file !== ROOT) { res.writeHead(403); res.end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    let status = 200;
    const rel = path.relative(ROOT, file);
    if (!fs.existsSync(file) || /(^|\/)(node_modules|\.git|\.github|api|utils|tests|tools|realtime)(\/|$)/.test(rel)
      || /^(package(-lock)?\.json|vercel\.json|\.vercelignore|\.gitignore|README\.md|CLAUDE\.md)$/.test(rel)) { // as vercel.json's redirects
      status = 404;
      file = path.join(ROOT, '404.html');
    }
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    let data = fs.readFileSync(file);
    // The same security headers vercel.json sends, so the smoke test catches a page they'd break.
    const headers = { 'Content-Type': type, 'Cache-Control': 'no-cache', ...SECURITY_HEADERS };
    // Fonts can be loaded from anywhere, as vercel.json lets them: the emails (utils/email.js) use them.
    if (/^fonts\//.test(rel)) headers['Access-Control-Allow-Origin'] = '*';
    if (/text|javascript|json|xml|svg/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && req.method !== 'HEAD') {
      data = zlib.gzipSync(data);
      headers['Content-Encoding'] = 'gzip';
    }
    res.writeHead(status, headers);
    res.end(req.method === 'HEAD' ? undefined : data);
  });
  attachRooms(server, FEVER_SECRET, bank, lobby);
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2]) || 8787;
  await startServer(port);
  console.log(`Trusty da Horse (pretend API) on http://localhost:${port}`);
}

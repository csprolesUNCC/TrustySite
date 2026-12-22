// The Item Shop's catalog and rules (scripts/rewards/shop.js), from CLAUDE.md's "Item Shop".
import './setup-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KINDS, ITEMS, DEFAULTS, TIERS, GOALS, TV_CHANNELS, EXTRA_GOALS, itemById, itemsOf, tierOf, equippedOf, nameStyleOf, cleanStyle, cleanOrder, fraktur, goalsOf, unlocked, needText, isFree, isEarned, earnedOf, isChristmas } from '../scripts/rewards/shop.js';
import { dayOf } from '../scripts/rewards/milestones.js';
import { CHANNELS } from '../scripts/media/tv-lineup.js';
import { limitBasis } from '../utils/bank-rules.js';
import { claim, equip } from '../utils/shop.js';
import { mockBank } from '../tools/mock-bank.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('every item has a unique id, a known kind and a whole-number price', () => {
  assert.equal(new Set(ITEMS.map((i) => i.id)).size, ITEMS.length);
  for (const item of ITEMS) {
    assert.ok(KINDS.includes(item.kind), item.id);
    assert.ok(Number.isSafeInteger(item.price) && item.price >= 0, item.id);
    assert.ok(item.name && item.about, item.id);
    assert.ok(tierOf(item.price), item.id);
  }
});

test('each kind has exactly one free item, its default, and something in every paid tier but the top for themes', () => {
  for (const kind of KINDS) {
    const free = itemsOf(kind).filter(isFree);
    assert.deepEqual(free.map((i) => i.id), [DEFAULTS[kind]], kind);
    const tiers = new Set(itemsOf(kind).map((i) => tierOf(i.price).key));
    for (const key of ['starter', 'common', 'rare', 'epic', 'legendary']) assert.ok(tiers.has(key), `${kind} has a ${key} item`);
  }
  assert.equal(TIERS.at(-1).at, 0);
});

test('every theme has a stylesheet rule and a swatch, and the dark ones are the ones the stylesheet treats as dark', () => {
  const css = fs.readFileSync(path.join(root, 'styles/stylesheet.css'), 'utf8');
  const darkList = /:root:is\(([^)]*)\) \.ink \{/.exec(css)[1];
  for (const theme of itemsOf('theme')) {
    assert.equal(theme.swatch.length, 2, theme.id);
    if (theme.id === DEFAULTS.theme) continue;
    assert.ok(css.includes(`:root[data-site-theme="${theme.id}"]`), `${theme.id} has no rule`);
    assert.equal(darkList.includes(`"${theme.id}"`), Boolean(theme.dark), `${theme.id} dark`);
  }
});

test('every name item has a stylesheet rule', () => {
  const css = fs.readFileSync(path.join(root, 'styles/stylesheet.css'), 'utf8');
  for (const kind of ['font', 'color', 'highlight']) {
    for (const item of itemsOf(kind)) {
      if (item.id === DEFAULTS[kind]) continue;
      assert.ok(css.includes(`[data-${kind}="${item.id}"]`) || (item.id.startsWith('pastel-') && css.includes(`[data-${kind}^="pastel-"]`)), `${item.id} has no rule`);
    }
  }
});

test('the founder badge has nothing inside it, which would still be drawn where a name is cut short', () => {
  const css = fs.readFileSync(path.join(root, 'styles/stylesheet.css'), 'utf8');
  assert.match(css, /\.founder-badge \{/);
  assert.doesNotMatch(css, /\.founder-badge::?(before|after)/);
});

test('only owned items count as equipped, and the public style leaves out themes and defaults', () => {
  assert.deepEqual(equippedOf(null), DEFAULTS);
  const shop = { owned: ['chalkboard', 'red', 'bogus'], equipped: { theme: 'chalkboard', color: 'red', font: 'quill', highlight: 'none' } };
  assert.deepEqual(equippedOf(shop), { ...DEFAULTS, theme: 'chalkboard', color: 'red' });
  assert.deepEqual(nameStyleOf(shop), { color: 'red' });
  assert.equal(nameStyleOf({ owned: ['neon'], equipped: { theme: 'neon' } }), null);
  assert.deepEqual(cleanStyle({ font: 'red', color: 'red', highlight: 'sparkle', theme: 'neon' }), { color: 'red', highlight: 'sparkle' });
});

test('orders: free items can be put on but not bought, and anything else is refused', () => {
  assert.equal(cleanOrder({ do: 'buy', id: 'notebook' }), null);
  assert.equal(cleanOrder({ do: 'buy', id: { $ne: null } }), null);
  assert.equal(cleanOrder({ do: 'sell', id: 'neon' }), null);
  assert.equal(cleanOrder({ do: 'equip', id: 'notebook' }).item, itemById('notebook'));
  assert.equal(cleanOrder({ do: 'buy', id: 'neon' }).item.price, 150000);
});

test('blackletter only swaps A–Z and a–z', () => {
  assert.equal(fraktur('Ty_9'), `${String.fromCodePoint(0x1D57F, 0x1D59E)}_9`); // bold Fraktur T and y
});

test('Late Night TV and High Roller are earned: their goals add up from the account, and the shop page says the same numbers', () => {
  assert.deepEqual(ITEMS.filter((i) => i.needs && !isEarned(i)), [], 'every item with a goal is earned, not bought');
  const goaled = ['late-night-tv', 'high-roller'].map(itemById);
  for (const item of goaled) assert.ok(isEarned(item), item.id);
  assert.ok(Object.values(goalsOf(null)).every((n) => n === 0));
  const doc = { bank: { lost: { blackjack: 30000, slots: 15000, poker: 5000, fever: 9999, craps: 'x' } }, tvSeconds: { trusty: 17000, snn: 1000, bad: -5 } };
  assert.equal(goalsOf(doc).casino, 50000); // Fever isn't the Casino
  assert.equal(goalsOf(doc).tv, 18000);
  assert.ok(unlocked(itemById('high-roller'), goalsOf(doc)));
  assert.ok(unlocked(itemById('late-night-tv'), goalsOf(doc)));
  assert.ok(!unlocked(itemById('high-roller'), { casino: 49999, tv: 0 }));
  assert.ok(!unlocked(itemById('late-night-tv'), { casino: 0 }));
  assert.ok(unlocked(itemById('neon'), {}));
  assert.equal(needText(itemById('late-night-tv')), 'Free after 5 hours of Trusty TV.');
  assert.equal(needText(itemById('high-roller')), 'Free after 50,000 clicks spent at the Casino.');

  const page = fs.readFileSync(path.join(root, 'pages/shop.html'), 'utf8');
  for (const item of goaled) assert.ok(page.includes(`${item.name} takes ${GOALS[item.needs.goal].say(item.needs.at)}`), `the shop's note says what ${item.id} takes`);
});

test('the shop won’t give out an earned item whose goal isn’t reached, and doesn’t touch the clicks', async () => {
  const doc = { clicks: 500000, tvSeconds: { trusty: 600 }, bank: { lost: { slots: 100 } } };
  const col = {
    findOne: async () => doc,
    updateOne: async () => assert.fail('nothing should be written'),
    findOneAndUpdate: async () => assert.fail('nothing should be claimed'),
  };
  assert.equal(cleanOrder({ do: 'buy', id: 'high-roller' }), null, 'High Roller can’t be bought');
  const [status, answer] = await claim(col, { userId: 'u1' }, itemById('high-roller'));
  assert.equal(status, 403);
  assert.match(answer.error, /50,000 clicks spent at the Casino/);
  assert.equal(answer.goals.casino, 100);
  assert.equal(answer.goals.tv, 600);
});

test('a buy, equip or claim that didn’t look up the extra goals leaves them out instead of sending 0', async () => {
  // Matthew's Morning Routine read 0 posts after he put something on: the answer's goals replaced the page's.
  const doc = { clicks: 1000, shop: { owned: ['chalkboard'] }, lifetime: { golden: 30 } };
  const col = { findOne: async () => doc, updateOne: async () => ({ matchedCount: 1 }), findOneAndUpdate: async () => doc };
  const [, equipped] = await equip(col, { userId: 'u1' }, itemById('chalkboard'));
  for (const key of EXTRA_GOALS) assert.ok(!(key in equipped.goals), `equip leaves ${key} out`);
  assert.equal(equipped.goals.golden, 30);
  const [, claimed] = await claim({ ...col, findOneAndUpdate: async () => ({ ...doc, shop: { owned: ['chalkboard', 'gold-rush'] } }) }, { userId: 'u1' }, itemById('gold-rush'));
  for (const key of EXTRA_GOALS) assert.ok(!(key in claimed.goals), `claiming Gold Rush leaves ${key} out`);
  const page = fs.readFileSync(path.join(root, 'pages/shop.html'), 'utf8');
  assert.match(page, /goals: \{ \.\.\.\(mine \? mine\.goals : \{\}\)/, 'the page keeps the goals an answer leaves out');
});

test('earned items: free to claim once earned, never a default, never for sale, and only from goals the server keeps', () => {
  const earned = ITEMS.filter(isEarned);
  assert.ok(earned.length >= 14);
  for (const item of earned) {
    assert.equal(item.price, 0, item.id);
    assert.ok(GOALS[item.needs.goal], item.id);
    assert.ok(Number.isSafeInteger(item.needs.at) && item.needs.at > 0, item.id);
    assert.ok(!isFree(item), `${item.id} isn't a default`);
    assert.notEqual(DEFAULTS[item.kind], item.id);
    assert.equal(cleanOrder({ do: 'buy', id: item.id }), null, `${item.id} can't be bought`);
    assert.equal(cleanOrder({ do: 'claim', id: item.id }).item, item);
    assert.match(needText(item), /^Free after /);
  }
  assert.equal(cleanOrder({ do: 'claim', id: 'neon' }), null);
  assert.equal(cleanOrder({ do: 'claim', id: 'notebook' }), null);
  // An earned item isn't owned until it's claimed, and only a claimed one counts as on.
  assert.deepEqual(equippedOf({ owned: [], equipped: { highlight: 'old-timer' } }), DEFAULTS);
  assert.equal(equippedOf({ owned: ['old-timer'], equipped: { highlight: 'old-timer' } }).highlight, 'old-timer');
  assert.deepEqual(earnedOf(['neon', 'podium', 'old-timer', 'bogus']), ['old-timer', 'podium']);
  assert.deepEqual(TV_CHANNELS, CHANNELS.map((c) => c.key));
  for (const goal of EXTRA_GOALS) assert.ok(GOALS[goal], goal);
});

test('the earned goals add up from the account and what the server looks up elsewhere', () => {
  const doc = {
    clicks: 6000,
    tvSeconds: { trusty: 900, snn: 700, spongebob: 650, regularshow: 601 },
    weeklyPrizes: ['flappy:2026-W40'],
    daily: { day: '2026-12-01', streak: 12 },
    lifetime: { streak: 31, golden: 25, quests: 3, trustle: 29, jackpots: 1 },
  };
  const goals = goalsOf(doc, { age: 400, draw: 86.5, posts: 50 });
  assert.equal(goals.surfer, 601);
  assert.equal(goals.streak, 31);
  for (const id of ['channel-surfer', 'stallion-sash', 'podium', 'horseshoe', 'gold-rush', 'lucky-sevens', 'old-timer', 'steady-hand', 'morning-routine']) {
    assert.ok(unlocked(itemById(id), goals), id);
  }
  for (const id of ['laurels', 'quest-log', 'word-horse']) assert.ok(!unlocked(itemById(id), goals), id);
  assert.equal(goalsOf({ tvSeconds: { trusty: 99999 } }).surfer, 0); // every channel, not just one
  assert.equal(goalsOf({ daily: { streak: 40 }, lifetime: { streak: 2 } }).streak, 40);
});

test('claiming: refused until it’s earned, and then added for free', async () => {
  let written = null;
  const doc = { clicks: 100, shop: { owned: [] }, lifetime: { golden: 3 } };
  const col = {
    findOne: async () => doc,
    findOneAndUpdate: async (query, update) => { written = { query, update }; return { ...doc, shop: { owned: ['gold-rush'], equipped: { color: 'gold-rush' } } }; },
  };
  const [refused, why] = await claim(col, { userId: 'u1' }, itemById('gold-rush'));
  assert.equal(refused, 403);
  assert.match(why.error, /25 Golden Trusties caught/);
  assert.equal(written, null);
  doc.lifetime.golden = 25;
  const [status, answer] = await claim(col, { userId: 'u1' }, itemById('gold-rush'));
  assert.equal(status, 200);
  assert.equal(answer.claimed, 'gold-rush');
  assert.equal(answer.clicks, 100);
  assert.deepEqual(written.query, { userId: 'u1', 'shop.owned': { $ne: 'gold-rush' } });
  assert.equal(written.update.$inc, undefined); // no clicks taken, nothing counted as spent
  // A goal looked up elsewhere is only asked for when the item needs it.
  let asked = 0;
  const [old] = await claim(col, { userId: 'u1' }, itemById('old-timer'), new Date(), async () => { asked++; return { age: 10 }; });
  assert.equal(old, 403);
  assert.equal(asked, 1);
});

test('the Christmas items: claimed on December 24 or 25, 2026 (Eastern), or later by anyone who was here then', async () => {
  const eastern = (at) => isChristmas(dayOf(new Date(at)));
  assert.equal(eastern('2026-12-24T04:59:00Z'), false); // 11:59 pm on the 23rd
  assert.equal(eastern('2026-12-24T05:01:00Z'), true);
  assert.equal(eastern('2026-12-26T04:59:00Z'), true); // 11:59 pm on Christmas Day
  assert.equal(eastern('2026-12-26T05:01:00Z'), false);
  assert.equal(eastern('2027-12-25T17:00:00Z'), false);
  const colOf = (doc) => ({ findOne: async () => doc, findOneAndUpdate: async () => ({ ...doc, shop: { owned: ['santa-hat'] } }) });
  const at = async (doc, when) => (await claim(colOf(doc), { userId: 'u1' }, itemById('santa-hat'), new Date(when)))[0];
  const here = { clicks: 5, lifetime: { christmas2026: 1 } };
  assert.equal(await at({ clicks: 5 }, '2026-12-23T17:00:00Z'), 403);
  assert.equal(await at({ clicks: 5 }, '2026-12-25T17:00:00Z'), 200);
  assert.equal(await at({ clicks: 5 }, '2026-12-28T17:00:00Z'), 403);
  assert.equal(await at(here, '2026-12-28T17:00:00Z'), 200);
});

test('the bank counts what each bet lost, and a win never takes it back off', async () => {
  const bank = mockBank({ delay: 0 });
  await bank.stake({ userId: 'u', betId: 'b1', amount: 100, game: 'blackjack' });
  await bank.stake({ userId: 'u', betId: 'b2', amount: 100, game: 'slots' });
  await bank.stake({ userId: 'u', betId: 'b3', amount: 100, game: 'slots' });
  await bank.settle([{ userId: 'u', betId: 'b1', payout: 0 }, { userId: 'u', betId: 'b2', payout: 40 }, { userId: 'u', betId: 'b3', payout: 500 }]);
  assert.equal(goalsOf({ bank: { lost: bank.account('u').lost } }).casino, 160);
});

test('what was spent in the shop today doesn’t lower the day’s betting limit', () => {
  assert.equal(limitBasis(27000, 0, 25000), 52000);
  assert.equal(limitBasis(6000, 1500), 4500);
});

// Item Shop sales (an event's `sale`, scripts/rewards/events.js), from CLAUDE.md's "Events and boosts".
test('a sale only takes its percentage off paid items of the kinds and tiers it covers, while it is on', async () => {
  const { cleanEvent, cleanSale, saleOff, priceOf, isBannerOnly, saleLine } = await import('../scripts/rewards/events.js');
  const base = { name: 'Sale', boosts: [], from: '2026-12-09', to: '2026-12-10' };
  assert.equal(cleanSale({ off: 33, kinds: ['font'], tiers: ['rare'] }), null);
  assert.equal(cleanSale({ off: 25, kinds: [], tiers: ['rare'] }), null);
  assert.equal(cleanSale({ off: 25, kinds: ['font'], tiers: ['free'] }), null);
  assert.equal(cleanEvent({ ...base, sale: { off: 25, kinds: ['nope'], tiers: ['rare'] } }), null);
  const event = cleanEvent({ ...base, sale: { off: 25, kinds: ['color', 'font'], tiers: ['epic', 'rare'] } });
  assert.deepEqual(event.sale, { off: 25, kinds: ['font', 'color'], tiers: ['rare', 'epic'] });
  assert.equal(isBannerOnly(event), false);
  assert.equal(isBannerOnly(cleanEvent(base)), true);
  assert.equal(saleLine(event), '25% off name fonts and name colors in the Item Shop (Rare and Epic items)');
  const today = '2026-12-09';
  assert.equal(priceOf(itemById('silver'), event, today), 18750); // Rare color
  assert.equal(priceOf(itemById('blackletter'), event, today), 37500); // Epic font
  assert.equal(priceOf(itemById('red'), event, today), 500); // Starter: not covered
  assert.equal(priceOf(itemById('glow'), event, today), 60000); // a highlight: not covered
  assert.equal(priceOf(itemById('silver'), event, '2026-12-11'), 25000); // over
  for (const item of ITEMS.filter((i) => isFree(i) || isEarned(i))) {
    assert.equal(saleOff(cleanEvent({ ...base, sale: { off: 50, kinds: KINDS, tiers: ['starter', 'common', 'rare', 'epic', 'legendary'] } }), item, today), 0, item.id);
  }
  for (const item of ITEMS) assert.ok(Number.isSafeInteger(priceOf(item, event, today)), item.id);
});

// Events and boosts: for a few days, an admin can multiply some of the site's rewards ("Double TV clicks this
// weekend", a Thanksgiving event). Only one event at a time; it multiplies what's paid, never the daily caps, so
// a boosted day still takes the same playing time to reach them. An event that boosts nothing is just a banner
// ("Maintenance tonight"): every page shows it the same way, and no reward changes. An event can also be an Item Shop
// sale (`sale`, cleanSale()): a percentage off the shop's paid items, picked by kind (themes, name fonts, colors,
// highlights) and price tier (Starter to Legendary). Pure, shared by the banner every page shows
// (scripts/core/site.js), the admin panel, the API (utils/events.js, which every reward asks, and utils/shop.js,
// which asks for the sale price), the Item Shop page and the pretend API.

import { KINDS, KIND_NAMES, TIERS, tierOf, isFree, isEarned } from './shop.js';

// The rewards an event can boost, by key, with the name the banner and the admin panel use.
export const BOOSTS = {
  watch: 'Trusty TV and Radio',
  games: 'Flappy, Trustis, Snake and Trusty Run',
  trustle: 'Trustle',
  dailyGames: 'Daily Games posts',
  daily: 'the daily bonus',
  quests: 'Daily Quests',
  golden: 'Golden Trusties',
};
export const BOOST_KEYS = Object.keys(BOOSTS);

// How much an event can multiply by, and the longest it can run (in days, from its first to its last).
export const TIMES = [2, 3];
export const MAX_DAYS = 14;
export const NAME_MAX = 60;
export const TEXT_MAX = 200;

// An Item Shop sale: how much off (percent), and which kinds of item and which price tiers it covers. Earned and
// free items are never on sale (they cost nothing).
export const SALE_OFF = [10, 20, 25, 30, 40, 50];
export const SALE_KINDS = KINDS;
// Cheapest first, for the admin panel's checkboxes.
export const SALE_TIERS = TIERS.filter((t) => t.at > 0).map((t) => t.key).reverse();
export const TIER_NAMES = Object.fromEntries(TIERS.map((t) => [t.key, t.name]));

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// A real day on the calendar, written as YYYY-MM-DD.
export function isDay(value) {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

// How many days from `from` to `to`, counting both.
export const daysIn = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5) + 1;

// A sale from the API or an admin's form, checked: { off, kinds, tiers }, or null if any of it is wrong. `kinds` and
// `tiers` keep the order of SALE_KINDS and SALE_TIERS, have each one once, and can't be empty.
export function cleanSale(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const { off, kinds, tiers } = raw;
  if (!SALE_OFF.includes(off) || !Array.isArray(kinds) || !Array.isArray(tiers)) return null;
  if (!kinds.every((k) => typeof k === 'string' && SALE_KINDS.includes(k))) return null;
  if (!tiers.every((k) => typeof k === 'string' && SALE_TIERS.includes(k))) return null;
  const k = SALE_KINDS.filter((key) => kinds.includes(key));
  const t = SALE_TIERS.filter((key) => tiers.includes(key));
  if (!k.length || !t.length) return null;
  return { off, kinds: k, tiers: t };
}

// An event from the API or an admin's form, checked: { name, text, boosts, times, from, to } (plus `sale` when it's
// an Item Shop sale), or null if any of it is wrong. `boosts` keeps the order of BOOST_KEYS and has each one once.
// No boosts makes `times` always 1; no boosts and no sale makes it a banner only.
export function cleanEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const { name, text = '', boosts, times, from, to } = raw;
  if (typeof name !== 'string' || typeof text !== 'string' || !Array.isArray(boosts)) return null;
  const n = name.trim().replace(/\s+/g, ' ');
  const t = text.trim();
  if (!n || n.length > NAME_MAX || t.length > TEXT_MAX) return null;
  if (!boosts.every((b) => typeof b === 'string' && Object.hasOwn(BOOSTS, b))) return null;
  const keys = BOOST_KEYS.filter((key) => boosts.includes(key));
  if (keys.length && !TIMES.includes(times)) return null;
  if (!isDay(from) || !isDay(to) || to < from || daysIn(from, to) > MAX_DAYS) return null;
  const sale = raw.sale == null ? null : cleanSale(raw.sale);
  if (raw.sale != null && !sale) return null;
  const event = { name: n, text: t, boosts: keys, times: keys.length ? times : 1, from, to };
  return sale ? { ...event, sale } : event;
}

// An event that boosts nothing and puts nothing on sale: just a banner.
export const isBannerOnly = (event) => Boolean(event) && (!Array.isArray(event.boosts) || !event.boosts.length) && !event.sale;
export const hasBoosts = (event) => Boolean(event) && Array.isArray(event.boosts) && event.boosts.length > 0;

// How much off `item` is today (a percent, 0 for none): only while the event is on, and only for paid items of a kind
// and tier the sale covers.
export function saleOff(event, item, today) {
  if (!isOn(event, today) || !event.sale || !item || isFree(item) || isEarned(item) || !(item.price > 0)) return 0;
  const { off, kinds, tiers } = event.sale;
  return kinds.includes(item.kind) && tiers.includes(tierOf(item.price).key) ? off : 0;
}

// What `item` costs today, with any sale taken off (rounded to a whole click, never below 1).
export function priceOf(item, event, today) {
  const off = saleOff(event, item, today);
  return off ? Math.max(1, Math.round((item.price * (100 - off)) / 100)) : item.price;
}

// Whether `event` is on `today` (both 'YYYY-MM-DD', Eastern: events start and end at midnight Eastern).
export const isOn = (event, today) => Boolean(event && event.from <= today && today <= event.to);

// What a reward is multiplied by today: the event's `times` while it's on and boosts `key`, otherwise 1.
export function boostFor(event, key, today) {
  return isOn(event, today) && Array.isArray(event.boosts) && event.boosts.includes(key) ? event.times : 1;
}

const listFormat = typeof Intl.ListFormat === 'function' ? new Intl.ListFormat('en', { type: 'conjunction' }) : null;
const dateFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
export const dayName = (day) => dateFormat.format(new Date(`${day}T12:00:00Z`));

const list = (names) => (listFormat ? listFormat.format(names) : names.join(', '));

// "2x clicks from Trusty TV and Radio and Trustle", for the banner and the admin panel ('' for no boosts).
export function boostLine(event) {
  if (!hasBoosts(event)) return '';
  const names = event.boosts.map((key) => BOOSTS[key]);
  return `${event.times}x clicks from ${list(names)}`;
}

// "25% off name colors and name highlights in the Item Shop (Rare and Epic items)", for the banner, the admin panel
// and the shop ('' for no sale). Every kind or every tier isn't spelled out.
export function saleLine(event) {
  if (!event || !event.sale) return '';
  const { off, kinds, tiers } = event.sale;
  const what = kinds.length === SALE_KINDS.length ? 'everything' : list(kinds.map((k) => KIND_NAMES[k].toLowerCase()));
  const which = tiers.length === SALE_TIERS.length ? '' : ` (${list(tiers.map((k) => TIER_NAMES[k]))} items)`;
  return `${off}% off ${what} in the Item Shop${which}`;
}

// Everything the event does, for the banner and the admin panel: its boosts and its sale, joined.
export const perksLine = (event) => [boostLine(event), saleLine(event)].filter(Boolean).join(', and ');

// When it ends (or starts), for the banner: "through Sun, Nov 30" or "from Fri, Nov 28 to Sun, Nov 30".
export function whenLine(event, today) {
  if (event.from > today) return `from ${dayName(event.from)} to ${dayName(event.to)}`;
  return event.to === today ? 'today only, until midnight Eastern' : `through ${dayName(event.to)}`;
}

// Shared chrome (header/footer), session state, and small DOM helpers for every page.
import { rankFor, nextRank, rankProgress, dailyBonus, dayOf, CLICKER, pressPays, pressesPaid, pressesToday, tiredness, PRESSES } from '/scripts/rewards/milestones.js';
import { DEFAULTS as SHOP_DEFAULTS, itemById, cleanStyle, LETTER_FONTS, BY_LETTER } from '/scripts/rewards/shop.js';
import { cleanEvent, isOn, perksLine, whenLine, isBannerOnly } from '/scripts/rewards/events.js';
import { NOTES, BOARD_LABELS, BOARD_TOP, cleanNote, noteHref, agoLine, ordinal } from '/scripts/core/notifications.js';
import { INFO, cleanAsks, cleanAnswer } from '/scripts/core/info-requests.js';
import { cleanOrders, leftLine } from '/scripts/core/name-orders.js';
import { usernameProblem } from '/scripts/core/username.js';
import { statusLine } from '/scripts/core/feature-requests.js';
import { startSketch } from '/scripts/core/sketch.js';
import { avatarSrc, cleanAvatarId, defaultColors } from '/scripts/core/avatars.js';

const LS_FLAG = 'isUserLoggedIn';
const LS_USER = 'username';
const LS_ADMIN = 'trusty:admin';
// The Item Shop's theme the player has on (every page's head puts it on before the page draws) and how their own
// name looks, so neither waits for the API.
const LS_THEME = 'trusty:theme';
const LS_STYLE = 'trusty:name-style';
// Your own profile picture's id (scripts/core/avatars.js), so the header shows it without waiting for the API.
const LS_AVATAR = 'trusty:avatar';
const SHOP_PAGE = '/pages/shop.html';
// The highest click rank the header clicker has shown on this device (its `at`), and whose it is.
const LS_RANK = 'trusty:rank';
const LS_RANK_OWNER = 'trusty:rank:owner';
// Device keys that remember by username whose data they hold (Trustle's games, the click rank shown), so a
// rename moves them along instead of looking like someone else logged in.
const LS_NAME_KEYS = ['trusty:trustle:owner', LS_RANK_OWNER];
const FACE = '/images/icons/mobile-icon-96.webp';
const ADMIN_PAGE = '/pages/admin.html';
// Direct messages (scripts/core/dms.js): the mail button counts new ones and links here.
const MESSAGES_PAGE = '/pages/messages.html';
const NOTE_MS = 4500; // how long a rank up or daily bonus note stays under the clicker

function lsGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
function lsSet(key, value) { try { localStorage.setItem(key, value); } catch { /* storage blocked */ } }
function lsDel(key) { try { localStorage.removeItem(key); } catch { /* storage blocked */ } }

/* ---------- DOM helpers ---------- */

// Builds elements without ever parsing strings as HTML, so user data is always inert text.
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

const numberFormat = new Intl.NumberFormat();
export const fmt = (n) => numberFormat.format(Number(n) || 0);

let toastRegion;
export function toast(message, tone = 'info', ms = 2800) {
  if (!toastRegion) {
    toastRegion = h('div', { class: 'toast-region', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastRegion);
  }
  const el = h('div', { class: 'toast', dataset: { tone } }, message);
  toastRegion.append(el);
  setTimeout(() => el.remove(), ms);
}

/* ---------- Session ---------- */

export const session = {
  get loggedIn() { return lsGet(LS_FLAG) === 'true'; },
  get username() { return lsGet(LS_USER) || ''; },
  // Only shows the Admin button: the server checks every admin request itself.
  get isAdmin() { return this.loggedIn && lsGet(LS_ADMIN) === 'true'; },
  save(username, admin = false) {
    lsSet(LS_FLAG, 'true');
    lsSet(LS_USER, username || '');
    if (admin) lsSet(LS_ADMIN, 'true'); else lsDel(LS_ADMIN);
  },
  // Logged out, the site is back to its own look: themes and name styles belong to the account.
  clear() { lsDel(LS_FLAG); lsDel(LS_USER); lsDel(LS_ADMIN); applyTheme(null); lsDel(LS_STYLE); lsDel(LS_AVATAR); },
};

function sessionState() { return { loggedIn: session.loggedIn, username: session.username, isAdmin: session.isAdmin }; }

function renameOnDevice(from, to) {
  if (!from || from === to) return;
  for (const key of LS_NAME_KEYS) if (lsGet(key) === from) lsSet(key, to);
}

function publishSession() {
  document.documentElement.dataset.auth = session.loggedIn ? 'in' : 'out';
  document.dispatchEvent(new CustomEvent('trusty:session', { detail: sessionState() }));
}

// Only ask the server when we think we're logged in, so logged-out visitors never trigger a 401.
export const sessionReady = (async () => {
  if (!session.loggedIn) return sessionState();
  try {
    const res = await fetch('/api/auth/login', { credentials: 'same-origin' });
    if (res.status === 401) {
      session.clear();
      publishSession();
    } else if (res.ok) {
      const data = await res.json().catch(() => null);
      if (data && typeof data.username === 'string' && data.username) {
        const admin = data.isAdmin === true;
        if (data.username !== session.username || admin !== session.isAdmin) {
          // Same login, different name: the account was renamed on another device.
          renameOnDevice(session.username, data.username);
          session.save(data.username, admin);
          publishSession();
        }
      }
    }
  } catch { /* offline: trust the local flag, as the old site did */ }
  return sessionState();
})();

export function onSession(callback) {
  callback(sessionState());
  document.addEventListener('trusty:session', (e) => callback(e.detail));
}

// For when a protected API answers 401: the login cookie expired, so show the page logged out.
export function sessionExpired() {
  session.clear();
  publishSession();
}

// For after changing your username (pages/profile.html): the API has set a login cookie with the new name, so
// the header and this device's saved data switch to it too.
export function sessionRenamed(username) {
  renameOnDevice(session.username, username);
  if (knownStyles.has(session.username)) knownStyles.set(username, knownStyles.get(session.username));
  session.save(username, session.isAdmin);
  publishSession();
}

// Pages that hand out clicks (Trusty TV, Trustle, Flappy, Trustis, Snake, Run) report the new total so the header clicker keeps up.
export function announceClicks(clicks, added) {
  document.dispatchEvent(new CustomEvent('trusty:clicks', { detail: { clicks, added } }));
}

// The click bank's word on your clicks after a bet (it can go down, unlike a click total), with what you won.
export function announceBalance(clicks, won = 0) {
  document.dispatchEvent(new CustomEvent('trusty:clicks', { detail: { clicks, added: won, exact: true } }));
}

export async function logout() {
  session.clear();
  try { await fetch('/api/auth/logout', { method: 'POST' }); } catch { /* cookie expires anyway */ }
  location.href = '/';
}

export const profileHref = (username) => `/pages/profile.html?u=${encodeURIComponent(username)}`;

// A link to your conversation with `username` on the Messages page (pages/messages.html).
export const messagesHref = (username) => `${MESSAGES_PAGE}?with=${encodeURIComponent(username)}`;

// The Messages page's word on how many conversations have something new, so the mail button keeps up.
export function setMessagesUnread(n) {
  document.dispatchEvent(new CustomEvent('trusty:messages', { detail: n }));
}

export function loginHref() {
  if (location.pathname.startsWith('/pages/auth/')) return '/pages/auth/login.html';
  const next = location.pathname + location.search + location.hash;
  return `/pages/auth/login.html?next=${encodeURIComponent(next)}`;
}

/* ---------- Item Shop: themes and name styles (scripts/rewards/shop.js) ---------- */

// Puts a theme on the whole site (html[data-site-theme] in styles/stylesheet.css) and remembers it for the next
// page; null or the free Notebook takes it off. Only the player who owns a theme ever sees it.
export function applyTheme(id) {
  const item = itemById(id);
  const theme = item && item.kind === 'theme' ? item.id : SHOP_DEFAULTS.theme;
  if (theme === SHOP_DEFAULTS.theme) {
    delete document.documentElement.dataset.siteTheme;
    lsDel(LS_THEME);
  } else {
    document.documentElement.dataset.siteTheme = theme;
    lsSet(LS_THEME, theme);
  }
}

// How names look, by name: { font, color, highlight } or null for the plain look, and their profile pictures (the
// id, or null for the default; scripts/core/avatars.js). Names with no answer yet are asked for together, a moment
// after the page last asked to style one or show their picture (GET ?action=shop&n=..., utils/shop.js).
const STYLE_BATCH = 60; // utils/shop.js answers for at most this many at once
const knownStyles = new Map();
const knownAvatars = new Map();
const waitingNames = new Map(); // name -> elements to style (or pictures to show) once it's known
const askingNames = new Map(); // the same, for names already asked for
let styleTimer = null;

// Your own name's style and picture, saved as { name, style } and { name, id } so another account on this device
// doesn't get them.
function readOwnStyle() {
  if (!session.loggedIn || !session.username) return;
  try {
    const saved = JSON.parse(lsGet(LS_STYLE));
    if (saved && saved.name === session.username) knownStyles.set(session.username, cleanStyle(saved.style));
  } catch { /* ask the API */ }
  try {
    const saved = JSON.parse(lsGet(LS_AVATAR));
    if (saved && saved.name === session.username) knownAvatars.set(session.username, cleanAvatarId(saved.id));
  } catch { /* ask the API */ }
}
readOwnStyle();

// The founding members' badge (utils/founders.js), after the name and outside its highlight. Its seal (Trusty's
// face on red wax) is drawn by the stylesheet, so the name's text stays just the name; screen readers hear "Founder".
const founderBadge = () => h('span', { class: 'founder-badge', role: 'img', 'aria-label': 'Founder', title: 'Founding member of Trusty da Horse' });

const startsLow = (text, font) => font !== 'bingo' && /^[acegm-su-z]/.test(text);
function paintName(el, name, style) {
  el.dataset.uname = name;
  const shown = el.dataset.unameText ?? name;
  if (!style) {
    if (el.dataset.styled || !el.firstChild) { el.replaceChildren(shown); delete el.dataset.styled; }
    return;
  }
  const badge = style.founder ? [founderBadge()] : [];
  const look = {};
  for (const kind of ['font', 'color', 'highlight']) if (style[kind]) look[kind] = style[kind];
  if (!Object.keys(look).length) {
    el.replaceChildren(shown, ...badge);
    el.dataset.styled = '1';
    return;
  }
  // Blackletter, Double-Struck, Upside Down and Bingo Balls are drawn in Unicode letters, which screen readers would spell out,
  // and Wobbly and Ransom Note in a span per letter: screen readers get the real name.
  const swap = Object.hasOwn(LETTER_FONTS, style.font) ? LETTER_FONTS[style.font] : null;
  const drawn = swap ? swap(shown)
    : BY_LETTER.has(style.font) ? Array.from(shown, (ch, i) => h('span', { class: 'uname-ch', style: `--i: ${i}` }, ch))
      : null;
  // The Santa Hat sits lower on a name that starts with a short letter ("carson") than a tall one ("Luke").
  if (style.highlight === 'santa-hat' && startsLow(style.font === 'upside-down' ? drawn : shown, style.font)) look.low = '1';
  const text = drawn ? [h('span', { 'aria-hidden': 'true' }, drawn), h('span', { class: 'sr-only' }, shown)] : [shown];
  el.replaceChildren(h('span', { class: 'uname', dataset: look }, h('span', { class: 'uname-ink' }, text)), ...badge);
  el.dataset.styled = '1';
}

async function fetchStyles() {
  styleTimer = null;
  const batch = [...waitingNames.entries()];
  waitingNames.clear();
  for (const [name, els] of batch) askingNames.set(name, els);
  for (let i = 0; i < batch.length; i += STYLE_BATCH) {
    const names = batch.slice(i, i + STYLE_BATCH).map(([name]) => name);
    const params = new URLSearchParams({ action: 'shop' });
    [...names].sort().forEach((name) => params.append('n', name));
    let styles = null;
    try {
      const res = await fetch(`/api/leaderboard?${params}`);
      if (res.ok) styles = (await res.json()).styles;
    } catch { /* leave them plain */ }
    for (const name of names) {
      const els = askingNames.get(name) || [];
      askingNames.delete(name);
      // No answer: they stay plain, and the next page to show them asks again.
      if (!styles || typeof styles !== 'object') continue;
      const raw = Object.hasOwn(styles, name) ? styles[name] : null;
      if (!knownStyles.has(name)) knownStyles.set(name, cleanStyle(raw));
      if (!knownAvatars.has(name)) knownAvatars.set(name, cleanAvatarId(raw && raw.avatar));
      els.forEach((el) => paintKnown(el, name));
    }
  }
}

// A name or a picture waiting on the batch above.
function paintKnown(el, name) {
  if (el.classList.contains('avatar')) paintAvatar(el, name, knownAvatars.get(name) ?? null);
  else paintName(el, name, knownStyles.get(name));
}

function askAbout(el, name) {
  if (askingNames.has(name)) {
    askingNames.get(name).push(el);
    return;
  }
  if (!waitingNames.has(name)) waitingNames.set(name, []);
  waitingNames.get(name).push(el);
  styleTimer ??= setTimeout(fetchStyles, 30);
}

// Shows `name` in `el` (which holds just the name) the way its owner styled it in the Item Shop. Use it wherever a
// username is shown; it returns `el`, so it can wrap an h() call. `text` is what to show when that isn't the whole
// name (the online tables shorten long ones).
export function styleName(el, name, { text } = {}) {
  if (!el || typeof name !== 'string' || !name) return el;
  el.dataset.uname = name;
  if (typeof text === 'string' && text !== name) el.dataset.unameText = text;
  if (knownStyles.has(name)) {
    paintName(el, name, knownStyles.get(name));
    return el;
  }
  askAbout(el, name);
  return el;
}

/**
 * A player's name, styled, as a link to their profile. Use it wherever a username is shown and isn't already inside
 * a link. `newTab` for names at a game table or in a room, so looking someone up doesn't leave the game; `text`
 * as for styleName().
 * @param {string} name
 * @param {{ newTab?: boolean, text?: string, className?: string }} [options]
 */
export function nameLink(name, { newTab = false, text, className } = {}) {
  const link = h('a', {
    class: className || null,
    href: profileHref(name),
    title: newTab ? `${name}’s profile (opens in a new tab)` : `${name}’s profile`,
    target: newTab ? '_blank' : null,
    rel: newTab ? 'noopener' : null,
  }, typeof text === 'string' ? text : name);
  return styleName(link, name, { text });
}

/* ---------- Profile pictures (scripts/core/avatars.js, utils/avatars.js) ---------- */

// Shows a picture in `el`: the player's photo, or the default (Trusty's face in the colors their name picks) for
// everyone without one, and while it loads. A photo that won't load goes back to the default.
function paintAvatar(el, name, id) {
  el.dataset.avatarFor = name;
  const colors = defaultColors(name);
  el.style.setProperty('--av-bg', colors.bg);
  el.style.setProperty('--av-ink', colors.ink);
  const src = id ? avatarSrc(id, { small: el.dataset.size !== 'big' }) : null;
  const img = el.querySelector('img');
  if (!src) {
    img?.remove();
    el.classList.remove('has-photo');
    return;
  }
  if (img && img.getAttribute('src') === src) return;
  const size = el.dataset.size === 'big' ? 256 : 96;
  const photo = h('img', { src, alt: '', width: size, height: size, decoding: 'async', loading: el.dataset.eager ? null : 'lazy' });
  photo.addEventListener('error', () => {
    photo.remove();
    if (!el.querySelector('img')) el.classList.remove('has-photo');
  });
  if (img) img.replaceWith(photo);
  else el.append(photo);
  el.classList.add('has-photo');
}

/**
 * A player's profile picture, round, next to their name. It's decoration (their name is always beside it), so
 * screen readers skip it. Use it wherever a picture belongs next to a username; it fills itself in from the same
 * batch of requests as styleName().
 * @param {string} name
 * @param {{ size?: 'small' | 'big', className?: string, eager?: boolean, id?: string|null }} [options] - `big` for
 *   the profile page (the full-size picture); `eager` for one that's on screen as the page opens; `id` when the page
 *   already knows which picture they have (the profile API says), which then goes for every copy of it on the page.
 */
export function avatarFor(name, { size = 'small', className = '', eager = false, id } = {}) {
  const el = h('span', { class: `avatar${className ? ` ${className}` : ''}`, 'aria-hidden': 'true', dataset: { size, ...(eager ? { eager: '1' } : {}) } });
  if (typeof name !== 'string' || !name) return el;
  if (id !== undefined) knownAvatars.set(name, cleanAvatarId(id));
  paintAvatar(el, name, knownAvatars.get(name) ?? null);
  if (!knownAvatars.has(name)) askAbout(el, name);
  return el;
}

/** After the player's own picture changes (the profile page, or the API's word on it): every copy on the page changes. */
export function setOwnAvatar(id) {
  if (!session.loggedIn || !session.username) return;
  const clean = cleanAvatarId(id);
  knownAvatars.set(session.username, clean);
  lsSet(LS_AVATAR, JSON.stringify({ name: session.username, id: clean }));
  document.querySelectorAll('.avatar[data-avatar-for]').forEach((el) => {
    if (el.dataset.avatarFor === session.username) paintAvatar(el, session.username, clean);
  });
}

// A name drawn with a given style, for previews (the Item Shop's cards): not a real player's name on the page, so
// it never changes with anyone's style.
export function namePreview(name, style) {
  const el = h('span', { class: 'name-preview' });
  paintName(el, name, cleanStyle(style));
  delete el.dataset.uname;
  return el;
}

// After the player's own name style changes (the shop, the profile page, or the API's word on it): every name of
// theirs on the page changes with it. `founder` is whether they're a founding member (GET /api/clicks says so); left
// out (the shop and profile pages), their founder badge stays as it was.
export function setOwnStyle(style, { founder } = {}) {
  if (!session.loggedIn || !session.username) return;
  const was = knownStyles.get(session.username);
  const clean = cleanStyle({ ...(style && typeof style === 'object' ? style : {}), founder: founder ?? Boolean(was && was.founder) });
  knownStyles.set(session.username, clean);
  lsSet(LS_STYLE, JSON.stringify({ name: session.username, style: clean }));
  document.querySelectorAll('[data-uname]').forEach((el) => {
    if (el.dataset.uname === session.username) paintName(el, session.username, clean);
  });
}

/* ---------- Header ---------- */

const NAV = [
  { href: '/pages/comics.html', label: 'Comics', section: '/pages/comics' },
  { href: '/pages/games.html', label: 'Games', section: '/pages/games', items: [
    { href: '/pages/daily.html', label: 'Daily Games' },
    { href: '/pages/games/fever.html', label: 'Trusty Fever' },
    { href: '/pages/games/trustle.html', label: 'Trustle' },
    { href: '/pages/games/flappy.html', label: 'Flappy Trusty' },
    { href: '/pages/games/trustis.html', label: 'Trustis' },
    { href: '/pages/games/draw.html', label: 'Draw Trusty' },
    { href: '/pages/games/snake.html', label: 'Trusty Snake' },
    { href: '/pages/games/run.html', label: 'Trusty Run' },
  ] },
  { href: '/pages/casino.html', label: 'Casino', items: [
    { href: '/pages/games/casino.html', label: 'Trusty Blackjack' },
    { href: '/pages/games/craps.html', label: 'Trusty Craps' },
    { href: '/pages/games/slots.html', label: 'Trusty Slots' },
    { href: '/pages/games/poker.html', label: 'Trusty Poker' },
    { href: '/pages/games/roulette.html', label: 'Trusty Roulette' },
    { href: '/pages/games/plinko.html', label: 'Horseshoe Plinko' },
  ] },
  { href: '/pages/tools.html', label: 'Trusty Tools', items: [
    { href: '/pages/trustyGPT.html', label: 'TrustyGPT' },
    { href: '/pages/viewer.html', label: '3D Trusty' },
    { href: '/pages/weather.html', label: 'Trusty Weather' },
    { href: '/pages/tv.html', label: 'Trusty TV' },
    { href: '/pages/radio.html', label: 'Trusty Radio' },
  ] },
  { href: '/pages/leaderboard.html', label: 'Leaderboards', items: [
    { href: '/pages/players.html', label: 'Players' },
    { href: '/pages/leaderboard.html#weekly', label: 'This Week’s Prizes' },
  ] },
  { href: '/pages/about.html', label: 'About' },
];

const normPath = (p) => (p.replace(/\.html$/, '').replace(/\/index$/, '/').replace(/(.)\/$/, '$1')) || '/';

function currentState(item) {
  const here = normPath(location.pathname);
  if (here === normPath(item.href)) return 'page';
  if (item.section && here.startsWith(item.section + '/')) return 'true';
  if (item.items && item.items.some(currentState)) return 'true';
  return null;
}

const navLink = (item) => h('a', { href: item.href, 'aria-current': currentState(item) }, item.label);

// The header nav shows a group as its page link plus a caret that drops down its items;
// the mobile menu lists the items indented under the group's link.
function navList({ dropdowns = false } = {}) {
  return h('ul', null, NAV.map((item) => {
    if (!item.items) return h('li', null, navLink(item));
    const items = item.items.map((child) => h('li', null, navLink(child)));
    if (!dropdowns) return h('li', null, navLink(item), h('ul', { class: 'mobile-sub' }, items));
    const id = `nav-${item.label.toLowerCase().replace(/\W+/g, '-')}`;
    const toggle = h('button', { type: 'button', class: 'nav-drop-toggle', 'aria-expanded': 'false', 'aria-controls': id, 'aria-label': `${item.label} menu` });
    toggle.innerHTML = ICON_CARET;
    return h('li', { class: 'nav-drop' }, navLink(item), toggle, h('ul', { class: 'nav-drop-menu', id }, items));
  }));
}

const ICON_CARET = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9.4c2.1 1.9 4 3.7 6.1 5.4 1.9-1.9 3.8-3.6 5.9-5.6"/></svg>';

const ICON_MAIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.4 6.6c5.8-.5 11.4-.4 17.2.1.3 3.6.3 7.2 0 10.8-5.7.5-11.4.5-17.1 0-.4-3.6-.4-7.3-.1-10.9Z"/><path d="M3.8 7.2c2.8 2.3 5.5 4.3 8.3 6.1 2.9-1.9 5.6-3.9 8.2-6.1"/></svg>';

const ICON_IDEA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.1 17.2c-.1-1.9-.9-2.9-2-4.2-1.6-1.9-1.8-4.6-.5-6.6 1.3-2 3.6-3 5.8-2.7 2.5.3 4.5 2.2 4.9 4.7.3 1.8-.3 3.4-1.4 4.7-1.1 1.2-1.8 2.3-1.8 4.1"/><path d="M9.3 17.4c1.8.2 3.5.2 5.3-.1M9.6 20.1c1.6.2 3.2.2 4.7 0M10.9 22.2c.7.1 1.4.1 2 0"/></svg>';

const ICON_MENU = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path class="icon-open" d="M4 7c5-.6 11 .4 16-.2M4 12.2c6 .4 10-.5 16 0M4 17.4c4-.4 10 .3 16-.3"/><path class="icon-close" d="M6.2 6c4 4 7.8 8.2 11.8 12.2M18 5.8C14 10 10 14 6 18.2"/></svg>';

// The "Request a feature" dialog (scripts/core/feature-request-dialog.js), only loaded once it's asked for. From the
// menu, the menu closes first.
function openFeatureRequest() {
  if (document.documentElement.classList.contains('menu-open')) document.querySelector('.menu-toggle')?.click();
  import('/scripts/core/feature-request-dialog.js')
    .then((m) => m.openFeatureRequest())
    .catch(() => toast('Couldn’t open that. Try again?', 'error'));
}

// Under their name in the header everyone gets a small Shop button (the Item Shop), and admins an Admin button
// in its place, so the row is no wider than the name; the menu has both next to Log out.
function accountContent({ menu = false } = {}) {
  if (session.loggedIn) {
    // Their profile picture goes in front of their name. In the header it takes the place of "Hi," (the row has
    // no room for both); the menu has room for both.
    const name = session.username
      ? h('a', { class: 'account-name', href: profileHref(session.username), title: 'Your profile' },
        avatarFor(session.username, { eager: true, className: 'account-avatar' }), menu ? 'Hi, ' : null, styleName(h('span', null, session.username), session.username))
      : h('span', { class: 'account-name' }, 'Hi, friend');
    const logOut = h('button', { type: 'button', class: 'btn btn-outline btn-sm', onclick: logout }, 'Log out');
    const here = (href) => (normPath(location.pathname) === normPath(href) ? 'page' : null);
    if (menu) {
      return [
        name,
        h('a', { class: 'btn btn-outline btn-sm', href: SHOP_PAGE, 'aria-current': here(SHOP_PAGE) }, 'Item Shop'),
        h('a', { class: 'btn btn-outline btn-sm', href: MESSAGES_PAGE, 'aria-current': here(MESSAGES_PAGE) }, 'Messages'),
        session.isAdmin ? null : h('button', { type: 'button', class: 'btn btn-outline btn-sm', onclick: openFeatureRequest }, 'Request a feature'),
        session.isAdmin ? h('a', { class: 'btn btn-highlight btn-sm', href: ADMIN_PAGE, 'aria-current': here(ADMIN_PAGE) }, 'Admin panel') : null,
        logOut,
      ].filter(Boolean);
    }
    const under = session.isAdmin
      ? h('a', { class: 'admin-link', href: ADMIN_PAGE, 'aria-current': here(ADMIN_PAGE) }, 'Admin')
      : h('a', { class: 'admin-link shop-link', href: SHOP_PAGE, 'aria-current': here(SHOP_PAGE) }, 'Shop');
    // With the full nav showing, the mail button goes next to that button too (setupMail() puts it there).
    return [h('div', { class: 'account-who' }, name, h('div', { class: 'account-under' }, under)), logOut];
  }
  return [
    h('a', { class: 'btn btn-ghost btn-sm', href: loginHref() }, 'Log in'),
    h('a', { class: 'btn btn-sm', href: '/pages/auth/register.html' }, 'Sign up'),
  ];
}

class TrustyHeader extends HTMLElement {
  connectedCallback() {
    if (this.dataset.ready) return;
    this.dataset.ready = '1';

    const clicker = h('button', { type: 'button', class: 'clicker', hidden: true, title: 'Click Trusty! Every click counts on the leaderboard.' },
      h('span', { class: 'clicker-face' }, h('img', { class: 'ink', src: FACE, alt: 'Click Trusty', width: 26, height: 26 })),
      h('span', { class: 'clicker-count' }, '0'),
      h('span', { class: 'clicker-label' }, 'clicks'));
    // Says rank ups and the daily bonus out loud: the notes that show them under the clicker are only decoration.
    const clickerNews = h('span', { class: 'sr-only', role: 'status' });

    // The mail button: payments, weekly prizes, being passed on a board and new direct messages (setupMail(), below).
    const mailToggle = h('button', { type: 'button', class: 'mail-toggle', 'aria-expanded': 'false', 'aria-controls': 'mail-panel', 'aria-label': 'Notifications' });
    mailToggle.innerHTML = ICON_MAIL;
    const mailPanel = h('div', { class: 'mail-panel', id: 'mail-panel', role: 'region', 'aria-label': 'Notifications', hidden: true });
    const mail = h('div', { class: 'mail', hidden: true }, mailToggle, mailPanel);
    // Request a feature (players, not admins): opens a dialog (scripts/core/feature-request-dialog.js). It goes
    // wherever the mail button goes, just before it.
    const idea = h('button', { type: 'button', class: 'mail-toggle idea-toggle', hidden: true, 'aria-label': 'Request a feature', title: 'Request a feature', onclick: openFeatureRequest });
    idea.innerHTML = ICON_IDEA;

    const toggle = h('button', { type: 'button', class: 'menu-toggle', 'aria-expanded': 'false', 'aria-controls': 'mobile-menu', 'aria-label': 'Open menu' });
    toggle.innerHTML = ICON_MENU;

    const desktopAccount = h('div', { class: 'account' });
    const mobileAccount = h('div', { class: 'mobile-account' });
    const menu = h('div', { class: 'mobile-menu', id: 'mobile-menu', hidden: true },
      h('div', { class: 'sheet' }, h('nav', { 'aria-label': 'Main' }, navList())),
      mobileAccount);

    this.replaceChildren(
      h('a', { class: 'skip-link', href: '#main' }, 'Skip to content'),
      h('header', { class: 'site-header' },
        h('div', { class: 'container header-inner' },
          h('a', { class: 'brand', href: '/', 'aria-label': 'Trusty da Horse — home' },
            h('img', { class: 'brand-mark ink', src: FACE, alt: '', width: 40, height: 40 }),
            h('span', { class: 'brand-name' }, 'Trusty ', h('small', null, 'da'), ' Horse')),
          h('nav', { class: 'site-nav', 'aria-label': 'Main' }, navList({ dropdowns: true })),
          h('div', { class: 'header-actions' }, clicker, clickerNews, idea, mail, desktopAccount, toggle)),
        menu));

    // The mail button sits under the name, next to the Shop (or Admin) button, while the full nav shows, so the
    // header row is no wider; with the nav in the menu it's next to the clicker instead.
    const actions = desktopAccount.parentElement;
    const fullNav = window.matchMedia('(min-width: 1240px)');
    const placeMail = () => {
      const under = fullNav.matches ? desktopAccount.querySelector('.account-under') : null;
      if (under) { if (mail.parentElement !== under) under.append(mail); }
      else if (mail.parentElement !== actions || mail.nextElementSibling !== desktopAccount) actions.insertBefore(mail, desktopAccount);
      if (idea.nextElementSibling !== mail) mail.before(idea);
    };
    fullNav.addEventListener('change', placeMail);

    const renderAccount = () => {
      actions.insertBefore(mail, desktopAccount);
      desktopAccount.replaceChildren(...accountContent());
      mobileAccount.replaceChildren(...accountContent({ menu: true }));
      clicker.hidden = !session.loggedIn;
      mail.hidden = !session.loggedIn;
      idea.hidden = !session.loggedIn || session.isAdmin;
      placeMail();
    };
    renderAccount();
    document.addEventListener('trusty:session', renderAccount);

    setupMenu(toggle, menu);
    this.querySelectorAll('.nav-drop').forEach(setupDropdown);
    setupClicker(clicker, clickerNews);
    setupMail(mail, mailToggle, mailPanel);
  }
}

// Mouse users get the dropdown on hover (in CSS); the caret opens it for touch and keyboard.
function setupDropdown(group) {
  const toggle = group.querySelector('.nav-drop-toggle');
  const setOpen = (open) => toggle.setAttribute('aria-expanded', String(open));
  const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';
  toggle.addEventListener('click', () => setOpen(!isOpen()));
  // Pointing at a group closes any other one opened with its caret, so two menus never overlap.
  group.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    document.querySelectorAll('.nav-drop-toggle[aria-expanded="true"]').forEach((other) => {
      if (other !== toggle) other.setAttribute('aria-expanded', 'false');
    });
  });
  group.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) { setOpen(false); toggle.focus(); }
  });
  group.addEventListener('focusout', (e) => { if (!group.contains(e.relatedTarget)) setOpen(false); });
  document.addEventListener('click', (e) => { if (isOpen() && !group.contains(e.target)) setOpen(false); });
}

function setupMenu(toggle, menu) {
  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    menu.hidden = !open;
    document.documentElement.classList.toggle('menu-open', open);
  };
  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) { setOpen(false); toggle.focus(); }
  });
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !menu.contains(e.target) && !toggle.contains(e.target)) setOpen(false);
  });
  // Close the menu once the window is wide enough for the full nav.
  window.addEventListener('resize', () => { if (!menu.hidden && getComputedStyle(toggle).display === 'none') setOpen(false); });
}

const clicksWord = (n) => `${fmt(n)} ${n === 1 ? 'click' : 'clicks'}`;

// What the tooltip and notes say about Trusty being tired after `n` presses today (CLICKER in scripts/rewards/milestones.js).
function tiredLine(n) {
  const state = tiredness(n);
  if (state === 'done') return `Trusty’s worn out: that’s today’s ${fmt(CLICKER.max)} clicks. Clicking pays again from midnight Eastern.`;
  if (state === 'tired') return `Trusty’s tired: only 1 in every ${CLICKER.every} clicks counts until midnight Eastern (${clicksWord(CLICKER.max - pressesPaid(n))} left today).`;
  return null;
}

// The clicker's tooltip: the player's click rank, how far the next one is, the daily bonus while it waits, and
// whether Trusty's tired.
function clickerTitle(count, daily, pressed = 0) {
  const rank = rankFor(count);
  const next = nextRank(count);
  return [
    'Click Trusty!',
    rank ? `Rank: ${rank.name}.` : null,
    next ? `${clicksWord(next.at - count)} to ${next.name}.` : 'That’s the top rank!',
    daily && daily.ready ? `Today’s first click earns a +${fmt(daily.next)} bonus.` : null,
    tiredLine(pressed),
  ].filter(Boolean).join(' ');
}

// The highest click rank (its `at`) this device has shown the logged-in player, or null if it never has. Kept
// in memory too, for when storage is blocked.
let rankShown = null;
function shownRank() {
  if (lsGet(LS_RANK_OWNER) === session.username) {
    const at = Number(lsGet(LS_RANK));
    if (Number.isFinite(at)) return at;
  }
  return rankShown && rankShown.name === session.username ? rankShown.at : null;
}
function rememberRank(at) {
  rankShown = { name: session.username, at };
  lsSet(LS_RANK_OWNER, session.username);
  lsSet(LS_RANK, String(at));
}

function setupClicker(button, news) {
  const countEl = button.querySelector('.clicker-count');
  const face = button.querySelector('.clicker-face');
  const dailyBadge = h('span', { class: 'clicker-daily', 'aria-hidden': 'true', hidden: true });
  button.append(dailyBadge);
  // Shown count = highest total the server has reported + clicks the server hasn't answered for yet (waiting to
  // be sent or on their way).
  let serverCount = 0;
  let inFlight = 0;
  let loaded = false;
  // The daily bonus as GET /api/clicks last told it ({ ready, streak, next }), and the day that was.
  let daily = null;
  let dailyDay = null;
  // Today's presses as the server last counted them ({ day, n }), and presses whose POST hasn't answered yet:
  // together they say whether the next press pays (Trusty gets tired, CLICKER in scripts/rewards/milestones.js).
  let pressed = null;
  let pressing = 0;
  const pressedToday = () => pressesToday(pressed, dayOf());
  const render = () => {
    const count = serverCount + inFlight;
    countEl.textContent = fmt(count);
    // The ring around Trusty fills up toward the next click rank (scripts/rewards/milestones.js).
    face.style.setProperty('--progress', rankProgress(count).toFixed(3));
    button.title = clickerTitle(count, daily, pressedToday() + pressing);
    const ready = Boolean(daily && daily.ready);
    dailyBadge.hidden = !ready;
    dailyBadge.textContent = ready ? `+${fmt(daily.next)}` : '';
  };
  // Click answers can arrive out of order, so a total only ever goes up; the bank's answers are exact.
  const accept = (data) => {
    const clicks = Number(data && data.clicks) || 0;
    serverCount = data && data.exact ? clicks : Math.max(serverCount, clicks);
    const c = data && data.clicker;
    if (c && typeof c.day === 'string' && Number.isSafeInteger(c.n)) {
      // Answers can arrive out of order, so within a day the count only goes up.
      pressed = pressed && pressed.day === c.day ? { day: c.day, n: Math.max(pressed.n, c.n) } : { day: c.day, n: c.n };
    }
  };

  // +1 for a click, +N for clicks earned another way, or "Slow down!", floating up off Trusty.
  const floatUp = (text, className = 'plus-one') => {
    const el = h('span', { class: className, 'aria-hidden': 'true' }, text);
    el.addEventListener('animationend', () => el.remove());
    button.append(el);
    return el;
  };

  // Rank ups and the daily bonus get a sticky note under the clicker for a few seconds, one at a time.
  const notes = [];
  let noting = false;
  const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);
  const nextNote = () => {
    const next = notes.shift();
    noting = Boolean(next);
    if (!next) return;
    const [title, big, small] = next;
    news.textContent = next.map(sentence).join(' ');
    const note = h('span', { class: 'clicker-note', 'aria-hidden': 'true' },
      h('span', { class: 'clicker-note-title' }, title),
      h('span', { class: 'clicker-note-big' }, big),
      small);
    button.append(note);
    setTimeout(() => {
      note.classList.add('is-leaving');
      setTimeout(() => { note.remove(); nextNote(); }, 300);
    }, NOTE_MS);
  };
  const showNote = (title, big, small) => {
    notes.push([title, big, small]);
    if (!noting) nextNote();
  };

  // Reaching a new click rank gets a note and a spin, once per rank: winning back clicks lost on a bet doesn't
  // count again. The first time this device sees a player, the note just says which rank they're at.
  let spinTimer;
  const checkRank = () => {
    if (!session.loggedIn) return;
    const rank = rankFor(serverCount);
    const at = rank ? rank.at : 0;
    const before = shownRank();
    if (before !== null && at <= before) return;
    rememberRank(at);
    if (!rank) return;
    const next = nextRank(serverCount);
    if (before === null) {
      showNote('Your click rank', rank.name, next ? `${clicksWord(next.at - serverCount)} to ${next.name}` : 'That’s the top rank!');
      return;
    }
    showNote('Rank up!', rank.name, next ? `Next: ${next.name} at ${fmt(next.at)} clicks` : 'That’s the top rank!');
    button.classList.add('is-ranking-up');
    clearTimeout(spinTimer);
    spinTimer = setTimeout(() => button.classList.remove('is-ranking-up'), 1200);
  };

  // Once a press shows Trusty is tired (or done for the day), a note says so, once per page for each.
  let toldTired = 'fresh';
  const checkTired = () => {
    const state = tiredness(pressedToday());
    if (state === toldTired) return;
    const was = toldTired;
    toldTired = state;
    if (state === 'tired' && was === 'fresh') showNote('Trusty’s tired', `1 click in ${CLICKER.every}`, `${fmt(CLICKER.full)} today! Full clicks again at midnight Eastern`);
    else if (state === 'done') showNote('Trusty’s worn out', 'That’s today’s clicks', 'Clicking pays again from midnight Eastern');
  };

  // The day's first click came back with the daily bonus (api/clicks.js pays it).
  const gotDaily = (bonus) => {
    const added = Number(bonus.added) || 0;
    const streak = Number(bonus.streak) || 1;
    if (added <= 0) return;
    daily = { ready: false, streak, next: dailyBonus(streak + 1) };
    floatUp(`+${fmt(added)}`);
    showNote('Daily bonus!', `+${clicksWord(added)}`,
      streak > 1 ? `${fmt(streak)} days in a row. Tomorrow: +${fmt(dailyBonus(streak + 1))}` : `Come back tomorrow for +${fmt(dailyBonus(2))}`);
  };

  const refresh = async () => {
    try {
      const res = await fetch('/api/clicks');
      if (res.ok) {
        const data = await res.json();
        accept(data);
        const d = data && data.daily;
        daily = d && typeof d.ready === 'boolean' ? { ready: d.ready, streak: Number(d.streak) || 0, next: Number(d.next) || 0 } : null;
        dailyDay = dayOf();
        checkRank();
        // The Item Shop's theme and name style they have on, which may have changed on another device.
        if (data && data.shop && typeof data.shop === 'object') {
          applyTheme(data.shop.theme);
          setOwnStyle(data.shop.style, { founder: data.shop.founder === true });
          if (Object.hasOwn(data.shop, 'avatar')) setOwnAvatar(data.shop.avatar);
        }
      }
    } catch { /* leave the counter at its last value */ }
    render();
  };

  const load = async () => {
    if (!session.loggedIn || loaded) return;
    loaded = true;
    const { loggedIn } = await sessionReady;
    if (!loggedIn) { loaded = false; return; }
    await refresh();
  };

  // At most PRESSES.perSecond clicks per second (api/clicks.js enforces the same limit).
  const recent = [];
  let slowNote = null;
  const tooFast = () => {
    const now = performance.now();
    while (recent.length && now - recent[0] >= 1000) recent.shift();
    if (recent.length >= PRESSES.perSecond) return true;
    recent.push(now);
    return false;
  };

  // Presses go to the server in batches (PRESSES in scripts/rewards/milestones.js): PRESSES.idle after the last
  // one, at the latest PRESSES.wait after the first one waiting, or once PRESSES.max are waiting. One request at a
  // time; presses made meanwhile wait for the next one. The day's first goes at once, so its bonus shows straight
  // away, and whatever's waiting goes when the page is hidden or left (keepalive lets it outlive the page).
  // `pressing` and `inFlight` count waiting presses too; `queued`/`queuedPaid` are just the ones not sent yet.
  let queued = 0;
  let queuedPaid = 0;
  let idleTimer = null;
  let waitTimer = null;
  let sending = false;
  const send = async (leaving = false) => {
    clearTimeout(idleTimer);
    clearTimeout(waitTimer);
    idleTimer = waitTimer = null;
    if (!queued || (sending && !leaving)) return;
    const count = queued;
    const paid = queuedPaid;
    queued = queuedPaid = 0;
    sending = true;
    try {
      const res = await fetch('/api/clicks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count }),
        keepalive: leaving,
      });
      if (res.status === 401) {
        sessionExpired();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        accept(data);
        // Only the day's first click pays the bonus, so any other click means it's been paid (in another tab, say).
        if (data && data.daily) gotDaily(data.daily);
        else if (daily && daily.ready) daily = { ...daily, ready: false };
        checkRank();
        checkTired();
      }
    } catch { /* the presses didn't land; drop them from the optimistic count */ }
    finally {
      pressing -= count;
      inFlight -= paid;
      sending = false;
      render();
    }
    // Presses made while that was on its way.
    if (queued) schedule();
  };
  const schedule = () => {
    if (queued >= PRESSES.max) { send(); return; }
    clearTimeout(idleTimer);
    idleTimer = setTimeout(send, PRESSES.idle);
    if (!waitTimer) waitTimer = setTimeout(send, PRESSES.wait);
  };

  button.addEventListener('click', () => {
    if (tooFast()) {
      if (!slowNote) {
        slowNote = floatUp('Slow down!', 'plus-one slow-down');
        slowNote.addEventListener('animationend', () => { slowNote = null; });
      }
      return;
    }
    // Whether this press pays: always while Trusty's fresh, one in CLICKER.every once he's tired.
    const pays = pressPays(pressedToday() + pressing + 1);
    pressing += 1;
    queued += 1;
    if (pays) { inFlight += 1; queuedPaid += 1; }
    render();
    floatUp(pays ? '+1' : 'z', pays ? 'plus-one' : 'plus-one is-tired');
    if (daily && daily.ready && !sending) send();
    else schedule();
  });
  const leave = () => { if (queued) send(true); };
  window.addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') leave(); });

  // Clicks earned elsewhere on the page (watching Trusty TV, finishing a Trustle) float up as +N like a click does.
  document.addEventListener('trusty:clicks', (e) => {
    accept(e.detail);
    checkRank();
    render();
    if (button.hidden || !(e.detail.added > 0)) return;
    floatUp(`+${e.detail.added}`);
  });

  // A page left open past midnight Eastern looks for the new day's bonus when it's looked at again.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && loaded && session.loggedIn && dailyDay && dailyDay !== dayOf()) refresh();
  });

  load();
  document.addEventListener('trusty:session', (e) => { if (e.detail.loggedIn) load(); });
}

/* ---------- Notifications (scripts/core/notifications.js) ---------- */

const NOTE_ICONS = { payment: '💸', weekly: '🏆', passed: '🏇', announce: '📣', request: '💡', rename: '✏️' };

// What a notification says. Names come from other players, so they're only ever text (styled like everywhere else).
function noteBody(note) {
  const who = (name) => styleName(h('strong', { class: 'mail-name' }, name), name);
  if (note.kind === 'announce') {
    return [h('span', null, h('strong', null, 'From the Trusty team: '), h('span', { class: 'mail-message' }, note.text))];
  }
  if (note.kind === 'request') {
    return [h('span', null, 'Your feature request ', h('strong', null, `“${note.title}”`), ` ${statusLine(note.status, note.payout)}`)];
  }
  if (note.kind === 'rename') {
    return [
      h('span', null, 'The Trusty team changed your username from ', h('strong', null, note.from), ' to ', who(note.to), '.'),
      note.reason ? h('span', { class: 'mail-quote' }, `Why: ${note.reason}`) : null,
    ];
  }
  if (note.kind === 'payment') {
    return [
      h('span', null, who(note.from), ` sent you ${clicksWord(note.amount)} on HayPay.`),
      note.note ? h('span', { class: 'mail-quote' }, `“${note.note}”`) : null,
    ];
  }
  const board = BOARD_LABELS[note.game];
  if (note.kind === 'weekly') {
    return [h('span', null, `You came ${ordinal(note.place)} on the ${board} weekly board and won ${clicksWord(note.prize)}!`)];
  }
  return [h('span', null, who(note.by), note.rank > BOARD_TOP
    ? ` passed you on the ${board} board and knocked you out of the top ${BOARD_TOP}.`
    : ` passed you on the ${board} board. You’re ${ordinal(note.rank)} now.`)];
}

/* ---------- The admins asking who you are (scripts/core/info-requests.js, issue #166) ---------- */

// An open request for the player's real name is a priority: it's a banner at the top of every page and pinned to the
// top of the mail panel until it's answered (POST ?action=notifications { do: 'answer' }, utils/info-requests.js).
// "Not now" hides the banner for the rest of the visit; the mail button keeps counting it.
const SS_ASK_LATER = 'trusty:ask:later';

function askForm(ask, where, onAnswered) {
  const inputId = `ask-${where}-${ask.id}`;
  const input = h('input', {
    type: 'text', id: inputId, class: 'input', maxlength: INFO.answerMax, autocomplete: 'name', required: true,
    placeholder: 'First and last name',
  });
  const send = h('button', { class: 'btn btn-sm', type: 'submit' }, 'Send');
  const status = h('p', { class: 'form-status ask-status', role: 'status' });
  const form = h('form', { class: 'ask-form', novalidate: true },
    h('label', { for: inputId }, 'Your real name'),
    h('span', { class: 'ask-row' }, input, send),
    status);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const answer = cleanAnswer(input.value);
    status.dataset.tone = 'error';
    if (!answer) { status.textContent = `Write your name (${INFO.answerMin} to ${INFO.answerMax} characters).`; input.focus(); return; }
    send.disabled = true;
    delete status.dataset.tone;
    status.textContent = 'Sending…';
    try {
      const res = await fetch('/api/leaderboard?action=notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ do: 'answer', id: ask.id, answer }),
      });
      if (res.status === 401) { sessionExpired(); return; }
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) { onAnswered(null, ask.id); return; }
      if (!res.ok) throw new Error(data.error || 'Couldn’t send it. Try again in a bit.');
      toast('Thanks! The Trusty team got your answer.', 'success');
      onAnswered(data.asks, ask.id);
    } catch (error) {
      status.dataset.tone = 'error';
      status.textContent = error.message;
      send.disabled = false;
    }
  });
  return form;
}

function askMessage(ask) {
  return [
    h('strong', null, 'The Trusty team needs to know who you are'),
    h('span', { class: 'mail-message' }, ask.message),
  ];
}

function showAskBanner(asks, onAnswered) {
  const main = document.getElementById('main');
  if (!main) return;
  main.querySelector(':scope > .ask-banner')?.remove();
  const ask = asks[0];
  let later = null;
  try { later = sessionStorage.getItem(SS_ASK_LATER); } catch { /* storage blocked */ }
  if (!ask || later === ask.id) return;
  const banner = h('section', { class: 'ask-banner', 'aria-label': 'A question from the Trusty team' },
    h('div', { class: 'container ask-inner' },
      h('span', { class: 'ask-icon', 'aria-hidden': 'true' }, '❗'),
      h('div', { class: 'ask-text' }, askMessage(ask), askForm(ask, 'banner', onAnswered)),
      h('button', {
        type: 'button', class: 'btn btn-outline btn-sm ask-later',
        onclick: () => {
          try { sessionStorage.setItem(SS_ASK_LATER, ask.id); } catch { /* it just shows again */ }
          banner.remove();
        },
      }, 'Not now')));
  // Under the event banner, if there is one.
  const event = main.querySelector(':scope > .event-banner');
  if (event) event.after(banner); else main.prepend(banner);
}

/* ---------- The admins asking you to change your username (scripts/core/name-orders.js, issue #168) ---------- */

// Another priority: a banner at the top of every page and pinned to the top of the mail panel, with a box for a new
// name, until the player picks one (a normal POST ?action=rename, utils/rename.js, which closes the order) or the
// time runs out and the admins' name goes on. "Not now" hides the banner for the visit; the mail button keeps counting it.
const SS_RENAME_LATER = 'trusty:rename:later';

function renameForm(order, where, onRenamed) {
  const inputId = `rename-${where}-${order.id}`;
  const input = h('input', {
    type: 'text', id: inputId, class: 'input', maxlength: 32, autocomplete: 'username', spellcheck: 'false', required: true,
    placeholder: 'New username',
  });
  const send = h('button', { class: 'btn btn-sm', type: 'submit' }, 'Change it');
  const status = h('p', { class: 'form-status ask-status', role: 'status' });
  const form = h('form', { class: 'ask-form rename-form', novalidate: true },
    h('label', { for: inputId }, 'Your new username'),
    h('span', { class: 'ask-row' }, input, send),
    status);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = input.value.trim();
    status.dataset.tone = 'error';
    const problem = username ? usernameProblem(username) : 'Type a new username.';
    if (problem) { status.textContent = problem; input.focus(); return; }
    if (username === session.username) { status.textContent = 'That’s already your username.'; input.focus(); return; }
    send.disabled = true;
    delete status.dataset.tone;
    status.textContent = 'Changing it…';
    try {
      const res = await fetch('/api/leaderboard?action=rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username }),
      });
      if (res.status === 401) { sessionExpired(); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Couldn’t change it. Try again in a bit.');
      sessionRenamed(data.username || username);
      toast(`Thanks! You’re ${data.username || username} now.`, 'success');
      onRenamed(order.id);
    } catch (error) {
      status.dataset.tone = 'error';
      status.textContent = error.message;
      send.disabled = false;
    }
  });
  return form;
}

function renameMessage(order) {
  return [
    h('strong', null, 'The Trusty team needs you to change your username'),
    h('span', { class: 'mail-message' }, `Why: ${order.reason}`),
    h('span', { class: 'mail-message' }, `Pick a new one by ${new Date(order.due).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} (${leftLine(order.due)}), or the team will pick one for you.`),
  ];
}

function showRenameBanner(orders, onRenamed) {
  const main = document.getElementById('main');
  if (!main) return;
  main.querySelector(':scope > .rename-banner')?.remove();
  const order = orders[0];
  let later = null;
  try { later = sessionStorage.getItem(SS_RENAME_LATER); } catch { /* storage blocked */ }
  if (!order || later === order.id) return;
  const banner = h('section', { class: 'ask-banner rename-banner', 'aria-label': 'Change your username' },
    h('div', { class: 'container ask-inner' },
      h('span', { class: 'ask-icon', 'aria-hidden': 'true' }, '✏️'),
      h('div', { class: 'ask-text' }, renameMessage(order), renameForm(order, 'banner', onRenamed)),
      h('button', {
        type: 'button', class: 'btn btn-outline btn-sm ask-later',
        onclick: () => {
          try { sessionStorage.setItem(SS_RENAME_LATER, order.id); } catch { /* it just shows again */ }
          banner.remove();
        },
      }, 'Not now')));
  // Under the event banner and the question about who you are, if there are any.
  const above = main.querySelector(':scope > .ask-banner:not(.rename-banner)') || main.querySelector(':scope > .event-banner');
  if (above) above.after(banner); else main.prepend(banner);
}

// The mail button next to the clicker: a count of what's new, and a list that opens under it. Opening it marks
// everything seen (POST ?action=notifications, utils/notifications.js); what was new stays marked until it closes.
// It counts direct message conversations with something new too (the API's `messages`, and the Messages page's
// word through setMessagesUnread()), with a link to them at the top of the list.
function setupMail(box, toggle, panel) {
  const badge = h('span', { class: 'mail-badge', 'aria-hidden': 'true', hidden: true });
  toggle.append(badge);
  const empty = h('p', { class: 'mail-empty' }, 'Loading…');
  const list = h('ol', { class: 'mail-list' });
  const messagesCount = h('span', { class: 'mail-messages-count', hidden: true });
  const messagesLink = h('a', { class: 'mail-link mail-messages', href: MESSAGES_PAGE },
    h('span', { class: 'mail-icon', 'aria-hidden': 'true' }, '💬'),
    h('span', { class: 'mail-text' }, h('strong', null, 'Messages'), h('span', { class: 'mail-when' }, 'Talk to other players one on one')),
    messagesCount);
  // The admins' open questions for the player (above), pinned to the top.
  const askList = h('ol', { class: 'mail-list mail-asks', hidden: true });
  // And the admins' order to change your username (above).
  const renameList = h('ol', { class: 'mail-list mail-asks', hidden: true });
  panel.append(h('p', { class: 'mail-title' }, 'Notifications'), renameList, askList, messagesLink, empty, list);

  let notes = [];
  let asks = [];
  let renames = [];
  let loaded = false;
  let asked = 0;
  let poller = null;
  let noteUnread = 0;
  let messageUnread = 0;
  const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';
  const count = (n) => Math.max(0, Math.floor(Number(n) || 0));

  const paintUnread = () => {
    const total = noteUnread + messageUnread + asks.length + renames.length;
    badge.hidden = !total;
    badge.textContent = total > 9 ? '9+' : String(total);
    // The label starts with the number the badge shows, so what's read out matches what's seen.
    const messages = messageUnread ? `, ${messageUnread === total ? (total === 1 ? 'a message' : 'all messages') : `${messageUnread} of them ${messageUnread === 1 ? 'a message' : 'messages'}`}` : '';
    toggle.setAttribute('aria-label', total ? `Notifications: ${total} new${messages}` : 'Notifications');
    toggle.classList.toggle('has-new', total > 0);
    messagesCount.hidden = !messageUnread;
    messagesCount.textContent = messageUnread ? `${messageUnread > 9 ? '9+' : messageUnread} new` : '';
    messagesLink.dataset.unread = messageUnread ? '1' : '';
  };
  const setUnread = (n) => { noteUnread = count(n); paintUnread(); };
  const paintAsks = () => {
    askList.hidden = !asks.length;
    askList.replaceChildren(...asks.map((ask) => h('li', { class: 'mail-item mail-ask', dataset: { kind: 'ask', unread: '1' } },
      h('div', { class: 'mail-link' },
        h('span', { class: 'mail-icon', 'aria-hidden': 'true' }, '❗'),
        h('span', { class: 'mail-text' },
          askMessage(ask),
          ask.at ? h('span', { class: 'mail-when' }, agoLine(ask.at)) : null,
          askForm(ask, 'mail', onAnswered))))));
    showAskBanner(asks, onAnswered);
    paintUnread();
  };
  const paintRenames = () => {
    renameList.hidden = !renames.length;
    renameList.replaceChildren(...renames.map((order) => h('li', { class: 'mail-item mail-ask', dataset: { kind: 'rename', unread: '1' } },
      h('div', { class: 'mail-link' },
        h('span', { class: 'mail-icon', 'aria-hidden': 'true' }, '✏️'),
        h('span', { class: 'mail-text' }, renameMessage(order), renameForm(order, 'mail', onRenamed))))));
    showRenameBanner(renames, onRenamed);
    paintUnread();
  };
  function onRenamed(id) {
    renames = renames.filter((o) => o.id !== id);
    paintRenames();
  }
  // After an answer: the API's list of what's still open (or, if it didn't say, the list without that one).
  function onAnswered(open, id) {
    asks = Array.isArray(open) ? cleanAsks(open) : asks.filter((a) => a.id !== id);
    paintAsks();
  }
  const setMessages = (n) => { messageUnread = count(n); paintUnread(); };
  document.addEventListener('trusty:messages', (e) => setMessages(e.detail));

  const render = () => {
    empty.hidden = notes.length > 0;
    if (!notes.length && loaded) {
      empty.textContent = 'Nothing yet. You’ll hear about it here when someone sends you clicks, you win a weekly board, or someone passes you on a leaderboard.';
    }
    // An announcement is just a message, so it isn't a link (noteHref() is null).
    list.replaceChildren(...notes.map((note) => h('li', { class: 'mail-item', dataset: note.read ? { kind: note.kind } : { kind: note.kind, unread: '1' } },
      h(noteHref(note) ? 'a' : 'div', noteHref(note) ? { class: 'mail-link', href: noteHref(note) } : { class: 'mail-link' },
        h('span', { class: 'mail-icon', 'aria-hidden': 'true' }, NOTE_ICONS[note.kind]),
        h('span', { class: 'mail-text' },
          note.read ? null : h('span', { class: 'sr-only' }, 'New: '),
          noteBody(note),
          note.at ? h('span', { class: 'mail-when' }, agoLine(note.at)) : null)))));
  };

  const markRead = async () => {
    if (!notes.some((n) => !n.read)) return;
    try {
      const res = await fetch('/api/leaderboard?action=notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ do: 'read', upTo: notes[0].id }),
      });
      if (res.ok) setUnread((await res.json()).unread);
    } catch { /* they stay new until next time */ }
  };

  const load = async () => {
    if (!session.loggedIn) return;
    asked = Date.now();
    try {
      const res = await fetch('/api/leaderboard?action=notifications');
      if (res.status === 401) { sessionExpired(); return; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      notes = (Array.isArray(data && data.notes) ? data.notes : []).map(cleanNote).filter(Boolean);
      // Not while the player is typing an answer: that would throw away what they typed.
      const typing = document.activeElement && document.activeElement.closest && document.activeElement.closest('.ask-form');
      if (!typing) {
        const next = cleanAsks(data && data.asks);
        if (next.map((a) => a.id).join() !== asks.map((a) => a.id).join()) { asks = next; paintAsks(); }
        const nextRenames = cleanOrders(data && data.renames);
        if (nextRenames.map((o) => o.id).join() !== renames.map((o) => o.id).join()) { renames = nextRenames; paintRenames(); }
      }
      loaded = true;
      setUnread(data.unread);
      if (data.messages !== undefined) setMessages(data.messages);
      render();
      if (isOpen()) markRead();
    } catch {
      if (!notes.length) empty.textContent = 'Couldn’t get your notifications. Try again in a bit.';
    }
  };

  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
    if (open) {
      render();
      load();
    } else if (notes.some((n) => !n.read)) {
      // Seen now: they lose their "new" mark for next time.
      notes = notes.map((n) => ({ ...n, read: true }));
      render();
    }
  };
  toggle.addEventListener('click', () => setOpen(!isOpen()));
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) { setOpen(false); toggle.focus(); }
  });
  document.addEventListener('click', (e) => { if (isOpen() && !box.contains(e.target)) setOpen(false); });

  // Asked on every page, then every NOTES.pollMs while the tab is looked at, and again when it's looked at after
  // a minute away.
  const start = async () => {
    if (poller || !session.loggedIn) return;
    const { loggedIn } = await sessionReady;
    if (!loggedIn || poller) return;
    poller = setInterval(() => {
      if (document.visibilityState === 'visible' && session.loggedIn && !isOpen()) load();
    }, NOTES.pollMs);
    load();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && poller && session.loggedIn && Date.now() - asked > 60 * 1000) load();
  });
  document.addEventListener('trusty:session', (e) => {
    if (e.detail.loggedIn) { start(); return; }
    clearInterval(poller);
    poller = null;
    notes = [];
    asks = [];
    paintAsks();
    renames = [];
    paintRenames();
    loaded = false;
    setUnread(0);
    setMessages(0);
    if (isOpen()) setOpen(false);
  });
  start();
}

/* ---------- Footer ---------- */

class TrustyFooter extends HTMLElement {
  connectedCallback() {
    if (this.dataset.ready) return;
    this.dataset.ready = '1';
    const col = (title, links) => h('div', { class: 'footer-col' },
      h('h2', null, title),
      h('ul', null, links.map(([label, href]) => h('li', null, h('a', { href }, label)))));

    // How many people are on the site right now (scripts/core/presence.js), once the page has settled.
    const here = h('span', { class: 'footer-here', hidden: true });
    const later = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
    later(() => import('./presence.js').then(({ onLobby }) => onLobby((state) => {
      here.hidden = false;
      here.textContent = state.here === 1 ? 'Just you here right now' : `${fmt(state.here)} people here right now`;
    })).catch(() => {}));

    this.replaceChildren(h('footer', { class: 'site-footer' },
      h('div', { class: 'container footer-inner' },
        h('div', { class: 'footer-brand' },
          h('a', { class: 'brand', href: '/' },
            h('img', { class: 'brand-mark ink', src: FACE, alt: '', width: 40, height: 40 }),
            h('span', { class: 'brand-name' }, 'Trusty ', h('small', null, 'da'), ' Horse')),
          h('p', null, 'Comics, games, and a state of the art AI horse. Drawn in the margins since 8th grade math.')),
        col('Explore', [['Comics', '/pages/comics.html'], ['Games', '/pages/games.html'], ['Daily Games', '/pages/daily.html'], ['The Casino', '/pages/casino.html'], ['Trusty Media', '/pages/media.html'], ['Trusty Tools', '/pages/tools.html']]),
        col('More', [['Leaderboards', '/pages/leaderboard.html'], ['Players', '/pages/players.html'], ['Item Shop', SHOP_PAGE], ['About Trusty', '/pages/about.html'], ['Credits', '/pages/credits.html']])),
      h('div', { class: 'container footer-bottom' },
        h('p', null, `© ${new Date().getFullYear()} Trusty Comics`, here),
        h('img', { class: 'footer-trusty ink', src: '/images/trusty/trusty-v2-176.webp', alt: '', width: 88, height: 67, loading: 'lazy' }))));
  }
}

/* ---------- Events and boosts (scripts/rewards/events.js) ---------- */

// While an admin's event is on (or coming up), a banner at the top of every page says what it boosts and until
// when (or, for one that boosts nothing, just its message). The page keeps the last event it got (trusty:event) and shows it at once, so the banner only waits for the
// API (utils/events.js, CDN-cached a minute; admins skip the CDN) on a first visit.
const LS_EVENT = 'trusty:event';

function eventBanner(event) {
  const today = dayOf();
  if (!event || event.to < today) return null;
  const on = isOn(event, today);
  return h('div', { class: 'event-banner', dataset: { state: on ? 'on' : 'soon' } },
    h('p', { class: 'container' },
      h('span', { 'aria-hidden': 'true' }, isBannerOnly(event) ? '📣 ' : on ? '🎉 ' : '📅 '),
      on ? null : 'Coming up: ',
      h('strong', null, event.name), ': ',
      // A banner with no boosts (an announcement like "Maintenance tonight") just says when.
      isBannerOnly(event) ? `${whenLine(event, today)}.` : `${perksLine(event)}, ${whenLine(event, today)}.`,
      event.text ? ` ${event.text}` : null,
      // An Item Shop sale that's on links to the shop (except on the shop itself).
      on && event.sale && !location.pathname.startsWith('/pages/shop') ? [' ', h('a', { href: '/pages/shop.html' }, 'Shop the sale')] : null));
}

function showEvent(event) {
  const main = document.getElementById('main');
  if (!main) return;
  main.querySelector(':scope > .event-banner')?.remove();
  const banner = eventBanner(event);
  if (banner) main.prepend(banner);
}

// For the admin panel after starting or ending one: the banner and the saved copy change right away.
export function eventChanged(raw) {
  const event = cleanEvent(raw);
  if (event) lsSet(LS_EVENT, JSON.stringify(event)); else lsDel(LS_EVENT);
  showEvent(event);
}

function setupEvent() {
  let saved = null;
  try { saved = cleanEvent(JSON.parse(lsGet(LS_EVENT))); } catch { /* ask the API */ }
  showEvent(saved);
  fetch(`/api/leaderboard?action=event${session.isAdmin ? '&fresh=1' : ''}`)
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then((data) => eventChanged(data && data.event))
    .catch(() => { /* keep showing the saved one */ });
}

/* ---------- Golden Trusties (scripts/rewards/golden-trusty.js) ---------- */

// Logged-in players get them everywhere but the games (one popping up mid-game would cost someone their run) and
// the account and admin pages.
const NO_GOLDEN = /^\/pages\/(games\/|auth\/|admin)/;
function loadGolden() {
  if (!session.loggedIn || NO_GOLDEN.test(location.pathname)) return;
  const later = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
  later(() => import('../rewards/golden-trusty.js').then(({ startGolden }) => startGolden()).catch(() => {}));
}

/* ---------- Web analytics (utils/analytics.js) ---------- */

// One page view for the admins' web analytics, counted like Vercel Web Analytics: no cookies and nothing kept on
// this device, just the page, where the visitor came from and (on the server) their browser and country. Automated
// browsers (the smoke test, crawlers) aren't counted. It never holds the page up and a failure is ignored.
function countView() {
  if (navigator.webdriver || !/^https?:$/.test(location.protocol)) return;
  const path = document.querySelector('main.notfound') ? '/404.html' : location.pathname;
  const body = JSON.stringify({
    path,
    ref: document.referrer || '',
    utm: new URLSearchParams(location.search).get('utm_source') || '',
  });
  const send = () => fetch('/api/leaderboard?action=view', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true, credentials: 'same-origin',
  }).catch(() => {});
  if (window.requestIdleCallback) requestIdleCallback(send, { timeout: 2000 });
  else setTimeout(send, 500);
}

customElements.define('trusty-header', TrustyHeader);
customElements.define('trusty-footer', TrustyFooter);
document.documentElement.dataset.auth = session.loggedIn ? 'in' : 'out';
// Every page's head puts the theme on before it draws; this covers a page without that line.
if (session.loggedIn) applyTheme(lsGet(LS_THEME));
else applyTheme(null);
setupEvent();
startSketch();
countView();
sessionReady.then(({ loggedIn }) => { if (loggedIn) loadGolden(); });
document.addEventListener('trusty:session', (e) => { if (e.detail.loggedIn) loadGolden(); });

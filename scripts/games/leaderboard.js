// Fetch + render the leaderboards. Names and drawings come from other users, so everything
// is built with DOM APIs (never innerHTML) and drawings must be PNG data URLs.
import { h, fmt, session, sessionExpired, loginHref, profileHref, styleName, avatarFor } from '/scripts/core/site.js';
import { referenceCanvas } from '/scripts/games/draw-reference.js';
import { rankFor, rankLevel } from '/scripts/rewards/milestones.js';

const PNG_PREFIX = 'data:image/png;base64,';
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export function safeDrawing(src) {
  return typeof src === 'string' && src.startsWith(PNG_PREFIX) && BASE64.test(src.slice(PNG_PREFIX.length)) ? src : null;
}

export const BOARDS = {
  clicks: {
    url: '/api/leaderboard',
    label: 'Top Clickers',
    normalize: (e) => ({ name: e.username, score: e.clicks }),
    format: (n) => fmt(n),
    unit: 'clicks',
  },
  flappy: {
    url: '/api/flappy-api',
    label: 'Flappy Trusty',
    normalize: (e) => ({ name: e.name, score: e.score }),
    format: (n) => fmt(n),
    unit: 'points',
  },
  draw: {
    url: '/api/draw-api?action=get_leaderboard',
    label: 'Draw Trusty',
    normalize: (e) => ({ name: e.name, score: e.score, drawing: safeDrawing(e.drawing), id: e.id, at: e.at }),
    format: (n) => `${fmt(n)}%`,
    unit: 'accuracy',
  },
  trustis: {
    url: '/api/leaderboard?action=trustis',
    label: 'Trustis',
    normalize: (e) => ({ name: e.name, score: e.score }),
    format: (n) => fmt(n),
    unit: 'points',
  },
  snake: {
    url: '/api/leaderboard?action=snake',
    label: 'Trusty Snake',
    normalize: (e) => ({ name: e.name, score: e.score }),
    format: (n) => fmt(n),
    unit: 'snacks',
  },
  run: {
    url: '/api/leaderboard?action=run',
    label: 'Trusty Run',
    normalize: (e) => ({ name: e.name, score: e.score }),
    format: (n) => fmt(n),
    unit: 'points',
  },
};

// The boards are kept by Vercel's CDN for a few seconds (utils/cache.js). `fresh` skips it: right after saving a
// score, so the player's new one is on the board.
export async function fetchBoard(key, { fresh = false } = {}) {
  const board = BOARDS[key];
  const res = await fetch(fresh ? `${board.url}${board.url.includes('?') ? '&' : '?'}fresh=1` : board.url);
  if (!res.ok) throw new Error(`Leaderboard request failed (${res.status})`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Unexpected leaderboard response');
  return data.map((raw) => cleanEntry(board.normalize(raw || {})));
}

function cleanEntry(entry) {
  const named = typeof entry.name === 'string' && entry.name.trim() !== '';
  return {
    ...entry,
    name: named ? entry.name : 'Anonymous',
    profile: named ? profileHref(entry.name) : null,
    score: Number(entry.score) || 0,
  };
}

// This week's boards for every game (utils/weekly.js, rules in scripts/games/weekly.js): { week, ends, settings,
// boards: { [game]: { players, entries, last } } }. Weekly entries have no drawings, just names and scores.
export async function fetchWeekly({ fresh = false, admin = false } = {}) {
  const res = await fetch(`/api/leaderboard?action=weekly${admin ? '&admin=1' : fresh ? '&fresh=1' : ''}`);
  if (!res.ok) {
    const error = new Error(`Weekly boards request failed (${res.status})`);
    error.status = res.status;
    throw error;
  }
  const data = await res.json();
  if (!data || typeof data.boards !== 'object' || !data.settings) throw new Error('Unexpected weekly response');
  for (const board of Object.values(data.boards)) {
    board.entries = (Array.isArray(board.entries) ? board.entries : []).map((e) => cleanEntry({ ...e, name: e && e.name, score: e && e.score }));
    board.players = Number(board.players) || 0;
  }
  return data;
}

const isMe = (entry) => session.loggedIn && session.username && entry.name === session.username;

// A name links to that player's profile page, in the font, color and highlight they picked in the Item Shop.
function nameTag(entry, className) {
  return entry.profile
    ? styleName(h('a', { class: className, href: entry.profile, title: `${entry.name}'s profile` }, entry.name), entry.name)
    : h('span', { class: className, title: entry.name }, entry.name);
}

// A player's click rank (scripts/rewards/milestones.js) as a badge, or nothing before the first one.
export function rankBadge(clicks) {
  const rank = rankFor(clicks);
  return rank ? h('span', { class: 'rank-badge', title: rank.name, dataset: { level: rankLevel(rank) } }, rank.name) : null;
}

// The clicks board's top three get a gold, silver or bronze $ next to their name, there and on their profile.
const CLICK_ICONS = [
  { src: '/images/leaderboard/goldClick.webp', width: 99, height: 128, label: '#1 on the clicks board' },
  { src: '/images/leaderboard/silverClick.webp', width: 98, height: 128, label: '#2 on the clicks board' },
  { src: '/images/leaderboard/bronzeClick.webp', width: 98, height: 128, label: '#3 on the clicks board' },
];

export function clickIcon(place) {
  const icon = CLICK_ICONS[place - 1];
  return icon ? h('img', { class: 'board-icon', src: icon.src, width: icon.width, height: icon.height, alt: icon.label, title: icon.label }) : null;
}

// A name with its place's icon after it, on boards that have icons.
function nameWithIcon(entry, className, key, place) {
  const icon = key === 'clicks' ? clickIcon(place) : null;
  return icon ? h('span', { class: 'name-with-icon' }, nameTag(entry, className), icon) : nameTag(entry, className);
}

function drawingThumb(entry, className) {
  if (!entry.drawing) return h('span', { class: `${className} board-thumb-empty`, 'aria-hidden': 'true' });
  return h('button', {
    type: 'button',
    class: className,
    'aria-label': `View ${entry.name}'s drawing`,
    onclick: () => openDrawing(entry),
  }, h('img', { src: entry.drawing, alt: '', loading: 'lazy' }));
}

// `thumbs`: show Draw Trusty's drawings (the weekly boards have none); every other row shows the player's profile
// picture (avatarFor() in scripts/core/site.js) instead.
export function renderList(list, entries, { key, startRank = 1, thumbs = key === 'draw' }) {
  const board = BOARDS[key];
  list.replaceChildren(...entries.map((entry, i) => {
    const rank = startRank + i;
    return h('li', {
      class: `board-row${thumbs ? ' has-thumb' : ' has-avatar'}${isMe(entry) ? ' is-me' : ''}`,
      dataset: { rank },
    },
    h('span', { class: 'board-rank' }, rank),
    thumbs ? drawingThumb(entry, 'board-thumb') : avatarFor(entry.profile ? entry.name : '', { className: 'board-avatar' }),
    key === 'clicks' ? h('span', { class: 'board-who' }, nameWithIcon(entry, 'board-name', key, rank), rankBadge(entry.score)) : nameTag(entry, 'board-name'),
    h('span', { class: 'board-score' }, board.format(entry.score)));
  }));
}

export function renderPodium(container, entries, { key }) {
  const board = BOARDS[key];
  if (!entries.length) {
    container.replaceChildren(h('p', { class: 'podium-empty' }, 'No scores yet. Be the first!'));
    return;
  }
  container.replaceChildren(h('ol', { class: 'podium', 'aria-label': `${board.label} top three` },
    entries.slice(0, 3).map((entry, i) => h('li', { class: `podium-spot place-${i + 1}${isMe(entry) ? ' is-me' : ''}` },
      key === 'draw' ? drawingThumb(entry, 'podium-thumb') : avatarFor(entry.profile ? entry.name : '', { className: 'podium-avatar' }),
      nameWithIcon(entry, 'podium-name', key, i + 1),
      key === 'clicks' ? rankBadge(entry.score) : null,
      h('span', { class: 'podium-score' }, board.format(entry.score)),
      h('span', { class: 'podium-block', 'aria-label': `Rank ${i + 1}` }, i + 1)))));
}

export function renderStatus(list, message, tone) {
  list.replaceChildren(h('li', { class: tone === 'error' ? 'board-error' : 'board-empty' }, message));
}

export function renderSkeleton(list, rows = 7) {
  list.replaceChildren(...Array.from({ length: rows }, () => h('li', { class: 'skeleton-row', 'aria-hidden': 'true' })));
}

/* ---------- Drawing viewer ---------- */

let viewer;
let overlaySrc;
// Drawings reported from this page (and ones still being sent), as reportKey()s.
const reported = new Set();
const reporting = new Set();

function fileSafe(text) {
  return String(text).replace(/[^a-z0-9_-]+/gi, '_').slice(0, 40) || 'artist';
}

// Which exact drawing this is (the board and profile APIs send `id` and `at`; see utils/moderation.js).
// Without them there's nothing to report.
const reportKey = (entry) => (typeof entry.id === 'string' && typeof entry.at === 'string' ? `${entry.id}:${entry.at}` : null);

function setReportStatus(message = '', tone = 'info') {
  viewer.status.dataset.tone = tone;
  viewer.status.replaceChildren(...[message].flat().filter(Boolean));
}

function showReportButton(entry) {
  const key = reportKey(entry);
  const done = reported.has(key);
  viewer.report.hidden = !key || (session.loggedIn && entry.name === session.username);
  viewer.report.disabled = done || reporting.has(key);
  viewer.report.textContent = done ? 'Reported' : 'Report';
}

// Anyone logged in can report someone else's drawing to the admins, once.
async function reportDrawing() {
  const entry = viewer.entry;
  const key = reportKey(entry);
  if (!key || reported.has(key) || reporting.has(key)) return;
  if (!session.loggedIn) {
    setReportStatus(['Log in to report drawings. ', h('a', { href: loginHref() }, 'Log in')], 'info');
    return;
  }
  if (!confirm(`Report ${entry.name}’s drawing to the admins? Only report drawings that don’t belong on the site.`)) return;

  reporting.add(key);
  showReportButton(entry);
  setReportStatus('Sending your report…', 'info');
  let message = 'Couldn’t reach the server. Check your connection and try again.';
  let tone = 'error';
  try {
    const res = await fetch('/api/draw-api?action=report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: entry.id, at: entry.at }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      sessionExpired();
      message = ['Your login expired. ', h('a', { href: loginHref() }, 'Log in again'), ' to report drawings.'];
    } else if (res.ok) {
      reported.add(key);
      message = res.status === 201 ? 'Thanks! The admins will take a look.' : 'You already reported this drawing.';
      tone = 'success';
    } else {
      message = data.error || 'Couldn’t send your report. Try again?';
    }
  } catch { /* keep the connection message */ }
  reporting.delete(key);
  // The viewer may be showing a different drawing by now.
  if (reportKey(viewer.entry) !== key) return;
  setReportStatus(message, tone);
  showReportButton(entry);
}

export function openDrawing(entry) {
  if (!entry.drawing) return;
  overlaySrc ||= referenceCanvas(6).toDataURL('image/png');

  if (!viewer) {
    const title = h('h2', { id: 'drawing-title' });
    const art = h('img', { alt: '' });
    const overlay = h('img', { class: 'drawing-overlay', src: overlaySrc, alt: '', hidden: true });
    const toggle = h('button', { type: 'button', class: 'btn btn-outline btn-sm', 'aria-pressed': 'false' }, 'Show the real Trusty');
    const download = h('a', { class: 'btn btn-sm', download: 'trusty-drawing.png' }, 'Download PNG');
    const report = h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: reportDrawing }, 'Report');
    const status = h('p', { class: 'form-status drawing-status', role: 'status' });
    const close = h('button', { type: 'button', class: 'btn btn-ghost btn-icon', 'aria-label': 'Close' }, '✕');
    const dialog = h('dialog', { class: 'modal', 'aria-labelledby': 'drawing-title' },
      h('div', { class: 'modal-head' }, title, close),
      h('div', { class: 'modal-body' },
        h('div', { class: 'drawing-frame' }, art, overlay),
        h('div', { class: 'drawing-actions' }, toggle, download, report),
        status));

    toggle.addEventListener('click', () => {
      overlay.hidden = !overlay.hidden;
      toggle.setAttribute('aria-pressed', String(!overlay.hidden));
      toggle.textContent = overlay.hidden ? 'Show the real Trusty' : 'Hide the real Trusty';
    });
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    document.body.append(dialog);
    viewer = { dialog, title, art, overlay, toggle, download, report, status };
  }

  viewer.entry = entry;
  setReportStatus();
  showReportButton(entry);

  const board = BOARDS.draw;
  viewer.title.textContent = `${entry.name}'s masterpiece (${board.format(entry.score)})`;
  viewer.art.src = entry.drawing;
  viewer.art.alt = `${entry.name}'s drawing of Trusty`;
  viewer.overlay.hidden = true;
  viewer.toggle.setAttribute('aria-pressed', 'false');
  viewer.toggle.textContent = 'Show the real Trusty';
  viewer.download.href = entry.drawing;
  viewer.download.download = `${fileSafe(entry.name)}_Trusty_${entry.score}pct.png`;
  viewer.dialog.showModal();
}

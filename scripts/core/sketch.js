// Hand-drawn touches for every page (site.js loads it): the wobbly-ink SVG filters that styles/stylesheet.css puts
// on cards, panels and buttons once html.sketchy is set, and doodles in the margins of notebook sheets. All of it is
// decoration: nothing here changes what's on a page or what can be pressed.

const NS = 'http://www.w3.org/2000/svg';

// Each filter bends the whole box a pixel or two with noise (feDisplacementMap), then lays the untouched box back
// over everything but its outer edge (the alpha eroded by `edge`), so only the border and shadow wobble. Three
// seeds of each, for the hover "boil".
function filter(id, seed, { edge, scale, freq, y }) {
  return `<filter id="${id}" x="-15%" y="${-y}%" width="130%" height="${100 + 2 * y}%" color-interpolation-filters="sRGB">`
    + `<feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="2" seed="${seed}" result="noise"/>`
    + `<feDisplacementMap in="SourceGraphic" in2="noise" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="bent"/>`
    + `<feMorphology in="SourceAlpha" operator="erode" radius="${edge}" result="core"/>`
    + `<feComposite in="SourceGraphic" in2="core" operator="in" result="inside"/>`
    + '<feMerge><feMergeNode in="bent"/><feMergeNode in="inside"/></feMerge></filter>';
}

function addFilters() {
  if (document.getElementById('sketch-filters')) return;
  const box = { edge: 7, scale: 4.5, freq: 0.022, y: 15 };
  const btn = { edge: 5, scale: 3.2, freq: 0.04, y: 35 };
  const svg = document.createElementNS(NS, 'svg');
  svg.id = 'sketch-filters';
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  // A fixed string with no page or user data in it.
  svg.innerHTML = '<defs>'
    + filter('sketch-box-a', 3, box) + filter('sketch-box-b', 11, box) + filter('sketch-box-c', 27, box)
    + filter('sketch-btn-a', 5, btn) + filter('sketch-btn-b', 17, btn) + filter('sketch-btn-c', 41, btn)
    + '</defs>';
  document.body.prepend(svg);
  document.documentElement.classList.add('sketchy');
}

/* ---------- Margin doodles ---------- */

// Pictures of Trusty from images/ that can turn up in a margin. To add one, put the file in images/trusty/ and add
// a line here with its real width and height; it's shown 54px wide, so a small WebP copy is plenty. Line art on
// white works best: it's multiplied into the paper like the site's other .ink drawings.
const TRUSTY_PICTURES = [
  { src: '/images/trusty/trusty-v2-176.webp', width: 176, height: 134 }, // classic Trusty
  { src: '/images/trusty/seahorse-768.webp', width: 768, height: 587 }, // Seahorse Trusty
];
const PICTURE_WIDTH = 54;
const TRUSTY_CHANCE = 0.4; // how often a sheet's first doodle is a picture of Trusty

// 40×40 pen strokes, a little uneven on purpose.
const DOODLES = [
  // star
  'M20 4.5 L24.2 15.6 L35.6 16.1 L26.6 23.2 L29.9 34.6 L20.3 27.8 L10.4 34.2 L13.8 22.9 L4.6 15.8 L16.2 15.4 L20.6 5.6',
  // spiral
  'M20.5 20 c0-2.2 3.2-2.2 3.2 0.3 c0 4-6.4 4.2-6.6 -0.2 c-0.2-6 9.6-6.6 9.8 0.2 c0.2 8-13 8.6-13.2 -0.4 c-0.2-10 16.4-10.8 16.6 0.6',
  // heart
  'M20 33.5 C 8 25 3.5 16.5 8.6 10.4 C 12.6 5.8 18 7.6 20 13 C 22 7.4 27.6 5.6 31.6 10.2 C 36.6 16.4 31.6 25 20.4 33.2',
  // lightning bolt
  'M23.5 3.8 L11.6 22.2 L20.2 22 L15.8 36.2 L29.2 16 L20.8 16.3 L23.8 4.4',
  // smiley
  'M33.6 20 a13.6 13.6 0 1 0 -0.4 2 M15 15.4 v3 M24.6 15 v3 M13.2 23.6 q6.8 7 13.8 -0.6',
  // squiggly arrow
  'M5 31 C 11 12, 22 33, 31.5 11.5 M25.4 12.6 L31.8 10.6 L33.4 17.2',
  // cloud
  'M9.6 28.6 a5.6 5.6 0 0 1 0.8 -11 a7.6 7.6 0 0 1 14.4 -2.6 a6.2 6.2 0 0 1 6.4 8.4 a3.8 3.8 0 0 1 -1.2 5.4 Z',
];
const INKS = ['', 'blue', 'red'];
const SIZE = 42; // a pen doodle's box, and the most room a doodle takes up and down
const pick = (list) => list[Math.floor(Math.random() * list.length)];

function doodleBox() {
  const el = document.createElement('span');
  el.setAttribute('aria-hidden', 'true');
  el.style.setProperty('--doodle-tilt', `${Math.round(Math.random() * 30 - 15)}deg`);
  return el;
}

function penDoodle(d) {
  const el = doodleBox();
  el.className = `doodle ${pick(INKS)}`.trim();
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('focusable', 'false');
  // One path per stroke, so each draws in on its own.
  d.split(/(?=M)/).forEach((part, i) => {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', part);
    path.setAttribute('pathLength', '1');
    path.style.setProperty('--doodle-delay', `${i * 0.18}s`);
    svg.append(path);
  });
  el.append(svg);
  return { el, width: SIZE, height: SIZE };
}

function pictureDoodle({ src, width, height }) {
  const el = doodleBox();
  el.className = 'doodle doodle-pic';
  const shown = Math.min(SIZE, Math.round(PICTURE_WIDTH * height / width));
  const w = Math.round(shown * width / height);
  el.style.width = `${w}px`;
  el.style.height = `${shown}px`;
  el.append(Object.assign(document.createElement('img'), {
    src, alt: '', width, height, loading: 'lazy', decoding: 'async',
  }));
  return { el, width: w, height: shown };
}

// The punch holes (.sheet::before) are tiled down the middle of the margin, one centred on the sheet's middle and
// then every min(a third of it, 200px) both ways. The doodles go in the gaps halfway between two holes.
function gaps(height) {
  const step = Math.min(height / 3, 200);
  const out = [];
  for (let k = -10; k <= 10; k++) {
    const y = height / 2 + (k + 0.5) * step;
    if (y - SIZE / 2 >= 12 && y + SIZE / 2 <= height - 12) out.push(y);
  }
  return out;
}

function place(sheet, items) {
  const margin = parseFloat(getComputedStyle(sheet).getPropertyValue('--margin-x')) || 0;
  const spots = gaps(sheet.clientHeight);
  // Too narrow a margin (phones) or too short a sheet: no doodles.
  const room = margin >= 48 && getComputedStyle(sheet, '::before').display !== 'none';
  items.forEach(({ el, width, height, gap }) => {
    const y = spots[gap];
    el.hidden = !room || y === undefined;
    if (el.hidden) return;
    el.style.left = `${margin / 2 - width / 2}px`;
    el.style.top = `${y - height / 2}px`;
  });
}

function addDoodles() {
  const sheets = [...document.querySelectorAll('main .sheet')];
  if (!sheets.length) return;
  const seen = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-drawn');
      seen.unobserve(e.target);
    });
  }, { threshold: 0.6 }) : null;
  const all = [];
  sheets.forEach((sheet) => {
    const count = gaps(sheet.clientHeight).length;
    if (!count) return;
    const wanted = count >= 2 && sheet.clientHeight >= 500 ? 2 : 1;
    const used = new Set();
    const shapes = [...DOODLES].sort(() => Math.random() - 0.5);
    const trusty = TRUSTY_PICTURES.length && Math.random() < TRUSTY_CHANCE;
    const items = [];
    while (items.length < wanted) {
      const gap = Math.floor(Math.random() * count);
      if (used.has(gap)) continue;
      used.add(gap);
      const item = trusty && !items.length ? pictureDoodle(pick(TRUSTY_PICTURES)) : penDoodle(shapes[items.length]);
      sheet.append(item.el);
      items.push({ ...item, gap });
      all.push(item.el);
      if (seen) seen.observe(item.el); else item.el.classList.add('is-drawn');
    }
    place(sheet, items);
    if ('ResizeObserver' in window) new ResizeObserver(() => place(sheet, items)).observe(sheet);
  });
  // Now and then one of them wiggles.
  if (all.length) {
    const el = pick(all);
    el.classList.add('wiggles');
    el.style.setProperty('--doodle-wait', `${3 + Math.round(Math.random() * 6)}s`);
  }
}

export function startSketch() {
  addFilters();
  const later = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
  later(() => addDoodles());
}

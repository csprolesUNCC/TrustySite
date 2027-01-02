// What the games with worlds share (Flappy Trusty, Trusty Run, Trusty Snake, Trustis): the way a new world slides in,
// the notes it starts with, writing that shows on any page, and the panel of worlds a player has reached. The worlds'
// own pictures are scripts/games/flappy-worlds.js (Flappy's, and the scenery in Run and Trustis),
// scripts/games/run-worlds.js and scripts/games/snake-worlds.js.

import { h } from '/scripts/core/site.js';
import { mute } from '/scripts/games/game-kit.js';

export const WIPE_MS = 750; // how long a new world takes to slide in
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
// On phones and tablets a game takes over the screen while it's played.
export const handheld = matchMedia('(pointer: coarse), (max-width: 560px)');

export const MARKER = '"Permanent Marker", "Comic Sans MS", cursive';
export const HAND = 'Caveat, "Segoe Print", cursive';

/* ---------- Sound ---------- */

let audio;
// A few notes on a little square-wave organ: `gap` seconds apart, each `length` long.
export function jingle(notes, { gap = 0.1, length = 0.22, volume = 0.07, type = 'square' } = {}) {
  if (mute.on) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    notes.forEach((note, i) => {
      const at = audio.currentTime + i * gap;
      const osc = audio.createOscillator(), gain = audio.createGain();
      osc.type = type;
      osc.frequency.value = note;
      gain.gain.setValueAtTime(volume, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + length);
      osc.connect(gain).connect(audio.destination);
      osc.start(at);
      osc.stop(at + length + 0.02);
    });
  } catch { /* no Web Audio */ }
}

/* ---------- Drawing ---------- */

// Draws `next` over what's already there, coming in from the right behind a torn paper edge. `done` is 0 to 1 and
// `view` the part of the world on screen ({ x0, x1, y0, y1 }).
export function tearIn(ctx, view, done, next) {
  const edge = view.x1 - (view.x1 - view.x0 + 30) * (1 - (1 - done) ** 2);
  const tear = (shift) => {
    ctx.beginPath();
    ctx.moveTo(view.x1 + 20, view.y0 - 20);
    for (let y = view.y0 - 20, i = 0; y < view.y1 + 34; y += 17, i++) ctx.lineTo(edge + shift + [0, 9, 3, 13, 5][i % 5], y);
    ctx.lineTo(view.x1 + 20, view.y1 + 34);
    ctx.closePath();
  };
  tear(-9);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.save();
  tear(0);
  ctx.clip();
  next();
  ctx.restore();
}

// Writing that shows on any world: ink with a white edge.
export function write(ctx, text, x, y, font, color, edge) {
  ctx.font = font;
  ctx.lineJoin = 'round';
  ctx.lineWidth = edge;
  ctx.strokeStyle = '#fdfbf4';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/* ---------- The Worlds panel ---------- */

// Fills `list` with a little picture of each world reached (going by `best`, a new one every `every` points) and how
// many points the rest are at. `draw(i)` makes world i's picture, a canvas.
export function renderWorldList(list, worlds, { best, every, unit = 'points', draw }) {
  const reached = worlds.filter((_, i) => best >= i * every).length;
  if (list.dataset.reached === String(reached)) return;
  list.dataset.reached = String(reached);
  list.replaceChildren(...worlds.map((world, i) => {
    if (i >= reached) return h('li', { class: 'is-locked' }, h('span', { class: 'world-pic', 'aria-hidden': 'true' }, '?'), h('span', {}, `${(i * every).toLocaleString('en-US')} ${unit}`));
    const pic = draw(i);
    pic.className = 'world-pic';
    pic.setAttribute('aria-hidden', 'true');
    return h('li', {}, pic, h('span', {}, world.name));
  }));
}

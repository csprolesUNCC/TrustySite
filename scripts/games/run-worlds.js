// What Trusty Run looks like: a new world every 200 points, with Flappy Trusty's scenery (flappy-worlds.js) and its
// own things to jump and duck. Only pictures: the rules are in pages/games/run.html, and everything in Trusty's way has
// to fill the same box a pencil or a paper plane does, or scores stop being comparable.

import { WORLDS, worldAt, prepare, drawWorld, moveBits, seeded, ink, circle, oval, line, box, INK, TAU } from '/scripts/games/flappy-worlds.js';
import { offscreen } from '/scripts/games/game-kit.js';
import { H as FLOOR } from '/scripts/games/flappy-engine.js';

export const EVERY = 200; // points to a world
export const W = 800, H = 400, GROUND = 332; // the page Trusty runs along, in world units
const POST_W = 20, FLYER_W = 54;
const pen = { width: 2.4 };

/* ---------- What the screen shows ---------- */

// Fits the page to a canvas of any shape. Every screen sees exactly as far ahead as the original's 800: a tall one has
// more sky and ground, a wide one more behind Trusty.
export function fitRun(width, height) {
  const scale = Math.min(width / 776, height / H);
  const w = width / scale, h = height / scale;
  const y0 = -(h - H) * 0.6;
  return { scale, w, h, x0: W - w, x1: W, y0, y1: y0 + h };
}

// The scenery is drawn in Flappy's units, standing on its floor, as big as the sky has room for.
function sceneryView(view) {
  const size = Math.max(0.7, Math.min(1.5, (GROUND - view.y0) / 600));
  const v = { x0: view.x0 / size, x1: view.x1 / size, y0: FLOOR - (GROUND - view.y0) / size, y1: FLOOR + (view.y1 - GROUND) / size };
  return { ...v, w: v.x1 - v.x0, h: v.y1 - v.y0, size };
}

/* ---------- Things to jump ---------- */

// Each draws one post standing at 0, 0: POST_W wide, `h` tall, its top at -h. The top 12 are forgiving, so a point or a
// flame goes there.
const POSTS = {
  notebook(g, h) {
    const t = 16 - h;
    box(g, 0, t, 20, h - 16, { fill: '#ffd34d', ...pen });
    box(g, 0, -10, 20, 10, { fill: '#f29bab', ...pen });
    box(g, 0, -16, 20, 6, { fill: '#c9ccd3', ...pen });
    line(g, [[10, t + 4], [10, -20]], pen);
    line(g, [[0, t], [10, -h], [20, t], [0, t]], { fill: '#f3d9b1', ...pen });
    line(g, [[6.4, 6 - h], [10, -h], [13.6, 6 - h], [6.4, 6 - h]], { fill: INK, width: 1 });
  },
  pasture(g, h) { // fence posts
    line(g, [[1, 0], [1, 9 - h], [10, -h], [19, 9 - h], [19, 0], [1, 0]], { fill: '#a8703f', ...pen });
    line(g, [[14, 10 - h], [14, -4]], { stroke: '#7b4b26', width: 2 });
    line(g, [[6, 16 - h], [6, -h * 0.5]], { stroke: '#c99058', width: 2 });
    oval(g, 10, -h * 0.4, 3, 4.5, { fill: '#7b4b26', width: 1.4 });
    line(g, [[-2, 0], [1, -9], [4, 0], [8, -7], [11, 0], [16, -10], [19, 0], [22, -6], [23, 0]], { fill: '#63ad43', width: 1.8 });
  },
  sea(g, h, seed) { // coral
    ink(g, { fill: '#ff7f8f', ...pen }, () => g.roundRect(1, -h, 18, h + 1, [9, 9, 0, 0]));
    const r = seeded(seed + 3);
    for (let y = 12 - h; y < -4; y += 9) circle(g, 5 + r() * 10, y, 1.6 + r() * 2, { fill: r() < 0.5 ? '#ffd3d4' : '#c93e5d', stroke: null });
  },
  space(g, h) { // beacons
    box(g, 2, 14 - h, 16, h - 14, { fill: '#dbe1ec', ...pen });
    g.save();
    g.beginPath(); g.rect(3, 15 - h, 14, h - 16); g.clip();
    for (let y = 4 - h; y < 10; y += 18) line(g, [[-2, y + 12], [22, y]], { stroke: '#ff9d2e', width: 7 });
    g.restore();
    box(g, 0, -7, 20, 7, { fill: '#7f889c', ...pen });
    ink(g, { fill: '#ff4d5e', ...pen }, () => { g.moveTo(3, 14 - h); g.quadraticCurveTo(3, -h, 10, -h); g.quadraticCurveTo(17, -h, 17, 14 - h); g.closePath(); });
    circle(g, 7.5, 7 - h, 1.8, { fill: '#fff', stroke: null });
  },
  desert(g, h) { // cactuses
    ink(g, { fill: '#4c9f57', ...pen }, () => g.roundRect(1, 4 - h, 18, h - 3, [9, 9, 0, 0]));
    for (const [x, c] of [[6.5, '#83cb80'], [13.5, '#2f7540']]) line(g, [[x, 15 - h], [x, -3]], { stroke: c, width: 1.8 });
    for (let y = 20 - h, i = 0; y < -6; y += 9, i++) { const x = i % 2 ? 3.5 : 10; line(g, [[x - 2, y - 2], [x, y], [x + 2, y - 2]], { stroke: '#fdf6d8', width: 1.5 }); }
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; circle(g, 10 + Math.cos(a) * 3.6, 5 - h + Math.sin(a) * 3.6, 2.8, { fill: '#ff6fa3', width: 1.2 }); }
    circle(g, 10, 5 - h, 2, { fill: '#ffd23f', stroke: null });
  },
  neon(g, h) {
    ink(g, { fill: '#150a33', stroke: '#0a0418', width: 3 }, () => g.roundRect(1, 1 - h, 18, h, [6, 6, 0, 0]));
    for (const [width, stroke] of [[6, 'rgba(61,245,255,.35)'], [2.4, '#c9fbff']]) ink(g, { stroke, width }, () => { g.moveTo(4, 0); g.lineTo(4, 7 - h); g.quadraticCurveTo(4, 4 - h, 7, 4 - h); g.lineTo(13, 4 - h); g.quadraticCurveTo(16, 4 - h, 16, 7 - h); g.lineTo(16, 0); });
    for (let y = 18 - h; y < -4; y += 12) line(g, [[7.5, y + 4], [10, y], [12.5, y + 4]], { stroke: '#ff8be6', width: 2.2 });
  },
  snow(g, h) { // candy canes, with snow on
    const shape = () => g.roundRect(1, 2 - h, 18, h - 1, [7, 7, 0, 0]);
    ink(g, { fill: '#fff', stroke: null }, shape);
    g.save();
    g.beginPath(); shape(); g.clip();
    for (let y = -h; y < 16; y += 17) line(g, [[-2, y + 13], [22, y]], { stroke: '#e0323f', width: 7 });
    g.restore();
    ink(g, pen, shape);
    ink(g, { fill: '#fff', width: 2 }, () => { g.moveTo(-1, 9 - h); g.quadraticCurveTo(0, -h - 1, 10, -h); g.quadraticCurveTo(20, -h - 1, 21, 9 - h); g.quadraticCurveTo(17, 13 - h, 14, 9 - h); g.quadraticCurveTo(10, 15 - h, 7, 9 - h); g.quadraticCurveTo(3, 13 - h, -1, 9 - h); });
  },
  lair(g, h, seed) { // torches of black rock
    const flick = seed % 2 ? 2 : -2;
    line(g, [[3, 14 - h], [4, 7 - h], [7, 9 - h], [10 + flick, -h], [13, 8 - h], [16, 5 - h], [17, 14 - h], [3, 14 - h]], { fill: '#ff7a2f', stroke: '#ffd27a', width: 1.8 });
    line(g, [[0, 0], [1, 13 - h], [19, 13 - h], [20, 0], [0, 0]], { fill: '#3a2a33', stroke: '#0d0508', ...pen });
    for (const [width, stroke] of [[4, 'rgba(255,90,20,.5)'], [1.8, '#ffc14a']]) line(g, [[8, 16 - h], [13, 24 - h], [7, -h * 0.45], [13, -h * 0.25], [9, 0]], { stroke, width });
  },
  pixel(g, h) {
    g.fillStyle = '#0f380f'; g.fillRect(0, -h, 20, h);
    g.fillStyle = '#306230'; g.fillRect(3, 3 - h, 14, h - 3);
    g.fillStyle = '#9bbc0f'; g.fillRect(3, 3 - h, 14, 8);
    g.fillStyle = '#c4cf7b'; g.fillRect(5, 5 - h, 5, 3);
    g.fillStyle = '#0f380f'; g.fillRect(0, 11 - h, 20, 3);
    g.fillStyle = '#5f9427';
    for (let y = 17 - h, i = 0; y < -2; y += 7, i++) { g.fillRect(3, y, i % 2 ? 9 : 4, 4); g.fillRect(i % 2 ? 14 : 9, y, i % 2 ? 3 : 8, 4); }
  },
  heaven(g, h) { // little marble columns
    box(g, 3, 10 - h, 14, h - 10, { fill: '#fdfaf4', ...pen });
    for (const x of [7.5, 12.5]) line(g, [[x, 15 - h], [x, -8]], { stroke: '#c5b9d2', width: 1.8 });
    box(g, 0, 2 - h, 20, 8, { fill: '#ffd35c', ...pen });
    box(g, 0, -6, 20, 6, { fill: '#f0b93a', ...pen });
  },
};

/* ---------- Things to duck ---------- */

// Each draws one flyer in a box 54 wide and 26 tall from 0, 0, going left. `beat` goes from -1 to 1 and back.
function bird(g, beat, body, wing, beak) {
  line(g, [[40, 13], [54, 6], [52, 15], [54, 20], [40, 17]], { fill: wing, ...pen });
  oval(g, 29, 14, 17, 8, { fill: body, ...pen });
  circle(g, 12, 11, 7.5, { fill: body, ...pen });
  line(g, [[6, 9], [0, 13], [6, 15], [6, 9]], { fill: beak, width: 2 });
  circle(g, 10.5, 9.5, 1.7, { fill: INK, stroke: null });
  ink(g, { fill: wing, ...pen }, () => { g.moveTo(22, 12); g.quadraticCurveTo(30, 12 - beat * 20, 46, 12 - beat * 15); g.quadraticCurveTo(40, 15, 36, 16); g.closePath(); });
}
const FLYERS = {
  notebook(g) {
    line(g, [[0, 8], [54, 0], [54, 4], [20, 22], [0, 8]], { fill: '#fff', ...pen });
    line(g, [[20, 22], [24, 26], [54, 4], [0, 8]], pen);
  },
  pasture: (g, beat) => bird(g, beat, '#4f8fd6', '#2f63a8', '#ffb52e'),
  sea(g, beat) { // a fish
    line(g, [[38, 13], [54, 3 + beat * 2], [50, 13], [54, 23 - beat * 2], [38, 13]], { fill: '#ff9d2e', ...pen });
    oval(g, 22, 13, 21, 11, { fill: '#ffb84d', ...pen });
    for (const x of [18, 29]) line(g, [[x, 3.5], [x + 2, 13], [x, 22.5]], { stroke: '#fff', width: 5 });
    circle(g, 9, 10, 3.4, { fill: '#fff', width: 1.8 });
    circle(g, 8.2, 10, 1.4, { fill: INK, stroke: null });
    line(g, [[2.5, 16], [7, 17]], { width: 2 });
  },
  space(g, beat) { // a saucer
    ink(g, { fill: 'rgba(160,240,255,.85)', ...pen }, () => g.arc(27, 12, 11, Math.PI, TAU));
    circle(g, 27, 8, 3.6, { fill: '#7ed957', width: 1.6 });
    oval(g, 27, 16, 26, 8, { fill: '#c6cede', ...pen });
    for (const [i, x] of [9, 21, 33, 45].entries()) circle(g, x, 16 + (i % 3 ? 2 : 0), 2.4, { fill: (i % 2) === (beat > 0 ? 1 : 0) ? '#ff4fd8' : '#ffe45c', width: 1.3 });
  },
  desert(g, beat) { // a vulture
    bird(g, beat, '#4a3b3a', '#2f2526', '#ffcf6b');
    circle(g, 12, 10, 6, { fill: '#e88c8c', width: 2 });
    circle(g, 10.5, 9, 1.6, { fill: INK, stroke: null });
    oval(g, 19, 14, 4, 5, { fill: '#fff', width: 1.8 });
  },
  neon(g, beat) { // a drone
    for (const x of [9, 45]) {
      line(g, [[x, 10], [x, 4]], { stroke: '#d9fdff', width: 2.4 });
      oval(g, x, 3, 4 + Math.abs(beat) * 5, 1.6, { stroke: '#3df5ff', width: 2 });
    }
    ink(g, { fill: '#1b0d40', stroke: '#ff4fd8', width: 2.6 }, () => g.roundRect(4, 9, 46, 14, 7));
    circle(g, 15, 16, 4.4, { fill: '#ffe45c', stroke: '#fff', width: 1.4 });
    line(g, [[26, 16], [42, 16]], { stroke: '#3df5ff', width: 2.4 });
  },
  snow: (g, beat) => bird(g, beat, '#e0323f', '#a81e2c', '#ffb52e'),
  lair(g, beat) { // a bat
    for (const d of [-1, 1]) {
      const x = (q) => 27 + d * q, y = 12 - beat * 8;
      line(g, [[x(4), 9], [x(14), y - 3], [x(27), y], [x(22), 15], [x(16), 13], [x(11), 19], [x(4), 17]], { fill: '#5b2a6e', stroke: '#ffb0a0', width: 1.8 });
      line(g, [[x(2), 6], [x(6), 0], [x(7.5), 8]], { fill: '#5b2a6e', stroke: '#ffb0a0', width: 1.6 });
    }
    oval(g, 27, 14, 8, 10, { fill: '#5b2a6e', stroke: '#ffb0a0', width: 1.8 });
    for (const x of [24, 30]) circle(g, x, 11, 1.9, { fill: '#ffe45c', stroke: null });
  },
  pixel(g, beat) { // an invader
    const rows = beat > 0
      ? ['....#......#....', '.....#....#.....', '...##########...', '..###.####.###..', '.##############.', '.#.##########.#.', '.#.#........#.#.', '....###..###....']
      : ['....#......#....', '.#...#....#...#.', '.#.##########.#.', '.####.####.####.', '.##############.', '...##########...', '....#......#....', '..##........##..'];
    g.fillStyle = '#0f380f';
    rows.forEach((row, j) => [...row].forEach((c, i) => { if (c === '#') g.fillRect(3 + i * 3, 1 + j * 3, 3.2, 3.2); }));
  },
  heaven(g, beat) { // a dove
    bird(g, beat, '#fff', '#eef1fb', '#ffb52e');
    oval(g, 12, 1, 6.5, 2, { stroke: '#e8a800', width: 2 });
  },
};
export const THINGS = { posts: POSTS, flyers: FLYERS };

/* ---------- Stickers ---------- */

// Everything in the way is cut out of paper, with a white edge like Trusty's, so it stands out from the scenery in
// every world. Each is cut once and kept: a post for every height, a flyer for every part of its flap.
const SHARP = 3, ROOM = 8, BEATS = 4;
const cut = new Map();
function sticker(key, w, h, draw) {
  if (!cut.has(key)) {
    const plain = offscreen(w + ROOM * 2, h + ROOM * 2, SHARP), out = offscreen(w + ROOM * 2, h + ROOM * 2, SHARP);
    plain.ctx.translate(ROOM, ROOM);
    draw(plain.ctx);
    const g = out.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < 16; i++) g.drawImage(plain.canvas, Math.cos((i / 16) * TAU) * 2.2 * SHARP, Math.sin((i / 16) * TAU) * 2.2 * SHARP);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#fff';
    g.fillRect(0, 0, out.canvas.width, out.canvas.height);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(plain.canvas, 0, 0);
    cut.set(key, out.canvas);
  }
  return cut.get(key);
}
function put(g, canvas, x, y) {
  g.drawImage(canvas, x - ROOM, y - ROOM, canvas.width / SHARP, canvas.height / SHARP);
}

/* ---------- Painting a world ---------- */

// A world's scenery, ready for this view (prepare() in flappy-worlds.js: `next()` does a piece of the work, `finish()`
// the rest).
export function prepareRun(level, view, density) {
  const at = sceneryView(view);
  const painted = prepare(worldAt(level), at, density * at.size, { pipes: false });
  painted.size = at.size;
  return painted;
}

export const moveAir = moveBits;

// Everything but Trusty and his dust. `things` are { kind, x, y, heights, wobble } with x where they're drawn.
export function drawRun(g, painted, { things = [], scroll = 0, now = 0 } = {}) {
  const { world, size } = painted;
  g.save();
  g.translate(0, GROUND);
  g.scale(size, size);
  g.translate(0, -FLOOR);
  drawWorld(g, painted, { scroll: scroll / size, now });
  g.restore();
  const key = world.things;
  for (const o of things) {
    if (o.kind === 'plane') {
      const beat = Math.round(Math.sin(now / 90 + o.wobble) * BEATS) / BEATS;
      put(g, sticker(`${key}:${beat}`, FLYER_W, 26, (c) => FLYERS[key](c, beat)), o.x, o.y + Math.sin(now / 100 + o.wobble) * 2);
    } else {
      // Standing on the ground, so its edge stops there.
      g.save();
      g.beginPath();
      g.rect(o.x - ROOM, GROUND - 200, 200, 202);
      g.clip();
      o.heights.forEach((h, i) => put(g, sticker(`${key}:post:${h}:${i}`, POST_W, h, (c) => { c.translate(0, h); POSTS[key](c, h, i); }), o.x + i * (POST_W + 4), GROUND + 1 - h));
      g.restore();
    }
  }
}

// A little picture of a world for the Worlds panel, with one of each of its things.
export function runPicture(g, level, drawTrusty) {
  const view = { x0: 0, x1: 400, y0: 60, y1: 380, w: 400, h: 320 };
  g.translate(0, -view.y0);
  drawRun(g, prepareRun(level, view, g.getTransform().a).finish(), {
    things: [{ kind: 'pencils', x: 290, heights: [62, 66] }, { kind: 'plane', x: 220, y: 130, wobble: 1 }],
  });
  g.translate(70, GROUND - 100);
  g.scale(1.4, 1.4);
  drawTrusty(g, WORLDS[level].form);
}

// What Trusty Snake looks like: a new board every 10 snacks, the same worlds as Flappy Trusty's seen from above, and a
// hat for Trusty to go with each. Only pictures: the rules are in pages/games/snake.html.
//
// A board is its checkered squares (`a`, `b`), the `line` between them, `things` scattered about on it (kept faint, so
// nobody takes one for a snack), the `band` under Trusty's drawing (always light enough for his ink), what's round
// the board on a phone (`around`) and what flies up when he eats (`puff`).

import { WORLDS, seeded, ink, circle, oval, line, box, INK, TAU } from '/scripts/games/flappy-worlds.js';

export const EVERY = 10; // snacks to a world

const grass = (g, c) => line(g, [[-7, 4], [-4, -5], [-1, 3], [2, -7], [4, 3], [8, -3], [8, 4]], { stroke: c, width: 2 });
const star = (g, r, style, points = 5) => ink(g, style, () => {
  for (let i = 0; i < points * 2; i++) { const a = (i / (points * 2)) * TAU - Math.PI / 2, q = i % 2 ? r * 0.42 : r; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); }
  g.closePath();
});

export const BOARDS = {
  notebook: {
    a: '#ffffff', b: '#f8fafd', line: '#d3e0f0', band: '#ffe86e', around: '#e9eef6', puff: '#ffd34d', things: [
      (g) => star(g, 9, { stroke: 'rgba(31,79,191,.22)', width: 2 }),
      (g) => ink(g, { stroke: 'rgba(214,51,75,.2)', width: 2 }, () => { for (let a = 0; a < 15; a += 0.3) g.lineTo(Math.cos(a) * a * 0.7, Math.sin(a) * a * 0.7); }),
    ],
  },
  pasture: {
    a: '#a9d98a', b: '#9dd07d', line: '#93c673', band: '#fff3a8', around: '#5f9f45', puff: '#63ad43', things: [
      (g) => grass(g, '#6fae52'), (g) => grass(g, '#6fae52'),
      (g) => { for (let i = 0; i < 5; i++) circle(g, Math.cos(i * 1.257) * 4, Math.sin(i * 1.257) * 4, 2.8, { fill: 'rgba(255,255,255,.75)', stroke: null }); },
    ],
  },
  sea: {
    a: '#4f9fd6', b: '#4796ce', line: '#3f8cc4', band: '#ffe1a6', around: '#153a78', puff: '#d8f3ff', things: [
      (g) => { circle(g, -4, 2, 6, { stroke: 'rgba(255,255,255,.35)', width: 2 }); circle(g, 6, -5, 3.4, { stroke: 'rgba(255,255,255,.35)', width: 2 }); },
      (g) => ink(g, { stroke: 'rgba(20,80,90,.45)', width: 4 }, () => { g.moveTo(-5, 12); g.quadraticCurveTo(4, 4, -3, -3); g.quadraticCurveTo(-8, -9, 0, -14); }),
      (g) => star(g, 8, { fill: 'rgba(255,170,120,.4)', stroke: null }),
    ],
  },
  space: {
    a: '#231d55', b: '#282160', line: '#332b73', band: '#d8ddf0', around: '#0b0b24', puff: '#ffb347', things: [
      (g) => { for (const [x, y, r] of [[-9, -6, 1.6], [7, -10, 1.1], [3, 8, 1.8], [-6, 11, 1]]) circle(g, x, y, r, { fill: 'rgba(255,255,255,.7)', stroke: null }); },
      (g) => { for (const [x, y, r] of [[8, 5, 1.6], [-8, 0, 1.1], [0, -9, 1.5]]) circle(g, x, y, r, { fill: 'rgba(255,255,255,.55)', stroke: null }); },
      (g) => { oval(g, 0, 0, 12, 9, { fill: 'rgba(120,112,190,.4)', stroke: null }); oval(g, 1, 1, 8, 5.5, { fill: 'rgba(25,18,70,.5)', stroke: null }); },
    ],
  },
  desert: {
    a: '#f5cf8e', b: '#f0c680', line: '#e7ba70', band: '#fff8e2', around: '#b6503f', puff: '#e0b070', things: [
      (g) => ink(g, { stroke: 'rgba(160,100,40,.4)', width: 2.2 }, () => { g.moveTo(-14, 3); g.quadraticCurveTo(-5, -5, 2, 2); g.quadraticCurveTo(8, 7, 15, 0); }),
      (g) => ink(g, { stroke: 'rgba(160,100,40,.4)', width: 2.2 }, () => { g.moveTo(-11, -2); g.quadraticCurveTo(-2, -9, 11, -3); }),
      (g) => { box(g, -3.5, -12, 7, 23, { fill: 'rgba(76,159,87,.5)', stroke: null }); line(g, [[-11, -4], [-11, 3], [0, 3]], { stroke: 'rgba(76,159,87,.5)', width: 5 }); line(g, [[11, -7], [11, 0], [0, 0]], { stroke: 'rgba(76,159,87,.5)', width: 5 }); },
    ],
  },
  neon: {
    a: '#170a38', b: '#1c0d43', line: '#6c2a98', band: '#ffb0ee', around: '#0d0625', puff: '#3df5ff', things: [
      (g) => line(g, [[-8, 4], [0, -4], [8, 4]], { stroke: 'rgba(61,245,255,.3)', width: 2.4 }),
      (g) => box(g, -7, -7, 14, 14, { stroke: 'rgba(255,79,216,.28)', width: 2.4 }),
    ],
  },
  snow: {
    a: '#f6fafe', b: '#eaf2fa', line: '#d8e5f2', band: '#ffc9cf', around: '#7fa8d9', puff: '#ffffff', things: [
      (g) => { for (let i = 0; i < 3; i++) { const a = (i * Math.PI) / 3; line(g, [[Math.cos(a) * 10, Math.sin(a) * 10], [-Math.cos(a) * 10, -Math.sin(a) * 10]], { stroke: 'rgba(110,150,200,.35)', width: 2 }); } },
      (g) => ink(g, { stroke: 'rgba(110,150,200,.35)', width: 2.4 }, () => { g.moveTo(-12, 0); g.quadraticCurveTo(0, 7, 12, 0); }),
      // Hoofprints
      (g) => { for (const [x, y] of [[-6, 7], [5, -6]]) ink(g, { stroke: 'rgba(110,150,200,.4)', width: 2.6 }, () => g.arc(x, y, 4, 2.4, 7)); },
    ],
  },
  lair: {
    a: '#3a1a20', b: '#411e24', line: '#562a2e', band: '#ffc27a', around: '#17090d', puff: '#ff7a2f', things: [
      (g) => { const crack = [[-14, -6], [-5, -2], [-1, 6], [6, 3], [13, 9]]; line(g, crack, { stroke: 'rgba(255,90,20,.16)', width: 6 }); line(g, crack, { stroke: 'rgba(255,140,60,.34)', width: 2 }); },
      (g) => { const crack = [[-8, 12], [-3, 3], [5, 0], [4, -11]]; line(g, crack, { stroke: 'rgba(255,90,20,.16)', width: 6 }); line(g, crack, { stroke: 'rgba(255,140,60,.34)', width: 2 }); },
      (g) => line(g, [[-7, 8], [-2, -7], [2, -2], [7, 8]], { fill: 'rgba(20,6,10,.6)', stroke: null }),
    ],
  },
  pixel: {
    a: '#c4cf7b', b: '#bcc872', line: '#aebb62', band: '#eef4c0', around: '#306230', puff: '#306230', square: true, things: [
      (g) => { g.fillStyle = 'rgba(48,98,48,.25)'; for (const [x, y] of [[-10, -5], [-5, -10], [0, -5], [5, 5], [10, 0]]) g.fillRect(x, y, 5, 5); },
      (g) => { g.fillStyle = 'rgba(48,98,48,.25)'; g.fillRect(-5, -10, 10, 5); g.fillRect(-10, -5, 20, 10); g.fillRect(-3, 5, 5, 5); },
    ],
  },
  heaven: {
    a: '#eaf3fd', b: '#e0edfb', line: '#d3e4f7', band: '#ffe9a0', around: '#b79be6', puff: '#ffd35c', things: [
      (g) => ink(g, { fill: 'rgba(255,255,255,.85)', stroke: null }, () => { g.arc(-7, 3, 6, 0, TAU); g.arc(1, -2, 8, 0, TAU); g.arc(9, 3, 6, 0, TAU); }),
      (g) => star(g, 7, { fill: 'rgba(255,200,70,.4)', stroke: null }, 4),
      (g) => ['#f2788f', '#fbe27a', '#7db8ee'].forEach((c, i) => { g.globalAlpha = 0.35; ink(g, { stroke: c, width: 3 }, () => g.arc(0, 7, 14 - i * 3, Math.PI, TAU)); g.globalAlpha = 1; }),
    ],
  },
};

// What Trusty wears in each world, round a face with its middle at 0, 0, about 6 wide and 8 tall each way.
export const HATS = {
  notebook() {},
  pasture(g) { // a straw hat
    oval(g, 0, -6.5, 12, 2.6, { fill: '#f2cf6b', width: 1.5 });
    ink(g, { fill: '#f2cf6b', width: 1.5 }, () => { g.moveTo(-6, -7); g.quadraticCurveTo(-5, -14, 0, -14); g.quadraticCurveTo(5, -14, 6, -7); g.closePath(); });
    line(g, [[-5.6, -8.4], [5.6, -8.4]], { stroke: '#d6334b', width: 2 });
  },
  sea(g) {
    ink(g, { stroke: INK, width: 4 }, () => { g.moveTo(6, 4); g.quadraticCurveTo(10, 3, 10, -2); g.lineTo(10, -13); });
    ink(g, { stroke: '#ff7a2f', width: 2.2 }, () => { g.moveTo(6, 4); g.quadraticCurveTo(10, 3, 10, -2); g.lineTo(10, -13); });
    ink(g, { fill: 'rgba(120,215,255,.5)', width: 1.6 }, () => g.roundRect(-7, -5.5, 14, 7.5, 3));
  },
  space(g) {
    circle(g, 0, 0, 11, { fill: 'rgba(150,215,255,.35)', stroke: '#fff', width: 3.4 });
    circle(g, 0, 0, 11, { width: 1.5 });
  },
  desert(g) {
    ink(g, { fill: '#96602f', width: 1.5 }, () => { g.moveTo(-6, -6); g.quadraticCurveTo(-7, -15, -3, -14); g.quadraticCurveTo(0, -11.5, 3, -14); g.quadraticCurveTo(7, -15, 6, -6); });
    ink(g, { fill: '#b27a42', width: 1.5 }, () => { g.moveTo(-13, -9); g.quadraticCurveTo(0, -3, 13, -9); g.quadraticCurveTo(10, -3.5, 0, -3.5); g.quadraticCurveTo(-10, -3.5, -13, -9); });
  },
  neon(g) { // shades
    ink(g, { fill: '#12082e', stroke: '#3df5ff', width: 1.5 }, () => { g.moveTo(-8, -4); g.lineTo(8, -4); g.lineTo(6, 2); g.lineTo(1.5, 2); g.lineTo(0, -1); g.lineTo(-1.5, 2); g.lineTo(-6, 2); g.closePath(); });
  },
  snow(g) {
    ink(g, { fill: '#2f6fd0', width: 1.5 }, () => { g.moveTo(-7, -5); g.bezierCurveTo(-7, -16, 7, -16, 7, -5); });
    ink(g, { fill: '#fff', width: 1.4 }, () => g.roundRect(-8, -7, 16, 4, 2));
    circle(g, 0, -14, 2.8, { fill: '#fff', width: 1.4 });
  },
  lair(g) {
    for (const d of [-1, 1]) ink(g, { fill: '#d6202f', width: 1.4 }, () => { g.moveTo(d * 2, -7); g.quadraticCurveTo(d * 4, -10, d * 3.5, -15); g.quadraticCurveTo(d * 9, -11, d * 6, -4.5); g.closePath(); });
  },
  pixel(g) { // a crown
    g.fillStyle = '#0f380f'; for (const x of [-8, -2, 4]) g.fillRect(x, -14, 4, 4); g.fillRect(-8, -11, 16, 5);
    g.fillStyle = '#9bbc0f'; g.fillRect(-6, -10, 12, 2.5);
  },
  heaven(g) { oval(g, 0, -12, 7.5, 2.4, { stroke: '#8a5a00', width: 3.6 }); oval(g, 0, -12, 7.5, 2.4, { stroke: '#ffd035', width: 2 }); },
};

// The world at a level (a level is EVERY snacks). After the last one they go round again wearing each other's hats.
export function boardAt(level) {
  const n = WORLDS.length, lap = Math.floor(level / n), { key, name } = WORLDS[level % n];
  const hat = lap ? WORLDS[(level * 7 + lap) % n].key : key;
  return { ...BOARDS[key], key, hat, name: lap ? `${name} #${lap + 1}` : name, level };
}

// The empty board: `tiles` squares each way, `cell` wide.
export function paintBoard(g, board, tiles, cell) {
  const r = seeded(board.level * 31 + 7);
  for (let y = 0; y < tiles; y++) for (let x = 0; x < tiles; x++) {
    g.fillStyle = (x + y) % 2 ? board.a : board.b;
    g.fillRect(x * cell, y * cell, cell, cell);
  }
  g.beginPath();
  for (let i = 1; i < tiles; i++) { g.moveTo(i * cell, 0); g.lineTo(i * cell, tiles * cell); g.moveTo(0, i * cell); g.lineTo(tiles * cell, i * cell); }
  g.strokeStyle = board.line;
  g.lineWidth = 1;
  g.stroke();
  for (let y = 0; y < tiles; y++) for (let x = 0; x < tiles; x++) {
    if (r() > 0.13) continue;
    g.save();
    g.translate((x + 0.5) * cell, (y + 0.5) * cell);
    board.things[Math.floor(r() * board.things.length)](g);
    g.restore();
  }
}

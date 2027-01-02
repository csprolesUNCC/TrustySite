// What Flappy Trusty looks like: a new world every 10 points, each with its own page to fly across, things to fly
// between and Trusty. Only pictures: the rules are scripts/games/flappy-engine.js, and nothing here may change them, so
// whatever stands in Trusty's way has to fill the same box a pencil does.
// Trusty Run and Trustis use the scenery too (`prepare(..., { pipes: false })`), Run the Trustys, and Snake the names and order.
//
// A world is:
//   base(g, v)       the still backdrop, in world units (v is the view from fitView())
//   layers           strips that scroll past behind everything: { speed (1 = as fast as the pencils), h, draw(g, w, h) },
//                    standing on the ground and repeating every TILE, so what they draw has to meet at its ends
//   ground(g, w, h)  what's under the floor, y = 0, scrolling with the pencils
//   pipe(g, w, l, up) a pencil `l` long with its end at the top (it's drawn upside down for the top ones; `up` is
//                    which, for writing)
//   bits             what floats about: { n, make(rand), draw(g, bit, now) }
//   form             which Trusty (FORMS), tune (the notes it starts with) and puff (what a flap kicks up)

import { inkSprite, offscreen, drawRuledPaper } from '/scripts/games/game-kit.js';
import { HORSE_W, HORSE_H, PIPE_W, PIPE_GAP, H } from '/scripts/games/flappy-engine.js';

export const EVERY = 10; // points to a world
export const TILE = 800;
const UP = 16; // how far the ground's grass and such reach above the floor
export const INK = '#1b1b1f';
export const TAU = Math.PI * 2;

/* ---------- Drawing helpers ---------- */

// Always the same numbers for the same seed, so a world looks the same every time it's drawn.
export function seeded(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function ink(g, { fill, stroke = INK, width = 3 } = {}, draw) {
  g.beginPath();
  draw(g);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.lineJoin = g.lineCap = 'round'; g.stroke(); }
}
export const circle = (g, x, y, r, style) => ink(g, style, () => g.arc(x, y, r, 0, TAU));
export const oval = (g, x, y, rx, ry, style) => ink(g, style, () => g.ellipse(x, y, rx, ry, 0, 0, TAU));
export const line = (g, points, style) => ink(g, style, () => points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))));
export const box = (g, x, y, w, h, style) => ink(g, style, () => g.rect(x, y, w, h));

function sky(g, v, stops) {
  const grad = g.createLinearGradient(0, v.y0, 0, H);
  stops.forEach((color, i) => grad.addColorStop(i / (stops.length - 1), color));
  g.fillStyle = grad;
  g.fillRect(v.x0, v.y0, v.w, v.h);
}

// Hills that meet at both ends of a tile: waves are [height, how many across, shift].
function hills(g, w, h, top, waves, style) {
  const y = (x) => top - waves.reduce((sum, [a, n, s]) => sum + a * Math.sin((x / w) * TAU * n + s), 0);
  ink(g, style, () => {
    g.moveTo(-10, h + 10);
    for (let x = -10; x <= w + 10; x += 10) g.lineTo(x, y(x));
    g.lineTo(w + 10, h + 10);
  });
  return y;
}

// Draws something that can hang over a tile's end, on both ends.
function wrapped(g, w, x, draw) {
  for (const at of [x - w, x, x + w]) {
    g.save();
    g.translate(at, 0);
    draw(g);
    g.restore();
  }
}

function puffyCloud(g, x, y, s, style) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  ink(g, style, () => {
    g.moveTo(0, 24);
    g.bezierCurveTo(-20, 24, -20, -4, 4, -2);
    g.bezierCurveTo(8, -22, 38, -24, 44, -6);
    g.bezierCurveTo(60, -16, 82, -2, 72, 10);
    g.bezierCurveTo(86, 14, 80, 26, 66, 24);
    g.closePath();
  });
  g.restore();
}

// The outline everything Trusty flies between shares: the whole box, its open end a little rounded.
function pipeBox(g, w, l, fill, stroke = INK, r = 9) {
  ink(g, { fill, stroke: null }, () => g.roundRect(0, 0, w, l + 20, [r, r, 0, 0]));
  return () => ink(g, { stroke, width: 3 }, () => g.roundRect(1.5, 1.5, w - 3, l + 20, [r, r, 0, 0]));
}
function shade(g, w, l, light, dark) {
  g.fillStyle = light; g.fillRect(3, 3, w * 0.28, l);
  g.fillStyle = dark; g.fillRect(w * 0.74, 3, w * 0.26 - 3, l);
}

/* ---------- The worlds ---------- */

export const WORLDS = [
  {
    key: 'notebook', name: 'Notebook', form: 'classic', puff: '#8fa9cf', tune: [],
    base(g, v) {
      g.save();
      g.translate(v.x0, v.y0);
      drawRuledPaper(g, v.w, v.h, { line: 30, top: ((-v.y0) % 30) - 30, margin: 56 });
      g.restore();
    },
    layers: [
      {
        speed: 0.12, h: 210,
        draw(g, w, h) {
          const pen = { stroke: 'rgba(31,79,191,.3)', width: 2.2 };
          hills(g, w, h, 120, [[34, 1, 0], [20, 3, 1]], { ...pen, fill: 'rgba(190,210,240,.16)' });
          hills(g, w, h, 168, [[16, 2, 2], [9, 5, 0]], { ...pen, fill: 'rgba(190,210,240,.22)' });
          for (const [x, y] of [[90, 150], [300, 172], [350, 176], [620, 156]]) {
            wrapped(g, w, x, () => { line(g, [[0, y], [0, y - 26]], pen); circle(g, 0, y - 40, 16, { ...pen, fill: 'rgba(253,251,244,.8)' }); });
          }
        },
      },
    ],
    // A wooden ruler, on the desk.
    ground(g, w, h) {
      box(g, -5, 0, w + 10, h + 9, { fill: '#a9744a', stroke: null });
      for (let y = 56; y < h; y += 34) line(g, [[-5, y], [w * 0.3, y + 5], [w * 0.7, y - 4], [w + 5, y]], { stroke: 'rgba(70,38,16,.3)', width: 2 });
      box(g, -5, 1.5, w + 10, 36, { fill: '#f3d08a' });
      g.fillStyle = INK;
      g.font = '700 13px system-ui, sans-serif';
      for (let x = 0; x < w; x += 10) {
        g.fillRect(x, 2, 1.6, x % 50 ? 8 : 14);
        if (x % 100 === 0) g.fillText(String(x / 100 + 1), x + 5, 27);
      }
    },
    pipe(g, w, l, up) {
      const ER = 22, FE = 16, top = ER + FE;
      const outline = pipeBox(g, w, l, '#f5c542');
      g.fillStyle = '#fbd977'; g.fillRect(2, top, w * 0.34, l);
      g.fillStyle = '#e1a92f'; g.fillRect(w * 0.72, top, w * 0.28 - 2, l);
      line(g, [[w * 0.34, top], [w * 0.34, l]], { stroke: 'rgba(27,27,31,.3)', width: 1.4 });
      line(g, [[w * 0.72, top], [w * 0.72, l]], { stroke: 'rgba(27,27,31,.3)', width: 1.4 });
      ink(g, { fill: '#f29aa8', stroke: null }, () => g.roundRect(0, 0, w, ER, [9, 9, 0, 0]));
      box(g, 1, ER, w - 2, FE, { fill: '#c4c9d0', width: 2 });
      line(g, [[2, ER + 5.5], [w - 2, ER + 5.5]], { stroke: '#8a929b', width: 1.5 });
      line(g, [[2, ER + 10.5], [w - 2, ER + 10.5]], { stroke: '#8a929b', width: 1.5 });
      outline();
      g.save();
      g.translate(w * 0.53, top + 64);
      if (up) g.scale(1, -1);
      g.rotate(-Math.PI / 2);
      g.fillStyle = 'rgba(27,27,31,.55)';
      g.font = '700 12px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText('TRUSTY No.2', 0, 4);
      g.restore();
    },
    bits: {
      n: 5, make: (r) => ({ vx: -0.5, vy: 0, s: 0.7 + r() * 0.6, size: 100, high: true }),
      draw: (g, b) => puffyCloud(g, b.x, b.y, b.s, { fill: 'rgba(255,255,255,.7)', stroke: 'rgba(90,93,99,.45)', width: 2.2 }),
    },
  },
  {
    key: 'pasture', name: 'The Real World', form: 'detailed', puff: '#7cb342', tune: [],
    base(g, v) {
      sky(g, v, ['#57b0ea', '#a5dbf7', '#eaf8ff']);
      const x = v.x1 - 110, y = Math.max(v.y0 + 150, 120);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        line(g, [[x + Math.cos(a) * 54, y + Math.sin(a) * 54], [x + Math.cos(a) * 72, y + Math.sin(a) * 72]], { stroke: '#f6b73c', width: 5 });
      }
      circle(g, x, y, 42, { fill: '#ffe066' });
    },
    layers: [
      {
        speed: 0.12, h: 250,
        draw(g, w, h) {
          hills(g, w, h, 110, [[38, 1, 1], [20, 3, 0]], { fill: '#b6dd9c', stroke: 'rgba(27,27,31,.55)', width: 2.4 });
          hills(g, w, h, 170, [[24, 2, 3], [10, 3, 1]], { fill: '#97cd77', stroke: 'rgba(27,27,31,.6)', width: 2.4 });
        },
      },
      {
        speed: 0.35, h: 190,
        draw(g, w, h) {
          const y = hills(g, w, h, 130, [[16, 1, 4], [7, 3, 1]], { fill: '#77b955', width: 2.6 });
          wrapped(g, w, 190, () => { // the barn
            const b = y(190) + 12;
            box(g, -44, b - 58, 88, 58, { fill: '#d6453d' });
            line(g, [[-52, b - 56], [-32, b - 88], [32, b - 88], [52, b - 56], [-52, b - 56]], { fill: '#7c4a32' });
            box(g, -16, b - 36, 32, 36, { fill: '#fff' });
            line(g, [[-16, b - 36], [16, b]], { width: 2 });
            line(g, [[16, b - 36], [-16, b]], { width: 2 });
          });
          for (const x of [370, 430, 660]) {
            wrapped(g, w, x, () => {
              const b = y(x) + 8;
              box(g, -5, b - 34, 10, 34, { fill: '#8a5a35', width: 2.4 });
              circle(g, 0, b - 54, 27, { fill: '#4f9a3c', width: 2.6 });
            });
          }
        },
      },
    ],
    ground(g, w, h) {
      box(g, -5, 0, w + 10, h + 9, { fill: '#9b6b43' });
      const r = seeded(4);
      for (let i = 0; i < 40; i++) oval(g, r() * w, 34 + r() * Math.max(0, h - 34), 4 + r() * 6, 3, { fill: 'rgba(70,40,20,.35)', stroke: null });
      ink(g, { fill: '#63ad43' }, () => {
        g.moveTo(-5, 24); g.lineTo(-5, 0);
        for (let x = 0; x < w; x += 20) { g.lineTo(x + 4, 0); g.lineTo(x + 7, -9); g.lineTo(x + 11, 0); g.lineTo(x + 16, -6); g.lineTo(x + 20, 0); }
        g.lineTo(w + 5, 24);
        for (let x = w; x > 0; x -= 40) g.quadraticCurveTo(x - 20, 36, x - 40, 24);
      });
    },
    // Birch trunks.
    pipe(g, w, l) {
      const outline = pipeBox(g, w, l, '#f4f0e4');
      g.fillStyle = 'rgba(120,100,70,.22)'; g.fillRect(w * 0.7, 3, w * 0.3 - 3, l);
      const r = seeded(11);
      for (let y = 46; y < l; y += 24 + r() * 26) {
        const left = r() < 0.5, len = 14 + r() * 20;
        ink(g, { fill: '#2b2927', stroke: null }, () => {
          const x = left ? 2 : w - 2, d = left ? 1 : -1;
          g.moveTo(x, y - 4); g.quadraticCurveTo(x + d * len * 0.6, y - 3, x + d * len, y); g.quadraticCurveTo(x + d * len * 0.5, y + 4, x, y + 5);
        });
      }
      ink(g, { fill: '#e7c78f', width: 2.4 }, () => g.roundRect(1.5, 1.5, w - 3, 20, [9, 9, 3, 3]));
      oval(g, w / 2, 11, 18, 5, { stroke: '#a77b42', width: 2 });
      oval(g, w / 2, 11, 8, 2, { stroke: '#a77b42', width: 2 });
      outline();
    },
    bits: {
      n: 5, make: (r) => ({ vx: -0.5, vy: 0, s: 0.8 + r() * 0.7, size: 120, high: true }),
      draw: (g, b) => puffyCloud(g, b.x, b.y, b.s, { fill: '#fff', stroke: 'rgba(27,27,31,.6)', width: 2.4 }),
    },
  },
  {
    key: 'sea', name: 'The Deep Sea', form: 'seahorse', puff: '#d8f3ff', tune: [],
    base(g, v) {
      sky(g, v, ['#4fb3dd', '#2b78c2', '#153a78']);
      for (let i = 0; i < 6; i++) {
        const x = v.x0 + (v.w / 5) * i;
        ink(g, { fill: 'rgba(255,255,255,.07)', stroke: null }, () => { g.moveTo(x, v.y0); g.lineTo(x + 46, v.y0); g.lineTo(x - 90, v.y1); g.lineTo(x - 210, v.y1); });
      }
    },
    layers: [
      {
        speed: 0.14, h: 260,
        draw(g, w, h) {
          hills(g, w, h, 150, [[44, 2, 0], [20, 5, 2]], { fill: '#1d4c8f', stroke: null });
          for (const [x, y, s, c] of [[140, 40, 1, '#2f6db5'], [185, 62, 0.7, '#2f6db5'], [520, 30, 1.4, '#2f6db5']]) {
            wrapped(g, w, x, () => { g.translate(0, y); g.scale(s, s); oval(g, 0, 0, 20, 10, { fill: c, stroke: null }); line(g, [[16, 0], [32, -10], [32, 10]], { fill: c, stroke: null }); });
          }
        },
      },
      {
        speed: 0.4, h: 200,
        draw(g, w, h) {
          const r = seeded(7);
          for (let x = 20; x < w; x += 46) {
            const top = 30 + r() * 100, sway = 10 + r() * 8;
            wrapped(g, w, x, () => {
              for (const [width, stroke] of [[13, '#123'], [8, '#2c8a6d']]) {
                ink(g, { stroke, width }, () => { g.moveTo(0, h); for (let y = h; y > top; y -= 12) g.lineTo(Math.sin(y / 17) * sway * ((h - y) / h + 0.2), y); });
              }
            });
          }
        },
      },
    ],
    ground(g, w, h) {
      box(g, -5, 0, w + 10, h + 9, { fill: '#e8cf94' });
      const r = seeded(3);
      for (let i = 0; i < 90; i++) circle(g, r() * w, 6 + r() * (h - 6), 1.6, { fill: 'rgba(120,80,30,.4)', stroke: null });
      for (const x of [120, 560]) {
        ink(g, { fill: '#f2803f', width: 2.4 }, () => {
          for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU - 0.3, q = i % 2 ? 6 : 15; g.lineTo(x + Math.cos(a) * q, 21 + Math.sin(a) * q); }
          g.closePath();
        });
      }
    },
    // Coral.
    pipe(g, w, l) {
      const outline = pipeBox(g, w, l, '#ff7f8f', INK, 20);
      const r = seeded(21);
      g.fillStyle = 'rgba(160,20,70,.22)'; g.fillRect(w * 0.72, 10, w * 0.28 - 3, l);
      for (let y = 20; y < l; y += 17) for (let i = 0; i < 3; i++) {
        circle(g, 10 + i * 21 + r() * 6, y + r() * 10, 2.5 + r() * 4, { fill: r() < 0.5 ? '#ffc2c4' : '#d94f6c', stroke: null });
      }
      outline();
    },
    bits: {
      n: 20, make: (r) => { const s = 3 + r() * 7; return { vx: -0.15, vy: -(0.5 + s * 0.09), s, size: 12 }; },
      draw: (g, b) => circle(g, b.x, b.y, b.s, { stroke: 'rgba(255,255,255,.6)', width: 1.6 }),
    },
  },
  {
    key: 'space', name: 'Outer Space', form: 'astronaut', puff: '#ffb347', tune: [392, 523, 659, 784],
    base(g, v) {
      sky(g, v, ['#0b0b24', '#1c1750', '#4a2a7d']);
      const r = seeded(5);
      for (let i = 0; i < 160; i++) circle(g, v.x0 + r() * v.w, v.y0 + r() * v.h, 0.6 + r() * 1.5, { fill: `rgba(255,255,255,${0.35 + r() * 0.6})`, stroke: null });
    },
    layers: [
      {
        speed: 0.07, h: 590,
        // Paler than what's in the way, so nobody swerves for a planet.
        draw(g, w) {
          g.globalAlpha = 0.72;
          wrapped(g, w, 190, () => { // the ringed one
            ink(g, { stroke: '#f7d08a', width: 9 }, () => g.ellipse(0, 190, 92, 20, -0.35, 0, TAU));
            circle(g, 0, 190, 52, { fill: '#ef8b57', stroke: null });
            line(g, [[-46, 172], [30, 166]], { stroke: '#c9653a', width: 6 });
            line(g, [[-44, 208], [42, 200]], { stroke: '#c9653a', width: 6 });
            ink(g, { stroke: '#f7d08a', width: 9 }, () => g.ellipse(0, 190, 92, 20, -0.35, 0.1, Math.PI - 0.1));
          });
          wrapped(g, w, 590, () => { // home
            circle(g, 0, 330, 34, { fill: '#4aa3e0', stroke: null });
            oval(g, -8, 318, 14, 9, { fill: '#63ad43', stroke: null });
            oval(g, 12, 342, 12, 8, { fill: '#63ad43', stroke: null });
          });
          wrapped(g, w, 420, () => circle(g, 0, 80, 17, { fill: '#b9a7e8', stroke: null }));
        },
      },
      { speed: 0.35, h: 120, draw(g, w, h) { hills(g, w, h, 70, [[22, 2, 1], [9, 5, 0]], { fill: '#6d6a8c', width: 2.6 }); } },
    ],
    ground(g, w, h) {
      box(g, -5, 0, w + 10, h + 9, { fill: '#bdbbcb' });
      const r = seeded(9);
      for (let x = 30; x < w; x += 78) for (let y = 20; y < h + 10; y += 44) {
        const q = 10 + r() * 14;
        oval(g, x + r() * 30, y + r() * 8, q, q * 0.36, { fill: '#908da5', width: 2 });
      }
    },
    // A space station's girders.
    pipe(g, w, l) {
      const outline = pipeBox(g, w, l, '#aeb6c6', INK, 5);
      shade(g, w, l, '#dbe1ec', '#7f889c');
      for (let y = 66; y < l; y += 74) {
        line(g, [[2, y], [w - 2, y]], { width: 2 });
        for (const x of [9, w - 9]) for (const dy of [-9, 9]) circle(g, x, y + dy, 2.2, { fill: INK, stroke: null });
        circle(g, w / 2, y + 36, 9, { fill: '#8fe3ff', width: 2.4 });
      }
      g.save();
      g.beginPath(); g.roundRect(0, 0, w, 28, [5, 5, 0, 0]); g.clip();
      g.fillStyle = '#ffd23f'; g.fillRect(0, 0, w, 28);
      g.fillStyle = INK;
      for (let x = -20; x < w + 20; x += 24) { g.beginPath(); g.moveTo(x, 28); g.lineTo(x + 12, 28); g.lineTo(x + 30, 0); g.lineTo(x + 18, 0); g.fill(); }
      g.restore();
      line(g, [[2, 28], [w - 2, 28]], { width: 2.4 });
      outline();
    },
    bits: {
      n: 12, make: (r) => ({ vx: -0.3 - r() * 0.5, vy: 0, s: 3 + r() * 4, at: r() * 9, size: 10 }),
      draw(g, b, now) {
        const s = b.s * (0.6 + 0.4 * Math.sin(now / 300 + b.at));
        line(g, [[b.x - s, b.y], [b.x + s, b.y]], { stroke: '#fff6c9', width: 1.8 });
        line(g, [[b.x, b.y - s], [b.x, b.y + s]], { stroke: '#fff6c9', width: 1.8 });
      },
    },
  },
  {
    key: 'desert', name: 'The Wild West', form: 'cowboy', puff: '#e0b070', tune: [330, 440, 330, 440, 587],
    base(g, v) {
      sky(g, v, ['#6b3a8c', '#e2596b', '#ff9d4d', '#ffe08a']);
      circle(g, v.x0 + v.w * 0.62, 400, 88, { fill: '#fff0b0', stroke: null });
      circle(g, v.x0 + v.w * 0.62, 400, 72, { fill: '#ffd35c', stroke: null });
    },
    layers: [
      {
        speed: 0.12, h: 280,
        draw(g, w, h) {
          for (const [x, y, q] of [[130, 90, 70], [300, 160, 46], [560, 60, 90], [730, 170, 40]]) {
            wrapped(g, w, x, () => {
              line(g, [[-q - 24, h], [-q, y + 30], [-q + 6, y], [q - 8, y + 4], [q, y + 34], [q + 26, h]], { fill: '#b6503f', stroke: 'rgba(27,27,31,.7)', width: 2.6 });
              line(g, [[-q + 2, y + 40], [q - 2, y + 44]], { stroke: '#8d392f', width: 5 });
              line(g, [[-q - 4, y + 70], [q + 4, y + 74]], { stroke: '#8d392f', width: 5 });
            });
          }
        },
      },
      {
        speed: 0.4, h: 110,
        draw(g, w, h) {
          const y = hills(g, w, h, 74, [[18, 1, 0], [8, 3, 2]], { fill: '#e39a4f', width: 2.6 });
          for (const x of [180, 480, 690]) wrapped(g, w, x, () => { // tumbleweeds
            const b = y(x) - 11, r = seeded(x);
            for (let i = 0; i < 5; i++) ink(g, { stroke: '#7a4a22', width: 2 }, () => g.ellipse(0, b, 15, 5 + r() * 9, r() * 3, 0, TAU));
          });
        },
      },
    ],
    ground(g, w, h) {
      box(g, -5, 0, w + 10, h + 9, { fill: '#f0bd70' });
      for (let y = 15; y < h; y += 20) for (let x = (y % 40) * 2; x < w; x += 100) ink(g, { stroke: 'rgba(140,80,30,.5)', width: 2.2 }, () => { g.moveTo(x, y); g.quadraticCurveTo(x + 22, y - 7, x + 44, y); });
    },
    // Cactuses.
    pipe(g, w, l) {
      const outline = pipeBox(g, w, l, '#4c9f57', INK, 26);
      for (const [x, c] of [[w * 0.2, '#7cc47a'], [w * 0.4, '#2f7540'], [w * 0.6, '#2f7540'], [w * 0.8, '#2f7540']]) line(g, [[x, 20], [x, l + 9]], { stroke: c, width: 2.6 });
      for (let y = 34, i = 0; y < l; y += 22, i++) for (const x of i % 2 ? [w * 0.3, w * 0.7] : [w * 0.12, w * 0.5, w * 0.88]) {
        line(g, [[x - 4, y - 4], [x, y], [x + 4, y - 4]], { stroke: '#fdf6d8', width: 1.8 });
      }
      outline();
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU - Math.PI / 2; circle(g, w / 2 + Math.cos(a) * 7, 12 + Math.sin(a) * 7, 5, { fill: '#ff6fa3', width: 1.8 }); }
      circle(g, w / 2, 12, 4, { fill: '#ffd23f', width: 1.6 });
    },
    bits: {
      n: 14, make: (r) => ({ vx: -1.6 - r() * 1.4, vy: 0, s: 8 + r() * 16, size: 30 }),
      draw: (g, b) => line(g, [[b.x, b.y], [b.x + b.s, b.y]], { stroke: 'rgba(255,240,200,.55)', width: 2 }),
    },
  },
  {
    key: 'neon', name: 'Neon City', form: 'neon', puff: '#3df5ff', tune: [220, 440, 330, 660, 440, 880],
    base(g, v) {
      sky(g, v, ['#0d0625', '#2b0b56', '#8c1a84']);
      const x = v.x0 + v.w * 0.6, y = 330, r = 120;
      const grad = g.createLinearGradient(0, y - r, 0, y + r);
      grad.addColorStop(0, '#ffe45c'); grad.addColorStop(1, '#ff2d95');
      for (let i = 0; i < 9; i++) { // a sunset in slats
        const from = y - r + i * 28;
        g.save();
        g.beginPath(); g.rect(x - r, from, r * 2, 28 - i * 2.2); g.clip();
        circle(g, x, y, r, { fill: grad, stroke: null });
        g.restore();
      }
    },
    layers: [
      {
        speed: 0.12, h: 330,
        draw(g, w, h) {
          const r = seeded(8);
          for (let x = 0; x < w; x += 50) { const t = 110 + r() * 150; box(g, x, t, 50, h - t, { fill: '#2a0f52', stroke: '#6a2ba0', width: 1.6 }); }
        },
      },
      {
        speed: 0.35, h: 260,
        draw(g, w, h) {
          const r = seeded(13);
          for (let x = 0; x < w; x += 80) {
            const t = 50 + r() * 140, glow = ['#3df5ff', '#ff4fd8', '#ffe45c'][Math.floor(r() * 3)];
            box(g, x + 5, t, 64, h - t + 9, { fill: '#12082e', stroke: glow, width: 2.2 });
            for (let y = t + 14; y < h; y += 20) for (let i = 0; i < 4; i++) if (r() < 0.45) { g.fillStyle = glow; g.globalAlpha = 0.75; g.fillRect(x + 13 + i * 14, y, 7, 9); g.globalAlpha = 1; }
          }
        },
      },
    ],
    ground(g, w, h) {
      box(g, -5, 0, w + 10, h + 9, { fill: '#170a38', stroke: null });
      for (let x = 0; x <= w; x += 40) line(g, [[x, 0], [x, h + 9]], { stroke: 'rgba(255,79,216,.55)', width: 2 });
      for (let y = 14, d = 14; y < h + 9; y += d, d *= 1.35) line(g, [[-5, y], [w + 5, y]], { stroke: 'rgba(255,79,216,.55)', width: 2 });
      line(g, [[-5, 1.5], [w + 5, 1.5]], { stroke: '#ff4fd8', width: 4 });
    },
    pipe(g, w, l) {
      const outline = pipeBox(g, w, l, '#150a33', '#0a0418', 12);
      outline();
      for (const [width, stroke] of [[9, 'rgba(61,245,255,.25)'], [5, 'rgba(61,245,255,.5)'], [2.4, '#d9fdff']]) {
        ink(g, { stroke, width }, () => g.roundRect(7, 7, w - 14, l + 40, 9));
      }
      for (let y = 40; y < l; y += 44) for (const [width, stroke] of [[8, 'rgba(255,79,216,.3)'], [3, '#ff9be9']]) {
        line(g, [[w / 2 - 11, y + 10], [w / 2, y], [w / 2 + 11, y + 10]], { stroke, width });
      }
    },
    bits: {
      n: 12, make: (r) => ({ vx: -2.5 - r() * 2, vy: 0, s: 14 + r() * 26, c: r() < 0.5 ? '#3df5ff' : '#ff4fd8', size: 40 }),
      draw: (g, b) => line(g, [[b.x, b.y], [b.x + b.s, b.y]], { stroke: b.c, width: 1.8 }),
    },
  },
  {
    key: 'snow', name: 'Snow Day', form: 'beanie', puff: '#ffffff', tune: [659, 659, 659, 523, 659, 784],
    base(g, v) { sky(g, v, ['#7fa8d9', '#bcd6ef', '#f3f8fd']); },
    layers: [
      {
        speed: 0.12, h: 320,
        draw(g, w, h) {
          for (const [x, y, q] of [[120, 120, 150], [360, 60, 190], [640, 100, 170]]) {
            wrapped(g, w, x, () => {
              line(g, [[-q, h + 9], [0, y], [q, h + 9]], { fill: '#9db7d6', stroke: 'rgba(27,27,31,.5)', width: 2.4 });
              const d = 52, k = (q / (h + 9 - y)) * d;
              line(g, [[-k, y + d], [0, y], [k, y + d], [k * 0.45, y + d - 14], [0, y + d + 6], [-k * 0.45, y + d - 14], [-k, y + d]], { fill: '#fff', stroke: 'rgba(27,27,31,.5)', width: 2 });
            });
          }
        },
      },
      {
        speed: 0.38, h: 170,
        draw(g, w, h) {
          const r = seeded(2);
          for (let x = 30; x < w; x += 72) {
            const s = 0.7 + r() * 0.6, at = x + r() * 30;
            wrapped(g, w, at, () => {
              g.translate(0, h - 22); g.scale(s, s);
              box(g, -5, -16, 10, 20, { fill: '#7c5236', width: 2.4 });
              for (const [y, q] of [[-14, 34], [-42, 27], [-68, 19]]) {
                line(g, [[-q, y], [0, y - 42], [q, y], [-q, y]], { fill: '#3f7f63', width: 2.6 });
                line(g, [[-q * 0.45, y - 23], [0, y - 42], [q * 0.45, y - 23], [0, y - 17], [-q * 0.45, y - 23]], { fill: '#fff', stroke: null });
              }
            });
          }
          hills(g, w, h, 148, [[9, 2, 0], [4, 5, 1]], { fill: '#e9f2fb', width: 2.4 });
        },
      },
    ],
    ground(g, w, h) {
      hills(g, w, h, 1, [[3, 8, 0]], { fill: '#fff' });
      for (let y = 20; y < h; y += 26) for (let x = (y * 7) % 90; x < w; x += 110) ink(g, { stroke: '#b9d0e8', width: 2.4 }, () => { g.moveTo(x, y); g.quadraticCurveTo(x + 16, y + 6, x + 32, y); });
    },
    // Candy canes.
    pipe(g, w, l) {
      const outline = pipeBox(g, w, l, '#fff', INK, 14);
      g.save();
      g.beginPath(); g.roundRect(0, 0, w, l + 20, [14, 14, 0, 0]); g.clip();
      for (let y = -30; y < l + 60; y += 52) {
        line(g, [[-9, y + 44], [w + 9, y]], { stroke: '#e0323f', width: 20 });
        line(g, [[-9, y + 66], [w + 9, y + 22]], { stroke: '#4f9f5f', width: 4 });
      }
      g.fillStyle = 'rgba(40,60,110,.12)'; g.fillRect(w * 0.76, 0, w * 0.24, l + 20);
      g.restore();
      outline();
    },
    bits: {
      n: 46, make: (r) => ({ vx: -0.5 - r() * 0.7, vy: 0.7 + r() * 1.1, s: 1.8 + r() * 3.4, size: 8 }),
      draw: (g, b) => circle(g, b.x, b.y, b.s, { fill: '#fff', stroke: 'rgba(90,120,170,.45)', width: 1 }),
    },
  },
  {
    key: 'lair', name: 'Trusty’s Lair', form: 'evil', puff: '#ff7a2f', tune: [196, 185, 175, 131],
    base(g, v) { sky(g, v, ['#17090d', '#4b0f16', '#b5301c']); },
    layers: [
      {
        speed: 0.1, h: 380,
        draw(g, w, h) {
          for (const [x, y, q] of [[200, 100, 210], [590, 170, 180]]) {
            wrapped(g, w, x, () => {
              const lava = { fill: '#ff6a1f', stroke: null };
              line(g, [[-q, h + 9], [-34, y], [-14, y + 12], [12, y + 8], [34, y], [q, h + 9]], { fill: '#33121a', width: 2.6 });
              oval(g, 0, y + 4, 31, 8, lava);
              line(g, [[-12, y + 6], [-22, y + 74], [-14, y + 120], [-6, y + 70], [2, y + 54], [10, y + 96], [18, y + 50], [14, y + 6]], lava);
              circle(g, -10, y - 34, 24, { fill: 'rgba(90,60,66,.7)', stroke: null });
              circle(g, 16, y - 56, 30, { fill: 'rgba(90,60,66,.5)', stroke: null });
            });
          }
        },
      },
      {
        speed: 0.38, h: 130,
        draw(g, w, h) {
          const r = seeded(6);
          for (let x = 0; x < w; x += 40) { const t = 30 + r() * 70; wrapped(g, w, x, () => line(g, [[-26, h + 9], [-4, t], [4, t + 6], [28, h + 9]], { fill: '#1f0a10', stroke: '#70202a', width: 2 })); }
        },
      },
    ],
    ground(g, w, h) {
      box(g, -5, 0, w + 10, h + 9, { fill: '#ff6a1f', stroke: null });
      hills(g, w, h, 16, [[3, 6, 0], [2, 10, 1]], { fill: '#ffb52e', stroke: null });
      hills(g, w, h, 30, [[3, 5, 2], [2, 9, 0]], { fill: '#e8471a', stroke: null });
      for (let y = 62, i = 0; y < h + 9; y += 30, i++) hills(g, w, h, y, [[4, 4 + (i % 3), i], [2, 9, i * 2]], { fill: i % 2 ? '#e8471a' : '#ff7d24', stroke: null });
      box(g, -5, 0, w + 10, 9, { fill: '#2a1015' });
    },
    // Cracked black rock, lava showing through.
    pipe(g, w, l) {
      const outline = pipeBox(g, w, l, '#3a2a33', '#0d0508', 6);
      shade(g, w, l, '#54404b', '#261a21');
      const r = seeded(17);
      for (const [width, stroke] of [[7, 'rgba(255,90,20,.45)'], [2.8, '#ffc14a']]) {
        const q = seeded(18);
        let x = w / 2;
        line(g, Array.from({ length: Math.ceil(l / 22) + 1 }, (_, i) => { x = Math.max(12, Math.min(w - 12, x + (q() - 0.5) * 36)); return [x, 32 + i * 22]; }), { stroke, width });
      }
      for (let y = 60; y < l; y += 50) { const d = r() < 0.5 ? 0 : 1; line(g, [[d * w, y], [w * (d ? 0.72 : 0.28), y + 12]], { stroke: '#ff8a3a', width: 2.4 }); }
      g.fillStyle = '#ff7a2f'; g.fillRect(4, 4, w - 8, 9);
      g.fillStyle = '#ffd27a'; g.fillRect(4, 4, w - 8, 3.5);
      outline();
    },
    bits: {
      n: 26, make: (r) => ({ vx: -0.4 - r() * 0.5, vy: -0.7 - r(), s: 1.4 + r() * 2.6, at: r() * 9, size: 6 }),
      draw: (g, b, now) => circle(g, b.x + Math.sin(now / 400 + b.at) * 5, b.y, b.s, { fill: b.at > 4 ? '#ffb52e' : '#ff6a1f', stroke: null }),
    },
  },
  {
    key: 'pixel', name: '8-Bit', form: 'pixel', puff: '#306230', square: true, tune: [523, 659, 784, 1047, 784, 1047],
    base(g, v) {
      g.fillStyle = '#c4cf7b'; g.fillRect(v.x0, v.y0, v.w, v.h);
      const r = seeded(10);
      g.fillStyle = '#b1bf68';
      for (let y = Math.floor(v.y0 / 10) * 10; y < v.y1; y += 10) if (r() < Math.max(0, (y - v.y0) / v.h)) g.fillRect(v.x0, y, v.w, 10);
    },
    layers: [
      {
        speed: 0.12, h: 560,
        draw(g, w, h) {
          const blocks = (x, rows, color, size = 10) => wrapped(g, w, x, () => {
            g.fillStyle = color;
            rows.forEach((row, j) => [...row].forEach((c, i) => { if (c === '#') g.fillRect(i * size, j * size, size + 0.5, size + 0.5); }));
          });
          const cloud = ['...####...', '.########.', '##########', '.########.'];
          for (const [x, y] of [[80, 70], [360, 150], [600, 40]]) { g.save(); g.translate(0, y); blocks(x, cloud, '#dfe8a8'); g.restore(); }
          const r = seeded(12);
          g.fillStyle = '#8bac0f';
          for (let x = 0, t = 10; x < w; x += 20) { t = Math.max(5, Math.min(16, t + Math.round((r() - 0.5) * 5))); g.fillRect(x, h - t * 10, 20.5, t * 10); }
        },
      },
      {
        speed: 0.4, h: 100,
        draw(g, w, h) {
          for (let x = 20; x < w; x += 100) {
            g.fillStyle = '#4b7a22';
            g.fillRect(x + 10, h - 50, 40, 10); g.fillRect(x, h - 40, 60, 30); g.fillRect(x + 20, h - 60, 20, 10);
            g.fillRect(x + 25, h - 10, 10, 10);
          }
        },
      },
    ],
    ground(g, w, h) {
      g.fillStyle = '#306230'; g.fillRect(-5, 0, w + 10, h + 9);
      g.fillStyle = '#8bac0f'; g.fillRect(-5, 5, w + 10, 10);
      g.fillStyle = '#4b7a22';
      for (let y = 20, i = 0; y < h; y += 20, i++) for (let x = (i % 2) * 20; x < w; x += 40) g.fillRect(x, y, 35, 15);
    },
    pipe(g, w, l) {
      g.fillStyle = '#0f380f'; g.fillRect(0, 0, w, l + 20);
      g.fillStyle = '#306230'; g.fillRect(5, 5, w - 10, l + 20);
      for (let y = 35, i = 0; y < l + 20; y += 20, i++) {
        g.fillStyle = '#4b7a22';
        for (const [x, q] of i % 2 ? [[5, 25], [35, 25]] : [[5, 10], [20, 25], [50, 10]]) g.fillRect(x, y, q, 15);
      }
      g.fillStyle = '#0f380f'; g.fillRect(0, 25, w, 5);
      g.fillStyle = '#9bbc0f'; g.fillRect(5, 5, w - 10, 20);
      g.fillStyle = '#c4cf7b'; g.fillRect(10, 10, 15, 5);
    },
    bits: {
      n: 10, make: (r) => ({ vx: -0.8, vy: 0, s: r() < 0.5 ? 5 : 10, size: 10, high: true }),
      draw(g, b) { g.fillStyle = '#8bac0f'; g.fillRect(Math.round(b.x / 5) * 5, Math.round(b.y / 5) * 5, b.s, 5); },
    },
  },
  {
    key: 'heaven', name: 'Cloud Nine', form: 'pegasus', puff: '#fff3c4', tune: [523, 659, 784, 1047, 1319],
    base(g, v) {
      sky(g, v, ['#8ec9f5', '#d6c8f7', '#ffd3e0', '#fff1cf']);
      const x = v.x0 + v.w * 0.55, y = 560, r = Math.min(360, v.w * 0.52);
      ['#f2788f', '#f8b26a', '#fbe27a', '#8fd694', '#7db8ee', '#b79be6'].forEach((c, i) => {
        ink(g, { stroke: c, width: 15 }, () => g.arc(x, y, r - i * 14, Math.PI, TAU));
      });
    },
    layers: [
      {
        speed: 0.14, h: 220,
        draw(g, w, h) { for (const [x, y, s] of [[40, 90, 2], [260, 120, 2.3], [480, 80, 2.1], [650, 130, 1.9]]) wrapped(g, w, x, () => { puffyCloud(g, 0, y, s, { fill: '#ffe9f0', stroke: 'rgba(150,110,160,.5)', width: 1.4 }); g.fillStyle = '#ffe9f0'; g.fillRect(-20, y + 24 * s + 1, 84 * s, h); }); },
      },
      {
        speed: 0.38, h: 120,
        draw(g, w, h) { for (let x = 0; x < w; x += 100) wrapped(g, w, x, () => { puffyCloud(g, 0, 56 + (x % 300) / 9, 1.6, { fill: '#fff', stroke: 'rgba(150,110,160,.6)', width: 1.6 }); }); g.fillStyle = '#fff'; g.fillRect(-5, h - 18, w + 10, 30); },
      },
    ],
    ground(g, w, h) {
      box(g, -5, 2, w + 10, h + 9, { fill: '#fff', stroke: null });
      ink(g, { fill: '#fff' }, () => { g.moveTo(-50, 6); for (let x = -50; x < w + 50; x += 50) g.quadraticCurveTo(x + 25, -12, x + 50, 6); });
      for (let y = 30; y < h; y += 30) for (let x = (y * 3) % 80; x < w; x += 100) ink(g, { stroke: '#e6cfe6', width: 2.6 }, () => g.arc(x, y, 15, Math.PI * 1.1, Math.PI * 1.9));
    },
    // Marble columns with gold tops.
    pipe(g, w, l) {
      const outline = pipeBox(g, w, l, '#fdfaf4', INK, 4);
      for (const x of [0.2, 0.36, 0.52, 0.68, 0.84]) line(g, [[w * x, 38], [w * x, l + 9]], { stroke: '#cfc6d8', width: 3.4 });
      box(g, 1.5, 1.5, w - 3, 16, { fill: '#ffd35c', width: 2.6 });
      box(g, 5, 17.5, w - 10, 14, { fill: '#f0b93a', width: 2.4 });
      outline();
    },
    bits: {
      n: 16, make: (r) => ({ vx: -0.4, vy: -0.25 - r() * 0.3, s: 3 + r() * 5, at: r() * 9, size: 9 }),
      draw(g, b, now) {
        const s = b.s * (0.5 + 0.5 * Math.abs(Math.sin(now / 350 + b.at)));
        line(g, [[b.x, b.y - s], [b.x + s * 0.3, b.y - s * 0.3], [b.x + s, b.y], [b.x + s * 0.3, b.y + s * 0.3], [b.x, b.y + s], [b.x - s * 0.3, b.y + s * 0.3], [b.x - s, b.y], [b.x - s * 0.3, b.y - s * 0.3]], { fill: '#ffd35c', stroke: null });
      },
    },
  },
];

// The world at a level (a level is EVERY points). After the last one they're mixed up: one world's page, another's
// things to fly between, another's Trusty, a new mix each level, the same for everyone, and never the page just left. `things` is
// the key of the world whose things are in the way.
export function worldAt(level) {
  const n = WORLDS.length, lap = Math.floor(level / n);
  if (!lap) return { ...WORLDS[level], things: WORLDS[level].key, level };
  const things = WORLDS[(level * 9 + lap * 3) % n];
  const scene = WORLDS[(level * 3 + lap + 3) % n];
  return { ...scene, form: WORLDS[(level * 7 + lap) % n].form, pipe: things.pipe, things: things.key, name: `Mix-up #${level - n + 1}`, level };
}

/* ---------- Trusty ---------- */

const PAD = 30; // room round him for hats and such, which stick out of the box he really crashes with
const SPRITE = 3;

function spriteSheet(draw) {
  const { canvas, ctx } = offscreen(HORSE_W + PAD * 2, HORSE_H + PAD * 2, SPRITE);
  ctx.translate(PAD, PAD);
  draw(ctx);
  return canvas;
}

// Cuts a drawing out of paper: a white edge all the way round it, so he shows on any page.
function cutOut(canvas, edge = '#ffffff', reach = 2.6) {
  const { canvas: out, ctx } = offscreen(canvas.width, canvas.height);
  for (let i = 0; i < 20; i++) ctx.drawImage(canvas, Math.cos((i / 20) * TAU) * reach * SPRITE, Math.sin((i / 20) * TAU) * reach * SPRITE);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(canvas, 0, 0);
  return out;
}

// `art` is the three drawings of him: { classic, detailed, seahorse }.
export function makeForms(art) {
  const size = { width: HORSE_W * SPRITE, height: HORSE_H * SPRITE };
  // trusty.png faces left; in the game he faces the way he flies, like the detailed horse.
  const drawn = (color) => inkSprite(art.classic, { ...size, clearEdges: 4, flip: true, color });
  const trusty = drawn(INK);
  // Twice, a touch apart, so his thin pen line still shows at a phone's size.
  const put = (g, img) => { for (const d of [0, 0.7]) g.drawImage(img, d, d, HORSE_W, HORSE_H); };
  const face = (g, fill = '#fff') => oval(g, 75.5, 23.7, 13, 17, { fill, stroke: null });
  const dressed = (before, after) => cutOut(spriteSheet((g) => { before?.(g); face(g); put(g, trusty); after?.(g); }));

  const neon = spriteSheet((g) => {
    const line = drawn('#ffc4f2');
    face(g, '#2b0b56');
    g.shadowColor = '#ff2dc8';
    g.shadowBlur = 18;
    put(g, line);
    put(g, line);
  });
  const tiny = offscreen(52, 44); // he's drawn 3 units to a pixel
  tiny.ctx.drawImage(spriteSheet((g) => { face(g, '#e6efb0'); for (const d of [0, 1]) g.drawImage(trusty, d, d, HORSE_W, HORSE_H); }), 0, 0, 52, 44);
  const dots = tiny.ctx.getImageData(0, 0, 52, 44);
  for (let i = 0; i < dots.data.length; i += 4) {
    const d = dots.data, on = d[i + 3] > 70, dark = d[i] < 150;
    [d[i], d[i + 1], d[i + 2], d[i + 3]] = [...(dark ? [15, 56, 15] : [230, 239, 176]), on ? 255 : 0];
  }
  tiny.ctx.putImageData(dots, 0, 0);

  return {
    classic: dressed(),
    detailed: spriteSheet((g) => {
      box(g, 0, 0, HORSE_W, HORSE_H, { fill: '#fff', stroke: null });
      g.drawImage(art.detailed, 3, 3, HORSE_W - 6, HORSE_H - 6);
      box(g, 1, 1, HORSE_W - 2, HORSE_H - 2, { width: 2 });
    }),
    seahorse: cutOut(spriteSheet((g) => {
      const line = inkSprite(art.seahorse, { ...size, color: INK });
      oval(g, 46.5, 17, 11.5, 12, { fill: '#fff', stroke: null });
      for (const [x, y] of [[0, 0], [0.8, 0], [0, 0.8]]) g.drawImage(line, x, y, HORSE_W, HORSE_H);
    })),
    astronaut: dressed((g) => {
      ink(g, { fill: '#c9d1de', width: 2.4 }, () => g.roundRect(30, 31, 22, 21, 5));
      line(g, [[41, 33], [41, 50]], { width: 1.8 });
    }, (g) => {
      circle(g, 75.5, 24, 22, { fill: 'rgba(150,215,255,.3)', width: 2.4 });
      ink(g, { stroke: 'rgba(255,255,255,.95)', width: 3 }, () => g.arc(75.5, 24, 17.5, -0.9, -0.1));
      box(g, 62, 44, 24, 5, { fill: '#c9d1de', width: 2 });
    }),
    // Trusty Run's sea: the seahorse has no legs to run on.
    snorkel: dressed(null, (g) => {
      ink(g, { stroke: INK, width: 7 }, () => { g.moveTo(88, 34); g.quadraticCurveTo(97, 32, 96, 18); g.lineTo(96, -8); });
      ink(g, { stroke: '#ff7a2f', width: 3.6 }, () => { g.moveTo(88, 34); g.quadraticCurveTo(97, 32, 96, 18); g.lineTo(96, -8); });
      ink(g, { fill: 'rgba(120,215,255,.45)', width: 2.6 }, () => g.roundRect(61, 11, 29, 15, 6));
      for (const [x, y] of [[20, 71], [58, 71]]) line(g, [[x, y - 4], [x + 15, y + 1], [x - 2, y + 2], [x, y - 4]], { fill: '#ffd23f', width: 1.8 });
    }),
    cowboy: dressed(null, (g) => {
      line(g, [[62, 40], [80, 43], [66, 54], [62, 40]], { fill: '#d6334b', width: 2 });
      ink(g, { fill: '#96602f', width: 2.4 }, () => { g.moveTo(62, 8); g.quadraticCurveTo(62, -13, 69, -12); g.quadraticCurveTo(75, -7, 82, -12); g.quadraticCurveTo(89, -12, 89, 8); });
      box(g, 62.5, 2, 26, 5, { fill: '#d6334b', width: 1.6 });
      ink(g, { fill: '#b27a42', width: 2.4 }, () => { g.moveTo(50, 2); g.quadraticCurveTo(75, 15, 101, 2); g.quadraticCurveTo(96, 14, 75, 14); g.quadraticCurveTo(56, 14, 50, 2); });
    }),
    neon: cutOut(neon, '#ff2dc8', 1.6),
    beanie: dressed(null, (g) => {
      ink(g, { fill: '#2f6fd0', width: 2.4 }, () => { g.moveTo(61, 11); g.bezierCurveTo(60, -12, 91, -12, 90, 11); });
      for (const x of [68, 75.5, 83]) line(g, [[x, 2], [75.5, -6]], { stroke: '#fff', width: 2.2 });
      ink(g, { fill: '#fff', width: 2.2 }, () => g.roundRect(59, 7, 33, 8, 4));
      circle(g, 75.5, -10, 5.5, { fill: '#fff', width: 2.2 });
      ink(g, { fill: '#d6334b', width: 2.2 }, () => g.roundRect(60, 39, 24, 8, 4));
    }),
    evil: dressed((g) => {
      ink(g, { stroke: '#d6202f', width: 3.4 }, () => { g.moveTo(8, 52); g.quadraticCurveTo(-14, 48, -8, 28); });
      line(g, [[-14, 30], [-7, 16], [-2, 31], [-14, 30]], { fill: '#d6202f', stroke: '#d6202f', width: 1.5 });
    }, (g) => {
      for (const d of [-1, 1]) ink(g, { fill: '#d6202f', width: 2.2 }, () => { g.moveTo(75.5 + d * 4, 7); g.quadraticCurveTo(75.5 + d * 8, 1, 75.5 + d * 7, -10); g.quadraticCurveTo(75.5 + d * 17, -3, 75.5 + d * 11, 11); g.closePath(); });
      line(g, [[67, 10.5], [75, 15]], { width: 3 });
      line(g, [[87, 10.5], [79, 15]], { width: 3 });
    }),
    pixel: cutOut(spriteSheet((g) => { g.imageSmoothingEnabled = false; g.drawImage(tiny.canvas, -PAD, -PAD, HORSE_W + PAD * 2, HORSE_H + PAD * 2); }), '#e6efb0', 2),
    pegasus: dressed(null, (g) => { oval(g, 75.5, -5, 14, 4, { stroke: '#8a5a00', width: 5.5 }); oval(g, 75.5, -5, 14, 4, { stroke: '#ffd035', width: 3 }); }),
  };
}

function wing(g, angle, fill) {
  g.save();
  g.translate(50, 52);
  g.rotate(angle);
  ink(g, { fill, width: 2.4 }, () => {
    g.moveTo(6, 0);
    g.bezierCurveTo(4, -26, -14, -42, -40, -44);
    g.quadraticCurveTo(-32, -36, -36, -32); g.quadraticCurveTo(-24, -28, -29, -22);
    g.quadraticCurveTo(-16, -19, -21, -12); g.quadraticCurveTo(-9, -10, -10, 0);
    g.closePath();
  });
  g.restore();
}

// Him, at the top left of the box he crashes with. `v` is how fast he's falling.
export function drawForm(g, forms, form, now, v) {
  const beat = Math.max(-0.7, Math.min(0.35, -v * 0.07));
  if (form === 'astronaut' && v < 1) { // the jetpack
    const s = 12 + Math.sin(now / 30) * 4 - v * 1.6;
    line(g, [[33, 53], [36, 53 + s], [41, 55], [46, 53 + s], [49, 53]], { fill: '#ff8a2b', stroke: '#fff3b0', width: 2 });
  } else if (form === 'beanie') {
    const wave = (x) => 43 + Math.sin(now / 90 + x / 9) * 4 - v * 0.6 * ((64 - x) / 30);
    const tail = Array.from({ length: 7 }, (_, i) => [64 - i * 6, wave(64 - i * 6)]);
    line(g, tail, { stroke: '#fff', width: 15 });
    line(g, tail, { stroke: INK, width: 11 });
    line(g, tail, { stroke: '#d6334b', width: 7 });
  } else if (form === 'pegasus') {
    wing(g, beat * -1 - 0.15, '#dfe7f5');
  } else if (form === 'seahorse') {
    // The seahorse is a thin line in the middle of the same wide hitbox as the other forms (kept so
    // scores stay comparable), so show the box he really crashes with.
    g.save();
    g.setLineDash([8, 6]);
    for (const [stroke, width] of [['rgba(20,40,80,.35)', 4], ['rgba(255,255,255,.85)', 2]]) { g.strokeStyle = stroke; g.lineWidth = width; g.strokeRect(0, 0, HORSE_W, HORSE_H); }
    g.restore();
  }
  g.drawImage(forms[form], -PAD, -PAD, HORSE_W + PAD * 2, HORSE_H + PAD * 2);
  if (form === 'pegasus') wing(g, beat * -1, '#fff');
}

/* ---------- Painting a world ---------- */

function bake(w, h, scale, draw) {
  const { canvas, ctx } = offscreen(w, h, scale);
  ctx.lineJoin = ctx.lineCap = 'round';
  draw(ctx);
  return canvas;
}

// A world's pictures, drawn once for the view and the screen's density. `steps` draws them one at a time, so the
// next world can be got ready a piece a frame while the game's on.
export function prepare(world, view, scale, { pipes = true } = {}) {
  const painted = { world, view, layers: [] };
  const deep = view.y1 - H;
  const long = Math.max(H - PIPE_GAP, 300 - view.y0) + 10;
  const steps = [
    () => { painted.base = bake(view.w, view.h, scale, (g) => { g.translate(-view.x0, -view.y0); world.base(g, view); }); },
    ...world.layers.map((layer, i) => () => { painted.layers[i] = bake(TILE, layer.h, scale, (g) => layer.draw(g, TILE, layer.h)); }),
    () => { painted.ground = bake(TILE, deep + UP, scale, (g) => { g.translate(0, UP); world.ground(g, TILE, deep); }); },
    ...!pipes ? [] : [() => { painted.bottom = bake(PIPE_W, long, scale, (g) => world.pipe(g, PIPE_W, long, false)); },
    () => { painted.top = bake(PIPE_W, long, scale, (g) => { g.translate(0, long); g.scale(1, -1); world.pipe(g, PIPE_W, long, true); }); }],
  ];
  const r = seeded(world.level + 99);
  painted.bits = Array.from({ length: world.bits.n }, () => ({ ...world.bits.make(r), x: view.x0 + r() * view.w, y: r() }));
  for (const b of painted.bits) b.y = view.y0 + b.y * (b.high ? 300 - view.y0 : view.h);
  painted.long = long;
  painted.ready = () => !steps.length;
  painted.next = () => steps.shift()?.();
  painted.finish = () => { while (steps.length) painted.next(); return painted; };
  return painted;
}

// `dt` in 60ths of a second. Whatever leaves one side of the view comes back in the other.
export function moveBits(painted, dt) {
  const { view, bits } = painted;
  for (const b of bits) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x < view.x0 - b.size * 1.5) b.x = view.x1 + b.size * 0.3;
    if (b.y < view.y0 - b.size) b.y = view.y1 + b.size;
    if (b.y > view.y1 + b.size) b.y = view.y0 - b.size;
  }
}

function strip(g, canvas, view, scroll, y, h) {
  for (let x = view.x0 - ((((view.x0 + scroll) % TILE) + TILE) % TILE); x < view.x1; x += TILE) g.drawImage(canvas, x, y, TILE + 0.5, h);
}

// Everything but Trusty. `scroll` is how far he's flown, in world units; `blend` is how far between two steps it is.
export function drawWorld(g, painted, { pipes = [], scroll = 0, blend = 1, now = 0 } = {}) {
  const { world, view, long } = painted;
  g.drawImage(painted.base, view.x0, view.y0, view.w, view.h);
  world.layers.forEach((layer, i) => strip(g, painted.layers[i], view, scroll * layer.speed, H - layer.h, layer.h));
  for (const b of painted.bits) world.bits.draw(g, b, now);
  for (const p of pipes) {
    const x = p.prevX + (p.x - p.prevX) * blend;
    g.drawImage(painted.top, x, p.top - long, PIPE_W, long);
    g.drawImage(painted.bottom, x, p.top + PIPE_GAP, PIPE_W, long);
  }
  strip(g, painted.ground, view, scroll, H - UP, view.y1 - H + UP);
}

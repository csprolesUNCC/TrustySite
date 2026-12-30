// Moves the animated comics share, for a scene's play(s): someone walking in, a punch landing, a cloud going poof,
// water, tears, hearts. `s` is what comic-pose.js gives play(); times are seconds into the scene, places are page
// pixels (s.at() finds them), and `names` are pieces or people ("jim" is all of him).
import { bounce, chance, clamp, lerp, pop, smooth } from './comic-timing.js';

export const TAU = Math.PI * 2;
/** Something that keeps falling out of the top of the panel and in again. */
export const rain = (s, name, id, { x = 0, speed, start, spin = 0 }) => {
  const [, y0, , y1] = s.box;
  const deep = y1 - y0 + 90;
  const it = s.copy(name, id);
  const y = ((s.t * speed + start * deep) % deep) - 45;
  return { it, y, deep, x, spin };
};
/** A tear running from where it starts, over and over. */
export const drip = (s, name, n, { x = 0, y = 26, every = 0.9 } = {}) => {
  const k = ((s.t / every + chance(n)) % 1);
  Object.assign(s.p(name), { x: x * (k - 0.5), y: y * (k - 0.5), alpha: clamp(Math.min(k * 6, (1 - k) * 4)) });
};
/** Air going up from someone's mouth. */
export const air = (s, x, y, { many = 6, up = 110, every = 2.4, size = 4 } = {}) => s.draw((c) => {
  for (let i = 0; i < many; i += 1) {
    const k = (s.t / every + i / many) % 1;
    c.globalAlpha = clamp((1 - k) * 3) * clamp(k * 8);
    c.lineWidth = 1.7;
    c.beginPath();
    c.arc(x + 6 * Math.sin(k * 9 + i * 2) + (chance(i) - 0.5) * 12, y - up * k, size * (0.5 + 0.6 * chance(i * 3)), 0, TAU);
    c.stroke();
  }
});
/** Water thrown up where something went in. k goes 0 to 1. */
export const splash = (s, x, y, k, size = 1) => { if (k > 0 && k < 1) s.draw((c) => {
  for (let i = 0; i < 13; i += 1) {
    const a = -Math.PI * (0.12 + 0.76 * (i / 12));
    const v = (62 + 40 * chance(i * 7)) * size;
    const px = x + Math.cos(a) * v * k * 1.1;
    const py = y + Math.sin(a) * v * k * 1.9 + 105 * size * k * k;
    if (py > y + 4) continue;
    c.beginPath();
    c.moveTo(px, py);
    c.lineTo(px - Math.cos(a) * 7 * size, py - (Math.sin(a) + 1.6 * k) * 8 * size);
    c.stroke();
  }
}); };
/** Little lines around something that shines. */
export const shine = (s, x, y, r, { rays = 8, turn = 0.6 } = {}) => s.draw((c) => {
  c.lineWidth = 2;
  for (let i = 0; i < rays; i += 1) {
    const a = (i / rays) * TAU + s.t * turn;
    const near = r * (1 + 0.12 * Math.sin(s.t * 7 + i * 2));
    const far = near + r * (0.28 + 0.16 * Math.sin(s.t * 9 + i * 3));
    c.beginPath();
    c.moveTo(x + Math.cos(a) * near, y + Math.sin(a) * near);
    c.lineTo(x + Math.cos(a) * far, y + Math.sin(a) * far);
    c.stroke();
  }
});
/** The whole crowd, each on their own beat. */
export const jump = (s, names, high, speed, { still = false } = {}) => names.split(' ').forEach((name, i) => {
  const beat = Math.abs(Math.sin(s.t * speed + (still ? 0 : chance(i * 3) * 3)));
  s.group(name, { y: -high * beat * (0.7 + 0.6 * chance(i)), rot: 0.05 * Math.sin(s.t * speed + i) });
});
export const LAND = 0.62;
/** Hearts floating up from somewhere. */
export const hearts = (s, x0, y0, from, { many = 4, size = 5.5, up = 52 } = {}) => { if (s.t > from) s.draw((c) => {
  for (let i = 0; i < many; i += 1) {
    const k = clamp((s.t - from - i * 0.22) / 1.3);
    if (k <= 0 || k >= 1) continue;
    const x = x0 + (i - (many - 1) / 2) * 13 + 5 * Math.sin(k * 7 + i);
    const y = y0 - up * k;
    const r = size;
    c.globalAlpha = clamp((1 - k) * 3);
    c.lineWidth = 1.9;
    c.beginPath();
    c.moveTo(x, y + r);
    c.bezierCurveTo(x - r * 2, y - r * 0.4, x - r * 0.8, y - r * 1.7, x, y - r * 0.5);
    c.bezierCurveTo(x + r * 0.8, y - r * 1.7, x + r * 2, y - r * 0.4, x, y + r);
    c.stroke();
  }
}); };
/** Lines rushing in at a face from all around, as strong as `a`. */
export const zoomLines = (s, x, y, a, { near = 92, far = 260 } = {}) => s.draw((c) => {
  c.globalAlpha = 0.55 * a;
  for (let i = 0; i < 26; i += 1) {
    const angle = (i / 26) * TAU + 0.1 * chance(s.frame * 31 + i);
    const r = near + 22 * chance(s.frame * 17 + i * 3);
    c.beginPath();
    c.moveTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
    c.lineTo(x + Math.cos(angle) * far, y + Math.sin(angle) * far);
    c.stroke();
  }
}, true);
/** Comes hopping in from (x, y) away to where they were drawn. */
export const walk = (s, names, { from = 0.95, over = 1.1, x = 0, y = 0, hop = 6, steps = 4 } = {}) => {
  const k = s.k(from, over);
  const beat = Math.sin(Math.PI * steps * k);
  s.group(names, { x: x * (1 - k), y: y * (1 - k) - hop * Math.abs(beat), rot: 0.06 * beat });
  s.clip(names);
};
/** Comes gliding in from (x, y) away, or with `away`, goes there: a tractor, a UFO. */
export const slide = (s, names, from, { x = 0, y = 0, over = 1.2, away = false } = {}) => {
  const k = away ? smooth(s.k(from, over)) : 1 - smooth(s.k(from, over));
  s.group(names, { x: x * k, y: y * k });
  s.clip(names);
};
/** Shaking all over: scared, cold, or an engine running. */
export const tremble = (s, names, much = 1.5) => s.group(names, { x: much * s.wob(31), y: much * 0.6 * s.wob(27, 1) });
/** Floating up and down, tipping a little. */
export const bob = (s, names, { high = 4, speed = 2.2, tip = 0.04, n = 0 } = {}) => s.group(names, { at: s.at(names), y: high * s.wob(speed, n), rot: tip * s.wob(speed * 0.7, n + 1) });
/** Drawn in lines that pop out around something (rays that are a piece of their own), and keep shimmering. */
export const beam = (s, names, from, at) => {
  const k = s.k(from, 0.4);
  const size = Math.max(0.01, pop(k)) * (1 + 0.04 * s.wob(5));
  s.group(names, { at, sx: size, sy: size, rot: 0.05 * s.wob(2.3) });
  s.fade(names, k > 0 ? 1 : 0);
};
/** Drops in from above and bounces. */
export const drop = (s, names, from, { high = 300, over = LAND } = {}) => {
  const k = s.k(from, over);
  s.group(names, { y: -high * (1 - bounce(k)) });
  s.fade(names, k > 0 ? 1 : 0);
  s.clip(names);
};
/** Slams down onto the page from close to your face. */
export const slam = (s, names, from, { big = 2.6, over = 0.22, shake = 12 } = {}) => {
  const k = s.k(from, over);
  const size = lerp(big, 1, k * k);
  s.group(names, { at: s.at(names, 0.5, 0.5), sx: size, sy: size });
  s.fade(names, clamp(k * 3));
  if (s.t > from + over && s.t < from + over + 0.28) s.rattle(shake);
};
/** Up on their toes and down again, once. */
export const hop = (s, names, from, { high = 12, over = 0.35 } = {}) => s.group(names, { y: -high * Math.sin(Math.PI * s.k(from, over)) });
/** A cloud bursting out of nowhere, with whatever is written on it (`names`: the cloud and its words). */
export const poof = (s, names, from, { shake = 12 } = {}) => {
  const k = s.k(from, 0.34);
  const at = s.at(names, 0.5, 0.5);
  const size = Math.max(0.01, pop(k)) * (1 + 0.05 * s.k(from + 0.3, 3));
  s.group(names, { at, sx: size * (1 + 0.012 * s.wob(5)), sy: size * (1 - 0.012 * s.wob(5)), rot: 0.02 * s.wob(2.2) });
  s.fade(names, k > 0 ? 1 : 0);
  if (k > 0 && k < 1) s.rattle(shake);
  const [w, h] = [s.box[2] - s.box[0], s.box[3] - s.box[1]];
  s.draw((c) => { // little puffs thrown off it
    for (let i = 0; i < 12; i += 1) {
      const out = s.k(from + 0.1 + 0.12 * chance(i * 3), 1.1);
      if (out <= 0 || out >= 1) continue;
      const a = (i / 12) * TAU + chance(i);
      const far = 0.34 + 0.24 * (1 - (1 - out) ** 2);
      c.globalAlpha = 1 - out;
      c.beginPath();
      c.arc(at[0] + Math.cos(a) * w * far, at[1] + Math.sin(a) * h * far, 3 + 6 * out * chance(i * 7 + 1) + 2, a, a + 4.6);
      c.stroke();
    }
  });
};
/** Something hitting something: a star of lines, and everything shakes. */
export const hit = (s, x, y, from, { size = 26, shake = 12 } = {}) => {
  const k = s.k(from, 0.4);
  if (k <= 0 || k >= 1) return;
  s.rattle(shake * (1 - k));
  s.draw((c) => {
    c.globalAlpha = 1 - k * k;
    for (let i = 0; i < 11; i += 1) {
      const a = (i / 11) * TAU + 0.3;
      const far = size * (0.5 + 0.7 * k) * (i % 2 ? 1.25 : 0.85);
      c.beginPath();
      c.moveTo(x + Math.cos(a) * far * (0.35 + 0.5 * k), y + Math.sin(a) * far * (0.35 + 0.5 * k));
      c.lineTo(x + Math.cos(a) * far, y + Math.sin(a) * far);
      c.stroke();
    }
  });
};
/** Fire, or anything that flickers from the ground up. */
export const flicker = (s, names, much = 0.07) => {
  const n = s.frame;
  s.group(names, { at: s.at(names, 0.5, 1), sy: 1 + much * (chance(n * 3) - 0.35) + much * 0.4 * s.wob(5), sx: 1 + much * 0.35 * (chance(n * 7) - 0.5), rot: much * 0.16 * s.wob(3.7) });
};
/** The air going past someone who's falling (or, with `down`, flying up). */
export const rush = (s, a = 1, { many = 14, speed = 1.9, long = 16, down = false } = {}) => s.draw((c) => {
  const [x0, y0, x1, y1] = s.box;
  c.globalAlpha = 0.45 * a;
  c.lineWidth = 1.8;
  for (let i = 0; i < many; i += 1) {
    const k = (s.t * speed + chance(i * 3)) % 1;
    const y = down ? lerp(y0, y1, k) : lerp(y1, y0, k);
    const x = lerp(x0, x1, (i + 0.5) / many);
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x, y - long);
    c.stroke();
  }
}, true);
/** Tears running down from an eye. */
export const tears = (s, x, y, { many = 3, down = 34, every = 0.8, from = 0 } = {}) => { if (s.t > from) s.draw((c) => {
  for (let i = 0; i < many; i += 1) {
    const k = ((s.t - from) / every + i / many) % 1;
    c.globalAlpha = clamp(Math.min(k * 6, (1 - k) * 4));
    c.lineWidth = 1.8;
    const at = y + down * k * k;
    c.beginPath();
    c.moveTo(x, at - 4);
    c.quadraticCurveTo(x + 3.4, at + 2, x, at + 3);
    c.quadraticCurveTo(x - 3.4, at + 2, x, at - 4);
    c.stroke();
  }
}); };
/** Little clouds coming out of something, drifting to (dx, dy). */
export const smoke = (s, x, y, { many = 5, dx = 0, dy = -40, every = 1.6, size = 6, a = 1 } = {}) => s.draw((c) => {
  for (let i = 0; i < many; i += 1) {
    const k = (s.t / every + i / many) % 1;
    c.globalAlpha = a * clamp(k * 8) * (1 - k);
    c.lineWidth = 1.8;
    c.beginPath();
    c.arc(x + dx * k + 3 * Math.sin(k * 8 + i), y + dy * k, size * (0.4 + k), i, i + 4.7);
    c.stroke();
  }
});
/** How far along something slow is that starts and stops gently. */
export const ease = (s, from, over) => smooth(s.k(from, over));

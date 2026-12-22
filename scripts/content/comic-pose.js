// Where every piece of an animated comic's scene is at a given moment: pure, so the tests can play a whole episode
// without a browser. An episode's own play() says what's special about each scene; the words, the bubbles, and
// everyone breathing, blinking and talking are done here.
import { mouthAt, clamp, lerp, pop, chance } from './comic-timing.js';

export const WOBBLE_FPS = 7; // how often the lines are swapped for another tracing of themselves

const fresh = (src) => ({ src, x: 0, y: 0, rot: 0, sx: 1, sy: 1, at: null, alpha: 1, show: 1, wave: null, clip: false, under: false, groups: [] });
/**
 * A scene (from buildTimeline(), with its pieces and scale from art.json) at t seconds in: `poses` says where every
 * piece is, `marks` what's drawn by hand on top or under, `shake` how far off the camera is. `still` is for people
 * who asked for less motion: the drawing as it was drawn, with the words coming in one piece at a time.
 */
export function pose(scene, t, still = false) {
  const poses = new Map(Object.keys(scene.pieces).map((name) => [name, fresh(name)]));
  const marks = [];
  const list = (names) => (Array.isArray(names) ? names : names.split(' '));
  const p = (name) => {
    const it = poses.get(name);
    if (!it) throw new Error(`Scene ${scene.i} has no piece "${name}"`);
    return it;
  };
  const s = {
    t,
    dur: scene.dur,
    box: scene.box,
    said: scene.speech,
    frame: Math.floor(t * WOBBLE_FPS),
    shake: [0, 0],
    p,
    /** Move several pieces as one, around a point. */
    group(names, move) { for (const name of list(names)) p(name).groups.push(move); return move; },
    copy(name, id) { const it = { ...fresh(name), groups: [] }; poses.set(id, it); return it; },
    hide(names) { for (const name of list(names)) p(name).alpha = 0; },
    /** How far through [from, from + for] it is, 0 to 1. */
    k: (from, over) => clamp((t - from) / over),
    wob: (speed, n = 0) => Math.sin(t * speed + n * 2.4),
    talk: (who) => scene.speech.reduce((most, line) => (line.who === who ? Math.max(most, mouthAt(line, t)) : most), 0),
    /** Drawn on top in page pixels, with a pencil. */
    draw: (fn, under = false) => marks.push({ fn, under }),
    rattle(amount) { if (!still) s.shake = [amount * (chance(s.frame * 3 + 1) - 0.5), amount * (chance(s.frame * 3 + 2) - 0.5)]; },
  };

  // Words are written as they're said, in a bubble that pops up just before.
  for (const line of scene.speech) {
    if (line.bubble) {
      const it = p(line.bubble);
      const k = (t - line.start + 0.3) / 0.32;
      it.alpha = k > 0 ? 1 : 0;
      if (!still) {
        it.at = line.tail ?? null;
        it.sx = it.sy = Math.max(0.01, pop(k));
        it.rot = 0.012 * Math.sin(t * 8) * mouthAt(line, t);
      }
    }
    for (const part of line.parts) {
      const it = p(part.piece);
      it.show = still ? Number(t >= part.from) : clamp((t - part.from) / Math.max(0.15, part.to - part.from));
    }
  }
  if (still) return { poses, marks: [], shake: [0, 0] };

  // Everyone in the scene breathes, blinks and talks.
  let n = 0;
  for (const [who, them] of Object.entries(scene.cast ?? {})) {
    n += 1;
    const open = s.talk(who);
    const speaks = scene.speech.some((line) => line.who === who);
    const box = scene.pieces[list(them.head)[0]];
    const tall = box[3] / scene.scale;
    if (them.mouth && speaks) {
      const m = p(them.mouth);
      m.sy = lerp(0.4, 1.12, open);
      m.sx = lerp(1.06, 0.97, open);
      const [, , w, ht, px, py] = scene.pieces[them.mouth];
      m.at = [px + w / scene.scale / 2, py + (ht / scene.scale) * 0.3];
    }
    if (them.eyes) {
      const [, , w, ht, px, py] = scene.pieces[them.eyes];
      const every = 2.3 + chance(n + scene.i) * 1.6;
      const since = (t + chance(n * 7 + scene.i) * every) % every;
      const e = p(them.eyes);
      e.at = [px + w / scene.scale / 2, py + ht / scene.scale / 2];
      if (since < 0.13) e.sy = 0.12;
    }
    const talking = them.head && scene.speech.some((line) => line.who === who && t > line.start && t < line.end) ? 1 : 0;
    s.group([...list(them.head), ...(them.eyes ? [them.eyes] : []), ...(them.mouth ? [them.mouth] : [])], {
      at: them.neck,
      rot: 0.016 * s.wob(1.9, n) + talking * 0.035 * s.wob(6.3, n),
      y: -open * tall * 0.035,
      sy: 1 + open * (them.mouth ? 0.02 : 0.075),
      sx: 1 - open * (them.mouth ? 0.01 : 0.03),
    });
    if (them.all) s.group(them.all, { at: them.feet, sy: 1 + 0.008 * s.wob(3.1, n), rot: 0.006 * s.wob(1.3, n) });
  }
  scene.play?.(s);
  return { poses, marks, shake: s.shake };
}

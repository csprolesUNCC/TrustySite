// Flappy Trusty: the rules are still the original's, step for step (or the leaderboard's scores stop being comparable),
// every screen gets a fair look at what's coming, and there's a world for every score.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as engine from '../scripts/games/flappy-engine.js';

// The worlds import by the site's root-absolute addresses.
register(`data:text/javascript,${encodeURIComponent(`
  const root = ${JSON.stringify(new URL('..', import.meta.url).href)};
  export const resolve = (name, context, next) => next(name.startsWith('/scripts/') ? new URL('.' + name, root).href : name, context);
`)}`);
globalThis.document ??= {};
const { WORLDS, EVERY, worldAt } = await import('../scripts/games/flappy-worlds.js');

const seeded = (s) => () => { s = (s * 48271) % 2147483647; return s / 2147483647; };

// The game as it was before its makeover (January 2027), copied from the page.
function original(random) {
  const W = 800, H = 600, GRAVITY = 0.4, JUMP = -8, PIPE_GAP = 250, PIPE_W = 65, PIPE_SPEED = 4, SPAWN_EVERY = 60;
  const HORSE_X = 80, HORSE_W = 1536 / 16, HORSE_H = 1173 / 16;
  const g = { y: 250, v: -3, pipes: [], timer: 0, score: 0, over: false };
  const hits = () => g.pipes.some((p) => HORSE_X + HORSE_W > p.x && HORSE_X < p.x + PIPE_W && (g.y < p.top || g.y + HORSE_H > p.top + PIPE_GAP));
  g.flap = () => { g.v = JUMP; };
  g.step = () => {
    g.v += GRAVITY;
    g.y += g.v;
    const floor = H - HORSE_H;
    if (g.y > floor) { g.y = floor; g.v = 0; }
    g.timer += 1;
    if (g.timer > SPAWN_EVERY) { g.pipes.push({ x: W, top: Math.floor(random() * 250) + 50 }); g.timer = 0; }
    for (const p of g.pipes) p.x -= PIPE_SPEED;
    if (g.pipes.length && g.pipes[0].x < -PIPE_W) g.pipes.shift();
    if (hits()) { g.over = true; return; }
    for (const p of g.pipes) if (!p.scored && p.x + PIPE_W / 2 < HORSE_X + HORSE_W / 2) { p.scored = true; g.score += 1; }
  };
  return g;
}

test('plays exactly like the original, on any width of screen', () => {
  let points = 0, crashes = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const old = original(seeded(seed)), random = seeded(seed), now = engine.createFlight();
    const nerves = seeded(seed + 1000), slip = seed % 3 ? 0.004 : 0;
    const left = seed % 2 ? 0 : -540;
    for (let i = 0; i < 6000 && !old.over; i++) {
      // A decent player: stays in this gap, on the side of it that's nearest the one after.
      const [next, after] = old.pipes.filter((p) => p.x + 65 > 80);
      const low = (p) => p.top + 250 - 1173 / 16 - 22;
      const aim = next ? Math.max(next.top + 88, Math.min(low(next), low(after ?? next))) : 300;
      if ((old.y > aim && (old.v > 0 || old.y > aim + 30)) || nerves() < slip) { old.flap(); engine.flap(now); }
      old.step();
      const happened = engine.step(now, { random, left });
      assert.equal(now.y, old.y);
      assert.equal(now.v, old.v);
      assert.equal(now.score, old.score);
      assert.equal(happened === 'crash', old.over);
      assert.deepEqual(now.pipes.filter((p) => p.x >= -65).map((p) => [p.x, p.top]), old.pipes.map((p) => [p.x, p.top]));
    }
    points += old.score;
    crashes += old.over;
  }
  assert.ok(points > 300 && crashes > 20, `${points} points, ${crashes} crashes`);
});

test('every screen shows all of the page’s height, the next pencil, and no further ahead than the original', () => {
  for (const [w, h] of [[390, 844], [320, 568], [360, 640], [430, 932], [844, 390], [667, 375], [768, 1024], [1024, 768], [1920, 1080], [3440, 1440], [900, 720], [343, 440], [375, 300]]) {
    const v = engine.fitView(w, h), at = `${w}x${h}`;
    assert.ok(Math.abs(v.w * v.scale - w) < 1e-6 && Math.abs(v.h * v.scale - h) < 1e-6, at);
    assert.ok(v.y0 <= 1e-9 && v.y1 >= engine.H + engine.GROUND - 1e-9, at);
    assert.ok(v.x0 <= engine.HORSE_X - 40 && v.x1 <= engine.W + 1e-9, at);
    // As Trusty clears one pencil, the whole of the next is on screen.
    const spacing = (engine.SPAWN_EVERY + 1) * engine.PIPE_SPEED;
    assert.ok(v.x1 >= engine.HORSE_X + spacing + engine.PIPE_W, at);
  }
});

test('a new world every 10 points, for ever', () => {
  assert.equal(EVERY, 10);
  assert.deepEqual(WORLDS.slice(0, 3).map((w) => w.form), ['classic', 'detailed', 'seahorse']);
  for (const key of ['key', 'name', 'form']) assert.equal(new Set(WORLDS.map((w) => w[key])).size, WORLDS.length, key);
  for (let level = 0; level < 300; level++) {
    const a = worldAt(level), b = worldAt(level + 1);
    assert.ok(a.name && a.form && a.pipe && a.base && a.ground && a.bits, `level ${level}`);
    assert.notEqual(a.key, b.key, `level ${level + 1} is the same page again`);
    assert.notEqual(a.form, b.form, `level ${level + 1} is the same Trusty again`);
    if (level < WORLDS.length) assert.equal(a.key, WORLDS[level].key);
  }
});

// The worlds in Trusty Run, Trusty Snake and Trustis: every world has everything its games need, and Run shows every
// screen the same stretch of page ahead. (Flappy Trusty's are in tests/flappy.test.js.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';

// The worlds import by the site's root-absolute addresses.
register(`data:text/javascript,${encodeURIComponent(`
  const root = ${JSON.stringify(new URL('..', import.meta.url).href)};
  export const resolve = (name, context, next) => next(name.startsWith('/scripts/') ? new URL('.' + name, root).href : name, context);
`)}`);
globalThis.document ??= {};
const { WORLDS, worldAt } = await import('../scripts/games/flappy-worlds.js');
const run = await import('../scripts/games/run-worlds.js');
const snake = await import('../scripts/games/snake-worlds.js');
const page = (name) => fs.readFileSync(new URL(`../pages/games/${name}.html`, import.meta.url), 'utf8');

test('every world has its own things in Trusty Run, for ever', () => {
  for (const { key } of WORLDS) assert.ok(run.THINGS.posts[key] && run.THINGS.flyers[key], key);
  for (let level = 0; level < 300; level++) {
    const { things } = worldAt(level);
    assert.ok(run.THINGS.posts[things] && run.THINGS.flyers[things], `level ${level}`);
  }
});

test('every screen sees as far ahead in Trusty Run as the original’s 800, and Trusty himself', () => {
  for (const [w, h] of [[390, 844], [320, 568], [430, 932], [844, 390], [667, 375], [768, 1024], [1024, 768], [1920, 1080], [3440, 1440], [980, 490], [343, 298]]) {
    const v = run.fitRun(w, h), at = `${w}x${h}`;
    assert.ok(Math.abs(v.w * v.scale - w) < 1e-6 && Math.abs(v.h * v.scale - h) < 1e-6, at);
    assert.ok(Math.abs(v.x1 - run.W) < 1e-6 && v.x0 <= 40, at);
    assert.ok(v.y0 <= 1e-9 && v.y1 >= run.H - 1e-9, at);
  }
});

test('every world has a board and a hat in Trusty Snake, for ever', () => {
  for (const { key } of WORLDS) assert.ok(snake.BOARDS[key]?.things.length && snake.HATS[key], key);
  for (let level = 0; level < 30; level++) {
    const a = snake.boardAt(level), b = snake.boardAt(level + 1);
    assert.ok(a.name && a.band && a.around && a.puff && snake.HATS[a.hat], `level ${level}`);
    assert.notEqual(a.key, b.key);
  }
});

test('the pages say how often a new world comes', () => {
  assert.ok(page('run').includes(`every ${run.EVERY} points he runs into a new world`));
  assert.ok(page('run').includes(`Past ${(run.EVERY * WORLDS.length).toLocaleString('en-US')}, they start`));
  assert.ok(page('snake').includes(`Every ${snake.EVERY} snacks, the board turns into a new world`));
  assert.ok(page('snake').includes(`Past ${snake.EVERY * WORLDS.length} snacks`));
});

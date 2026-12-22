// The animated comics: every scene of every episode is played without a browser, so a piece that isn't in the art, a
// line of handwriting nobody says or a sound that doesn't exist fails here instead of on the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildTimeline, mouthAt, syllables, timeSpeech } from '../scripts/content/comic-timing.js';
import { pose } from '../scripts/content/comic-pose.js';
import { VOICES, createSound } from '../scripts/content/comic-sound.js';

const root = new URL('../', import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), 'utf8');
const toons = fs.readdirSync(new URL('scripts/content/toons/', root)).map((name) => name.replace('.js', ''));
const episodes = await Promise.all(toons.map(async (name) => {
  const episode = await import(`../scripts/content/toons/${name}.js`);
  return { name, ...episode, art: JSON.parse(read(`${episode.base.slice(1)}/art.json`)), timeline: buildTimeline(episode.scenes) };
}));

test('words come apart into syllables', () => {
  assert.equal(syllables('partators').length, 3);
  assert.equal(syllables('snickerdoodle').length, 4);
  assert.equal(syllables('Horse!!').length, 1);
  assert.equal(syllables('little').length, 2);
  assert.deepEqual(syllables('...'), []);
});

test('a speech is written and said in order, and mouths only move during it', () => {
  const speech = timeSpeech({ who: 'jim', lines: { a: 'I love dem', b: 'partators' } }, 2);
  assert.equal(speech.text, 'I love dem partators');
  assert.equal(speech.start, 2);
  assert.ok(speech.parts[0].to <= speech.parts[1].from && speech.parts[1].to <= speech.end + 1e-9);
  assert.equal(speech.said.length, 6);
  for (let i = 1; i < speech.said.length; i += 1) assert.ok(speech.said[i].t >= speech.said[i - 1].t + speech.said[i - 1].d - 1e-9);
  assert.equal(mouthAt(speech, 1.9), 0);
  assert.equal(mouthAt(speech, speech.end + 0.1), 0);
  assert.ok(mouthAt(speech, speech.said[0].t + speech.said[0].d / 2) > 0.9);
  // A silence ("." with nothing to say) still takes time
  assert.ok(timeSpeech({ who: 'crowd', lines: { d: '.' } }, 0).end > 0.3);
});

for (const { name, base, names, scenes, art, timeline } of episodes) {
  test(`${name}: the art has every scene, and its pictures are there`, () => {
    assert.equal(Object.keys(art.scenes).length, scenes.length);
    for (const i of scenes.keys()) assert.ok(fs.existsSync(new URL(`${base.slice(1)}/scene-${i}.webp`, root)), `scene-${i}.webp`);
    for (const n of Object.keys(art.pages)) assert.ok(fs.existsSync(new URL(`${base.slice(1)}/page-${n}.webp`, root)), `page-${n}.webp`);
  });

  test(`${name}: every scene plays, with every piece somewhere real`, () => {
    const pen = new Proxy({}, { get: () => () => {}, set: (_, key, value) => { assert.ok(typeof value !== 'number' || Number.isFinite(value), `${String(key)} is ${value}`); return true; } });
    for (const scene of timeline.scenes) {
      const whole = { ...scene, ...art.scenes[scene.i] };
      const xs = whole.panel.map((p) => p[0]);
      const ys = whole.panel.map((p) => p[1]);
      whole.box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      for (const still of [false, true]) {
        for (let t = 0; t <= scene.dur + 0.85; t += 0.1) {
          const { poses, marks, shake } = pose(whole, t, still);
          const where = `scene ${scene.i} at ${t.toFixed(1)}s`;
          for (const [id, it] of poses) {
            const from = it.src.startsWith('+') ? art.scenes[scene.borrow].pieces[it.src.slice(1)] : whole.pieces[it.src];
            assert.ok(from, `${where}: no piece ${it.src}`);
            for (const move of [it, ...it.groups]) {
              for (const key of ['x', 'y', 'rot', 'sx', 'sy', 'alpha', 'show']) assert.ok(move[key] === undefined || Number.isFinite(move[key]), `${where}: ${id}'s ${key} is ${move[key]}`);
              assert.ok(!move.at || move.at.every(Number.isFinite), `${where}: ${id} turns around ${move.at}`);
            }
          }
          assert.ok(shake.every(Number.isFinite), where);
          for (const mark of marks) mark.fn(pen);
        }
      }
    }
  });

  test(`${name}: everything written in the comic gets said, by someone with a name and a voice`, () => {
    for (const scene of timeline.scenes) {
      const { pieces } = art.scenes[scene.i];
      const written = scene.speech.flatMap((line) => line.parts.map((part) => part.piece));
      assert.equal(new Set(written).size, written.length, `scene ${scene.i} says something twice`);
      for (const piece of written) assert.ok(pieces[piece], `scene ${scene.i} has no "${piece}"`);
      for (const piece of Object.keys(pieces)) if (/^t\d+$/.test(piece)) assert.ok(written.includes(piece), `scene ${scene.i}: nobody says ${piece}`);
      if (!scene.speech.length) assert.ok(scene.sign, `scene ${scene.i} has no words and no caption`);
      for (const line of scene.speech) {
        assert.ok(names[line.who], `${line.who} has no name`);
        assert.ok(VOICES[line.who], `${line.who} has no voice`);
        assert.ok(!line.bubble || pieces[line.bubble], `scene ${scene.i} has no ${line.bubble}`);
        if (line.tune) assert.equal(line.tune.length, line.said.length, `scene ${scene.i}: a note for every syllable`);
      }
    }
  });

  test(`${name}: every sound exists and starts during its scene`, () => {
    const noises = new Set(createSound().noises);
    for (const scene of timeline.scenes) {
      for (const cue of scene.sounds) {
        assert.ok(noises.has(cue.name), `scene ${scene.i}: no sound called ${cue.name}`);
        assert.ok(cue.t >= 0 && cue.t <= scene.dur, `scene ${scene.i}: ${cue.name} at ${cue.t}s of ${scene.dur}s`);
      }
    }
  });
}

test('every Watch link has an episode, and every episode a Watch link', () => {
  const linked = [];
  for (const file of fs.readdirSync(new URL('pages/comics/datractorcrew/', root))) {
    const season = file.match(/^season(\d+)\.html$/)?.[1];
    if (!season) continue;
    for (const [, n, card] of read(`pages/comics/datractorcrew/${file}`).matchAll(/<article[^>]*data-episode="(\d+)"[^>]*>([\s\S]*?)<\/article>/g)) {
      if (!card.includes('data-watch')) continue;
      assert.ok(card.includes(`href="#watch-${n}"`), `season ${season} episode ${n}'s Watch link goes somewhere else`);
      assert.ok(card.indexOf('href="#ep-') < card.indexOf('href="#watch-'), 'the reader opens from the first link on a card');
      linked.push(`s${season}e${n}`);
    }
  }
  assert.deepEqual(linked.sort(), [...toons].sort());
});

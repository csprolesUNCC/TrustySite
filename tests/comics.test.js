// The animated comics: every scene of every episode is played without a browser, so a piece that isn't in the art, a
// line of handwriting nobody says or a sound that doesn't exist fails here instead of on the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildTimeline, mouthAt, syllables, timeSpeech, says } from '../scripts/content/comic-timing.js';
import { dress, pose } from '../scripts/content/comic-pose.js';
import { VOICES, createSound } from '../scripts/content/comic-sound.js';

const root = new URL('../', import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), 'utf8');
const toons = fs.readdirSync(new URL('scripts/content/toons/', root)).map((name) => name.replace('.js', ''));
const episodes = await Promise.all(toons.map(async (name) => {
  const episode = await import(`../scripts/content/toons/${name}.js`);
  const art = JSON.parse(read(`${episode.base.slice(1)}/art.json`));
  const timed = buildTimeline(episode.scenes).scenes;
  assert.equal(Object.keys(art.scenes).length, timed.length, `${name} has art for every scene and a scene for all its art`);
  return { name, ...episode, art, played: timed.map((scene) => dress(scene, art.scenes[scene.i])) };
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

for (const { name, base, names, scenes, art, played } of episodes) {
  test(`${name}: the art has every scene, and its pictures are there`, () => {
    for (const i of scenes.keys()) assert.ok(fs.existsSync(new URL(`${base.slice(1)}/scene-${i}.webp`, root)), `scene-${i}.webp`);
    for (const n of Object.keys(art.pages)) assert.ok(fs.existsSync(new URL(`${base.slice(1)}/page-${n}.webp`, root)), `page-${n}.webp`);
  });

  test(`${name}: every scene plays, with every piece somewhere real`, () => {
    const pen = new Proxy({}, { get: () => () => {}, set: (_, key, value) => { assert.ok(typeof value !== 'number' || Number.isFinite(value), `${String(key)} is ${value}`); return true; } });
    for (const scene of played) {
      for (const still of [false, true]) {
        for (let t = 0; t <= scene.dur + 0.85; t += 0.1) {
          const { poses, marks, shake } = pose(scene, t, still);
          const where = `scene ${scene.i} at ${t.toFixed(1)}s`;
          for (const [id, it] of poses) {
            const from = it.src.startsWith('+') ? art.scenes[scene.borrow].pieces[it.src.slice(1)] : scene.pieces[it.src];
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
    for (const scene of played) {
      const { pieces } = scene;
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
    for (const scene of played) {
      for (const cue of scene.sounds) {
        assert.ok(noises.has(cue.name), `scene ${scene.i}: no sound called ${cue.name}`);
        assert.ok(cue.t >= 0 && cue.t <= scene.dur, `scene ${scene.i}: ${cue.name} at ${cue.t}s of ${scene.dur}s`);
      }
    }
  });
}

test("who's in a panel, whose bubble is whose and where the camera looks come from the pieces' names", () => {
  const piece = (x0, y0, x1, y1) => [0, 0, (x1 - x0) * 2, (y1 - y0) * 2, x0, y0];
  const art = { scale: 2, panel: [[0, 0], [400, 0], [400, 200], [0, 200]], pieces: {
    'jim.head': piece(20, 40, 60, 100), 'jim.mouth': piece(30, 80, 50, 90), 'jim.body': piece(30, 100, 50, 180),
    'lin.head': piece(300, 40, 340, 100), b1: piece(80, 10, 200, 90), b2: piece(210, 10, 290, 90), t1: piece(90, 20, 190, 50), t2: piece(220, 20, 280, 50),
  } };
  const say = [says('jim', 'Howdy'), says('lin', 'Hi', { tail: [1, 2] })];
  const [timed] = buildTimeline([{ say, camera: (said) => [{ t: said[0].end, d: 1, on: 'jim', pad: 0 }] }]).scenes;
  const scene = dress(timed, art);
  assert.deepEqual(scene.cast.jim, { head: 'jim.head', mouth: 'jim.mouth', neck: [40, 100], all: 'jim', feet: [40, 180] });
  assert.equal(scene.cast.lin.mouth, undefined);
  assert.deepEqual(scene.speech.map((line) => [line.bubble, line.tail]), [['b1', [80, 85]], ['b2', [1, 2]]]);
  assert.deepEqual(scene.camera, [{ t: scene.speech[0].end, d: 1, r: [20, 40, 60, 180] }]);
  const jim = { ...timed, cast: { jim: { neck: [1, 1] } } };
  assert.deepEqual(dress(jim, art).cast.jim.neck, [1, 1], 'what a scene says itself stays');
});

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

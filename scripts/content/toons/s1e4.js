// Da Tractor Crew, Season 1, Episode 4, animated. Written and drawn by Will Ferguson, Matthew Jewell and Luke Horne.
//
// One scene per panel (the first is the cover), in the order of SCENES in tools/comics/s1e4.py. The top of s1e2.js
// says how a scene is written. The UFO from the end of Episode 3 finds Trusty's home planet, where there are a lot of
// Trustys, and none of them like wheat.
import { TAU, beam, bob, drip, drop, ease, flicker, hit, hop, jump, shine, slam, slide, smoke, tremble, walk, zoomLines } from '../comic-moves.js';
import { chance, clamp, lerp, pop, says } from '../comic-timing.js';

export const base = '/images/comics/datractorcrew/s1/e4/motion';
export const names = {
  jim: 'Jim', flint: 'Flint', lin: 'Lin', trusty: 'Trusty', crowd: 'Trustys', fan1: 'A Trusty', fan2: 'A Trusty', fan3: 'A Trusty', narrator: 'Narrator',
};

/** Pieces that come out of nowhere one after another, `every` seconds apart. */
const popIn = (s, list, from, every = 0.08) => list.split(' ').forEach((name, i) => {
  const k = s.k(from + i * every, 0.25);
  const size = Math.max(0.01, pop(k));
  s.group(name, { at: s.at(name, 0.5, 0.6), sx: size, sy: size });
  s.fade(name, k > 0 ? 1 : 0);
});
/** The three things that burn: "Fire!", and it goes up. */
const burns = (more) => ({
  say: [says('trusty', 'Fire!', { at: 1, rate: 0.7, loud: 1.5, high: 1.3 })],
  hold: 1.3,
  play(s) {
    const k = ease(s, s.said[0].start + 0.12, 0.45);
    s.group('fire', { at: s.at('fire', 0.5, 1), sx: lerp(0.5, 1, k), sy: Math.max(0.01, k * (1 + 0.25 * Math.sin(Math.PI * s.k(s.said[0].start + 0.3, 0.5)))) });
    s.fade('fire', k > 0 ? 1 : 0);
    flicker(s, 'fire', 0.12);
    s.group('trusty.head', { at: s.at('trusty.head', 0.5, 1), rot: 0.22 * Math.sin(Math.PI * s.k(s.said[0].start, 0.4)) });
    hop(s, 'trusty', s.said[0].start, { high: 9 });
    smoke(s, ...s.at('fire', 0.5, 0.1), { many: 4, dx: 12, dy: -34, a: 0.7 * k });
  },
  sounds: (said) => [[said[0].start + 0.1, 'whoosh', { long: 0.7, level: 0.5 }], [said[0].start + 0.3, 'crackle', { long: 2 }]],
  ...more,
});

export const scenes = [
  // The cover
  {
    dur: 7.6, sign: 'Da Tractor Crew. Season 1, Episode 4. Starring Flint, Big Boy, Jim, Horse, Lin and Trusty',
    camera: [{ t: 0, d: 0.01, on: 'flint da tractor crew bigboy', pad: 0.02 }, { t: 2.9, d: 1.1, on: 't.jim jim horse t.lin lin', pad: 0.05 }, { t: 4.8, d: 1.1, on: 'lin trusty t.trusty season episode', pad: 0.05 }],
    play(s) {
      slam(s, 'da', 0.9);
      slam(s, 'tractor', 1.25);
      slam(s, 'crew', 1.6);
      [['flint', 't.flint', 1.9], ['bigboy', 't.bigboy', 2.3], ['jim', 't.jim', 3.4], ['horse', 't.horse', 3.7], ['lin', 't.lin', 4], ['trusty', 't.trusty', 5.1]].forEach(([who, name, from], i) => {
        drop(s, who, from, { high: 190, over: 0.55 });
        s.group(who, { at: s.at(who, 0.5, 1), rot: 0.04 * s.wob(4.65, i), y: -3 * Math.abs(s.wob(4.65, i)) });
        Object.assign(s.p(name), { show: s.k(from + 0.3, 0.35), alpha: s.t > from + 0.3 ? 1 : 0 });
      });
      ['episode', 'season'].forEach((name, i) => { s.p(name).show = s.k(5.9 + i * 0.35, 0.35); });
    },
    sounds: [[0.7, 'theme', {}], [1.12, 'thud', { level: 0.4 }], [1.47, 'thud', { level: 0.5 }], [1.82, 'thud', {}], [2.2, 'bonk', { note: 50 }], [2.6, 'bonk', { note: 52 }], [3.7, 'bonk', { note: 55 }], [4, 'bonk', { note: 57 }], [4.3, 'bonk', { note: 59 }], [5.4, 'bonk', { note: 62 }], [6.7, 'strum', { chord: 'G', level: 0.3 }]],
  },

  // 1. Meanwhile in Deep Space.. Wow a planet
  {
    say: [says('narrator', 'Meanwhile in Deep Space..', { rate: 0.8, high: 0.8 }), says('flint', 'Wow a planet', { after: 0.7, rate: 0.85, high: 1.2 })],
    hold: 1.3,
    camera: (said) => [{ t: said[1].start - 0.5, d: 0.9, on: 'ufo t2', pad: 0.12 }, { t: said[1].end + 0.1, d: 0.8, on: 'panel', pad: 0 }],
    play(s) {
      slide(s, 'ufo dash', 0.5, { x: -110, y: 60, over: 2.6 });
      bob(s, 'ufo', { high: 3 });
      s.p('dash').alpha = 0.5 + 0.5 * s.wob(9);
      s.group('planet', { at: s.at('planet', 1, 1), rot: 0.02 * s.wob(0.9) });
      if (s.t > s.said[1].start - 0.35) hop(s, 'ufo', s.said[1].start - 0.35, { high: 7 });
    },
    sounds: (said) => [[0.3, 'deep', { long: said[1].end + 0.9 }], [0.6, 'ufo', { long: said[1].end + 0.4, level: 0.03 }], [said[1].start - 0.3, 'ting', {}]],
  },

  // 2. Hey this is Trustys home planet
  {
    say: [says('flint', 'Hey this is|Trustys|home planet', { at: 2.2 })],
    hold: 1.4,
    camera: (said) => [{ t: 1.9, d: 0.7, on: 'ufo t1 t3', pad: 0.03 }, { t: said[0].parts[1].from, d: 0.9, on: 'panel', pad: 0 }],
    play(s) {
      drop(s, 'ufo', 0.6, { high: 170, over: 1.05 });
      tremble(s, 'ufo', 1.2 * (1 - s.k(1.5, 0.4)));
      if (s.t < 2.4) smoke(s, ...s.at('ufo', 0.5, 1), { many: 5, dx: 26, dy: -8, a: s.k(1, 0.1) * (1 - s.k(1.7, 0.6)) });
      const seen = s.said[0].parts[1].from;
      s.group('sign land', { at: s.at('sign', 0.5, 1), rot: 0.12 * Math.sin((s.t - seen) * 11) * Math.exp(-Math.max(0, s.t - seen) * 3) * (s.t > seen ? 1 : 0) });
      s.group('statue', { at: s.at('statue', 0.5, 1), sy: 1 + 0.02 * s.wob(2) });
    },
    sounds: (said) => [[0.4, 'ufo', { long: 1.2, level: 0.05 }], [0.99, 'thud', {}], [1.4, 'bonk', { note: 45 }], [said[0].parts[1].from, 'boing'], [said[0].end + 0.2, 'strum', { chord: 'C', level: 0.24 }]],
  },

  // 3. I sense a disturbance in my land
  {
    say: [says('trusty', 'I sense a|disturbance|in my|land', { at: 1.7, rate: 0.65, high: 0.9 })],
    hold: 1.5,
    camera: (said) => [{ t: said[0].end, d: 1, on: 'trusty.head', pad: 0.9 }],
    play(s) {
      s.group('trusty.head', { at: s.at('trusty.head', 0.7, 1), rot: 0.12 * ease(s, 1, 0.3) + 0.08 * s.wob(2) * s.k(1.3, 0.3) });
      s.group('b1', { y: 2 * s.wob(1.8) });
      zoomLines(s, ...s.at('trusty.head'), 0.7 * ease(s, s.said[0].end, 0.5), { near: 36, far: 120 });
    },
    sounds: (said) => [[0.4, 'deep', { long: said[0].end + 1 }], [1, 'pluck', { note: 52, level: 0.35 }], [1.2, 'pluck', { note: 53, level: 0.35 }], [said[0].end + 0.1, 'pluck', { note: 40, level: 0.6 }]],
  },

  // 4. To be continu... wait no it's Flint's turn
  {
    say: [says('narrator', 'To be continu...', { rate: 0.75 }), says('jim', 'wait no|its Flints|turn', { after: 0.12, rate: 1.25, high: 1.15, loud: 1.2 })],
    hold: 1.3,
    camera: (said) => [{ t: 0, d: 0.01, on: 't1', pad: 0.12 }, { t: said[0].end, d: 0.35, on: 'panel', pad: 0 }],
    play(s) {
      walk(s, 'jim', { from: s.said[0].end - 0.45, over: 0.6, x: 90, hop: 9, steps: 3 });
      s.group('jim', { x: 1.2 * s.wob(24) * s.k(s.said[1].start, 0.1) * (1 - s.k(s.said[1].end, 0.2)) });
      if (s.t > s.said[0].end) s.group('t1', { at: s.at('t1', 0, 0.5), rot: 0.05 * Math.exp(-(s.t - s.said[0].end) * 5) * s.wob(30) });
    },
    sounds: (said) => [[0.9, 'pluck', { note: 55, level: 0.3 }], [1.3, 'pluck', { note: 59, level: 0.3 }], [said[0].end - 0.05, 'scratch']],
  },

  // 5. That's okay Jim, I'm very forgetfull
  {
    say: [says('flint', "Thats okay|Jim, I'm|very|forgetfull", { rate: 0.85 })],
    hold: 1.5,
    camera: (said) => [{ t: said[0].end + 0.1, d: 0.8, on: 'flint', pad: 0.35 }],
    play(s) { // and then he forgets what he was saying
      const lost = s.said[0].end + 0.3;
      s.group('flint.head', { at: s.at('flint.head', 0.4, 1), rot: 0.16 * ease(s, lost, 0.4) });
      if (s.t < s.said[0].end) s.group('flint', { y: -2.5 * Math.abs(s.wob(5)) });
    },
    sounds: (said) => [[0.8, 'strum', { chord: 'G', level: 0.2 }], [said[0].end + 0.35, 'bonk', { note: 67, level: 0.1 }], [said[0].end + 0.6, 'bonk', { note: 62, level: 0.1 }]],
  },

  // 6. That's a lot of Trustys
  {
    say: [says('flint', 'Thats a lot|of Trustys', { at: 2.6, rate: 0.8 })],
    hold: 1.3,
    camera: (said) => [{ t: 0, d: 0.01, on: 'flint', pad: 0.25 }, { t: 1.1, d: 1.1, on: 'panel', pad: 0 }, { t: said[0].end + 0.2, d: 0.9, on: 'flint tr9 tr7', pad: 0.12 }],
    play(s) {
      popIn(s, 'tr9 tr1 tr4 tr8 tr2 tr6 tr10 tr3 tr7 tr5', 1.05, 0.13);
      jump(s, 'tr1 tr2 tr3 tr4 tr5 tr6 tr7 tr8 tr9 tr10', 3, 4);
      s.group('flint.head', { x: 4 * Math.sin(s.k(1.3, 1.3) * TAU) });
    },
    sounds: (said) => [...Array.from({ length: 10 }, (_, i) => [1.05 + i * 0.13, 'pop']), [said[0].end + 0.2, 'neigh', { level: 0.3, rate: 1.2 }], [said[0].end + 0.45, 'neigh', { level: 0.2, rate: 0.9 }]],
  },

  // 7. What in tarnations...
  {
    say: [says('flint', 'what in|tarnations...', { at: 2.3, rate: 0.75, loud: 1.2 })],
    hold: 1.2,
    play(s) { // and now they've all got something
      'tr1 tr7 tr9 tr2 tr8 tr3 tr4 tr5 tr6'.split(' ').forEach((name, i) => {
        const from = 0.95 + i * 0.11;
        s.group(name, { at: s.at(name, 0.5, 1), rot: 0.35 * (1 - pop(s.k(from, 0.3))), y: -9 * Math.sin(Math.PI * s.k(from, 0.3)) });
        s.group(name, { x: 0.5 * s.wob(17, i) });
      });
      hop(s, 'flint.head', 2.05, { high: 16, over: 0.3 });
      tremble(s, 'flint.head', 1.1 * s.k(2.3, 0.2));
    },
    sounds: [...Array.from({ length: 9 }, (_, i) => [0.95 + i * 0.11, 'clang', { level: 0.05 }]), [2.05, 'boing'], [2.1, 'gasp']],
  },

  // 8. *Slowmo* For Trusty! ... Oh no
  {
    say: [
      says('narrator', '*Slowmo*', { at: 1.1, rate: 0.6, high: 0.7 }),
      says('fan2', 'For Trusty!', { after: 0.3, rate: 0.32, high: 0.62, loud: 1.4 }),
      says('flint', 'Oh no', { after: 0.6, rate: 0.26, high: 0.62, loud: 1.2 }),
    ],
    hold: 1,
    camera: (said) => [{ t: said[1].end, d: 1.6, on: 'bullet flint.head t3', pad: 0.05 }],
    play(s) {
      const shot = s.said[1].end - 0.1;
      const k = s.k(shot, s.dur - shot);
      const kick = Math.sin(Math.PI * s.k(shot - 0.05, 0.9));
      s.group('gun', { at: s.at('gun', 0, 1), x: -5 * kick, rot: -0.18 * kick });
      s.group('bullet', { x: lerp(-44, 48, k), y: 1.2 * s.wob(3) });
      s.fade('bullet', s.t > shot ? 1 : 0);
      s.draw((c) => { // the air it's going through
        if (s.t < shot) return;
        const [x, y] = s.at('bullet', 0, 0.5);
        c.globalAlpha = 0.45;
        c.lineWidth = 1.4;
        for (let i = 1; i < 4; i += 1) {
          const far = x + lerp(-44, 48, k) - i * 13;
          if (far < x - 40) continue;
          c.beginPath();
          c.arc(far, y, 4 + i * 1.6, -1.1, 1.1);
          c.stroke();
        }
      });
      const fear = ease(s, s.said[2].start - 0.5, 0.9);
      s.group('flint.eyes', { at: s.at('flint.eyes'), sx: 1 + 0.7 * fear, sy: 1 + 0.7 * fear });
      s.group('flint.head flint.eyes', { at: s.at('flint.head', 0.5, 1), rot: 0.17 * fear, x: 5 * fear });
    },
    sounds: (said) => [[0.5, 'deep', { long: said[2].end + 0.6 }], [said[1].end - 0.1, 'boom', { level: 0.35 }], [said[1].end + 0.1, 'whoosh', { long: said[2].end - said[1].end + 0.6, level: 0.3 }]],
  },

  // 9. Cowboy Matrix
  {
    say: [says('flint', 'Cowboy|Matrix', { at: 2.6, rate: 0.55, high: 0.85, loud: 1.3 })],
    hold: 1.6,
    camera: (said) => [{ t: 1.3, d: 1, on: 'flint r3', pad: 0 }, { t: said[0].start - 0.4, d: 0.8, on: 'panel', pad: 0 }],
    play(s) {
      const wide = s.box[2] - s.box[0];
      ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'].forEach((name, i) => { // every row flies by, and by again
        const x = (s.t * (120 + 45 * chance(i * 5)) + chance(i) * wide) % wide;
        Object.assign(s.p(name), { x, clip: true });
        Object.assign(s.copy(name, `${name}.again`), { x: x - wide, clip: true });
      });
      ['g1', 'g2', 'g3', 'g4', 'g5'].forEach((name, i) => {
        const since = (s.t + i * 0.13) % 0.62;
        s.group(name, { at: s.at(name, 0, 1), x: -7 * Math.exp(-since * 9), rot: -0.12 * Math.exp(-since * 9) });
        if (since < 0.12) shine(s, ...s.at(name, 1.1, 0.3), 4, { rays: 6 });
      });
      const back = ease(s, 0.7, 0.9);
      s.group('flint', { at: s.at('flint.body', 0.05, 1), rot: 0.42 * (back - 1) + 0.07 * s.wob(2.1) * back });
      s.group('flint.head', { at: s.at('flint.head', 0, 0.8), rot: 0.06 * s.wob(3.3) });
      s.clip('flint');
    },
    sounds: (said) => [...Array.from({ length: Math.floor((said[0].end + 1) / 0.31) }, (_, i) => [0.4 + i * 0.31, 'bang', { level: 0.13 + 0.05 * chance(i) }]), [0.8, 'whoosh', { long: 1.4, level: 0.35 }], [2.3, 'whoosh', { long: 1.2, level: 0.25 }]],
  },

  // 10. The bullet shoots the end off his wheat
  {
    dur: 5.4, sign: "One bullet shoots the end off Flint's wheat",
    camera: [{ t: 2.4, d: 1.1, on: 'tip rays', pad: 0.7 }, { t: 4, d: 0.8, on: 'panel', pad: 0 }],
    play(s) {
      const HIT = 2.6;
      const [tx, ty] = s.at('rays');
      const fly = s.k(0.7, HIT - 0.7);
      if (fly > 0 && fly < 1) {
        const x = lerp(s.box[0] - 10, tx, fly);
        const y = lerp(844, ty - 6, fly);
        s.draw((c) => {
          c.lineWidth = 6;
          c.beginPath();
          c.moveTo(x - 7, y - 3);
          c.lineTo(x + 5, y + 2);
          c.stroke();
          c.lineWidth = 1.5;
          c.globalAlpha = 0.5;
          for (const off of [-5, 1, 7]) { c.beginPath(); c.moveTo(x - 16, y - 7 + off); c.lineTo(x - 40, y - 17 + off); c.stroke(); }
        });
      }
      // The eye watches it go by
      const look = fly < 1 ? lerp(-9, 12, clamp(fly * 1.4)) : lerp(12, 9, s.k(HIT, 0.4));
      const wide = ease(s, 1.4, 0.4);
      s.group('eye', { at: s.at('eye'), x: look, y: 6 * s.k(1.6, 0.8), sx: 1 + 0.2 * wide, sy: 1 + 0.12 * wide });
      const off = s.k(HIT, 1.6);
      s.group('tip', { at: s.at('tip'), x: lerp(-22, 0, clamp(off * 3)) + 16 * off, y: lerp(-14, 0, clamp(off * 3)) - 46 * Math.sin(Math.PI * off) + 14 * off, rot: TAU * 1.5 * (1 - (1 - off) ** 2) });
      s.fade('rays', s.t > HIT ? 1 : 0);
      s.group('rays', { at: [tx, ty], sx: 1 + 0.15 * s.wob(14), sy: 1 + 0.15 * s.wob(14) });
      hit(s, tx, ty, HIT, { size: 30, shake: 16 });
    },
    sounds: [[0.4, 'deep', { long: 2.2 }], [0.7, 'whoosh', { long: 2, level: 0.4 }], [2.6, 'bang', { level: 0.45 }], [2.75, 'fall', { long: 1.4 }], [4.25, 'bonk', { note: 60, level: 0.14 }], [4.7, 'pluck', { note: 45, level: 0.5 }]],
  },

  // 11. Who shot that bullet
  {
    say: [says('flint', 'Who shot|that bullet', { at: 1.9, rate: 0.6, loud: 1.6, high: 1.7 })],
    hold: 1.9,
    camera: (said) => [{ t: 0.9, d: 0.7, on: 'flint', pad: 0.02 }, { t: said[0].start - 0.2, d: 0.6, on: 'panel', pad: 0 }],
    play(s) {
      ['tear1', 'tear2', 'tear3', 'tear4', 'tear5', 'tear6', 'tear7'].forEach((name, i) => drip(s, name, i, { x: i < 3 ? -5 : 12, y: 20, every: 0.75 }));
      Object.assign(s.p('flint.mouth'), { sx: 1, sy: 0.92 + 0.07 * s.wob(19) + 0.16 * s.talk('flint') }); // bawling the whole time
      s.group('flint', { y: 1.6 * s.wob(17) });
    },
    sounds: (said) => [[0.7, 'sob', { who: 'flint', many: 3 }], [said[0].end + 0.2, 'sob', { who: 'flint', many: 4 }], [1.2, 'wah']],
  },

  // 12. Original Trusty!
  {
    say: [says('narrator', 'Original|Trusty!', { at: 1.6, rate: 0.6, high: 1.1, loud: 1.4 })],
    hold: 1.5,
    play(s) {
      beam(s, 'rays', 0.8, s.at('trusty', 0.5, 0));
      s.group('trusty', { y: -4 * ease(s, 0.8, 0.6) + 2 * s.wob(2.4) });
      s.group('trusty.head', { at: s.at('trusty.head', 0.9, 1), rot: -0.14 * ease(s, s.said[0].end, 0.3) });
      smoke(s, ...s.at('trusty.body', 0.95, 0.02), { many: 2, dx: 7, dy: -13, size: 2.4, a: 0.6 });
    },
    sounds: (said) => [[0.7, 'angel', { long: 2.8 }], [said[0].end + 0.25, 'sparkle']],
  },

  // 13. Trusty!
  {
    say: [says('crowd', 'Trusty!', { at: 1.5, rate: 0.6, loud: 1.4, high: 1.2 })],
    hold: 2,
    play(s) {
      jump(s, 'tr1 tr2 tr3 tr4 tr5', 9, 7);
      const up = Math.abs(Math.sin(s.t * 3.4)); // they throw him up and catch him
      s.group('tr0', { at: s.at('tr0'), y: 14 - 26 * up, rot: 0.14 * s.wob(3.4) });
    },
    sounds: (said) => [[0.5, 'cheer', { long: said[0].end + 1.4 }], [0.9, 'neigh', { level: 0.3, rate: 1.1 }], [said[0].end + 0.5, 'neigh', { level: 0.3, rate: 0.95 }]],
  },

  // 14. And now a random concert... We are the Champions my friends!
  {
    say: [
      says('narrator', 'And now|a random|concert...', { rate: 0.9 }),
      says('trusty', 'We are the|Champions|my friends!', { after: 0.9, rate: 0.5, high: 1.15, loud: 1.3 }),
    ],
    hold: 1.6,
    camera: (said) => [{ t: said[0].end + 0.1, d: 0.8, on: 'trusty t.trusty b1', pad: 0.04 }],
    play(s) {
      Object.assign(s.p('t.trusty'), { show: s.k(s.said[0].end + 0.3, 0.4), alpha: s.t > s.said[0].end + 0.3 ? 1 : 0 });
      const sings = s.k(s.said[1].start, 0.2);
      s.group('trusty mic', { at: s.at('trusty.body', 0.5, 1), rot: 0.07 * s.wob(3.1) * sings });
      s.group('trusty.head mic', { at: s.at('trusty.body', 1, 1), rot: -0.1 * sings * Math.abs(s.wob(1.55)) });
    },
    sounds: (said) => [[said[0].end + 0.25, 'cheer', { long: 1.2, level: 0.2 }], [said[1].start, 'song', { chords: ['C', 'Em', 'Am', 'G', 'C'], every: 0.8 }], [said[1].end + 0.1, 'cheer', { long: 1.5, level: 0.25 }]],
  },

  // 15. Victory! Yee! Yeah
  {
    say: [
      says('fan2', 'Victory!', { at: 1.3, rate: 0.8, loud: 1.3, tail: [171, 1202] }),
      says('fan1', 'Yee!', { after: 0.15, rate: 0.6, loud: 1.4, tail: [303, 1177] }),
      says('fan3', 'Yeah', { after: 0.15, rate: 0.6, loud: 1.3, tail: [402, 1238] }),
    ],
    hold: 1.4,
    play(s) {
      jump(s, 'tr1 tr2 tr3 tr4 tr5 tr6 tr7 tr8', 11, 6.5);
    },
    sounds: (said) => [[0.4, 'cheer', { long: said[2].end + 0.9, level: 0.25 }], [0.6, 'gallop', { long: said[2].end + 0.4 }], [said[2].end + 0.2, 'neigh', { level: 0.35 }]],
  },

  // 16. Good thing I braught a spare!
  {
    say: [says('flint', 'Good|thing I|braught|a spare!', { rate: 0.8, high: 1.1 })],
    hold: 1.7,
    camera: (said) => [{ t: said[0].end + 0.15, d: 0.8, on: 'flint.head flint.body wheat', pad: 0 }],
    play(s) {
      const from = s.said[0].parts[3].from;
      const k = s.k(from, 0.35);
      const size = Math.max(0.01, pop(k));
      s.group('wheat', { at: s.at('wheat', 0.05, 0.05), sx: size, sy: size, rot: 0.25 * Math.sin(k * Math.PI) + 0.1 * s.wob(6) * k });
      s.fade('wheat', k > 0 ? 1 : 0);
      if (s.t > from + 0.15 && s.t < from + 1.3) shine(s, ...s.at('wheat', 0.8, 0.8), 17, { rays: 7 });
      if (s.t > from) s.group('flint', { y: -4 * Math.abs(s.wob(6)) * (1 - s.k(from + 0.9, 0.4)) });
    },
    sounds: (said) => [[0.9, 'pluck', { note: 50, level: 0.35 }], [said[0].parts[3].from, 'whoosh', { long: 0.25 }], [said[0].parts[3].from + 0.15, 'sparkle'], [said[0].end + 0.2, 'strum', { chord: 'G', level: 0.3 }]],
  },

  // 17. Oh
  {
    say: [says('flint', 'Oh', { at: 2.7, rate: 0.5, high: 0.9 })],
    hold: 1.6,
    camera: [{ t: 0, d: 0.01, on: 'flint', pad: 0.12 }, { t: 0.9, d: 0.5, on: 'panel', pad: 0 }],
    play(s) {
      ['g1', 'g2', 'g3', 'g4'].forEach((name, i) => {
        const k = 1 - pop(s.k(1 + i * 0.28, 0.3));
        s.group(name, { x: -86 * k });
        s.group(name, { at: s.at(name, 0, 0.5), rot: 0.02 * s.wob(7, i) });
        s.clip(name);
      });
      const sees = s.k(2.2, 0.15);
      s.group('flint.eyes', { at: s.at('flint.eyes'), x: -3 * sees, sx: 1 + 0.12 * sees, sy: 1 + 0.3 * sees });
      s.group('flint.head flint.eyes flint.mouth', { at: s.at('flint.head', 0.4, 1), rot: -0.07 * sees });
    },
    sounds: (said) => [...[0, 1, 2, 3].flatMap((i) => [[1 + i * 0.28, 'whoosh', { long: 0.2, level: 0.2 }], [1.12 + i * 0.28, 'clang', { level: 0.09 }]]), [said[0].end + 0.3, 'crickets', { long: 1.2 }]],
  },

  // 18. Neigh Neigh, Neigh Neigh...
  {
    say: [says('trusty', 'Neigh Neigh,|Neigh Neigh|Neigh|Neigh,|Neigh!', { at: 1.6, rate: 0.6, high: 1.15, loud: 1.3 })],
    hold: 1.4,
    camera: (said) => [{ t: 1.2, d: 0.9, on: 'trusty b1', pad: 0.03 }, { t: said[0].parts[3].from, d: 0.9, on: 'panel', pad: 0 }],
    play(s) {
      s.group('trusty', { rot: 0.06 * s.wob(3.1) * s.k(1.5, 0.2) });
      s.group('crowd', { y: -7 * Math.abs(s.wob(4)), x: 3 * s.wob(2) });
      s.clip('crowd');
    },
    sounds: (said) => [[0.5, 'cheer', { long: 1.1, level: 0.2 }], [said[0].start, 'song', { chords: ['C', 'Em', 'Am', 'G', 'C', 'G'], every: 0.75 }], [said[0].end + 0.05, 'neigh', { level: 0.5 }], [said[0].end + 0.4, 'cheer', { long: 1, level: 0.25 }]],
  },

  // 19. (Translates to we are the Champions)
  {
    say: [says('narrator', '(Translates|to we are the|Champions)', { at: 1.6, rate: 0.95, high: 1.05 })],
    hold: 1.5,
    camera: (said) => [{ t: said[0].end + 0.1, d: 0.8, on: 'trusty', pad: 1.6 }],
    play(s) { // whatever was drawn here first gets rubbed out
      s.fade('scribble', 1 - ease(s, 0.6, 0.9));
      s.group('trusty.head', { at: s.at('trusty.head', 0.3, 1), rot: 0.1 * s.wob(3.1) });
      s.group('mic', { at: s.at('mic', 0.5, 1), rot: 0.08 * s.wob(3.1, 1) });
    },
    sounds: (said) => [[0.6, 'scribble'], [0.95, 'scribble'], [said[0].end + 0.25, 'neigh', { level: 0.35, rate: 0.9 }]],
  },

  // 20. Burn the wheat! Burn it!
  {
    say: [
      says('fan2', 'Burn the|wheat!', { at: 1.3, rate: 0.8, loud: 1.5, tail: [172, 428] }),
      says('crowd', 'burn|it!', { after: 0.3, rate: 0.7, loud: 1.5, tail: [534, 416] }),
    ],
    hold: 1.5,
    camera: (said) => [{ t: said[1].end + 0.1, d: 0.8, on: 'trusty wheat fire', pad: 0.12 }],
    play(s) {
      walk(s, 'trusty wheat', { from: 0.7, over: 1.4, x: -110, hop: 6, steps: 5 });
      s.group('trusty.head wheat', { at: s.at('trusty.head', 0.4, 1), rot: 0.13 * ease(s, s.said[1].end, 0.5) });
      flicker(s, 'fire', 0.14);
      s.p('t.fire').show = s.k(1.5, 0.5);
      smoke(s, ...s.at('fire', 0.5, 0), { many: 4, dx: 8, dy: -46 });
    },
    sounds: (said) => [[0.5, 'crackle', { long: said[1].end + 1.2 }], [0.7, 'gallop', { long: 1.3 }], [said[1].end + 0.1, 'cheer', { long: 1.2, level: 0.2 }]],
  },

  // 21. Trusty!
  {
    say: [says('trusty', 'Trusty!', { at: 2.7, rate: 0.55, loud: 1.4, high: 1.1 })],
    hold: 1.5,
    play(s) {
      const DOWN = 2.2;
      const k = s.k(1.2, DOWN - 1.2);
      const [mx, my] = s.at('trusty.head', 1.1, 0.6);
      const [fx, fy] = s.at('fire', 0.5, 0.5);
      const [wx, wy] = s.at('wheat');
      s.group('wheat', { at: [wx, wy], x: lerp(mx, fx, k) - wx, y: lerp(my, fy, k * k) - 44 * Math.sin(Math.PI * k) - wy, rot: -TAU * k });
      s.fade('wheat', 1 - s.k(DOWN - 0.05, 0.1));
      s.group('trusty.head', { at: s.at('trusty.head', 0.4, 1), rot: 0.3 * Math.sin(Math.PI * s.k(0.95, 0.5)) });
      const flare = Math.sin(Math.PI * s.k(DOWN, 0.9));
      s.group('fire', { at: s.at('fire', 0.5, 1), sx: 1 + 0.35 * flare, sy: 1 + 1.1 * flare });
      flicker(s, 'fire', 0.14);
      if (s.t > DOWN) hop(s, 'trusty', s.said[0].start, { high: 14, over: 0.45 });
      smoke(s, ...s.at('fire', 0.5, 0), { many: 5, dx: 10, dy: -60 });
    },
    sounds: [[0.4, 'crackle', { long: 4 }], [1.15, 'whoosh', { long: 0.8, level: 0.3 }], [2.2, 'whoosh', { long: 0.9, level: 0.6 }], [2.25, 'boom', { level: 0.2 }]],
  },

  // 22. It's not working, I have a life time supply
  {
    say: [says('flint', 'Its not|working, I|have a|life time|supply', { at: 2.6, rate: 0.8, bubble: 'b1', tail: [430, 712] })],
    hold: 1.5,
    camera: [{ t: 0, d: 0.01, on: 'flint.head', pad: 0.05 }, { t: 1, d: 1.2, on: 'panel', pad: 0 }],
    play(s) {
      popIn(s, 'w5 w9 w6 w3 w10 w1 w12 w2 w13 w8 w14 w4 w15 w7 w16 w11 w17 w18', 1.05, 0.075);
      for (let i = 1; i <= 18; i += 1) s.group(`w${i}`, { at: s.at(`w${i}`, 0.5, 1), rot: 0.09 * s.wob(2.2, i) });
      s.group('flint.head flint.eyes flint.mouth', { at: s.at('flint.head', 0.5, 1), rot: -0.05 * Math.sin(s.k(s.said[0].start, 0.8) * TAU) });
    },
    sounds: (said) => [...Array.from({ length: 18 }, (_, i) => [1.05 + i * 0.075, 'pluck', { note: 55 + [0, 4, 7, 12][i % 4] + (i > 8 ? 5 : 0), level: 0.14 }]), [said[0].end + 0.2, 'strum', { chord: 'G', level: 0.32 }]],
  },

  // 23. Fire! (life time supply)
  burns({ sign: "Trusty sets fire to Flint's life time supply" }),
  // 24. Fire! (wheat container)
  burns({ sign: 'Trusty sets fire to the wheat container', say: [says('trusty', 'Fire!', { at: 1, rate: 0.62, loud: 1.6, high: 1.45 })] }),
  // 25. Fire! (Flint's farm)
  burns({ sign: "Trusty sets fire to Flint's farm", say: [says('trusty', 'Fire!', { at: 1, rate: 0.45, loud: 1.7, high: 1.6 })], hold: 1.9 }),

  // 26. Wonder what's going on up there
  {
    say: [says('jim', 'wonder whats|going on|up there', { at: 1.9, rate: 0.8 })],
    hold: 1.4,
    play(s) {
      s.group('jim.head', { at: s.at('jim.head', 0.5, 1), rot: 0.2 * ease(s, 0.9, 0.5) });
      s.group('lin.head', { at: s.at('lin.head', 0.5, 1), rot: 0.16 * ease(s, s.said[0].end - 0.4, 0.5) });
      s.group('jim', { x: 1.5 * s.wob(1.2) });
    },
    sounds: (said) => [[0.4, 'crickets', { long: said[0].end + 0.8 }]],
  },

  // 27. I know exactly what's happening...
  {
    say: [says('lin', "I know|exactly|what's|happening...", { at: 1.7, rate: 0.55, high: 0.85 })],
    hold: 1.7,
    camera: (said) => [{ t: said[0].end, d: 1.5, on: 'lin.head', pad: 0.02 }],
    play(s) {
      drip(s, 'tear', 3, { y: 20, every: 2.2 });
      s.group('lin.eyes', { at: s.at('lin.eyes'), sy: 1 - 0.25 * s.k(s.said[0].end, 0.4) });
    },
    sounds: (said) => [[0.5, 'strum', { chord: 'Em', level: 0.22 }], [1.4, 'pluck', { note: 52, level: 0.3 }], [said[0].parts[2].from, 'pluck', { note: 50, level: 0.3 }], [said[0].end + 0.2, 'strum', { chord: 'Am', level: 0.24 }], [said[0].end + 1, 'drip', {}]],
  },

  // 28. Lin Mobile!
  {
    say: [says('lin', 'Lin|Mobile!', { at: 1.5, rate: 0.6, loud: 1.5, high: 1.2 })],
    hold: 1.4,
    play(s) {
      beam(s, 'rays', 1.1, s.at('car'));
      drop(s, 'car', 0.55, { high: 170, over: 0.6 });
      tremble(s, 'car', 1 * s.k(1.4, 0.2));
      if (s.t > 1.4) smoke(s, ...s.at('car', 0, 0.75), { many: 4, dx: -14, dy: -8, size: 3.6, every: 0.8 });
    },
    sounds: (said) => [[0.77, 'thud', {}], [1.1, 'strum', { chord: 'D', level: 0.3 }], [1.3, 'chug', { long: said[0].end + 0.1 }], [said[0].end + 0.1, 'strum', { chord: 'G', level: 0.32 }]],
  },

  // 29. Off he goes
  {
    dur: 5, sign: "Lin flies off to Trusty's planet, and Jim watches",
    camera: [{ t: 0, d: 0.01, on: 'jim car', pad: 0.12 }, { t: 1.5, d: 1.5, on: 'panel', pad: 0 }],
    play(s) {
      const k = ease(s, 0.8, 2.6);
      const [x, y] = s.at('car');
      s.group('car', { at: [x, y], x: -34 * (1 - k) + 12 * s.k(3, 2), y: 46 * (1 - k) - 14 * s.k(3, 2), rot: 0.42 * (1 - k) + 0.04 * s.wob(5) });
      tremble(s, 'car', 0.8);
      s.clip('car');
      smoke(s, x - 34 * (1 - k) - 28, y + 46 * (1 - k) + 26, { many: 6, dx: -26, dy: 16, size: 4.5, every: 0.9 });
      s.group('jim.head', { at: s.at('jim.head', 0.5, 1), rot: 0.2 * ease(s, 1.1, 0.7) });
      s.group('planet', { at: s.at('planet'), sx: 1 + 0.08 * s.wob(3), sy: 1 + 0.08 * s.wob(3) });
      hop(s, 'jim', 0.8, { high: 8 });
    },
    sounds: [[0.4, 'chug', { long: 4, every: 0.11 }], [0.8, 'whoosh', { long: 2.4, level: 0.4 }], [3.4, 'ting', {}]],
  },

  // 30. Jim mobile!
  {
    say: [says('jim', 'Jim|mobile!', { at: 1.7, rate: 0.6, loud: 1.5, high: 1.25 })],
    hold: 1.9,
    camera: (said) => [{ t: 0, d: 0.01, on: 'jim t1 t2', pad: 0.2 }, { t: said[0].end + 0.05, d: 0.9, on: 'panel', pad: 0 }],
    play(s) {
      drop(s, 'jim', 0.6, { high: 150, over: 0.6 });
      tremble(s, 'jim', 0.9 * s.k(1.4, 0.2));
      const go = s.k(s.said[0].end + 0.35, 1.5);
      s.group('jim', { at: s.at('jim', 0.1, 1), x: 240 * go * go, y: -24 * go * go, rot: -0.3 * ease(s, s.said[0].end + 0.2, 0.4) });
      if (go > 0) smoke(s, ...s.at('jim', 0, 0.9), { many: 6, dx: -20, dy: -8, size: 5, every: 0.8, a: 1 - go });
      s.group('car', { at: s.at('car'), x: 5 * s.t, y: -2.4 * s.t + 2 * s.wob(3), rot: 0.05 * s.wob(4) });
      s.group('planet', { at: s.at('planet'), sx: 1 + 0.12 * s.wob(3), sy: 1 + 0.12 * s.wob(3) });
    },
    sounds: (said) => [[0.83, 'bonk', { note: 48 }], [1.3, 'chug', { long: said[0].end + 0.6, every: 0.1, level: 0.22 }], [said[0].end + 0.3, 'whoosh', { long: 1.3, level: 0.45 }]],
  },

  // 31. Throw him in the fire!
  {
    say: [says('crowd', 'Throw him|in the|fire!', { at: 1.4, rate: 0.75, loud: 1.5, high: 1.05 })],
    hold: 1.4,
    camera: (said) => [{ t: said[0].end, d: 0.6, on: 'flint fire', pad: 0.12 }],
    play(s) {
      const low = 0.07 * ease(s, s.said[0].end, 0.8);
      s.group('flint arm', { at: s.at('trusty.body', 1, 0.5), rot: 0.045 * s.wob(2.3) + low });
      s.group('flint', { at: s.at('flint', 0.2, 1), rot: 0.13 * s.wob(9) });
      flicker(s, 'fire', 0.13);
      s.hide('drop');
      smoke(s, ...s.at('fire', 0.5, 0.05), { many: 3, dx: 4, dy: -26, size: 3.5 });
    },
    sounds: (said) => [[0.4, 'crackle', { long: said[0].end + 1.2 }], [0.6, 'march', { bars: 2, level: 0.12 }], [said[0].end + 0.1, 'cheer', { long: 1.2, level: 0.25 }]],
  },

  // 32. Stahp!
  {
    say: [says('jim', 'Stahp!', { at: 2, rate: 0.4, loud: 1.7, high: 1.35 })],
    hold: 1.4,
    camera: (said) => [{ t: 0, d: 0.01, on: 'flint arm trusty fire', pad: 0.03 }, { t: 1.2, d: 0.5, on: 'jim lin t1', pad: 0.03 }, { t: said[0].end + 0.1, d: 0.6, on: 'panel', pad: 0 }],
    play(s) {
      s.fade('ticks', s.t > s.said[0].start - 0.1 ? 1 : 0);
      drop(s, 'lin', 1.25, { high: 130, over: 0.5 });
      drop(s, 'jim', 1.4, { high: 130, over: 0.5 });
      s.group('lin.head', { at: s.at('lin.head', 0.5, 1), y: -3 * s.talk('jim'), sy: 1 + 0.08 * s.talk('jim') }); // he's shouting it too
      const heard = s.k(s.said[0].start + 0.2, 0.25);
      s.group('trusty.head', { at: s.at('trusty.head', 0.5, 1), rot: -0.24 * heard });
      s.group('flint arm', { at: s.at('trusty.body', 1, 0.5), rot: 0.05 * s.wob(2.3) * (1 - heard) });
      s.group('flint', { at: s.at('flint', 0.2, 1), rot: 0.12 * s.wob(9) * (1 - 0.7 * heard) });
      flicker(s, 'fire', 0.13);
    },
    sounds: (said) => [[0.4, 'crackle', { long: said[0].end + 1 }], [1.43, 'thud', { level: 0.5 }], [1.58, 'thud', { level: 0.5 }], [said[0].end + 0.05, 'scratch']],
  },

  // 33. To be Continued...
  {
    say: [says('narrator', 'To|be|Continued...', { at: 1.1, rate: 0.6 })],
    hold: 2,
    play(s) {
      s.said[0].parts.forEach((part) => { if (s.t > part.from) s.group(part.piece, { at: s.at(part.piece), rot: 0.03 * s.wob(3, part.from) }); });
    },
    sounds: (said) => [[0.9, 'strum', { chord: 'Am', level: 0.2 }], [said[0].end + 0.15, 'sting']],
  },
];

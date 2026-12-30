// Da Tractor Crew, Season 1, Episode 3, animated. Written and drawn by Will Ferguson, Matthew Jewell and Luke Horne.
//
// One scene per panel (the first is the cover), in the order of SCENES in tools/comics/s1e3.py. The top of s1e2.js
// says how a scene is written. Flint's still falling from the end of Episode 2 when this one starts.
import { TAU, beam, bob, drop, ease, hearts, hit, hop, shine, slam, slide, smoke, tears, tremble, walk, zoomLines } from '../comic-moves.js';
import { clamp, lerp, pop, says } from '../comic-timing.js';

export const base = '/images/comics/datractorcrew/s1/e3/motion';
export const names = { jim: 'Jim', flint: 'Flint', lin: 'Lin', crowd: 'Everyone', narrator: 'Narrator' };

export const scenes = [
  // The cover
  {
    dur: 7.4, sign: 'Da Tractor Crew. Season 1, Episode 3. Starring Flint, Big Boy, Jim, Horse, Lin and Trusty',
    camera: [{ t: 0, d: 0.01, on: 'flint da tractor crew bigboy', pad: 0.02 }, { t: 2.9, d: 1.1, on: 't.jim jim horse t.lin lin', pad: 0.05 }, { t: 4.6, d: 1.1, on: 'trusty t.trusty toy season episode', pad: 0.05 }],
    play(s) {
      slam(s, 'da', 0.9);
      slam(s, 'tractor', 1.25);
      slam(s, 'crew', 1.6);
      [['flint', 't.flint', 1.9], ['bigboy', 't.bigboy', 2.3], ['jim', 't.jim', 3.4], ['horse', 't.horse', 3.7], ['lin', 't.lin', 4], ['trusty', 't.trusty', 5]].forEach(([who, name, from], i) => {
        drop(s, who, from, { high: 190, over: 0.55 });
        s.group(who, { at: s.at(who, 0.5, 1), rot: 0.04 * s.wob(4.65, i), y: -3 * Math.abs(s.wob(4.65, i)) });
        Object.assign(s.p(name), { show: s.k(from + 0.3, 0.35), alpha: s.t > from + 0.3 ? 1 : 0 });
      });
      ['toy', 'season', 'episode'].forEach((name, i) => { s.p(name).show = s.k(5.6 + i * 0.35, 0.35); });
    },
    sounds: [[0.7, 'theme', {}], [1.12, 'thud', { level: 0.4 }], [1.47, 'thud', { level: 0.5 }], [1.82, 'thud', {}], [2.2, 'bonk', { note: 50 }], [2.6, 'bonk', { note: 52 }], [3.7, 'bonk', { note: 55 }], [4, 'bonk', { note: 57 }], [4.3, 'bonk', { note: 59 }], [5.3, 'bonk', { note: 62 }], [6.5, 'strum', { chord: 'G', level: 0.3 }]],
  },

  // 1. Hey look it's Flint
  {
    say: [says('jim', "Hey look it's|Flint", { at: 1.7 })],
    hold: 1.2,
    camera: (said) => [{ t: 1.2, d: 1, on: 'jim b1', pad: 0.03 }, { t: said[0].end + 0.05, d: 0.6, on: 'panel', pad: 0 }],
    play(s) { // all looking up at him
      s.group('jim.head', { at: s.at('jim.head', 0.5, 1), rot: 0.16 * ease(s, 1.1, 0.3) });
      hop(s, 'jim', 1.1, { high: 8 });
      const heard = s.said[0].end;
      s.group('lin.head', { at: s.at('lin.head', 0.5, 1), rot: -0.2 * ease(s, heard, 0.3) });
      s.group('horse.head', { at: s.at('horse.head', 0.2, 1), rot: -0.3 * ease(s, heard + 0.15, 0.3) });
    },
    sounds: (said) => [[1.1, 'boing'], [0.6, 'fall', { long: said[0].end + 0.4 }]],
  },

  // 2. Should I shoot him
  {
    say: [says('jim', 'Should I|shoot him', { rate: 0.85 })],
    hold: 1.3,
    camera: [{ t: 1.3, d: 1.2, on: 'jim t1 t2', pad: 0.05 }],
    play(s) {
      s.group('jim.head', { at: s.at('jim.head', 0.5, 1), rot: 0.12 * ease(s, s.said[0].end - 0.3, 0.3) });
      s.group('horse.head', { at: s.at('horse.head', 0.2, 1), rot: -0.25 * ease(s, s.said[0].end, 0.2) });
    },
    sounds: (said) => [[0.4, 'fall', { long: said[0].end + 0.6 }], [said[0].end + 0.15, 'pluck', { note: 43, level: 0.5 }]],
  },

  // 3. Nah let give him another chance
  {
    say: [says('lin', 'Nah let give|him another|chance', { rate: 0.85, high: 0.9 })],
    hold: 1.2,
    camera: [{ t: 1.4, d: 1.2, on: 'lin t1 t3', pad: 0.03 }],
    play(s) {
      const no = s.k(1.1, 0.7);
      s.group('lin.head', { at: s.at('lin.head', 0.5, 1), rot: 0.14 * Math.sin(no * TAU * 2) * (1 - no) });
      s.group('jim.head', { at: s.at('jim.head', 0.5, 1), rot: 0.1 * ease(s, s.said[0].end, 0.3), y: 3 * ease(s, s.said[0].end, 0.3) });
    },
    sounds: (said) => [[0.4, 'fall', { long: said[0].end + 0.5 }], [said[0].end + 0.15, 'strum', { chord: 'G', level: 0.22 }]],
  },

  // 4. Look Out!!
  {
    say: [says('flint', 'Look|Out!!', { at: 1.2, rate: 0.75, loud: 1.7, high: 1.6, tail: [700, 184] })],
    hold: 0.9,
    camera: [{ t: 1.6, d: 1.2, on: 'lin', pad: 0.2 }],
    play(s) {
      const fear = ease(s, 1.2, 0.3);
      s.group('lin.eyes', { at: s.at('lin.eyes'), sx: 1 + 0.25 * fear, sy: 1 + 0.25 * fear });
      s.group('lin', { x: 1.6 * fear * s.wob(33) });
      s.group('dash', { at: s.at('lin.eyes'), sx: 1 + 0.1 * s.wob(16), sy: 1 + 0.1 * s.wob(16) });
      s.fade('dash', fear);
      s.draw((c) => { // someone's shadow, getting bigger
        const [x, y] = s.at('lin.head', 0.5, 0.5);
        const k = s.k(1.4, s.dur - 1.5);
        c.globalAlpha = 0.16 * k;
        c.beginPath();
        c.ellipse(x, y, 30 + 110 * k * k, 24 + 80 * k * k, 0, 0, TAU);
        c.fill();
      }, true);
    },
    sounds: (said) => [[0.3, 'fall', { long: said[0].end + 0.7 }], [1.1, 'gasp']],
  },

  // 5. Comfy cushion, oh hey lin
  {
    say: [says('flint', 'Comfy|cushion,|oh hey|lin', { at: 2.3, rate: 0.75 })],
    hold: 1.5,
    camera: (said) => [{ t: said[0].parts[2].from - 0.5, d: 0.8, on: 'flint lin.head t3 t4', pad: 0.01 }],
    play(s) {
      drop(s, 'flint', 0.55, { high: 420, over: 0.6 });
      const flat = s.t > 0.8 ? Math.exp(-(s.t - 0.8) * 5) : 0;
      s.group('lin.head', { at: s.at('lin.head', 0, 0.8), sx: 1 + 0.25 * flat * s.wob(26), sy: 1 - 0.35 * flat });
      hit(s, 150, 508, 0.78, { size: 60, shake: 22 });
      s.group('flint', { y: 2.4 * Math.abs(s.wob(5)) * s.k(1.4, 0.3) * (1 - s.k(s.said[0].parts[2].from - 0.4, 0.2)) }); // it is comfy
      s.group('flint.head', { at: s.at('flint.head', 0.45, 1), rot: 0.16 * ease(s, s.said[0].parts[2].from - 0.35, 0.3) });
    },
    sounds: (said) => [[0.3, 'fall', { long: 0.48 }], [0.78, 'thud', {}], [0.8, 'boing'], [said[0].end + 0.2, 'pluck', { note: 48, level: 0.5 }]],
  },

  // 6. A tractor
  {
    dur: 4.7, sign: 'A tractor rolls up, and standing on top of it is Trusty',
    camera: [{ t: 2.4, d: 1, on: 'trusty tractor', pad: 0.06 }],
    play(s) {
      slide(s, 'tractor trusty', 0.9, { x: 170, over: 1.5 });
      s.group('tractor trusty', { y: -1.8 * Math.abs(s.wob(21)), rot: 0.008 * s.wob(17) });
      s.group('trusty', { at: s.at('trusty', 0.7, 1), rot: 0.05 * s.wob(4) });
      smoke(s, 442 + 170 * (1 - ease(s, 0.9, 1.5)), 398, { dx: 26, dy: -40, many: 5 });
      s.group('flint.head', { at: s.at('flint.head', 0.5, 1), rot: 0.14 * ease(s, 1.7, 0.3) });
      s.group('lin.head', { at: s.at('lin.head', 0, 0.8), rot: 0.06 * s.wob(3) });
    },
    sounds: [[0.6, 'chug', { long: 4 }], [2, 'gasp'], [2.8, 'neigh', { level: 0.3 }]],
  },

  // 7. Trusty!
  {
    say: [says('crowd', 'Trusty!', { at: 1.4, rate: 0.5, loud: 1.4, high: 1.1 })],
    hold: 1.6,
    camera: [{ t: 0.6, d: 2.8, on: 'trusty t1', pad: 0.12 }],
    play(s) {
      beam(s, 'rays', 0.95, s.at('trusty', 0.5, 0.5));
      s.group('trusty', { at: s.at('trusty', 0.5, 1), y: -3 * Math.abs(s.wob(3)), rot: 0.03 * s.wob(3) });
    },
    sounds: [[0.9, 'angel', { long: 3.4 }], [1, 'sparkle'], [2.4, 'sparkle']],
  },

  // 8. The tractor runs Flint over
  {
    dur: 4.2, sign: 'The tractor drives straight over Flint',
    play(s) {
      const k = s.k(1.1, 1.25);
      const x = 175 * (1 - k);
      const over = Math.max(0, Math.sin(Math.PI * clamp((k - 0.3) / 0.5)));
      s.group('tractor trusty', { at: s.at('tractor', 0.5, 1), x, y: -20 * over - 1.5 * Math.abs(s.wob(21)) * (1 - s.k(3, 0.4)), rot: 0.13 * Math.sin(TAU * clamp((k - 0.3) / 0.5)) });
      s.group('trusty', { at: s.at('trusty', 0.6, 1), rot: -0.12 * over });
      s.clip('tractor trusty');
      const flat = s.k(1.72, 0.12);
      s.group('flint', { at: s.at('flint', 0.5, 1), sy: lerp(1.12, 0.96, flat) + 0.12 * flat * Math.exp(-Math.max(0, s.t - 1.8) * 4) * s.wob(24), x: 1.5 * s.wob(31) * (1 - flat) });
      hit(s, 660, 458, 1.72, { size: 40, shake: 20 });
      if (k < 1) smoke(s, 652 + x, 420, { dx: 30, dy: -30, many: 5 });
    },
    sounds: [[0.6, 'chug', { long: 2.5 }], [1.72, 'thud', {}], [2, 'bonk', { note: 45 }], [2.7, 'crickets', { long: 1.1 }]],
  },

  // 9. King Lin, where should we put the Great Trusty?
  {
    say: [says('jim', 'King Lin,|where should|we put|the Great|Trusty?', { rate: 0.95 })],
    hold: 1.1,
    camera: [{ t: 1.2, d: 0.9, on: 'jim b1', pad: 0.03 }],
    play(s) {
      const bow = s.k(s.said[0].start, 0.8);
      s.group('jim', { rot: 0.22 * Math.sin(Math.PI * bow) }); // a bow, for the king
    },
    sounds: (said) => [[1.2, 'strum', { chord: 'Em', level: 0.18 }], [said[0].parts[3].from, 'angel', { long: 1.4, level: 0.035 }]],
  },

  // 10. Good to see you guys too
  {
    say: [says('flint', 'Good|to see|you guys|too', { at: 1.8, rate: 0.5, high: 0.9 })],
    hold: 1.4,
    camera: [{ t: 0.9, d: 2.6, on: 'flint.head dizzy t3', pad: 0.05 }],
    play(s) {
      const sway = s.wob(1.9);
      s.group('flint dizzy eye1 eye2', { at: s.at('flint.body', 0.4, 1), rot: 0.06 * sway });
      const head = s.group('flint.head eye1 eye2', { at: s.at('flint.head', 0.55, 1), rot: 0.09 * s.wob(1.9, 1) });
      head.y = 2 * s.wob(3.8);
      s.group('eye1', { at: s.at('eye1'), rot: s.t * 5 });
      s.group('eye2', { at: s.at('eye2'), rot: -s.t * 5 });
      s.fade('dizzy', 0.55 + 0.45 * s.wob(9));
    },
    sounds: (said) => [[0.5, 'sparkle'], [1.3, 'sparkle'], [said[0].end + 0.2, 'wah']],
  },

  // 11. Freinds Forever
  {
    say: [says('crowd', 'Freinds Forever', { at: 1.6, rate: 0.6, loud: 1.2 })],
    hold: 2,
    camera: (said) => [{ t: 0.5, d: 3, on: 'flint.head jim.head lin.head t1', pad: 0.02 }, { t: said[0].end + 0.7, d: 0.8, on: 'panel', pad: 0 }],
    play(s) {
      const sway = s.wob(2.31);
      s.group('jim flint lin', { at: s.at('jim flint lin', 0.5, 1), rot: 0.035 * sway });
      s.group('horse', { at: s.at('horse', 0.5, 1), y: -3 * Math.abs(s.wob(4.6)) });
      s.group('trusty', { at: s.at('trusty', 0.5, 1), y: -4 * Math.abs(s.wob(4.6, 1)) });
      hearts(s, 318, 622, 2.3, { many: 3, up: 34 });
      hearts(s, 452, 628, 3.2, { many: 3, up: 34 });
    },
    sounds: (said) => [[0.6, 'song', { chords: ['G', 'C', 'D', 'G', 'C', 'G'].slice(0, Math.ceil(said[0].end / 0.68)) }], [2.3, 'sparkle']],
  },

  // 12. Lin has a gun
  {
    dur: 5.6, sign: 'Behind Flint’s back, Lin pulls out a gun',
    camera: [{ t: 1.7, d: 1.1, on: 'gun lin', pad: 0.16 }, { t: 4.1, d: 0.6, on: 'flint.head', pad: 0.12 }],
    play(s) {
      const sway = s.wob(2.31) * (1 - s.k(1.4, 0.5));
      s.group('jim flint', { at: s.at('jim flint', 0.5, 1), rot: 0.03 * sway });
      const up = pop(s.k(2.6, 0.35));
      s.group('gun', { at: s.at('gun', 1, 1), y: 16 * (1 - up), rot: -1.2 * (1 - up) + 0.03 * s.wob(20) * up });
      s.fade('gun', s.t > 2.55 ? 1 : 0);
      s.group('lin.head', { at: s.at('lin.head', 0.5, 1), rot: -0.1 * ease(s, 2.1, 0.5) });
      if (s.t > 2.9 && s.t < 4.1) shine(s, ...s.at('gun', 0.4, 0.3), 14, { rays: 7 });
      s.group('flint.head', { at: s.at('flint.head', 0.5, 1), rot: 0.05 * s.wob(5) * s.k(4.1, 0.3) });
    },
    sounds: [[0.5, 'song', { chords: ['G', 'C'] }], [1.75, 'scratch'], [2.7, 'clang', { level: 0.09 }], [2.9, 'sting'], [4.5, 'crickets', { long: 1 }]],
  },

  // 13. See ya. What?!
  {
    say: [says('jim', 'See ya', { at: 1.4, rate: 0.7 }), says('flint', 'what?!', { after: 0.4, rate: 0.6, high: 1.7, loud: 1.5 })],
    hold: 1.3,
    camera: (said) => [{ t: said[0].end + 0.05, d: 0.5, on: 'b1 b2 flint lin', pad: 0.02 }],
    play(s) {
      s.group('gun', { at: s.at('gun', 1, 0.5), rot: 0.06 * s.wob(9) });
      const wave = s.k(1.2, 0.8);
      s.group('jim', { rot: -0.1 * Math.sin(wave * TAU * 2) * (1 - wave) });
      const shock = s.k(s.said[1].start - 0.1, 0.1);
      hop(s, 'flint', s.said[1].start - 0.05, { high: 16 });
      tremble(s, 'flint', 1.4 * shock);
    },
    sounds: (said) => [[said[1].start - 0.05, 'boing'], [said[1].end + 0.25, 'pluck', { note: 38, level: 0.6 }]],
  },

  // 14. Oh yeah, well would you rather have a partater snack
  {
    say: [says('flint', 'Oh yeah,|well would you|rather have a|partater|snack', { rate: 0.85, caption: 'Oh yeah, well would you rather have a partater snack' })],
    hold: 1.6,
    camera: (said) => [{ t: 1, d: 0.8, on: 'flint.head b1', pad: 0.01 }, { t: said[0].parts[3].from - 0.2, d: 0.7, on: 'flint.head snack t2 t5', pad: 0 }],
    play(s) {
      const from = s.said[0].parts[3].from - 0.25;
      const up = pop(s.k(from, 0.4));
      s.group('snack', { at: s.at('flint.body', 0.55, 0.1), rot: 1.9 * (1 - up) + 0.05 * s.wob(5) * up });
      s.fade('snack', s.t > from ? 1 : 0);
      s.clip('snack');
      if (s.t > from + 0.35) shine(s, ...s.at('snack'), 40, { rays: 9 });
      s.group('flint.eyes', { x: 4 * ease(s, from, 0.2) });
    },
    sounds: (said) => { const at = said[0].parts[3].from; return [[at - 0.25, 'whoosh', { long: 0.3, level: 0.25 }], [at + 0.1, 'sparkle'], [said[0].end + 0.15, 'ting', {}]]; },
  },

  // 15. Yes, Yes, Yes
  {
    say: [
      says('jim', 'Yes,', { at: 1.2, rate: 0.6, loud: 1.4, high: 1.3 }),
      says('lin', 'Yes,', { after: 0.05, rate: 0.6, loud: 1.4, high: 1.2, bubble: null }),
      says('jim', 'Yes,', { after: 0.05, rate: 0.5, loud: 1.6, high: 1.6, bubble: null }),
    ],
    hold: 1.3,
    play(s) {
      ['jim', 'lin'].forEach((who, i) => s.group(who, { y: -11 * Math.abs(s.wob(7, i)) * s.k(1.1, 0.2), rot: 0.06 * s.wob(7, i) * s.k(1.1, 0.2) }));
      s.group('lin.eyes', { at: s.at('lin.eyes'), sx: 1 + 0.15 * s.wob(13), sy: 1 + 0.15 * s.wob(13) });
      tears(s, 372, 925, { every: 0.9, down: 30, from: 1.4 }); // drooling, really
    },
    sounds: (said) => [[1.05, 'boing'], [said[0].end, 'strum', { chord: 'C', level: 0.24 }], [said[1].end, 'strum', { chord: 'D', level: 0.24 }], [said[2].end + 0.05, 'strum', { chord: 'G', level: 0.32 }]],
  },

  // 16. Trusty is not happy with Flint
  {
    dur: 5.8, sign: 'Trusty is furious, and points a gun at Flint',
    camera: [{ t: 0.9, d: 1, on: 'trusty.head', pad: 0.7 }, { t: 2.5, d: 0.9, on: 'gun flint', pad: 0.08 }, { t: 4.1, d: 0.5, on: 'trusty gun flint', pad: 0.06 }],
    play(s) {
      const up = pop(s.k(2.6, 0.5));
      s.group('trusty.head', { at: s.at('trusty.head', 0.6, 1), rot: 0.05 * s.wob(7) - 0.12 * ease(s, 1.1, 0.4) });
      s.group('gun', { at: s.at('gun', 0.05, 1), rot: 1.4 * (1 - up), sx: Math.max(0.05, up), sy: Math.max(0.05, up) });
      s.fade('gun', s.t > 2.6 ? 1 : 0);
      s.clip('gun');
      tremble(s, 'flint', 1.6 * s.k(3, 0.2));
      const shot = s.k(4.9, 0.4);
      hit(s, 637, 960, 4.9, { size: 34, shake: 26 });
      s.group('flint', { x: 46 * shot, y: -26 * Math.sin(Math.PI * shot * 0.9), rot: 1.35 * shot });
      s.clip('flint');
      s.group('trusty gun', { x: -5 * Math.sin(Math.PI * s.k(4.9, 0.35)) });
    },
    sounds: [[0.6, 'deep', { long: 4.2 }], [1.1, 'neigh', { level: 0.4, rate: 0.75 }], [2.6, 'clang', { level: 0.1 }], [3.1, 'pluck', { note: 40, level: 0.5 }], [3.6, 'pluck', { note: 39, level: 0.5 }], [4.1, 'pluck', { note: 38, level: 0.5 }], [4.9, 'bang']],
  },

  // 17. Trusty!
  {
    say: [says('crowd', 'Trusty!', { at: 1.3, rate: 0.5, loud: 1.4, high: 1.1 })],
    hold: 1.4,
    camera: [{ t: 0.4, d: 2.8, on: 'trusty t1', pad: 0.14 }],
    play(s) {
      beam(s, 'rays', 0.9, s.at('trusty', 0.4, 0.4));
      s.group('trusty', { at: s.at('trusty', 0.5, 1), y: -4 * Math.abs(s.wob(3)), rot: 0.03 * s.wob(3) });
      s.group('legs', { at: s.at('legs', 0.5, 1), rot: 0.02 * s.wob(23) * Math.exp(-s.t * 0.8) });
    },
    sounds: [[0.85, 'angel', { long: 3.2 }], [1, 'sparkle'], [2.3, 'sparkle']],
  },

  // 18. Blood
  {
    say: [says('narrator', 'blood', { at: 1.8, rate: 0.45, high: 0.85 })],
    hold: 1.5,
    camera: (said) => [{ t: said[0].end + 0.1, d: 0.9, on: 'blood flint', pad: 0.06 }],
    play(s) {
      const k = ease(s, 0.8, 2.2);
      s.group('blood', { at: s.at('blood', 0.4, 0.9), sx: lerp(0.3, 1, k), sy: lerp(0.3, 1, k) });
      s.p('pointer').show = s.k(2.6, 0.4);
      const twitch = s.t > 1.2 && s.t < 1.5 ? 1 : 0;
      s.group('flint', { at: s.at('flint', 0.5, 1), rot: 0.03 * twitch * s.wob(40) });
    },
    sounds: (said) => [[1, 'drip'], [1.7, 'drip'], [2.6, 'scribble'], [said[0].end + 0.2, 'wah']],
  },

  // 19. Then I'm calling my horse, Lets go Big Boy
  {
    say: [
      says('flint', "Then I'm|calling my|horse,", { at: 1.4, rate: 0.85, caption: "Then I'm calling my horse," }),
      says('flint', 'Lets go|Big Boy', { after: 0.35, rate: 0.7, loud: 1.5, high: 1.2, caption: "Let's go Big Boy" }),
    ],
    hold: 1.5,
    camera: (said) => [{ t: said[1].start - 0.3, d: 0.6, on: 'flint.head t4 t5', pad: 0.02 }],
    play(s) {
      const brave = ease(s, s.said[1].start - 0.2, 0.3);
      s.group('flint.eyes', { at: s.at('flint.eyes'), sx: 1 + 0.12 * brave, sy: 1 - 0.35 * brave });
      s.group('flint drip', { at: s.at('flint', 0.5, 1), y: 8 * (1 - brave) });
      s.group('drip', { at: s.at('drip', 0.5, 0), sy: 1 + 0.08 * s.wob(4) });
      s.clip('flint drip');
    },
    sounds: (said) => [[said[0].end - 0.2, 'strum', { chord: 'Em', level: 0.2 }], [said[1].end + 0.1, 'strum', { chord: 'D', level: 0.3 }], [said[1].end + 0.35, 'gallop', { long: 1.1, every: 0.3 }]],
  },

  // 20. Big Boy
  {
    dur: 5.4, sign: 'Big Boy, Flint’s horse, comes galloping in, shining like the sun',
    camera: [{ t: 2.6, d: 1.6, on: 'bigboy', pad: 0.45 }],
    play(s) {
      walk(s, 'bigboy', { from: 0.7, over: 1.5, x: 230, hop: 16, steps: 5 });
      beam(s, 'rays', 2.2, s.at('bigboy', 0.4, 0.4));
      const proud = s.k(2.3, 0.3);
      s.group('bigboy', { at: s.at('bigboy', 0.5, 1), sx: 1 + 0.03 * proud * s.wob(4), sy: 1 + 0.05 * proud * s.wob(4, 1) });
    },
    sounds: [[0.6, 'gallop', { long: 1.6, every: 0.3 }], [2.2, 'neigh', { level: 0.5, rate: 0.7 }], [2.25, 'strum', { chord: 'G', level: 0.32 }], [2.3, 'angel', { long: 2.6 }]],
  },

  // 21. Lick. Take him out
  {
    say: [
      says('narrator', 'Lick', { at: 1.7, rate: 0.6, bubble: null }),
      says('flint', 'Take|him|out', { after: 0.7, rate: 0.6, high: 0.75, loud: 1.2 }),
    ],
    hold: 1.2,
    camera: (said) => [{ t: 0.6, d: 0.8, on: 'flint bigboy t1', pad: 0.03 }, { t: said[1].start - 0.45, d: 0.7, on: 'panel', pad: 0 }],
    play(s) {
      s.p('lick').show = s.k(1.5, 0.2);
      const licking = s.k(1.4, 0.2) * (1 - s.k(3, 0.3));
      s.group('bigboy', { at: s.at('bigboy', 0.6, 1), x: 34 * (1 - ease(s, 0.6, 0.7)) - 3 * licking * Math.abs(s.wob(9)), rot: 0.05 * licking * s.wob(9), y: -2 * Math.abs(s.wob(5)) });
      s.group('flint', { at: s.at('flint', 0.5, 1), rot: 0.04 * licking * s.wob(9, 1) });
    },
    sounds: (said) => [[1.5, 'lick'], [2.1, 'lick'], [2.6, 'lick'], [said[1].end + 0.1, 'pluck', { note: 38, level: 0.6 }]],
  },

  // 22. Trusty against Big Boy
  {
    dur: 5.6, sign: 'Trusty and Big Boy stare each other down',
    camera: [{ t: 1.1, d: 0.8, on: 'trusty.head', pad: 0.35 }, { t: 2.5, d: 0.5, on: 'bigboy', pad: 0.12 }, { t: 3.7, d: 0.6, on: 'panel', pad: 0 }],
    play(s) {
      s.group('trusty', { at: s.at('trusty', 0.5, 1), x: -26 * (1 - ease(s, 0.5, 0.6)), rot: 0.02 * s.wob(3) });
      s.group('bigboy', { at: s.at('bigboy', 0.5, 1), x: 30 * (1 - ease(s, 0.5, 0.6)) + 1.3 * s.wob(29) * s.k(2.5, 0.2), rot: 0.03 * s.wob(3, 1) });
      const mouth = s.k(4.4, 0.8); // Trusty's head gets closer, and bigger
      s.group('trusty.head', { at: s.at('trusty.head', 0.5, 1), rot: 0.28 * mouth * mouth, sx: 1 + 0.3 * mouth, sy: 1 + 0.35 * mouth });
      zoomLines(s, ...s.at('bigboy'), 0.8 * s.k(4.5, 0.5), { near: 60 });
    },
    sounds: [[0.5, 'march', { bars: 4, level: 0.1 }], [1.3, 'pluck', { note: 45, level: 0.5 }], [2.6, 'pluck', { note: 43, level: 0.5 }], [3.3, 'neigh', { level: 0.3, rate: 0.7 }], [4.5, 'whoosh', { long: 0.9 }]],
  },

  // 23. Trusty ate Big Boy
  {
    dur: 5.4, sign: 'Trusty has swallowed Big Boy whole',
    camera: [{ t: 1.6, d: 1, on: 'bigboy', pad: 0.7 }, { t: 3.4, d: 0.8, on: 'panel', pad: 0 }],
    play(s) {
      const gulp = Math.exp(-Math.max(0, s.t - 0.9) * 2.4) * s.k(0.8, 0.1);
      s.group('trusty.body bigboy', { at: s.at('trusty.body', 0.4, 1), sx: 1 + 0.12 * gulp * s.wob(19), sy: 1 - 0.12 * gulp * s.wob(19) });
      s.group('bigboy', { at: s.at('bigboy'), x: 1.8 * s.wob(13) * (1 - s.k(3.4, 0.4)), rot: 0.1 * s.wob(9) * (1 - s.k(3.4, 0.4)) });
      const burp = s.k(3.9, 0.15) * (1 - s.k(4.7, 0.2));
      s.group('trusty.head', { at: s.at('trusty.head', 0.4, 1), rot: 0.05 * burp * s.wob(40), sy: 1 + 0.07 * burp, y: 4 * gulp });
      if (burp > 0) smoke(s, 606, 1262, { dx: 40, dy: -16, many: 5, size: 7, every: 0.8 });
    },
    sounds: [[0.75, 'thud', { level: 0.5 }], [0.9, 'bubbles', { long: 0.8, many: 6 }], [1.9, 'bonk', { note: 45, level: 0.1 }], [2.4, 'neigh', { level: 0.12, rate: 0.8 }], [3.9, 'burp'], [4.9, 'pluck', { note: 67 }]],
  },

  // 24. Hey where'd Flint go?
  {
    say: [says('jim', "Hey where'd|Flint go?", { at: 2 })],
    hold: 1.2,
    camera: [{ t: 1.5, d: 1.1, on: 'jim b1', pad: 0.03 }],
    play(s) {
      walk(s, 'jim horse', { x: -110, over: 0.9, hop: 8 });
      s.group('jim.head', { at: s.at('jim.head', 0.5, 1), rot: 0.12 * Math.sin(s.k(s.said[0].end, 0.9) * TAU) });
      s.group('horse.head', { at: s.at('horse.head', 0.2, 1), rot: -0.16 * Math.sin(s.k(s.said[0].end + 0.1, 0.9) * TAU) });
    },
    sounds: (said) => [[0.95, 'gallop', { long: 0.8, every: 0.32 }], [said[0].end + 0.15, 'pluck', { note: 60 }]],
  },

  // 25. The aliens got him
  {
    say: [says('jim', 'The|aliens|got him', { at: 1.7, rate: 0.65, high: 0.85 })],
    hold: 1.4,
    camera: [{ t: 1.2, d: 2.6, on: 'jim.head t2 t3', pad: 0.02 }],
    play(s) {
      const wide = ease(s, s.said[0].parts[1].from - 0.1, 0.3);
      s.group('jim.eyes', { at: s.at('jim.eyes'), sx: 1 + 0.2 * wide, sy: 1 + 0.35 * wide });
    },
    sounds: (said) => [[0.6, 'deep', { long: said[0].end }], [said[0].parts[1].from - 0.1, 'ufo', { long: 1.7, level: 0.03 }]],
  },

  // 26. Proof
  {
    say: [says('jim', 'Proof', { at: 2.9, rate: 0.5 })],
    hold: 1.6,
    camera: [{ t: 0.9, d: 0.7, on: 'ufo dash', pad: 0.25 }, { t: 2.3, d: 0.7, on: 'panel', pad: 0 }],
    play(s) {
      const gone = s.k(s.said[0].end + 0.5, 0.7);
      slide(s, 'ufo dash', 0.6, { x: -150, y: 40, over: 1.4 });
      bob(s, 'ufo', { high: 4 });
      s.group('ufo dash', { x: 150 * gone * gone, y: -40 * gone * gone });
      s.fade('dash', 0.6 + 0.4 * s.wob(12));
      s.group('jim.head', { at: s.at('jim.head', 0.5, 1), rot: 0.1 * ease(s, s.said[0].end + 0.5, 0.4) });
      s.group('horse.head', { at: s.at('horse.head', 0.5, 1), rot: 0.14 * ease(s, 1.4, 0.8) });
    },
    sounds: (said) => [[0.6, 'ufo', { long: said[0].end + 0.6 }], [said[0].end + 0.5, 'whoosh', { long: 0.7, level: 0.25 }]],
  },

  // 27. Trusty, in a UFO
  {
    say: [says('crowd', 'Trusty', { at: 2.2, rate: 0.5, loud: 1.3, high: 1.1 })],
    hold: 1.6,
    camera: [{ t: 1.6, d: 1.6, on: 'ufo t1 rays', pad: 0.06 }],
    play(s) {
      slide(s, 'ufo trusty', 0.7, { y: 190, over: 1.3 });
      s.group('ufo trusty', { at: s.at('ufo'), y: 4 * s.wob(2.4), rot: 0.045 * s.wob(1.8) });
      s.group('trusty', { at: s.at('trusty', 0.4, 0.8), rot: 0.04 * s.wob(5) });
      beam(s, 'rays', 2, s.at('t1'));
    },
    sounds: [[0.6, 'ufo', { long: 3.6, level: 0.05 }], [2, 'angel', { long: 2.4 }], [2.1, 'sparkle']],
  },

  // 28. You never know when he's coming back. He's probably visiting his home planet
  {
    say: [says('lin', "You never know|when he's coming|back. He's probably|visiting|his|home|planet", { rate: 1, caption: "You never know when he's coming back. He's probably visiting his home planet" })],
    hold: 1.3,
    camera: [{ t: 1.2, d: 0.8, on: 'lin b1', pad: 0.01 }],
    play(s) {
      bob(s, 'ufo', { high: 3 });
      s.group('ufo', { x: 9 * s.wob(0.9) });
      s.group('jim.head', { at: s.at('jim.head', 0.5, 1), rot: 0.12 * ease(s, 2, 0.6) });
      s.group('horse.head', { at: s.at('horse.head', 0.2, 1), rot: -0.15 * ease(s, 2.4, 0.6) });
    },
    sounds: (said) => [[0.5, 'ufo', { long: said[0].end, level: 0.014 }], [said[0].end - 0.4, 'strum', { chord: 'Am', level: 0.2 }]],
  },

  // 29. A single tear
  {
    dur: 4.9, sign: 'Lin sheds a single tear',
    camera: [{ t: 1, d: 2.6, on: 'lin.eyes tear', pad: 0.55 }],
    play(s) {
      const run = s.k(2.2, 2.4);
      s.group('tear', { y: -16 * (1 - s.k(1.9, 0.5)) + 34 * run * run });
      s.fade('tear', s.k(1.9, 0.3) * (1 - s.k(4.4, 0.25)));
      const lip = s.k(1.2, 0.3);
      s.group('lin.head', { at: s.at('lin.head', 0.5, 1), y: 1.2 * lip * s.wob(19), rot: -0.03 * ease(s, 1, 1.5) });
      s.group('lin.eyes', { at: s.at('lin.eyes'), sy: 1 - 0.18 * lip });
    },
    sounds: [[0.6, 'song', { chords: ['Am', 'Em', 'Am'], every: 0.95 }], [1.3, 'sob', { who: 'lin', many: 2, every: 0.5 }], [4.4, 'drip']],
  },

  // 30. Oh there he is
  {
    say: [says('lin', 'oh|there|he is', { at: 2.2, rate: 0.7 })],
    hold: 1.4,
    camera: (said) => [{ t: said[0].parts[1].from, d: 0.8, on: 'trusty t2 t3', pad: 0.08 }],
    play(s) {
      const up = pop(s.k(0.9, 0.5));
      s.group('trusty', { at: s.at('trusty', 0.5, 1), y: 74 * (1 - up) - 3 * Math.abs(s.wob(4)) });
      s.clip('trusty');
      s.group('lin.head', { at: s.at('lin.head', 0.5, 1), rot: 0.16 * ease(s, 1.7, 0.25) });
      hop(s, 'lin', 1.75, { high: 9 });
    },
    sounds: (said) => [[0.9, 'boing'], [1.75, 'pluck', { note: 67 }], [said[0].end + 0.1, 'strum', { chord: 'G', level: 0.26 }]],
  },

  // 31. Then who's in the UFO??
  {
    say: [says('jim', "Then|who's|in the|UFO??", { rate: 0.75, high: 1.1, loud: 1.2 })],
    hold: 1.7,
    camera: (said) => [{ t: said[0].end + 0.05, d: 1.4, on: 'jim.eyes jim.mouth', pad: 0.25 }],
    play(s) {
      const wide = ease(s, s.said[0].end - 0.2, 0.2);
      s.group('jim.eyes', { at: s.at('jim.eyes'), sx: 1 + 0.35 * wide, sy: 1 + 0.35 * wide });
      if (wide) s.p('jim.eyes').sy = 1; // no blinking now
      zoomLines(s, ...s.at('jim.head'), wide, { near: 74 });
    },
    sounds: (said) => [[said[0].end, 'pluck', { note: 43, level: 0.6 }], [said[0].end + 0.25, 'pluck', { note: 42, level: 0.6 }], [said[0].end + 0.5, 'pluck', { note: 37, level: 0.7 }]],
  },

  // 32. Trusty says he set it on autopilot to the sun
  {
    say: [says('lin', 'Trusty|says he|set it on|autopilot to|the sun', { rate: 0.85, high: 0.95 })],
    hold: 1.9,
    camera: (said) => [{ t: 1.3, d: 1, on: 'lin.head t1 t5', pad: 0.02 }, { t: said[0].end + 0.1, d: 1, on: 'lin.head', pad: 0.03 }],
    play(s) {
      const away = s.said[0].end + 0.5;
      s.group('lin.eyes', { x: 3 * ease(s, away, 0.2) - 6 * ease(s, away + 0.6, 0.2) });
    },
    sounds: (said) => [[said[0].end + 0.15, 'crickets', { long: 1.6 }]],
  },

  // 33. Yeehaw!
  {
    say: [says('jim', 'Yeehaw!', { at: 1.3, rate: 0.4, loud: 1.7, high: 1.5 })],
    hold: 1.4,
    play(s) {
      const joy = s.k(1.2, 0.2);
      s.group('jim', { y: -24 * joy * Math.abs(s.wob(5)), rot: 0.14 * joy * s.wob(5) });
      s.group('horse', { at: s.at('horse', 0.5, 1), y: -14 * joy * Math.abs(s.wob(5, 1)), rot: 0.1 * joy * s.wob(5, 1) });
    },
    sounds: (said) => [[1.1, 'neigh', { level: 0.4 }], [1.2, 'theme', { beat: 0.12, notes: 17, level: 0.22 }], [said[0].end + 0.5, 'strum', { chord: 'G', level: 0.32 }]],
  },

  // 34. Should I shave
  {
    say: [says('lin', 'Should|I|shave', { at: 1.8, rate: 0.7 })],
    hold: 1.4,
    camera: [{ t: 1.2, d: 1.2, on: 'lin.head b1', pad: 0.04 }],
    play(s) {
      s.group('lin.head', { at: s.at('lin.head', 0.5, 1), rot: 0.12 * Math.sin(s.k(0.9, 0.9) * TAU) + 0.1 * ease(s, s.said[0].end, 0.3) });
    },
    sounds: (said) => [[1, 'scribble'], [said[0].end + 0.2, 'pluck', { note: 64 }], [said[0].end + 0.4, 'pluck', { note: 67 }]],
  },

  // 35. Whatever you want King Lin! I'm as happy as a partator!
  {
    say: [says('jim', "Whatever you want|King Lin!|I'm as happy|as a partator!", { rate: 1.05, loud: 1.25, high: 1.2 })],
    hold: 1.3,
    camera: [{ t: 1.2, d: 0.9, on: 'jim b1', pad: 0.01 }],
    play(s) {
      const joy = s.k(s.said[0].parts[2].from, 0.2);
      s.group('jim', { y: -9 * joy * Math.abs(s.wob(7)), rot: 0.07 * joy * s.wob(7) });
      s.group('horse', { at: s.at('horse', 0.5, 1), y: -5 * joy * Math.abs(s.wob(7, 1)) });
      hearts(s, 216, 745, s.said[0].parts[1].from, { up: 34 });
      hearts(s, 216, 745, s.said[0].parts[3].from, { up: 34 });
    },
    sounds: (said) => [[1.1, 'boing'], [said[0].parts[1].from, 'sparkle'], [said[0].end + 0.1, 'strum', { chord: 'G', level: 0.3 }]],
  },

  // 36. I'm starring in an action movie about myself
  {
    say: [says('lin', "I'm starring|in an|action|movie about|myself", { rate: 0.8, high: 0.85, loud: 1.15 })],
    hold: 1.6,
    camera: (said) => [{ t: said[0].parts[2].from - 0.1, d: 0.3, on: 'lin t3 t5', pad: 0.03 }],
    play(s) {
      const big = s.said[0].parts[2].from;
      if (s.t > big && s.t < big + 0.35) s.rattle(9);
      zoomLines(s, ...s.at('lin.head'), 0.8 * s.k(big, 0.1) * (1 - s.k(big + 0.9, 0.5)), { near: 50, far: 200 });
      s.group('lin', { y: 1.5 * s.wob(2) });
    },
    sounds: (said) => [[said[0].parts[2].from, 'boom', { level: 0.4 }], [0.6, 'march', { bars: 3, level: 0.08 }], [said[0].end + 0.15, 'sting']],
  },

  // 37. Meanwhile: so lonely
  {
    say: [says('flint', 'So|lonely', { at: 2, rate: 0.45, high: 0.85 })],
    hold: 2.3,
    camera: (said) => [{ t: 1, d: 1.6, on: 'flint b1', pad: 0.03 }, { t: said[0].end + 0.3, d: 0.8, on: 'panel', pad: 0 }],
    play(s) {
      s.group('flint', { y: 3 * s.wob(1.8), rot: 0.03 * s.wob(1.3) });
      s.group('flint.head', { at: s.at('flint.head', 0.4, 1), rot: -0.09 * ease(s, s.said[0].end - 0.4, 0.8) });
      const look = s.said[0].end + 1; // the spoon next to him would like to be friends
      s.group('alien', { y: 3 * s.wob(1.8, 1) - 5 * Math.abs(Math.sin(s.k(look, 0.7) * TAU)) });
      s.group('alien.head', { at: s.at('alien.head', 0.4, 1), rot: -0.2 * ease(s, look, 0.3) });
    },
    sounds: (said) => [[0.5, 'ufo', { long: said[0].end + 1, level: 0.02 }], [said[0].end + 0.1, 'wah'], [said[0].end + 1, 'boing']],
  },

  // 38. Deep space
  {
    say: [says('narrator', 'DEEP|SPACE...', { at: 1.3, rate: 0.45, high: 0.7, loud: 1.2 })],
    hold: 2,
    camera: (said) => [{ t: said[0].end + 0.1, d: 1, on: 'ufo', pad: 0.5 }],
    play(s) {
      slide(s, 'ufo', 0.6, { x: -130, y: 90, over: 3.4 });
      bob(s, 'ufo', { high: 4 });
      s.group('earth', { at: s.at('earth'), rot: 0.02 * s.wob(0.8) });
      s.group('sun', { at: s.at('sun', 0, 0.5), sx: 1 + 0.05 * s.wob(4), sy: 1 + 0.05 * s.wob(4) });
    },
    sounds: (said) => [[0.4, 'deep', { long: said[0].end + 1.6 }], [0.8, 'ufo', { long: said[0].end + 0.8, level: 0.04 }]],
  },

  // 39. Further
  {
    dur: 4.6, sign: 'The UFO gets further and further from Earth',
    play(s) {
      const k = ease(s, 0.5, 3.4);
      s.group('ufo', { at: s.at('ufo'), x: -215 * (1 - k), y: 105 * (1 - k), sx: lerp(1.7, 1, k), sy: lerp(1.7, 1, k) });
      bob(s, 'ufo', { high: 3 });
      s.group('earth', { at: s.at('earth'), sx: lerp(1.5, 1, k), sy: lerp(1.5, 1, k) });
      s.group('sun', { at: s.at('sun', 0, 0.5), sx: 1 + 0.04 * s.wob(4), sy: 1 + 0.04 * s.wob(4) });
      s.clip('ufo earth sun');
    },
    sounds: [[0.2, 'deep', { long: 4.2 }], [0.5, 'ufo', { long: 3.6, level: 0.03 }]],
  },

  // 40. Lol m8
  {
    say: [says('lin', 'Lol|m8', { at: 2.8, rate: 0.55, caption: 'Lol m8' })],
    hold: 1.6,
    camera: [{ t: 2, d: 0.8, on: 'lin b1', pad: 0.2 }],
    play(s) {
      const k = ease(s, 0.4, 1.7);
      s.group('ufo', { at: s.at('ufo'), x: -120 * (1 - k), y: 66 * (1 - k), sx: lerp(3, 1, k), sy: lerp(3, 1, k) });
      if (s.t > 2 && s.t < 2.5) shine(s, ...s.at('ufo'), 12, { rays: 4 });
      s.group('sun', { at: s.at('sun', 0, 0.5), sx: 1 + 0.04 * s.wob(4), sy: 1 + 0.04 * s.wob(4) });
      s.group('lin', { y: -3 * Math.abs(s.wob(7)) * s.k(s.said[0].start, 0.1) });
    },
    sounds: (said) => [[0.2, 'deep', { long: 2.4 }], [0.4, 'ufo', { long: 1.6, level: 0.02 }], [2.05, 'ting', {}], [said[0].end + 0.15, 'strum', { chord: 'G', level: 0.28 }]],
  },

  // 41. To be continued... Da Da Daa...
  {
    say: [
      says('narrator', 'To be|continued...', { at: 1, rate: 0.7 }),
      says('narrator', 'Da|Da|Daa...', { after: 1.5, rate: 0.34, high: 0.75, loud: 1.5 }),
    ],
    hold: 1.6,
    camera: (said) => [{ t: 0, d: 0.01, on: 't1 t2', pad: 0.12 }, { t: said[0].end, d: 1, on: 't1 dots1 dots2 dots3', pad: 0 }],
    play(s) {
      const from = s.said[0].end;
      s.p('dots1').show = s.k(from, 0.65);
      s.p('dots2').show = s.k(from + 0.7, 0.6);
      s.p('dots3').show = s.k(s.said[1].end, 0.6);
      s.said[1].parts.forEach((part) => {
        if (s.t < part.from) return;
        s.group(part.piece, { at: s.at(part.piece), sx: 1 + 0.5 * Math.exp(-(s.t - part.from) * 7), sy: 1 + 0.5 * Math.exp(-(s.t - part.from) * 7) });
        s.p(part.piece).show = 1;
        if (s.t < part.from + 0.25) s.rattle(12);
      });
    },
    sounds: (said) => [...[0, 1, 2].flatMap((i) => { const at = said[1].parts[i].from; return [[at, 'thud', { level: 0.45 }], [at, 'pluck', { note: [43, 43, 39][i], level: 0.45 }], [at, 'pluck', { note: [50, 50, 46][i], level: 0.35 }]]; }), ...Array.from({ length: 8 }, (_, i) => [said[0].end + i * 0.16, 'pluck', { note: 67, level: 0.12 }]), [said[1].end + 0.5, 'sting']],
  },
];

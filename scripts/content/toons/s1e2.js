// Da Tractor Crew, Season 1, Episode 2, animated. Written and drawn by Will Ferguson, Matthew Jewell and Luke Horne.
//
// One scene per panel (the first is the cover), in the order of SCENES in tools/comics/s1e2.py. Who's in a panel,
// their bubbles and their necks come from the pieces' names (dress() in comic-pose.js), so a scene only says what's
// said (says(): "|" is where the next piece of handwriting starts), what's special about it (play) and what's heard.
import { TAU, drop, ease, flicker, hearts, hit, hop, jump, poof, rush, shine, slam, smoke, tears, walk, zoomLines } from '../comic-moves.js';
import { clamp, lerp, pop, says } from '../comic-timing.js';

export const base = '/images/comics/datractorcrew/s1/e2/motion';
export const names = {
  jim: 'Jim', flint: 'Flint', lin: 'Lin', grandma: 'Grandma', corn: 'Corn Hair', jesus: 'Jesus', narrator: 'Narrator',
  crowd: 'Crowd', fan1: 'Someone in the crowd', fan2: 'Someone in the crowd', fan3: 'Someone in the crowd',
};

export const scenes = [
  // The cover
  {
    dur: 6.4, sign: 'Da Tractor Crew. Season 1, Episode 2',
    camera: [{ t: 0, d: 0.01, on: 'da tractor crew', pad: 0.2 }, { t: 2.3, d: 1, on: 'panel', pad: 0 }, { t: 4.9, d: 0.9, on: 't.jim lin season episode', pad: 0.06 }],
    play(s) {
      slam(s, 'da', 0.9);
      slam(s, 'tractor', 1.25);
      slam(s, 'crew', 1.6);
      [['flint', 't.flint', 2.7], ['jim', 't.jim', 3.2], ['lin', 't.lin', 3.7]].forEach(([who, name, from], i) => {
        drop(s, who, from, { high: 200 });
        s.group(who, { rot: 0.04 * s.wob(4.65, i), y: -4 * Math.abs(s.wob(4.65, i)) });
        Object.assign(s.p(name), { show: s.k(from + 0.4, 0.4), alpha: s.t > from + 0.4 ? 1 : 0 });
      });
      s.p('season').show = s.k(5.2, 0.4);
      s.p('episode').show = s.k(5.6, 0.4);
    },
    sounds: [[0.7, 'theme', {}], [1.12, 'thud', { level: 0.4 }], [1.47, 'thud', { level: 0.5 }], [1.82, 'thud', {}], [3, 'bonk', { note: 55 }], [3.5, 'bonk', { note: 59 }], [4, 'bonk', { note: 62 }], [5.7, 'strum', { chord: 'G', level: 0.3 }]],
  },

  // 1. Is that who I think it is?
  {
    say: [says('jim', 'Is that who I|think it is?', { at: 2 })],
    camera: [{ t: 2.6, d: 1.6, on: 'jim t1 t2', pad: 0.05 }],
    play(s) {
      walk(s, 'jim horse', { x: -90, over: 0.95, hop: 9 });
      s.group('jim.head', { at: s.at('jim.head', 0.5, 1), rot: 0.1 * ease(s, 1.9, 0.3) });
      hop(s, 'jim.head', 1.85, { high: 7, over: 0.25 });
    },
    sounds: (said) => [[0.95, 'gallop', { long: 0.9, every: 0.3 }], [1.85, 'boing'], [said[0].end + 0.1, 'pluck', { note: 67 }]],
  },

  // 2. Lin's tractor
  {
    say: [says('narrator', 'I D K how to draw|a tractor', { at: 2.7, caption: 'IDK how to draw a tractor' })],
    hold: 1.4,
    play(s) {
      const k = ease(s, 0.95, 1.6);
      const all = 'lin tractor t1 t2';
      s.group(all, { x: 190 * (1 - k), y: -2.2 * Math.abs(s.wob(22)), rot: 0.012 * s.wob(17) });
      s.group('lin', { y: -1.5 * Math.abs(s.wob(11)), rot: 0.03 * s.wob(5) });
      s.clip(all);
      smoke(s, 446 + 190 * (1 - k), 276, { dx: 34, dy: -34, many: 6 });
    },
    sounds: (said) => [[0.95, 'chug', { long: said[0].end + 0.4 }], [said[0].end + 0.2, 'wah']],
  },

  // 3. Oh Mr. Lin, I'm your biggest fan
  {
    say: [says('flint', "Oh Mr. Lin,|I'm your biggest|fan. Can you|please sign my|forehead", { high: 1.25, rate: 1.05 })],
    hold: 1.9,
    camera: (said) => [{ t: 1.3, d: 0.9, on: 'flint b1' }, { t: said[0].end + 0.15, d: 0.7, on: 'lin flint', pad: 0.05 }],
    play(s) {
      s.group('flint', { y: -6 * Math.abs(s.wob(8.5)), rot: 0.035 * s.wob(8.5) });
      s.group('flint.eyes', { at: s.at('flint.eyes'), sx: 1 + 0.12 * s.wob(11), sy: 1 + 0.12 * s.wob(11) });
      hearts(s, 690, 200, 2.2);
      hearts(s, 660, 230, 4, { many: 3 });
    },
    sounds: (said) => [[0.95, 'boing'], [2.2, 'sparkle'], [said[0].end + 0.25, 'pluck', { note: 45, level: 0.5 }]],
  },

  // 4. I'm your sidekick right?
  {
    say: [says('jim', "I'm|your|sidekick|right?", { rate: 0.85 })],
    hold: 2.6,
    camera: (said) => [{ t: 1.3, d: 0.8, on: 'jim b1' }, { t: said[0].end + 0.2, d: 0.7, on: 'lin flint', pad: 0.2 }],
    play(s) {
      const awkward = s.said[0].end + 0.9;
      s.group('lin.head', { at: s.at('lin.head', 0.5, 1), rot: 0.16 * ease(s, awkward, 0.3) - 0.3 * ease(s, awkward + 0.7, 0.3) });
      s.group('flint.head', { at: s.at('flint.head', 0.5, 1), rot: -0.16 * ease(s, awkward + 0.2, 0.3) });
      hop(s, 'jim', 1.15, { high: 6 });
    },
    sounds: (said) => [[said[0].end + 0.5, 'crickets', { long: 1.7 }], [said[0].end + 1.4, 'cough']],
  },

  // 5. I smell your dreams
  {
    say: [says('lin', 'I|smell|your|dreams', { at: 1.9, rate: 0.55, high: 0.8, loud: 1.2 })],
    hold: 1.3,
    camera: [{ t: 0.9, d: 4.4, r: [496, 344, 670, 482] }],
    play(s) {
      const close = ease(s, 1, 3.5);
      s.group('lin.eyes', { at: s.at('lin.eyes'), sx: 1 + 0.18 * close, sy: 1 + 0.18 * close });
      s.group('hand1', { y: 34 * (1 - ease(s, 1, 0.8)), rot: 0.1 * s.wob(3) });
      s.group('hand2', { y: 40 * (1 - ease(s, 1.2, 0.8)), rot: 0.1 * s.wob(3, 1) });
      s.group('lin.head', { at: s.at('lin', 0.5, 1), sy: 1 + 0.02 * s.talk('lin') + 0.006 * s.wob(2.2) });
      s.clip('hand1 hand2');
    },
    sounds: [[0.2, 'deep', { long: 5.6 }], [1.1, 'pluck', { note: 38, level: 0.5 }], [1.5, 'pluck', { note: 39, level: 0.5 }]],
  },

  // 6. You're right, I do
  {
    say: [says('flint', "You're|right,|I do", { at: 1.8, rate: 0.7 })],
    hold: 2,
    camera: (said) => [{ t: said[0].end + 0.1, d: 0.9, on: 'jim', pad: 0.02 }],
    play(s) {
      s.group('jim.mouth', { at: s.at('jim.mouth', 0.5, 1), sy: 1 + 0.05 * s.wob(13), sx: 1 + 0.03 * s.wob(15) });
      s.group('flint.head', { at: s.at('flint.head', 0.4, 1), rot: 0.05 * Math.sin(s.k(3, 0.9) * TAU * 1.5) });
    },
    sounds: (said) => [[said[0].end + 0.2, 'gasp'], [said[0].end + 0.5, 'pluck', { note: 43, level: 0.5 }]],
  },

  // 7. Hey its potator land
  {
    say: [says('jim', 'Hey|its|potator|land', { at: 1.9, high: 1.25, loud: 1.2 })],
    camera: [{ t: 2.4, d: 1, on: 'jim t3 t4', pad: 0.05 }],
    play(s) {
      walk(s, 'jim horse', { x: -120, over: 1, hop: 10 });
      const joy = s.k(s.said[0].parts[2].from, 0.2);
      s.group('jim horse', { at: s.at('horse', 0.5, 1), y: -8 * joy * Math.abs(s.wob(8)), rot: 0.04 * joy * s.wob(8) });
    },
    sounds: (said) => [[0.95, 'gallop', { long: 1, every: 0.32 }], [said[0].parts[2].from, 'neigh', { level: 0.35 }], [said[0].parts[2].from, 'carnival', { bars: 3, level: 0.05 }]],
  },

  // 8. Partator farris wheel
  {
    say: [says('narrator', 'Partator|farris|wheel', { at: 1.6, rate: 0.85 })],
    dur: 5, hold: 2.2,
    play(s) {
      // Half the wheel is drawn; the other half is the same half, turned around
      const at = [494, 568];
      const other = s.copy('wheel', 'other');
      const turn = 0.55 * (s.t - 0.4);
      Object.assign(s.p('wheel'), { at, rot: turn, clip: true, under: true });
      Object.assign(other, { at, rot: turn + Math.PI, clip: true, under: true, alpha: ease(s, 1.1, 0.5) });
      s.group('jim horse car', { at: s.at('car', 0.5, 1), rot: 0.03 * s.wob(2.6) });
      s.group('jim.head', { at: s.at('jim.head', 0.5, 1), rot: 0.1 * s.wob(3.1) });
    },
    sounds: [[0.6, 'carnival', { bars: 6, level: 0.07 }]],
  },

  // 9. It dead
  {
    say: [says('lin', 'It|dead', { at: 2, rate: 0.6 })],
    hold: 1.9,
    camera: (said) => [{ t: said[0].end + 0.1, d: 1, on: 'fire sign', pad: 0.03 }],
    play(s) {
      flicker(s, 'fire', 0.16);
      s.group('word', { at: s.at('word'), rot: 0.05 * s.wob(9), sx: 1 + 0.05 * s.wob(13), sy: 1 + 0.05 * s.wob(11) });
      s.group('sign', { at: s.at('sign', 0.5, 1), rot: 0.03 * s.wob(3) + 0.1 * ease(s, 3.6, 0.2) });
      smoke(s, 830, 530, { dx: 24, dy: -46, many: 7, size: 8 });
    },
    sounds: (said) => [[0.5, 'crackle', { long: said[0].end + 1.2 }], [said[0].end + 0.3, 'wah']],
  },

  // 10. Don't worry guys I brought a spare Grandma
  {
    say: [says('flint', "Don't|worry guys|I brought|a spare|Grandma", { rate: 0.95 })],
    hold: 1.7,
    camera: (said) => [{ t: said[0].end + 0.1, d: 0.7, on: 'grandma flint.head', pad: 0.04 }],
    play(s) {
      const from = s.said[0].parts[4].from - 0.25;
      const up = pop(s.k(from, 0.45));
      s.group('grandma arm', { at: [220, 832], rot: 1.5 * (1 - up) + 0.05 * s.wob(5) * up });
      s.group('grandma', { at: s.at('grandma', 0.5, 1), rot: 0.06 * s.wob(7), sy: 1 + 0.02 * s.wob(9) });
      s.fade('grandma', s.t > from ? 1 : 0);
      s.clip('grandma arm');
      if (up > 0.8) shine(s, 283, 745, 58, { rays: 10 });
    },
    sounds: (said) => { const at = said[0].parts[4].from; return [[at - 0.25, 'whoosh', { long: 0.3, level: 0.25 }], [at, 'sparkle'], [said[0].end + 0.2, 'ting', {}]]; },
  },

  // 11. Take that
  {
    say: [says('grandma', 'Take|that', { at: 1.7, rate: 0.7, loud: 1.4 })],
    hold: 2.1,
    play(s) {
      const { end } = s.said[0];
      const into = s.k(end + 0.35, 0.55);
      const fly = pop(s.k(1.05, 0.5));
      s.group('grandma', { at: s.at('grandma'), x: -190 * (1 - fly) + 122 * into, y: 3 * s.wob(9) + 20 * into + 105 * into * into, rot: 0.04 * s.wob(6) + 0.75 * into });
      s.p('dash').alpha = fly * (1 - into);
      s.clip('grandma dash');
      const out = s.k(end + 0.9, 0.5);
      flicker(s, 'flames', 0.12 * (1 - out));
      s.group('flames', { at: [600, 884], sy: 1 - 0.75 * out });
      s.fade('grandma', 1 - s.k(end + 0.86, 0.06));
      hit(s, 676, 800, end + 0.88, { size: 60, shake: 16 });
      if (out > 0) smoke(s, 640, 840, { many: 8, dy: -110, dx: 30, size: 10, a: out });
    },
    sounds: (said) => [[0.5, 'crackle', { long: said[0].end + 0.5 }], [1.05, 'whoosh', {}], [said[0].end + 0.35, 'fall', { long: 0.5 }], [said[0].end + 0.88, 'splash', { level: 0.6 }], [said[0].end + 0.88, 'thud']],
  },

  // 12. Anybody wanta hear a song by me
  {
    say: [says('jim', 'Anybody|wanta|hear a song|by me', { rate: 0.95 })],
    hold: 1.3,
    camera: [{ t: 1.4, d: 1, on: 'jim b1', pad: 0.06 }],
    play(s) {
      const hits = [1.05, s.said[0].end + 0.2, s.said[0].end + 0.5].map((at) => (s.t > at ? Math.exp(-(s.t - at) * 5) : 0));
      s.group('guitar', { at: s.at('guitar', 0.3, 0.7), rot: 0.2 * Math.max(...hits) * s.wob(34) });
      s.group('jim guitar', { at: s.at('jim', 0.5, 1), y: -3 * Math.abs(s.wob(4.6)) });
    },
    sounds: (said) => [[1.05, 'strum', { chord: 'C' }], [said[0].end + 0.2, 'strum', { chord: 'D' }], [said[0].end + 0.5, 'strum', { chord: 'G', level: 0.34 }]],
  },

  // 13. Just a warmup
  {
    say: [says('lin', 'Just|a|warmup', { at: 2.5, rate: 0.75 })],
    hold: 1.5,
    play(s) { // the whole world, up and down
      const rep = Math.max(0, Math.sin((s.t - 1) * 3.4)) * (s.t > 1 ? 1 : 0);
      s.group('ball', { at: s.at('ball'), y: 16 - 22 * rep, rot: 0.05 * s.wob(2.3) });
      s.group('lin.body', { at: s.at('lin', 0.5, 1), sy: 0.94 + 0.08 * rep });
      s.group('lin.head', { y: 4 - 6 * rep });
      s.clip('ball');
      if (rep < 0.1 && s.t > 1.8) s.rattle(2.5);
    },
    sounds: [[1.05, 'boing'], [1.95, 'thud', { level: 0.6 }], [3.8, 'thud', { level: 0.6 }], [5.6, 'thud', { level: 0.6 }]].filter(([t]) => t < 5),
  },

  // 14. We need to build a wall. Corn hair!
  {
    say: [
      says('corn', 'We need|to build|a wall', { rate: 0.8, loud: 1.15 }),
      says('flint', 'corn hair!', { after: 0.5, rate: 0.75, high: 1.4, loud: 1.3 }),
    ],
    hold: 1.5,
    camera: (said) => [{ t: 1.2, d: 0.7, on: 'corn t1 t3', pad: 0.05 }, { t: said[0].end + 0.05, d: 0.5, on: 'flint b1 corn', pad: 0.02 }],
    play(s) {
      const from = s.said[0].end + 0.1;
      walk(s, 'flint', { from, over: 0.6, x: 110, steps: 3 });
      s.group('flint.eyes', { at: s.at('flint.eyes'), sx: 1 + 0.16 * s.wob(8), sy: 1 + 0.16 * s.wob(8) });
      s.group('flint', { rot: 0.05 * s.wob(7), y: -5 * Math.abs(s.wob(7)) });
      hearts(s, 838, 985, s.said[1].start, { up: 70 });
      hearts(s, 800, 1000, s.said[1].start + 0.6, { many: 3, up: 80 });
      const look = ease(s, s.said[1].start + 0.1, 0.2);
      s.group('corn.eyes', { x: 3 * look });
    },
    sounds: (said) => [[said[0].end + 0.1, 'boing'], [said[1].start, 'sparkle'], [said[1].end + 0.1, 'strum', { chord: 'Em', level: 0.18 }]],
  },

  // 15. In jail: I shouldnt have said that
  {
    say: [says('flint', 'I|shouldnt|have|said|that', { at: 2.1, rate: 0.75, high: 0.85 })],
    hold: 1.7,
    camera: [{ t: 1.7, d: 1.6, on: 'flint t2 t5', pad: 0.08 }],
    play(s) {
      if (s.t > 1.1 && s.t < 1.5) s.rattle(16);
      s.group('flint.head', { at: s.at('flint.head', 0.5, 1), rot: 0.09 * ease(s, 1.7, 0.6), y: 2 * ease(s, s.said[0].end, 0.5) });
    },
    sounds: (said) => [[1.1, 'clang', { level: 0.16 }], [1.1, 'thud'], [said[0].end + 0.2, 'wah']],
  },

  // 16. Come on we've got to bust him out
  {
    say: [says('jim', "Come on|we've got to|bust|him|out", { rate: 1.15, loud: 1.2 })],
    hold: 1.2,
    play(s) {
      s.group('jim horse', { at: s.at('horse', 0.5, 1), y: -4 * Math.abs(s.wob(9)), rot: 0.03 * s.wob(9) });
      s.group('horse.head', { at: s.at('horse.head', 0.2, 1), rot: 0.08 * s.wob(5) });
      const nod = s.k(s.said[0].end + 0.1, 0.7);
      s.group('lin.head', { at: s.at('lin.head', 0.5, 1), rot: 0.1 * Math.sin(nod * TAU * 2), y: 2.5 * Math.abs(Math.sin(nod * TAU)) });
    },
    sounds: (said) => [[0.95, 'gallop', { long: 0.7, every: 0.32 }], [said[0].end + 0.2, 'strum', { chord: 'D', level: 0.24 }]],
  },

  // 17. Punch
  {
    say: [says('lin', 'Punch', { at: 2, rate: 0.6, loud: 1.7, high: 0.85 })],
    hold: 2,
    camera: [{ t: 1.5, d: 0.5, on: 'lin bar1 t1', pad: 0.06 }, { t: 2.5, d: 0.5, on: 'panel', pad: 0 }],
    play(s) {
      const back = ease(s, 1.35, 0.5) * (1 - s.k(1.9, 0.09));
      s.group('lin', { x: 26 * back - 5 * s.k(1.9, 0.09) * (1 - s.k(2.2, 0.4)), rot: 0.12 * back });
      s.p('t1').show = s.t > 1.98 ? 1 : 0;
      ['bar2', 'bar1', 'bar3', 'bar4'].forEach((bar, i) => {
        const k = clamp((s.t - 1.98 - i * 0.07) / 0.9);
        s.group(bar, { at: s.at(bar), x: -(150 + 40 * i) * k, y: -70 * Math.sin(Math.PI * k) + 120 * k * k, rot: -(5 + i) * k });
        s.clip(bar);
        if (k >= 1) s.hide(bar);
      });
      hit(s, 794, 1204, 1.98, { size: 46, shake: 20 });
      s.group('flint.head', { at: s.at('flint.head', 0.5, 1), sy: 1 + 0.1 * Math.sin(Math.PI * s.k(2, 0.3)) });
    },
    sounds: [[1.4, 'whoosh', { long: 0.55, level: 0.25 }], [1.98, 'thud', {}], [2, 'clang', { level: 0.16 }], [2.75, 'clang', { level: 0.05 }], [2.95, 'clang', { level: 0.04 }]],
  },

  // 18. Poof
  {
    say: [says('narrator', 'Poof', { at: 1.25, rate: 0.5, high: 1.2 })],
    hold: 0.9,
    play(s) { poof(s, 'cloud t1', 1.1); },
    sounds: [[1.1, 'boom', { level: 0.35 }], [1.15, 'whoosh', { long: 0.7, level: 0.4 }]],
  },

  // 19. U out m8
  {
    say: [says('lin', 'U|out|m 8', { at: 1.8, rate: 0.7, caption: 'U out m8' })],
    hold: 1.2,
    play(s) {
      ['jim', 'lin', 'flint'].forEach((who, i) => drop(s, who, 0.95 + i * 0.16, { high: 170, over: 0.5 }));
    },
    sounds: (said) => [[1.2, 'bonk', { note: 52 }], [1.36, 'bonk', { note: 55 }], [1.52, 'bonk', { note: 59 }], [said[0].end + 0.15, 'pluck', { note: 55 }]],
  },

  // 20. I wanna stay here!
  {
    say: [
      says('flint', 'I wanna|stay here!', { loud: 1.35, high: 1.3 }),
      says('flint', "I haven't|ate or drank|anything for|2 weeks!", { after: 0.35, rate: 1.1, caption: "I haven't ate or drank anything for 2 weeks!" }),
      says('flint', "It's awesome", { after: 0.45, rate: 0.75, high: 0.9 }),
    ],
    hold: 1.4,
    camera: [{ t: 1.2, d: 0.7, on: 'flint', pad: 0.12 }, { t: 2.9, d: 0.8, on: 'panel', pad: 0 }],
    play(s) {
      const mad = s.t < s.said[1].end ? 1 : 0;
      s.group('flint.head', { at: s.at('flint.head', 0.5, 1), rot: 0.045 * mad * s.wob(9), y: -4 * mad * Math.abs(s.wob(9)) });
      const wild = s.k(s.said[1].start, 0.3);
      s.group('flint.eyes', { at: s.at('flint.eyes'), sx: 1 + 0.2 * wild * Math.abs(s.wob(12)), sy: 1 + 0.2 * wild * Math.abs(s.wob(10)) });
      if (s.t > 1.2 && s.t < 1.6) s.rattle(5);
    },
    sounds: (said) => [[said[1].end + 0.1, 'crickets', { long: 0.4 }], [said[2].end + 0.15, 'strum', { chord: 'G', level: 0.24 }]],
  },

  // 21. Too late now, we're FBI's most wanted
  {
    say: [
      says('jim', 'Too late|now', { rate: 0.85 }),
      says('jim', "We're|FBI's|most|wanted", { after: 0.35, loud: 1.2, caption: "We're FBI's most wanted" }),
    ],
    hold: 1.2,
    play(s) {
      s.group('jim', { x: 2 * s.wob(23) * s.k(s.said[1].start, 0.3) });
      hop(s, 'jim', s.said[1].start, { high: 10 });
    },
    sounds: (said) => [[0.7, 'siren', { long: said[1].end }]],
  },

  // 22. The poster
  {
    say: [says('narrator', 'F B I|most wanted|1. Lin Hoogan|2. Jim Smith|3. Flint No good', { at: 1.7, rate: 1.05, caption: 'FBI most wanted: 1. Lin Hoogan, 2. Jim Smith, 3. Flint No good' })],
    hold: 1.4,
    camera: [{ t: 1.3, d: 0.9, on: 'poster', pad: 0.05 }],
    play(s) {
      slam(s, 'poster t1 t2 t3 t4 t5', 1, { shake: 10 });
      s.group('poster t1 t2 t3 t4 t5', { at: s.at('poster', 0.5, 0), rot: 0.012 * s.wob(2) });
    },
    sounds: (said) => [[1.22, 'thud'], [0.3, 'siren', { long: 2, level: 0.025 }], [said[0].end + 0.1, 'sting']],
  },

  // 23. Punch: the US army's sign
  {
    say: [says('lin', 'Punch', { at: 1.9, rate: 0.6, loud: 1.7, high: 0.85 })],
    hold: 1.7,
    play(s) {
      const back = ease(s, 1.2, 0.5) * (1 - s.k(1.82, 0.08));
      s.group('lin', { x: -14 * back, rot: -0.12 * back });
      s.clip('lin');
      s.p('t1').show = s.t > 1.88 ? 1 : 0;
      const off = s.k(1.96, 0.75);
      s.group('sign', { at: s.at('sign'), x: 250 * off, y: -190 * off + 120 * off * off, rot: 5 * off });
      s.clip('sign');
      hit(s, 527, 462, 1.88, { size: 34, shake: 18 });
    },
    sounds: [[1.3, 'whoosh', { long: 0.5, level: 0.25 }], [1.88, 'thud', {}], [1.96, 'fall', { long: 0.7, level: 0.12 }], [2.75, 'clang', { level: 0.06 }]],
  },

  // 24. Poof
  {
    say: [says('narrator', 'Poof', { at: 1.25, rate: 0.5, high: 1.2 })],
    hold: 0.9,
    play(s) { poof(s, 'cloud t1', 1.1); },
    sounds: [[1.1, 'boom', { level: 0.35 }], [1.15, 'whoosh', { long: 0.7, level: 0.4 }]],
  },

  // 25. We are now the army
  {
    say: [says('lin', 'We are|now the|army', { at: 1.9, rate: 0.75, loud: 1.2 })],
    hold: 1.3,
    play(s) {
      const step = s.t * 4.76;
      s.group('lin', { y: -5 * Math.abs(Math.sin(step)), rot: 0.05 * Math.sin(step) });
    },
    sounds: [[0.6, 'march', { bars: 3 }]],
  },

  // 26. Who wants a snickerdoodle
  {
    say: [says('flint', 'Who wants|a|snickerdoodle', { at: 1.9, rate: 0.85, loud: 1.2, high: 1.15 })],
    hold: 1.6,
    play(s) {
      const from = s.said[0].parts[2].from;
      s.group('snack1', { at: s.at('snack1', 0.8, 1), y: 150 * (1 - pop(s.k(from - 0.3, 0.4))), rot: 0.09 * s.wob(5) });
      s.group('snack2', { at: s.at('snack2', 0.2, 1), y: 130 * (1 - pop(s.k(from - 0.1, 0.4))), rot: 0.09 * s.wob(5, 1) });
      s.clip('snack1 snack2');
      if (s.t > from + 0.2) { shine(s, 210, 600, 38); shine(s, 432, 622, 38); }
    },
    sounds: (said) => { const at = said[0].parts[2].from; return [[1, 'march', { bars: 1, level: 0.08 }], [at - 0.3, 'whoosh', { long: 0.3, level: 0.2 }], [at, 'sparkle'], [said[0].end + 0.2, 'strum', { chord: 'G', level: 0.28 }]]; },
  },

  // 27. The crowd: Stupid! Booo! Get off the stage! Ugly!
  {
    say: [
      says('fan1', 'Stupid', { at: 1.4, rate: 0.8, tail: [505, 512] }),
      says('crowd', 'Booo! oooo!', { after: 0.15, rate: 0.55, loud: 1.4, tail: [600, 590] }),
      says('fan2', 'Get off the stage!', { after: 0.15, loud: 1.2, tail: [718, 480] }),
      says('fan3', 'Ugly!', { after: 0.2, rate: 0.7, loud: 1.2, tail: [700, 650] }),
    ],
    hold: 1.3,
    play(s) {
      jump(s, 'c1 c2 c3 c4 c5 c6 c7 c8 c9', 8, 8);
      jump(s, 'jim horse', 9, 6);
    },
    sounds: (said) => [[0.8, 'boo', { long: 1.4, level: 0.08 }], [said[1].start, 'boo', { long: 1.8 }], [said[3].start, 'boo', { long: 1.6, level: 0.1 }]],
  },

  // 28. Geez this guy is terrible
  {
    say: [says('lin', 'geez|this guy|is terrible', { at: 3, rate: 0.85 })],
    hold: 1.3,
    camera: [{ t: 0.6, d: 0.5, r: [752, 462, 920, 562] }, { t: 2.5, d: 0.9, on: 'lin t1 t3', pad: 0.06 }],
    play(s) {
      s.group('flint', { at: s.at('flint', 0.5, 1), rot: 0.14 * s.wob(6), sy: 1 + 0.06 * s.wob(11) });
      s.group('lin.head', { at: s.at('lin.head', 0.5, 1), rot: -0.07 * ease(s, 2.6, 0.4) });
      s.draw((c) => { // sour notes
        for (let i = 0; i < 4; i += 1) {
          const k = (s.t / 2 + i / 4) % 1;
          const x = 842 + 44 * k + 5 * Math.sin(k * 9 + i);
          const y = 498 - 20 * k;
          c.globalAlpha = clamp(k * 6) * (1 - k);
          c.beginPath();
          c.ellipse(x, y, 3, 2.2, -0.4, 0, TAU);
          c.fill();
          c.beginPath();
          c.moveTo(x + 2.7, y);
          c.lineTo(x + 2.7 + 2 * Math.sin(s.t * 14 + i), y - 11);
          c.stroke();
        }
      });
    },
    sounds: [[0.8, 'pluck', { note: 55 }], [1.05, 'pluck', { note: 56 }], [1.3, 'pluck', { note: 61 }], [1.55, 'pluck', { note: 54 }], [1.8, 'strum', { chord: 'C', level: 0.16 }], [1.86, 'strum', { chord: 'Em', level: 0.2 }], [2.3, 'pluck', { note: 63 }]],
  },

  // 29. My mommy told me I was special!
  {
    say: [says('flint', 'My|mommy|told me I|was special!', { rate: 0.85, high: 1.45, loud: 1.2 })],
    hold: 1.7,
    camera: (said) => [{ t: said[0].end + 0.15, d: 0.8, on: 'flint.head', pad: 0.12 }],
    play(s) {
      const sob = Math.abs(s.wob(8.5));
      s.group('flint', { y: -3 * sob, rot: 0.02 * s.wob(4.2) });
      const [x, y] = s.at('flint.eyes');
      tears(s, x - 17, y + 6, { from: 1.2, down: 48 });
      tears(s, x + 20, y + 12, { from: 1.4, down: 42 });
    },
    sounds: (said) => [[said[0].end + 0.05, 'sob', { who: 'flint', many: 5, every: 0.3 }], [2.2, 'drip'], [3.1, 'drip'], [3.9, 'drip']],
  },

  // 30. Aw shut up! You a cowboy or what!
  {
    say: [says('fan2', 'Aw shut up!|You a cowboy or what!', { rate: 1.05, loud: 1.4 })],
    hold: 1.2,
    play(s) {
      const cross = s.k(1.2, 0.1) * (1 - s.k(s.said[0].end, 0.3));
      s.group('cane', { at: s.at('cane', 0, 0), rot: 0.6 * cross * (0.6 + 0.4 * s.wob(11)) });
      s.group('fan2 cane', { at: s.at('fan2', 0.5, 1), y: -3 * cross * Math.abs(s.wob(11)), rot: -0.05 * cross });
      const [x, y] = s.at('flint.head');
      tears(s, x - 6, y + 4, { down: 26 });
      tears(s, x + 9, y + 4, { down: 26, every: 0.7 });
      s.group('flint.head', { at: s.at('flint.head', 0.5, 1), rot: -0.12 * ease(s, s.said[0].end, 0.4) });
    },
    sounds: (said) => [[1.15, 'bonk', { note: 48 }], [1.9, 'bonk', { note: 48 }], [2.7, 'bonk', { note: 48 }], [said[0].end + 0.1, 'sob', { who: 'flint', many: 3, every: 0.3 }]],
  },

  // 31. *Punch*
  {
    say: [says('lin', 'Punch', { at: 2, rate: 0.6, loud: 1.7, high: 0.85, caption: '*Punch*' })],
    hold: 1.6,
    camera: [{ t: 1.3, d: 0.6, on: 'lin flint fist t1', pad: 0.05 }],
    play(s) {
      const land = s.k(1.8, 0.15); // Lin comes flying in from off the page
      s.group('lin fist', { x: -120 * (1 - land), rot: 0.1 * (1 - s.k(1.95, 0.25)) });
      s.p('t1').show = s.t > 1.95 ? 1 : 0;
      const reel = s.t > 1.96 ? Math.exp(-(s.t - 1.96) * 2.2) : 0;
      s.group('flint', { rot: 0.28 * reel * Math.abs(s.wob(14)) });
      s.clip('lin fist');
      hit(s, 846, 910, 1.94, { size: 44, shake: 20 });
      zoomLines(s, 846, 910, s.k(1.94, 0.02) * (1 - s.k(2.4, 0.5)), { near: 60 });
    },
    sounds: [[1.4, 'whoosh', { long: 0.5, level: 0.3 }], [1.94, 'thud', {}], [1.96, 'boom', { level: 0.4 }]],
  },

  // 32. Poof
  {
    say: [says('narrator', 'Poof', { at: 1.25, rate: 0.5, high: 1.2 })],
    hold: 0.9,
    play(s) { poof(s, 'cloud t1', 1.1); },
    sounds: [[1.1, 'boom', { level: 0.35 }], [1.15, 'whoosh', { long: 0.7, level: 0.4 }]],
  },

  // 33. He is gone
  {
    say: [says('lin', 'he|is|gone', { at: 1.9, rate: 0.5, high: 0.85 })],
    hold: 1.5,
    play(s) { s.group('lin.head', { at: s.at('lin.head', 0.5, 1), rot: 0.12 * ease(s, s.said[0].end + 0.1, 0.8) }); },
    sounds: (said) => [[0.8, 'whoosh', { long: 1.6, level: 0.12 }], [said[0].end + 0.2, 'pluck', { note: 43, level: 0.5 }], [said[0].end + 0.6, 'pluck', { note: 38, level: 0.5 }]],
  },

  // 34. Flint goes up
  {
    dur: 5.4, sign: 'Flint grows wings and floats up out of his own body',
    play(s) {
      const up = ease(s, 1.2, 1.9);
      const beat = s.wob(8);
      s.group('soul', { at: s.at('soul', 0.4, 0.5), y: 78 * (1 - up) + 4 * s.wob(2.4), x: 34 * (1 - up), rot: 0.5 * (1 - up) + 0.03 * beat, sy: lerp(0.5, 1, up) * (1 + 0.02 * beat), sx: lerp(0.5, 1, up) * (1 - 0.02 * beat) });
      s.p('soul').alpha = up > 0 ? clamp(up * 5) : 0;
      s.p('soul').clip = true;
      s.group('steam', { y: -5 * s.wob(1.6), x: 3 * s.wob(2.1) });
      smoke(s, 640, 1070, { dy: -60, dx: -16, many: 4 });
      s.group('soul', { y: -150 * s.k(4.5, 0.9) ** 2 });
    },
    sounds: [[1.1, 'ahh', { long: 3.6 }], [1.5, 'flap', { many: 8, every: 0.4 }], [1.2, 'sparkle'], [4.5, 'whoosh', { long: 0.7, level: 0.25 }]],
  },

  // 35. Jesus?!
  {
    say: [says('flint', 'Jesus?!', { at: 2.3, rate: 0.6, high: 1.35, loud: 1.2 })],
    hold: 1.5,
    camera: [{ t: 2, d: 0.7, on: 'flint b1 jesus.head', pad: 0.02 }],
    play(s) {
      const up = ease(s, 0.95, 1);
      s.group('flint halo', { y: 150 * (1 - up) + 3 * s.wob(2.6), rot: 0 });
      s.group('halo', { at: s.at('halo'), y: 2 * s.wob(4), sx: 1 + 0.03 * s.wob(5) });
      s.group('flint.body', { at: s.at('flint.body', 0.4, 0), rot: 0.05 * s.wob(9) });
      s.clip('flint halo');
      const [x, y] = s.at('jesus.head');
      shine(s, x, y, 38, { rays: 14, turn: 0.3 });
    },
    sounds: [[0.6, 'ahh', { long: 3.6 }], [1, 'flap', { many: 3 }], [2.1, 'gasp']],
  },

  // 36. I heard that when you were 8...
  {
    say: [says('jesus', "I heard|that when|you were|8, you stuck|a meatball up|your sister's eye", { at: 1.7, rate: 0.82, caption: "I heard that when you were 8, you stuck a meatball up your sister's eye" })],
    hold: 2.1,
    camera: (said) => [{ t: said[0].end + 0.1, d: 0.9, on: 'jesus.head', pad: 0.12 }],
    play(s) {
      s.group('jesus', { rot: 0.015 * s.wob(1.7) });
    },
    sounds: (said) => [[0.4, 'ahh', { long: 1.6 }], [said[0].end + 0.5, 'crickets', { long: 1 }]],
  },

  // 37. Oh
  {
    say: [says('flint', 'Oh', { at: 2.6, rate: 0.4, high: 0.8 })],
    hold: 1.8,
    camera: [{ t: 1.4, d: 1.8, on: 'flint.head b1', pad: 0.08 }],
    play(s) {
      const life = 1 - s.k(2.3, 0.35);
      const flap = 0.13 * s.wob(8) * life - 0.32 * (1 - life);
      s.group('wing1', { at: [508, 1258], rot: flap });
      s.group('wing2', { at: [540, 1258], rot: -flap });
      s.group('flint', { y: -3 * s.wob(8, 1) * life });
      s.group('flint.eyes', { x: 3 * ease(s, 3.5, 0.2) - 6 * ease(s, 4.1, 0.2) });
    },
    sounds: (said) => [[0.95, 'flap', { many: 3 }], [2.3, 'scratch'], [said[0].end + 0.5, 'pluck', { note: 40, level: 0.5 }]],
  },

  // 38. Ahhhhhhh. To be continued
  {
    say: [
      says('flint', 'Ahhhhhhh', { at: 1.35, rate: 0.24, loud: 1.5, high: 1.7 }),
      { who: 'narrator', after: 0.9, rate: 0.72, lines: { end: 'To be continued...' } },
    ],
    hold: 1.7,
    play(s) {
      const over = s.said[1].start - 0.6;
      const falling = s.t < over ? 1 : 0;
      const k = s.k(over - 0.25, 0.4);
      const mid = s.at('flint');
      s.group('flint', { at: mid, x: 5 * s.wob(7), y: -170 * (1 - ease(s, 0.95, 0.6)) + 6 * s.wob(5) + 210 * k * k, rot: 0.22 * s.wob(6) + 1.5 * k });
      s.p('flint').clip = true;
      rush(s, falling * s.k(1, 0.3), { speed: 2.4, long: 24 });
      if (s.t > 1.3 && falling) s.rattle(3);
      s.group('sky t1', { y: -230 * k * k }); // and everything else is left behind up there
      s.clip('sky t1');
      // It's written up the side of the page: turned the right way and brought to the middle
      const [x, y] = s.at('end');
      const big = pop(s.k(s.said[1].start - 0.15, 0.4));
      Object.assign(s.p('end'), { show: 1, alpha: big > 0 ? 1 : 0 });
      s.group('end', { at: [x, y], x: 788 - x, y: 1243 - y, rot: Math.PI / 2, sx: 1.35 * Math.max(0.01, big), sy: 1.35 * Math.max(0.01, big) });
    },
    sounds: (said) => [[1, 'fall', { long: said[0].end - 1.1 }], [said[1].start - 0.35, 'thud'], [said[1].start - 0.2, 'theme', { beat: 0.12, notes: 25, level: 0.26 }], [said[1].end + 0.8, 'sting']],
  },
];

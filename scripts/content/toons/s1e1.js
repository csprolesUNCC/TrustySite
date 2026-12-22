// Da Tractor Crew, Season 1, Episode 1, animated. Written and drawn by Will Ferguson, Matthew Jewell and Luke Horne.
//
// One scene per panel (the first is the cover), in the order of SCENES in tools/comics/s1e1.py, which cuts out the
// pieces named here. Everything is in the scans' own pixels and in seconds from the start of the scene.
//   say     who says what, a piece of handwriting at a time, as they wrote it (mouths, captions and voices follow it)
//   cast    who's in the panel: their head, mouth and eyes, and where the neck is; they breathe, blink and talk
//   camera  where it goes after it has flown in
//   play(s) whatever else moves: s.p(piece) is where a piece is, s.group(pieces, ...) moves several as one
//   sounds  [when, which, options], from comic-sound.js
import { bounce, chance, clamp, lerp, pop, smooth } from '../comic-timing.js';

export const base = '/images/comics/datractorcrew/s1/e1/motion';
export const names = {
  jim: 'Jim', flint: 'Flint', lady: 'Lady', crowd: 'Crowd', narrator: 'Narrator',
  fan1: 'Someone in the crowd', fan2: 'Someone in the crowd', fan3: 'Someone in the crowd',
};

// ---- Moves more than one scene uses ----
const TAU = Math.PI * 2;
/** Something that keeps falling out of the top of the panel and in again. */
const rain = (s, name, id, { x = 0, speed, start, spin = 0 }) => {
  const [, y0, , y1] = s.box;
  const deep = y1 - y0 + 90;
  const it = s.copy(name, id);
  const y = ((s.t * speed + start * deep) % deep) - 45;
  return { it, y, deep, x, spin };
};
/** A tear running from where it starts, over and over. */
const drip = (s, name, n, { x = 0, y = 26, every = 0.9 } = {}) => {
  const k = ((s.t / every + chance(n)) % 1);
  Object.assign(s.p(name), { x: x * (k - 0.5), y: y * (k - 0.5), alpha: clamp(Math.min(k * 6, (1 - k) * 4)) });
};
/** Air going up from someone's mouth. */
const air = (s, x, y, { many = 6, up = 110, every = 2.4, size = 4 } = {}) => s.draw((c) => {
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
const splash = (s, x, y, k, size = 1) => { if (k > 0 && k < 1) s.draw((c) => {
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
const shine = (s, x, y, r, { rays = 8, turn = 0.6 } = {}) => s.draw((c) => {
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
const jump = (s, names, high, speed, { still = false } = {}) => names.split(' ').forEach((name, i) => {
  const beat = Math.abs(Math.sin(s.t * speed + (still ? 0 : chance(i * 3) * 3)));
  s.group(name, { y: -high * beat * (0.7 + 0.6 * chance(i)), rot: 0.05 * Math.sin(s.t * speed + i) });
});
const LAND = 0.62;

export const scenes = [
  // The cover
  {
    dur: 9.4, sign: 'Da Tractor Crew. Season 1: Trusty Tales',
    cast: {
      flint: { head: 'flinteyes', eyes: 'flinteyes', neck: [240, 845] },
      jim: { head: 'jimeyes', eyes: 'jimeyes', neck: [573, 832] },
      lin: { head: 'lineyes', eyes: 'lineyes', neck: [812, 846] },
    },
    camera: [
      { t: 0, d: 0.01, r: [70, 0, 960, 620] },
      { t: 3, d: 1.1, r: [0, 600, 1022, 1172] },
      { t: 7, d: 0.9, r: [150, 1010, 730, 1330] },
    ],
    play(s) {
      const slam = (names, from) => {
        const k = s.k(from, 0.22);
        s.group(names, { at: [480, 330], sx: lerp(2.6, 1, k * k), sy: lerp(2.6, 1, k * k) });
        for (const n of names.split(' ')) s.p(n).alpha = clamp(k * 3);
        if (s.t > from + 0.22 && s.t < from + 0.5) s.rattle(14);
      };
      const drop = s.k(0.95, LAND);
      Object.assign(s.p('da'), { y: -330 * (1 - bounce(drop)), alpha: drop > 0 ? 1 : 0 });
      slam('tractor', 1.55);
      const w = s.k(1.95, 0.6);
      Object.assign(s.p('crew'), { show: w, alpha: w > 0 ? 1 : 0 });
      const ray = s.k(1.85, 0.25);
      Object.assign(s.p('rays'), { alpha: ray, sx: 1 + 0.03 * s.wob(9), sy: 1 + 0.03 * s.wob(9), at: [480, 330] });
      s.group('tractor', { at: [480, 440], sy: 1 + 0.012 * s.wob(9.3), sx: 1 - 0.008 * s.wob(9.3) });
      // The crew, one at a time, each with their name
      const enter = (names, name, from, feet, bob) => {
        const k = s.k(from, LAND);
        const up = -Math.abs(Math.sin((s.t - from) * 4.65)) * 9 * clamp((s.t - from - LAND) * 2);
        s.group(names, { at: feet, y: -760 * (1 - bounce(k)) + up, rot: 0.03 * Math.sin((s.t - from) * 4.65 + bob) });
        for (const n of names.split(' ')) s.p(n).alpha = k > 0 ? 1 : 0;
        for (const n of name.split(' ')) Object.assign(s.p(n), { show: s.k(from + 0.45, 0.5), alpha: s.t > from + 0.45 ? 1 : 0 });
      };
      enter('flint flinteyes flintmouth', 'nflint', 3.3, [245, 1030], 0);
      enter('jim jimeyes jimmouth', 'njim', 3.95, [585, 1060], 1);
      enter('lin lineyes', 'nlin', 4.6, [840, 1080], 2);
      enter('bigboy', 'nboy', 5.15, [100, 1040], 3);
      enter('horse', 'nhorse', 5.5, [675, 1030], 4);
      enter('trusty', 'ntrusty', 5.85, [960, 1060], 5);
      s.p('jimmouth').sy = 0.8 + 0.3 * s.wob(9.3);
      s.p('season').show = s.k(7.35, 0.5);
      const tales = s.k(7.9, 0.35);
      Object.assign(s.p('tales'), { alpha: tales > 0 ? 1 : 0, at: [430, 1330], sx: Math.max(0.01, pop(tales)), sy: Math.max(0.01, pop(tales)) });
      Object.assign(s.p('by'), { show: s.k(0.5, 0.7) });
    },
    sounds: [
      [0.75, 'theme', {}], [1.32, 'thud', { level: 0.4 }], [1.75, 'thud', {}],
      ...[3.6, 4.25, 4.9, 5.45, 5.8, 6.15].map((t, i) => [t, 'bonk', { note: 55 + i * 3 }]),
      [5.6, 'neigh', { level: 0.3 }], [5, 'theme', { notes: 24 }], [7.9, 'pop'], [8.25, 'strum', { chord: 'G', level: 0.3 }],
    ],
  },

  // 1. I love dem partators
  {
    say: [{ who: 'jim', lines: { t1: 'I love dem', t2: 'partators' } }],
    cast: { jim: { head: 'head', neck: [249, 246], all: 'head body', feet: [250, 304] } },
    camera: [{ t: 2.1, d: 1.1, r: [200, 178, 392, 316] }],
    play(s) { const k = s.k(s.said[0].parts[1].from, 0.4); s.group('head body', { y: -16 * Math.sin(Math.PI * k) }); },
    sounds: (said) => [[said[0].parts[1].from, 'boing'], [said[0].end + 0.15, 'strum', { chord: 'G', level: 0.18 }]],
  },

  // 2. Make it rain
  {
    say: [{ who: 'flint', at: 1.5, rate: 0.8, loud: 1.2, bubble: 'bubble', tail: [494, 257], lines: { t1: 'Make', t2: 'it', t3: 'rain' } }],
    hold: 1.9,
    cast: { flint: { head: 'head eyes', mouth: 'mouth', neck: [470, 292] } },
    play(s) {
      s.group('head eyes mouth body', { at: [492, 338], rot: 0.055 * s.wob(7.4), y: -5 * Math.abs(s.wob(7.4)) });
      s.p('eyes').sx = 1 + 0.14 * s.wob(11);
      s.p('eyes').sy = 1 + 0.14 * s.wob(11);
      const raining = smooth(s.k(1.3, 0.5));
      s.hide('p1 p2 p3 p4 p5 p6 p7 p8');
      ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p2', 'p6', 'p1', 'p4', 'p7', 'p3'].forEach((name, i) => {
        const [x0, y0, x1] = s.box;
        const { it, y } = rain(s, name, `r${i}`, { speed: 118 + 70 * chance(i * 5), start: chance(i * 3) });
        // Every one has its own column, wherever it was drawn
        const home = { p1: [413, 187], p2: [610, 191], p3: [568, 226], p4: [533, 277], p5: [531, 316], p6: [567, 311], p7: [601, 276], p8: [407, 302] }[name];
        it.x = x0 + 14 + ((i * 0.618) % 1) * (x1 - x0 - 28) - home[0];
        it.y = y0 + y - home[1];
        it.rot = s.t * (chance(i * 9) - 0.5) * 5 + i;
        it.alpha = raining;
        it.clip = true;
        it.under = true;
      });
    },
    sounds: (said) => [[1.2, 'coins', { many: 9 }], [2.2, 'coins', { many: 10 }], [said[0].end, 'cheer', { long: 1, level: 0.12 }], ...[1.8, 2.3, 2.9, 3.4, 4].map((t, i) => [t, 'bonk', { note: 48 + i * 2 }])],
  },

  // 3. I got my guitar ready for some music man
  {
    say: [{ who: 'jim', lines: { t1: 'I got', t2: 'my', t3: 'guitar', t4: 'ready', t5: 'for some', t6: 'music man' } }],
    hold: 1.4,
    cast: { jim: { head: 'head', neck: [685, 251], all: 'head body guitar', feet: [690, 314] } },
    play(s) {
      const hit = Math.max(...[s.said[0].parts[2].from, s.said[0].end + 0.15, s.said[0].end + 0.5].map((at) => (s.t > at ? Math.exp(-(s.t - at) * 5) : 0)));
      s.group('guitar', { at: [712, 278], rot: 0.16 * hit * s.wob(34) });
      s.group('head body guitar', { y: -5 * Math.abs(s.wob(4.6)) * s.k(s.said[0].end, 0.2) });
    },
    sounds: (said) => [[said[0].parts[2].from, 'strum', { chord: 'C' }], [said[0].end + 0.15, 'strum', { chord: 'D' }], [said[0].end + 0.5, 'strum', { chord: 'G', level: 0.34 }]],
  },

  // 4. Wait! Pass me a snickerdoodle
  {
    say: [
      { who: 'flint', at: 1.2, loud: 1.4, high: 1.25, bubble: 'bubble', tail: [324, 455], lines: { t1: 'Wait!' } },
      { who: 'flint', after: 0.6, lines: { t2: 'pass me', t3: 'a', t4: 'snicker', t5: 'doodle' } },
    ],
    hold: 1.1,
    cast: { flint: { head: 'head', mouth: 'mouth', eyes: 'eyes', neck: [278, 498] } },
    camera: [{ t: 1.15, d: 0.16, r: [196, 335, 392, 520] }, { t: 2.2, d: 1.4, r: [162, 326, 392, 590] }],
    play(s) {
      if (s.t > 1.2 && s.t < 1.55) s.rattle(7);
      const up = smooth(s.k(0.95, 0.25));
      s.group('arm', { at: [285, 512], rot: lerp(0.75, 0, up) + 0.14 * s.wob(11) * s.k(1.2, 0.1) * (1 - s.k(3.2, 0.8)) });
    },
    sounds: [[1.05, 'scratch']],
  },

  // 5. Aw you silly boy
  {
    say: [{ who: 'jim', rate: 0.85, lines: { t1: 'aw you', t2: 'silly', t3: 'boy' } }],
    hold: 1.2,
    camera: [{ t: 1.6, d: 1.6, r: [394, 340, 604, 528] }],
    cast: { jim: { head: 'head', mouth: 'mouth', neck: [441, 420], all: 'head mouth body guitar', feet: [442, 514] } },
    play(s) {
      const laugh = s.k(s.said[0].end, 0.1) * (1 - s.k(s.said[0].end + 0.8, 0.3));
      s.group('mouth', { at: [440, 402], sy: 1 + 0.7 * laugh * Math.abs(s.wob(17)) });
      s.group('head mouth', { at: [441, 420], rot: 0.1 * smooth(s.k(1, 0.5)), y: -4 * laugh * Math.abs(s.wob(17)) });
    },
    sounds: (said) => [[said[0].end + 0.05, 'sob', { who: 'jim', many: 5, every: 0.16 }], [said[0].end + 0.3, 'pluck', { note: 62 }]],
  },

  // 6. Sing us a song
  {
    say: [{ who: 'crowd', at: 1.3, rate: 0.72, loud: 1.7, bubble: 'bubble', tail: [770, 424], lines: { t1: 'Sing us a', t2: 'song' } }],
    hold: 1.5,
    play(s) {
      jump(s, 'flint c1 c2 c3 c4 c5 c6 c7 c8 c9 c10 c11 c12 c13 c14 c15 c16', 13, 7.2);
      if (s.t > s.said[0].parts[1].from) s.rattle(3);
    },
    sounds: (said) => [[0.9, 'cheer', { long: 1.2, level: 0.14 }], [said[0].end, 'cheer', { long: 1.5 }]],
  },

  // 7. Welp
  {
    say: [{ who: 'jim', at: 1.9, rate: 0.6, lines: { t1: 'welp' } }],
    hold: 1.3,
    cast: { jim: { head: 'head', mouth: 'mouth', eyes: 'eyes', neck: [240, 648], all: 'head mouth eyes body guitar', feet: [248, 707] } },
    camera: [{ t: 1.2, d: 2.2, r: [186, 588, 344, 712] }],
    play(s) { s.group('eyes', { x: 2.5 * Math.sin(s.t * 3.4) * (1 - s.k(1.7, 0.2)) }); },
    sounds: (said) => [[1.15, 'cough'], [said[0].end + 0.2, 'pluck', { note: 43, level: 0.5 }]],
  },

  // 8. The song
  {
    say: [{
      who: 'jim', at: 1.75, rate: 0.66, loud: 1.15,
      lines: { t1: 'Well every', t2: 'since I was', t3: 'a little boy,', t4: 'I was playin', t5: 'with partators', t6: 'as a boy' },
      tune: [55, 55, 57, 59, 62, 59, 57, 55, 57, 59, 62, 62, 64, 62, 59, 57, 55, 57, 59, 57, 55],
    }],
    hold: 1.5,
    cast: { jim: { head: 'head', mouth: 'mouth', eyes: 'eyes', neck: [463, 696] } },
    play(s) {
      const beat = s.wob(4.62);
      s.group('body', { at: [470, 756], rot: 0.025 * beat });
      s.group('head mouth eyes', { at: [463, 720], rot: 0.07 * beat });
      s.draw((c) => { // notes floating up past him
        for (let i = 0; i < 5; i += 1) {
          const k = (s.t / 3.2 + i / 5) % 1;
          if (s.t < 1.75) continue;
          const x = 404 + 7 * Math.sin(k * 8 + i * 2) + 26 * (1 - k) ** 2;
          const y = 738 - 140 * k;
          c.globalAlpha = clamp(k * 6) * clamp((1 - k) * 3) * 0.9;
          c.beginPath();
          c.ellipse(x, y, 4.2, 3, -0.4, 0, TAU);
          c.fill();
          c.beginPath();
          c.moveTo(x + 3.7, y - 1);
          c.lineTo(x + 3.7, y - 15);
          c.lineTo(x + 9, y - 11);
          c.stroke();
        }
      });
    },
    sounds: (said) => [[said[0].start - 0.7, 'strum', { chord: 'G' }], [said[0].start, 'song', { chords: ['G', 'C', 'G', 'D', 'G', 'C', 'D', 'G'], every: (said[0].end - said[0].start) / 8 }], [said[0].end + 0.35, 'strum', { chord: 'G', level: 0.34 }]],
  },

  // 9. Thats it yall
  {
    say: [{ who: 'jim', lines: { t1: 'thats it yall' } }],
    hold: 1.9,
    cast: { jim: { head: 'head', mouth: 'mouth', neck: [708, 647] } },
    camera: [{ t: 1.9, d: 1.2, r: [660, 580, 930, 730] }],
    play(s) { // a bow
      const k = s.k(s.said[0].end + 0.25, 1.3);
      const bow = smooth(clamp(k * 3)) * (1 - smooth(clamp(k * 3 - 2)));
      s.group('head mouth', { at: [709, 650], rot: 0.55 * bow });
      s.group('head mouth body guitar', { at: [712, 690], rot: 0.5 * bow });
    },
    sounds: (said) => [[said[0].end + 0.1, 'strum', { chord: 'D', level: 0.2 }], [said[0].end + 0.45, 'strum', { chord: 'G', level: 0.3 }]],
  },

  // 10. . . . . .
  {
    say: [{ who: 'crowd', at: 1.6, rate: 0.75, bubble: 'bubble', tail: [272, 843], caption: '. . . . .', lines: { d1: '.', d2: '.', d3: '.', d4: '.', d5: '.' } }],
    hold: 1.1,
    camera: [{ t: 1.5, d: 4, r: [196, 760, 392, 930] }],
    play(s) { s.group('c5', { rot: 0.12 * smooth(s.k(3, 0.3)) * (1 - smooth(s.k(4, 0.3))) }); },
    sounds: [[1, 'crickets', { long: 4 }], [3.1, 'cough']],
  },

  // 11. Yee haw!
  {
    say: [
      { who: 'flint', at: 1.25, rate: 0.62, loud: 1.7, high: 1.5, bubble: 'bubble', tail: [572, 861], lines: { t1: 'Yee Haw!' } },
      { who: 'fan1', after: 0.5, bubble: 'b2', tail: [494, 921], lines: { t2: 'Your', t3: 'so', t4: 'cute' } },
      { who: 'fan2', after: 0.2, bubble: 'b4', tail: [664, 898], lines: { t7: '#Best song' } },
      { who: 'fan3', after: 0.2, bubble: 'b3', tail: [526, 973], lines: { t5: 'Yay', t6: 'partner' } },
      { who: 'lady', after: 0.35, rate: 0.75, bubble: 'b5', tail: [604, 949], lines: { t8: "I'm", t9: 'single' } },
    ],
    hold: 1.3,
    camera: [
      { t: 1.2, d: 0.14, r: [452, 752, 692, 926] },
      { t: 2.35, d: 0.6, r: [428, 750, 720, 990] },
      { t: 5, d: 0.8, r: [560, 880, 720, 990] },
    ],
    play(s) {
      const wild = 1 - 0.6 * s.k(3, 1);
      jump(s, 'c1 c2 c3 c4 c5 c6 c7', 13 * wild, 8.4);
      s.group('flint', { y: -26 * Math.abs(s.wob(8.4)) * wild, rot: 0.12 * s.wob(8.4) * wild });
      if (s.t > 1.25 && s.t < 2.1) s.rattle(8);
    },
    sounds: [[1.2, 'cheer', { long: 3, level: 0.34 }], [1.2, 'strum', { chord: 'G', level: 0.36 }]],
  },

  // 12. Mam I purpose to ya
  {
    say: [{ who: 'jim', at: 2.1, rate: 0.8, bubble: 'bubble', tail: [785, 884], lines: { t1: 'Mam I purpose', t2: 'to ya' } }],
    hold: 1.5,
    cast: {
      jim: { head: 'jhead', neck: [774, 928] },
      lady: { head: 'lhead', neck: [822, 892], all: 'lhead lbody', feet: [824, 966] },
    },
    camera: [{ t: 1.5, d: 1.4, r: [725, 796, 926, 988] }],
    play(s) {
      Object.assign(s.p('arrow'), { show: smooth(s.k(0.7, 0.7)) });
      const kneel = bounce(s.k(1.35, 0.5));
      s.group('jhead jbody', { at: [780, 960], y: -22 * (1 - kneel), x: -30 * (1 - smooth(s.k(1.1, 0.5))) });
      const after = s.said[0].end;
      if (s.t > after) s.draw((c) => { // hearts
        for (let i = 0; i < 4; i += 1) {
          const k = clamp((s.t - after - i * 0.22) / 1.3);
          if (k <= 0 || k >= 1) continue;
          const x = 800 + (i - 1.5) * 13 + 5 * Math.sin(k * 7 + i);
          const y = 884 - 52 * k;
          const r = 5.5;
          c.globalAlpha = clamp((1 - k) * 3);
          c.lineWidth = 1.9;
          c.beginPath();
          c.moveTo(x, y + r);
          c.bezierCurveTo(x - r * 2, y - r * 0.4, x - r * 0.8, y - r * 1.7, x, y - r * 0.5);
          c.bezierCurveTo(x + r * 0.8, y - r * 1.7, x + r * 2, y - r * 0.4, x, y + r);
          c.stroke();
        }
      });
    },
    sounds: (said) => [[1.6, 'thud', { level: 0.35 }], [said[0].end, 'sparkle'], [said[0].end + 0.1, 'strum', { chord: 'Em', level: 0.16 }]],
  },

  // 13. Oops looks like I forgot the ring
  {
    say: [
      { who: 'jim', at: 1.6, rate: 0.75, high: 1.15, bubble: 'bubble', tail: [236, 1086], caption: 'Oops looks like I forgot the ring', lines: { t1: 'Oops looks like', t2: 'I forgot the', t3: 'ring' } },
    ],
    hold: 2,
    camera: [{ t: 4.1, d: 0.9, r: [190, 1040, 372, 1152] }],
    cast: { jim: { head: 'jhead', neck: [226, 1107] }, lady: { head: 'lhead', neck: [305, 1112], all: 'lhead lbody', feet: [306, 1146] } },
    play(s) {
      s.group('box', { at: [238, 1112], rot: 0.22 * s.wob(24) * s.k(1.1, 0.05) * (1 - s.k(1.55, 0.1)) });
      const cross = smooth(s.k(s.said[0].end + 0.1, 0.3));
      s.group('lhead', { at: [305, 1112], rot: -0.2 * cross, sx: 1 });
      s.group('lhead lbody', { at: [306, 1146], x: 12 * cross });
      if (cross) s.draw((c) => { // the steam coming off her
        c.globalAlpha = cross;
        for (const x of [296, 310, 324]) { c.beginPath(); for (let i = 0; i <= 10; i += 1) c.lineTo(x + 12 + 2.6 * Math.sin(i + s.t * 9 + x), 1084 - i * 1.7); c.stroke(); }
      });
    },
    sounds: (said) => [[1.1, 'bonk', { note: 74 }], [1.25, 'bonk', { note: 74 }], [said[0].end + 0.25, 'wah']],
  },

  // 14. Lets go Horse!!
  {
    say: [{ who: 'jim', at: 1.3, rate: 1.05, loud: 1.35, high: 1.2, lines: { t1: 'Lets go Horse!!' } }],
    hold: 2,
    cast: { jim: { head: 'jhead', neck: [523, 1092] }, lady: { head: 'lhead', neck: [645, 1088], all: 'lhead lbody', feet: [648, 1140] } },
    play(s) {
      const rider = 'hhead jhead horse leg1 leg2';
      const go = s.k(s.said[0].end + 0.05, 1.5);
      const run = smooth(clamp(go * 5));
      const step = s.t * 17;
      const rear = Math.sin(Math.PI * s.k(1.9, 0.5));
      s.group('leg1', { at: [492, 1096], rot: 0.55 * run * Math.sin(step) });
      s.group('leg2', { at: [534, 1118], rot: -0.55 * run * Math.sin(step) });
      s.group(rider, { at: [545, 1138], rot: 0.3 * rear });
      s.group(rider, { at: [512, 1110], x: -190 * go * go - 10 * run, y: -7 * run * Math.abs(Math.sin(step / 2)), rot: 0.07 * run * Math.sin(step / 2) });
      for (const n of rider.split(' ')) s.p(n).clip = true;
      s.p('dash').alpha = 1 - run;
      s.group('lhead', { at: [645, 1088], rot: -0.14 * smooth(s.k(s.said[0].end + 0.7, 0.4)) });
      if (run) s.draw((c) => { // dust
        for (let i = 0; i < 9; i += 1) {
          const k = go * 2.6 - i * 0.17;
          if (k < 0 || k > 1) continue;
          c.globalAlpha = 0.8 * (1 - k);
          c.lineWidth = 1.8;
          c.beginPath();
          c.arc(552 - i * 15 + 10 * k, 1136 - 12 * k, 3 + 9 * k, 0.4 * i, 0.4 * i + 4.4);
          c.stroke();
        }
      });
    },
    sounds: (said) => [[1.75, 'neigh', {}], [said[0].end + 0.1, 'gallop', { long: 1.5, every: 0.33 }], [said[0].end + 0.2, 'whoosh', { long: 1.2, level: 0.25 }]],
  },

  // 15. Don't be sad mam
  {
    say: [{ who: 'flint', at: 1.9, rate: 0.85, bubble: 'bubble', tail: [833, 1052], lines: { t1: "Don't be", t2: 'sad mam' } }],
    hold: 1.4,
    cast: { flint: { head: 'head', eyes: 'eyes', neck: [803, 1122] } },
    camera: [{ t: 0.95, d: 0.5, r: [822, 1050, 968, 1196] }, { t: 1.6, d: 0.7, r: [712, 984, 968, 1204] }],
    play(s) {
      const sob = Math.abs(s.wob(7.5));
      s.group('lady mouth', { at: [893, 1194], y: -3 * sob, sy: 1 + 0.012 * sob });
      s.group('mouth', { at: [893, 1112], sy: 0.85 + 0.28 * sob });
      ['d1', 'd2', 'd3', 'd4', 'd5'].forEach((n, i) => drip(s, n, i, { x: i < 2 ? -3 : 16, y: 26 }));
      s.group('head eyes', { at: [803, 1122], rot: 0.045 * smooth(s.k(1.5, 0.5)) });
    },
    sounds: [[0.95, 'sob', { many: 8 }], [4, 'sob', { many: 3 }]],
  },

  // 16. Cause I got a ring
  {
    say: [{ who: 'flint', at: 1.4, bubble: 'bubble', tail: [262, 1277], lines: { t1: 'Cause', t2: 'I', t3: 'got a', t4: 'ring' } }],
    hold: 1.5,
    cast: { flint: { head: 'head', eyes: 'eyes', neck: [285, 1271] } },
    camera: [{ t: 2, d: 0.7, r: [232, 1174, 404, 1330] }],
    play(s) {
      const up = pop(s.k(s.said[0].parts[3].from - 0.2, 0.4));
      s.group('ring', { at: [325, 1274], y: 62 * (1 - up), rot: 0.05 * s.wob(3) * up });
      if (up < 0.1) s.hide('ring');
      if (up > 0.8) shine(s, 334, 1207, 34);
    },
    sounds: (said) => [[said[0].parts[3].from - 0.2, 'whoosh', { long: 0.3, level: 0.2 }], [said[0].parts[3].from + 0.1, 'sparkle'], [said[0].end + 0.2, 'ting', {}]],
  },

  // 17. Will you marry me?
  {
    say: [{ who: 'flint', at: 1.35, rate: 0.82, bubble: 'bubble', tail: [514, 1266], lines: { t1: 'Will', t2: 'you', t3: 'marry', t4: 'me?' } }],
    hold: 1.7,
    cast: { flint: { head: 'head', eyes: 'eyes', neck: [560, 1287] } },
    camera: [{ t: 3, d: 0.7, r: [560, 1186, 732, 1330] }],
    play(s) {
      s.group('ring', { at: [600, 1290], rot: 0.05 * s.wob(3) });
      shine(s, 590, 1240, 34, { rays: 7 });
      const wow = pop(s.k(s.said[0].end + 0.15, 0.3));
      s.p('lmouth').sy = 0.55 + 0.75 * wow;
      s.p('lmouth').sx = 0.8 + 0.25 * wow;
      s.group('lady lmouth', { at: [685, 1330], y: -7 * Math.sin(Math.PI * s.k(s.said[0].end + 0.15, 0.35)), sy: 1 + 0.006 * s.wob(3) });
    },
    sounds: (said) => [[1.1, 'ting', { note: 88 }], [said[0].end + 0.12, 'gasp'], [said[0].end + 0.5, 'strum', { chord: 'Em', level: 0.14 }]],
  },

  // 18. Of course.....
  {
    say: [
      { who: 'lady', at: 1.5, rate: 0.7, bubble: 'bubble', tail: [913, 1298], caption: 'Of course', lines: { t1: 'Of', t2: 'course' } },
      { who: 'lady', after: 0.15, rate: 0.9, caption: '. . . . .', lines: { d1: '.', d2: '.', d3: '.', d4: '.' } },
    ],
    hold: 0.5,
    cast: { lady: { head: 'lady', mouth: 'mouth', eyes: 'eyes', neck: [846, 1330] } },
    camera: [{ t: 2.6, d: 2.4, r: [778, 1214, 918, 1330] }],
    play(s) { for (const d of ['d1', 'd2', 'd3', 'd4']) s.p(d).sy = 1.1; },
    sounds: (said) => [[said[0].end - 0.2, 'sparkle'], ...said[1].parts.map((p, i) => [p.from, 'pluck', { note: 57 + i, level: 0.3 }])],
  },

  // 19. NOT
  {
    cut: true, wait: 0.12,
    say: [{ who: 'lady', at: 0.14, rate: 0.3, loud: 1.9, high: 0.8, bubble: 'bubble', tail: [204, 248], lines: { t1: 'NOT' } }],
    hold: 1.2,
    cast: { lady: { head: 'lady eyes mouth', neck: [283, 336] } },
    camera: [{ t: 0, d: 0.01, r: [230, 205, 345, 318] }, { t: 0.02, d: 0.16, r: [160, 145, 390, 342] }],
    play(s) {
      s.rattle(12 * (1 - s.k(0.3, 0.7)));
      s.p('mouth').sy = 1 + 0.25 * s.talk('lady');
      s.p('t1').show = 1;
      s.group('t1', { at: [215, 182], sx: 1 + 0.5 * (1 - s.k(0.1, 0.18)), sy: 1 + 0.5 * (1 - s.k(0.1, 0.18)) });
      if (s.t < 0.1) s.hide('t1');
      s.draw((c) => { // lines shooting out from her
        const gone = 1 - s.k(0.9, 0.5);
        c.globalAlpha = 0.55 * gone;
        for (let i = 0; i < 26; i += 1) {
          const a = (i / 26) * TAU + 0.1 * chance(s.frame * 31 + i);
          const r = 92 + 22 * chance(s.frame * 17 + i * 3);
          c.beginPath();
          c.moveTo(284 + Math.cos(a) * r, 262 + Math.sin(a) * r);
          c.lineTo(284 + Math.cos(a) * 260, 262 + Math.sin(a) * 260);
          c.stroke();
        }
      }, true);
    },
    sounds: [[0.1, 'boom', {}], [0.1, 'thud', { level: 0.4 }]],
  },

  // 20. Stupid Horse whyd you jump off the bridge
  {
    say: [{ who: 'jim', at: 1.3, rate: 1.05, high: 1.25, loud: 1.2, lines: { t1: 'Stupid Horse whyd', t2: 'you jump', t3: 'off', t4: 'the', t5: 'bridge' } }],
    hold: 1.5,
    water: { y: 307, from: 386, to: 501, amp: 2.2, len: 34 },
    play(s) {
      const down = s.k(s.said[0].end + 0.1, 0.42);
      const y = lerp(-34, 0, s.k(0.4, s.said[0].end - 0.4)) + 78 * down * down;
      const all = 'hhead jhead horse';
      s.group('hhead', { at: [452, 250], rot: 0.14 * s.wob(13) });
      s.group('jhead', { at: [472, 240], rot: 0.12 * s.wob(11, 1), sy: 1 + 0.06 * s.talk('jim') });
      s.group(all, { at: [462, 250], y, rot: 0.09 * s.wob(5) - 0.5 * down });
      for (const n of all.split(' ')) { s.p(n).clip = true; s.p(n).alpha = 1 - s.k(s.said[0].end + 0.45, 0.07); }
      s.p('sea').wave = { amp: 2.2, len: 34 };
      s.draw((c) => { // the air going past
        c.globalAlpha = 0.45 * (1 - down);
        c.lineWidth = 1.8;
        for (let i = 0; i < 9; i += 1) {
          const k = (s.t * 1.9 + chance(i * 3)) % 1;
          const x = 396 + i * 12.5;
          c.beginPath();
          c.moveTo(x, 300 - 145 * k);
          c.lineTo(x, 300 - 145 * k - 16);
          c.stroke();
        }
      }, true);
      splash(s, 462, 306, s.k(s.said[0].end + 0.48, 0.9), 1);
    },
    sounds: (said) => [[1.1, 'fall', { long: said[0].end - 0.8 }], [said[0].end + 0.48, 'splash', {}], [0.9, 'neigh', { level: 0.3, rate: 1.2 }]],
  },

  // 21. I've been rejected!
  {
    say: [{ who: 'flint', at: 1.3, rate: 0.72, loud: 1.35, high: 1.45, bubble: 'bubble', tail: [708, 243], lines: { t1: "I've been", t2: 'rejected!' } }],
    hold: 1.7,
    cast: { flint: { head: 'head', mouth: 'mouth', neck: [676, 277] } },
    play(s) {
      const sob = Math.abs(s.wob(8.5));
      const wail = s.k(s.said[0].end, 0.2);
      s.group('mouth', { at: [674, 250], sy: 1 + 0.5 * wail * sob });
      s.group('head mouth body', { at: [690, 334], rot: 0.03 * s.wob(4.2), y: -3 * sob });
      ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'].forEach((n, i) => drip(s, n, i, { x: i < 3 ? 6 : -8, y: 44, every: 0.7 }));
    },
    sounds: (said) => [[1, 'wah'], [said[0].end + 0.05, 'sob', { who: 'flint', many: 5, every: 0.32 }], [2.5, 'drip'], [3.1, 'drip'], [3.6, 'drip']],
  },

  // 22. Flint goes off the bridge
  {
    dur: 4.1, sign: 'Flint jumps off the bridge',
    water: { y: 494, from: 171, to: 268, amp: 3, len: 44 },
    camera: [{ t: 2.2, d: 1, r: [172, 340, 330, 540] }],
    play(s) {
      const all = 'head mouth body d1 d2 d3 d4 d5';
      // Up off the railing, over the top, then a long hang where he was drawn, and down
      const up = s.k(1.15, 0.7);
      const fall = s.k(2.65, 0.5);
      const x = lerp(82, 0, up);
      const y = lerp(22, 0, up) - 62 * Math.sin(Math.PI * up) + 105 * fall * fall;
      s.group('body', { at: [272, 440], rot: 0.09 * s.wob(16) });
      s.group('mouth', { at: [252, 412], sy: 1 + 0.25 * s.wob(14) });
      s.group(all, { at: [252, 425], x, y, rot: 0.3 * (1 - up) - 0.35 * fall });
      for (const n of all.split(' ')) { s.p(n).clip = true; if (s.t > 3.13) s.p(n).alpha = 0; }
      ['d1', 'd2', 'd3', 'd4', 'd5'].forEach((n, i) => drip(s, n, i, { x: i < 3 ? 14 : -4, y: -18, every: 0.6 }));
      if (s.t > 3.13) s.hide('d1 d2 d3 d4 d5');
      s.p('whoosh').show = 1;
      s.p('whoosh').alpha = smooth(s.k(1.6, 0.2)) * (1 - s.k(2.5, 0.3));
      s.group('whoosh', { x: 12 * (1 - s.k(1.6, 0.3)) });
      s.p('sea').wave = { amp: 3, len: 44 };
      splash(s, 238, 494, s.k(3.1, 0.95));
      if (s.t > 3.1 && s.t < 3.4) s.rattle(7);
    },
    sounds: [[0.95, 'boing'], [1.2, 'sob', { who: 'flint', many: 5, every: 0.3 }], [1.5, 'whoosh', {}], [2.2, 'fall', { long: 0.9 }], [3.1, 'splash', { level: 1 }]],
  },

  // 23. Stupid Horse can't swim
  {
    say: [{ who: 'jim', at: 1.5, rate: 0.95, bubble: 'bubble', tail: [440, 419], lines: { t1: 'Stupid Horse', t2: "can't swim" } }],
    hold: 1.7,
    water: { y: 330 },
    play(s) {
      s.group('hhead', { at: [446, 462], rot: 0.16 * s.wob(6) });
      s.group('jhead', { at: [426, 450], rot: 0.05 * s.wob(3), sy: 1 + 0.07 * s.talk('jim') });
      s.group('jhead hhead body', { at: [430, 500], y: -26 * (1 - smooth(s.k(0.6, 2.2))) + 2.5 * s.wob(2.2), rot: 0.04 * s.wob(1.7) });
      // Flint comes down behind them
      const down = smooth(s.k(s.said[0].end - 0.5, 1.9));
      s.group('flint', { at: [528, 460], y: -150 * (1 - down), rot: 0.5 * (1 - down) + 0.05 * s.wob(2.6) });
      s.p('flint').clip = true;
      s.hide('o1 o2 o3 o4');
      air(s, 466, 440, { many: 5, up: 104 });
      if (down > 0.15) air(s, 528, 440 - 150 * (1 - down), { many: 6, up: 100 });
    },
    sounds: (said) => [[0.2, 'deep', { long: 5.4 }], [0.9, 'bubbles', { long: 4.4, many: 22 }], [said[0].end - 0.4, 'fall', { long: 1.3 }]],
  },

  // 24. What in the name of my tractor are you doing here
  {
    say: [{ who: 'jim', at: 1.35, loud: 1.2, high: 1.15, bubble: 'bubble', tail: [640, 430], lines: { t1: 'What in the', t2: 'name of', t3: 'my tractor', t4: 'are you doing', t5: 'here' } }],
    hold: 1.3,
    water: { y: 328 },
    play(s) {
      s.group('hhead', { at: [656, 450], rot: 0.12 * s.wob(3.4) });
      s.group('jhead', { at: [624, 446], rot: 0.1 * s.talk('jim'), sy: 1 + 0.08 * s.talk('jim') });
      s.group('jhead hhead body', { at: [625, 505], y: 2.5 * s.wob(2.1), rot: 0.03 * s.wob(1.6) });
      s.group('flint', { at: [748, 505], y: 2.5 * s.wob(1.8, 2), rot: 0.05 * s.wob(1.5, 1) + 0.03 });
      s.hide('o1 o2 o3 o4');
      air(s, 772, 452, { many: 6, up: 116 });
      air(s, 640, 436, { many: 3, up: 90, every: 1.8 });
    },
    sounds: [[0.1, 'deep', { long: 5.6 }], [0.8, 'bubbles', { long: 4.6, many: 22 }]],
  },

  // 25. Waaaaa
  {
    say: [{ who: 'flint', at: 1.3, rate: 0.5, loud: 1.5, high: 1.6, bubble: 'bubble', tail: [361, 642], caption: 'Waaaaa', lines: { t1: 'Waaa', t2: 'aaaa' } }],
    hold: 1.2,
    water: { y: 551, amp: 2.4, len: 60 },
    cast: {
      jim: { head: 'jhead', mouth: 'jmouth', eyes: 'jeyes', neck: [206, 673] },
    },
    camera: [{ t: 3.2, d: 0.8, r: [170, 588, 330, 770] }],
    play(s) {
      const cry = s.k(1.3, 0.1) * Math.abs(s.wob(11));
      s.group('mouth2', { at: [364, 690], sy: 0.8 + 0.4 * cry });
      s.group('fhead mouth2 fbody', { at: [360, 758], y: 2.6 * s.wob(2), rot: 0.045 * s.wob(5) });
      s.group('hhead', { at: [270, 668], rot: 0.05 * s.wob(2.3) - 0.1 * s.k(3.4, 0.3) });
      s.group('jeyes', { y: 1.5 * s.k(3.5, 0.2) });
      s.group('jhead jeyes jmouth hhead body', { at: [220, 760], y: 2.4 * s.wob(1.7, 1) });
      ['d1', 'd2', 'd3', 'd4', 'd5', 'd6'].forEach((n, i) => drip(s, n, i, { x: i < 3 ? -14 : 12, y: 30, every: 0.8 }));
      s.p('sea').wave = { amp: 2.4, len: 60 };
      s.hide('o1 o2 o3 o4 o5 o6');
      air(s, 240, 640, { many: 4, up: 84 });
      air(s, 334, 664, { many: 5, up: 104 });
    },
    sounds: [[0.1, 'deep', { long: 5.4 }], [0.8, 'bubbles', { long: 4.4, many: 26 }]],
  },

  // 26. Enough of your whining partner. Lets get to the surface
  {
    say: [
      { who: 'jim', at: 1.3, loud: 1.25, caption: 'Enough of your whining partner', lines: { t1: 'Enough', t2: 'of your', t3: 'whining', t4: 'partner' } },
      { who: 'jim', after: 0.4, bubble: 'bubble2', tail: [580, 640], lines: { t5: 'Lets', t6: 'get to', t7: 'the', t8: 'surface' } },
    ],
    hold: 1.2,
    water: { y: 536 },
    cast: { jim: { head: 'head', mouth: 'mouth', eyes: 'eyes', neck: [540, 684] } },
    play(s) {
      Object.assign(s.p('bubble1'), { show: s.k(s.said[0].start - 0.2, 0.3) });
      const point = smooth(s.k(s.said[1].start, 0.35));
      s.group('arm', { at: [534, 701], rot: 0.12 * s.wob(9) * (s.t < s.said[0].end ? 1 : 0) + 0.25 * point });
      s.group('head mouth eyes', { at: [540, 684], rot: 0.05 * point });
      s.group('head mouth eyes arm body', { at: [540, 766], y: 2 * s.wob(2) });
      s.group('hhead', { at: [470, 730], rot: 0.09 * s.wob(2.8) });
      s.group('hhead horse', { at: [455, 762], y: 2 * s.wob(1.8, 2) });
      air(s, 562, 640, { many: 5, up: 110 });
      air(s, 486, 700, { many: 3, up: 80, every: 2 });
    },
    sounds: [[0.1, 'deep', { long: 6 }], [0.8, 'bubbles', { long: 5, many: 24 }]],
  },

  // 27. After many failed attempts...
  {
    say: [{ who: 'narrator', at: 1.3, rate: 1.12, caption: 'After many failed attempts of trying and Partators the three finally made it to the surface...', lines: { t1: 'After many', t2: 'failed attempts', t3: 'of trying and', t4: 'Partators the', t5: 'three finally', t6: 'made it to the', t7: 'surface...' } }],
    hold: 1.1,
    sounds: (said) => [[0.9, 'waves', { long: 6 }], [1.2, 'theme', { beat: 0.27, level: 0.12, notes: 24 }], [said[0].end + 0.2, 'drip', {}]],
  },

  // 28. Back on the bridge
  {
    dur: 5, sign: 'Jim, Horse and Flint climb back onto the bridge, out of breath',
    water: { y: 938, from: 168, to: 298, amp: 2.6, len: 46 },
    camera: [{ t: 0.9, d: 0.01, r: [165, 758, 442, 978] }, { t: 2.7, d: 1.2, r: [292, 788, 442, 912] }],
    play(s) {
      const leap = (names, from, away, feet) => {
        const k = s.k(from, 0.75);
        s.group(names, { at: feet, x: lerp(away, 0, k), y: lerp(140, 0, k) - 165 * Math.sin(Math.PI * k) ** 1.1 * (1 - k * 0.25), rot: -TAU * (1 - k) * (k > 0 ? 1 : 0) });
        const puff = s.k(from + 0.75, 0.2) * Math.abs(s.wob(8.2, away));
        s.group(names, { at: feet, sy: 1 - 0.045 * puff, sx: 1 + 0.03 * puff });
        for (const n of names.split(' ')) { s.p(n).alpha = k > 0.04 ? 1 : 0; s.p(n).clip = true; }
        splash(s, feet[0] + away, 938, s.k(from - 0.05, 0.8), 0.7);
      };
      leap('jhead hhead horse', 1.05, -110, [345, 890]);
      leap('flint', 1.75, -165, [410, 893]);
      s.p('sea').wave = { amp: 2.6, len: 46 };
      s.draw((c) => { // dripping wet
        for (let i = 0; i < 9; i += 1) {
          const from = i % 2 ? 2.6 : 1.9;
          const k = ((s.t - from) * 1.5 + chance(i)) % 1;
          if (s.t < from) continue;
          const x = (i % 2 ? 396 : 322) + chance(i * 5) * (i % 2 ? 28 : 46);
          const y = (i % 2 ? 846 : 850) + 42 * k * k;
          c.globalAlpha = 1 - k;
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x, y + 5);
          c.stroke();
        }
      });
    },
    sounds: [[0.5, 'waves', { long: 4 }], [1, 'splash', { level: 0.5 }], [1.7, 'splash', { level: 0.5 }], [1.8, 'thud', { level: 0.5 }], [2.5, 'thud', { level: 0.5 }], [2.75, 'pant', { many: 5 }], [3.2, 'drip'], [3.8, 'drip'], [4.3, 'drip']],
  },

  // 29. Oh my
  {
    say: [{ who: 'jim', at: 3.1, rate: 0.55, lines: { t1: 'Oh my' } }],
    hold: 1.3,
    camera: [{ t: 0.9, d: 0.8, r: [446, 764, 724, 850] }, { t: 2.3, d: 1, r: [428, 754, 748, 996] }],
    play(s) {
      s.p('wheel').at = [597, 798];
      s.p('wheel').rot = s.t * 0.75;
      s.group('jhead', { at: [528, 879], rot: 0.02 * s.wob(2), y: -2 * s.talk('jim') });
      s.group('hhead', { at: [562, 930], rot: 0.08 * s.wob(2.6) });
      s.group('fhead', { at: [610, 898], rot: 0.03 * s.wob(1.8, 1) });
      const drop = s.said[0].start;
      s.group('jhead jbody hhead', { at: [530, 960], y: -9 * Math.sin(Math.PI * s.k(drop, 0.3)) });
      s.group('fhead fbody', { at: [608, 966], y: -9 * Math.sin(Math.PI * s.k(drop + 0.12, 0.3)) });
    },
    sounds: [[0.9, 'carnival', { bars: 6, level: 0.05 }], [1.1, 'ahh', { long: 2.4 }]],
  },

  // 30. It's Partator land
  {
    borrow: 2,
    say: [{ who: 'jim', at: 1.3, rate: 0.68, loud: 1.5, high: 1.3, lines: { t1: "It's Partator", t2: 'land' } }],
    hold: 2.2,
    cast: { jim: { head: 'head', mouth: 'mouth', eyes: 'eyes', neck: [281, 1090], all: 'head mouth eyes body', feet: [281, 1164] } },
    play(s) {
      const joy = s.k(s.said[0].start, 0.3);
      s.group('body', { at: [281, 1130], rot: 0.05 * s.wob(9) * joy });
      s.group('head mouth eyes body', { at: [281, 1164], y: -10 * Math.abs(s.wob(6.55)) * joy });
      s.p('eyes').sx = 1 + 0.18 * joy;
      s.group('eyes', { at: [287, 1034], sx: 1, sy: 1 + 0.18 * joy });
      // Everything he's ever wanted
      const from = s.said[0].parts[1].from;
      ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p2', 'p6', 'p1', 'p4', 'p7', 'p3', 'p8', 'p5'].forEach((name, i) => {
        const since = s.t - from - chance(i * 3) * 0.9;
        if (since < 0) return;
        const it = s.copy(`+${name}`, `r${i}`);
        const home = { p1: [413, 187], p2: [610, 191], p3: [568, 226], p4: [533, 277], p5: [531, 316], p6: [567, 311], p7: [601, 276], p8: [407, 302] }[name];
        const [x0, y0, x1, y1] = s.box;
        const deep = y1 - y0 + 80;
        it.x = x0 + 12 + ((i * 0.618 + 0.2) % 1) * (x1 - x0 - 24) - home[0];
        it.y = y0 - 40 + ((since * (120 + 60 * chance(i * 7))) % deep) - home[1];
        it.rot = since * (chance(i * 9) - 0.5) * 6;
        it.sx = 0.72;
        it.sy = 0.72;
        it.clip = true;
        it.under = true;
      });
    },
    sounds: (said) => [[0.7, 'carnival', { bars: 9, level: 0.06 }], [said[0].parts[1].from, 'cheer', { long: 2.2, level: 0.2 }], [said[0].parts[1].from, 'coins', { many: 14 }]],
  },

  // 31. Ha! I love cliffhangers
  {
    say: [
      { who: 'flint', at: 1.4, rate: 0.7, loud: 1.3, high: 1.15, bubble: 'bubble', tail: [806, 1177], lines: { t1: 'Ha!' } },
      { who: 'flint', after: 0.2, rate: 0.85, lines: { t2: 'I love', t3: 'cliffhangers' } },
      { who: 'narrator', after: 0.8, rate: 0.72, lines: { t4: 'To be', t5: 'continued...' } },
    ],
    hold: 1.7,
    cast: { flint: { head: 'head', eyes: 'eyes', neck: [745, 1200], all: 'head eyes body', feet: [745, 1290] } },
    camera: [{ t: 0, d: 0.01, r: [672, 868, 1008, 1296] }, { t: 5.1, d: 1, r: [376, 1040, 860, 1312] }],
    play(s) {
      const laugh = s.k(1.4, 0.05) * (1 - s.k(2.1, 0.2));
      s.group('head eyes', { at: [745, 1200], y: -5 * laugh * Math.abs(s.wob(16)), rot: -0.09 * smooth(s.k(4.6, 0.4)) });
    },
    sounds: (said) => [[said[1].end + 0.1, 'boom', { level: 0.45 }], [said[2].start - 0.2, 'theme', { beat: 0.12, notes: 25, level: 0.26 }], [said[2].end + 0.9, 'sting']],
  },
];

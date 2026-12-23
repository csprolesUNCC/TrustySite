// The animated comics' sound, made on the spot with the Web Audio API: mumbled voices (each character their own,
// shaped by the vowels in what they're saying), a plucked guitar, and the noises in between. Nothing is downloaded
// but the site's own horse and boom. It all goes through one volume, which the site-wide mute turns off.
import { chance } from './comic-timing.js';

const LOUD = 0.72; // everything together: the loudest moment of an episode has to stay under 1

// How each character talks: pitch in Hz, how much it wanders, how rough it is, and how big their mouth sounds
export const VOICES = {
  jim: { pitch: 158, wander: 0.2, rough: 0.12, size: 1, twang: 1.16 },
  flint: { pitch: 104, wander: 0.26, rough: 0.42, size: 0.88, twang: 1.06 },
  lin: { pitch: 122, wander: 0.14, rough: 0.2, size: 0.92, twang: 1.03 },
  grandma: { pitch: 246, wander: 0.36, rough: 0.5, size: 1.12, twang: 1.22 },
  corn: { pitch: 134, wander: 0.4, rough: 0.16, size: 1.04, twang: 0.9 },
  jesus: { pitch: 112, wander: 0.08, rough: 0, size: 0.96, twang: 1 },
  trusty: { pitch: 96, wander: 0.12, rough: 0.04, size: 0.82, twang: 0.94 },
  lady: { pitch: 262, wander: 0.24, rough: 0.02, size: 1.22, twang: 1.08 },
  crowd: { pitch: 190, wander: 0.3, rough: 0.12, size: 1.05, twang: 1.04, many: 6 },
  fan1: { pitch: 300, wander: 0.3, rough: 0, size: 1.3, twang: 1.2 },
  fan2: { pitch: 128, wander: 0.25, rough: 0.25, size: 0.9, twang: 1.1 },
  fan3: { pitch: 215, wander: 0.25, rough: 0.05, size: 1.1, twang: 1.12 },
  narrator: { pitch: 118, wander: 0.12, rough: 0.05, size: 0.95, twang: 1 },
};
// The two resonances that make each vowel, in Hz
const VOWELS = { a: [760, 1300], e: [540, 1850], i: [360, 2150], o: [490, 880], u: [350, 1000], y: [320, 2200], ee: [290, 2300], oo: [320, 800], ow: [640, 1050] };
const vowelOf = (bit) => VOWELS[/ee|ea|ie/.test(bit) ? 'ee' : /oo|ou/.test(bit) ? 'oo' : /ow|au|aw/.test(bit) ? 'ow' : (bit.match(/[aeiouy]/)?.[0] ?? 'u')];
const hz = (note) => 440 * 2 ** ((note - 69) / 12); // MIDI note numbers

const CHORDS = { G: [43, 47, 50, 55, 59, 67], C: [48, 52, 55, 60, 64], D: [50, 57, 62, 66], Em: [40, 47, 52, 55, 59, 64], Am: [45, 52, 57, 60, 64] };
// The show's tune, a banjo roll: [note, beats after the last one]
const THEME = [
  [55, 0], [59, 1], [62, 1], [67, 1], [59, 1], [62, 1], [67, 1], [62, 1],
  [60, 1], [64, 1], [67, 1], [72, 1], [64, 1], [67, 1], [71, 1], [69, 1],
  [67, 1], [62, 1], [59, 1], [62, 1], [66, 1], [62, 1], [69, 1], [66, 1],
  [67, 1], [62, 1], [59, 1], [55, 1], [67, 2], [67, 1],
];

export function createSound() {
  let ctx = null;
  let master = null;
  let bus = null; // everything playing now: thrown away on a skip
  let noise = null;
  let quiet = false;
  const files = {};
  const strings = new Map();

  function start() {
    if (!ctx) {
      const Audio = window.AudioContext ?? window.webkitAudioContext;
      if (!Audio) return;
      ctx = new Audio();
      const squash = ctx.createDynamicsCompressor();
      squash.threshold.value = -14;
      squash.ratio.value = 5;
      master = ctx.createGain();
      master.gain.value = quiet ? 0 : LOUD;
      master.connect(squash).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
      stop();
      for (const [name, src] of [['horse', '/sound/horse.m4a'], ['boom', '/sound/vineboom.m4a']]) {
        fetch(src).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((b) => { files[name] = b; }).catch(() => {});
      }
    }
    ctx.resume();
  }
  function stop() {
    if (!ctx) return;
    bus?.disconnect();
    bus = ctx.createGain();
    bus.connect(master);
  }

  // ---- Parts ----
  /** A volume that goes up and comes back down: [seconds, level] points. */
  function env(at, points, to = bus) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    for (const [t, v] of points) g.gain.linearRampToValueAtTime(Math.max(0.0001, v), at + t);
    g.connect(to);
    return g;
  }
  function tone(at, long, type, from, to, level, out = bus) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + long);
    o.connect(env(at, [[Math.min(0.012, long / 4), level], [long * 0.6, level * 0.7], [long, 0]], out));
    o.start(at);
    o.stop(at + long + 0.03);
    return o;
  }
  function hiss(at, long, kind, from, to, level, q = 1, points = [[long * 0.15, level], [long, 0]]) {
    const n = ctx.createBufferSource();
    n.buffer = noise;
    n.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = kind;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + long);
    n.connect(f).connect(env(at, points));
    n.start(at, chance(at) * 1.5);
    n.stop(at + long + 0.03);
  }
  /** A plucked string (Karplus-Strong), worked out once per note. */
  function pluck(at, note, level = 0.5, bright = 0.5) {
    const key = `${note}/${bright}`;
    if (!strings.has(key)) {
      const rate = ctx.sampleRate;
      const wait = rate / hz(note);
      const n = Math.floor(wait);
      const buffer = ctx.createBuffer(1, Math.floor(rate * 1.7), rate);
      const d = buffer.getChannelData(0);
      let soft = 0;
      for (let i = 0; i < n; i += 1) { soft = soft * (1 - bright) + (Math.random() * 2 - 1) * bright; d[i] = soft; }
      for (let i = n; i < d.length; i += 1) d[i] = 0.4975 * (d[i - n] + d[i - n + 1 < i ? i - n + 1 : i - n]);
      let top = 0;
      for (const x of d) top = Math.max(top, Math.abs(x));
      for (let i = 0; i < d.length; i += 1) d[i] = (d[i] / top) * Math.min(1, (d.length - i) / 2000);
      strings.set(key, buffer);
    }
    const s = ctx.createBufferSource();
    s.buffer = strings.get(key);
    const g = ctx.createGain();
    g.gain.value = level;
    s.connect(g).connect(bus);
    s.start(at);
  }
  const strum = (at, chord, level = 0.26, up = false) => {
    const notes = up ? [...CHORDS[chord]].reverse().slice(0, 4) : CHORDS[chord];
    notes.forEach((note, i) => pluck(at + i * 0.018, note, level, 0.55));
  };
  function file(at, name, level, rate = 1) {
    if (!files[name]) return;
    const s = ctx.createBufferSource();
    s.buffer = files[name];
    s.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = level;
    s.connect(g).connect(bus);
    s.start(at);
  }

  // ---- Voices ----
  function syllable(at, long, bit, voice, pitch, level) {
    const [f1, f2] = vowelOf(bit);
    const out = env(at, [[0.018, level], [long * 0.55, level * 0.85], [long * 0.96, 0]]);
    const throat = ctx.createOscillator();
    throat.type = 'sawtooth';
    throat.frequency.setValueAtTime(pitch * voice.twang, at);
    throat.frequency.exponentialRampToValueAtTime(pitch, at + long * 0.45);
    throat.frequency.exponentialRampToValueAtTime(pitch * 0.94, at + long);
    if (voice.rough) { // a growl: the pitch shaken fast
      const shake = ctx.createOscillator();
      shake.frequency.value = 31;
      const by = ctx.createGain();
      by.gain.value = pitch * voice.rough * 0.3;
      shake.connect(by).connect(throat.frequency);
      shake.start(at);
      shake.stop(at + long + 0.02);
    }
    for (const [f, q, g] of [[f1 * voice.size, 7, 1.5], [f2 * voice.size, 10, 0.85], [2700 * voice.size, 8, 0.25]]) {
      const b = ctx.createBiquadFilter();
      b.type = 'bandpass';
      b.Q.value = q;
      b.frequency.value = f;
      const by = ctx.createGain();
      by.gain.value = g;
      throat.connect(b).connect(by).connect(out);
    }
    throat.start(at);
    throat.stop(at + long + 0.02);
    const first = bit[0];
    if (/[scz]/.test(first)) hiss(at - 0.02, 0.075, 'highpass', 5200, 4600, level * 0.18);
    else if (/[tkpdbgj]/.test(first)) hiss(at - 0.005, 0.022, 'bandpass', 2600, 1800, level * 0.5, 1.4);
    else if (/[fh]/.test(first)) hiss(at - 0.02, 0.06, 'bandpass', 2400, 1700, level * 0.16, 0.8);
  }
  /** Say a whole timed speech, starting now. `tune` (MIDI notes, one a syllable) makes it a song. */
  function speak(line) {
    if (!ctx) return;
    const voice = VOICES[line.who] ?? VOICES.jim;
    const now = ctx.currentTime + 0.02;
    const total = line.said.length;
    const loud = line.loud ?? 1;
    const asks = /\?$/.test(line.text.trim());
    for (let m = 0; m < (voice.many ?? 1); m += 1) {
      const own = voice.many ? 0.62 + chance(m * 3 + 5) * 1.15 : 1;
      const late = voice.many ? chance(m * 5) * 0.09 : 0;
      line.said.forEach((s, i) => {
        const along = i / Math.max(1, total - 1);
        const fall = asks ? 0.95 + 0.35 * along ** 3 : 1.08 - 0.2 * along;
        const pitch = line.tune ? hz(line.tune[i % line.tune.length])
          : voice.pitch * own * (line.high ?? 1) * fall * (1 + voice.wander * (chance(i * 13 + total + m * 7) - 0.5));
        syllable(now + s.t - line.start + late, Math.max(0.09, s.d * 0.97), s.bit, voice, pitch, (0.5 * loud) / Math.sqrt(voice.many ?? 1));
      });
    }
  }

  // ---- Noises ----
  const NOISES = {
    pop: (t) => { tone(t, 0.07, 'sine', 330, 760, 0.22); },
    scribble: (t) => {
      for (let i = 0; i < 9; i += 1) hiss(t + i * 0.088, 0.085, 'bandpass', i % 2 ? 3300 : 2500, i % 2 ? 2400 : 3500, 0.075, 0.9, [[0.02, 0.075], [0.06, 0.05], [0.085, 0]]);
    },
    thud: (t, { level = 0.7 } = {}) => { tone(t, 0.2, 'sine', 150, 42, level); hiss(t, 0.06, 'lowpass', 900, 200, level * 0.5); },
    bonk: (t, { level = 0.2, note = 62 } = {}) => { tone(t, 0.1, 'triangle', hz(note), hz(note - 5), level); },
    boing: (t) => { for (let i = 0; i < 5; i += 1) tone(t + i * 0.055, 0.06, 'triangle', 190 + i * 60, 260 + i * 70, 0.17 - i * 0.02); },
    whoosh: (t, { long = 0.5, level = 0.4 } = {}) => hiss(t, long, 'bandpass', 380, 1900, level, 1.2, [[long * 0.55, level], [long, 0]]),
    fall: (t, { long = 1 } = {}) => { tone(t, long, 'sine', 1250, 260, 0.13); },
    splash: (t, { level = 0.8 } = {}) => {
      hiss(t, 0.9, 'lowpass', 5200, 320, level, 0.7, [[0.012, level], [0.25, level * 0.45], [0.9, 0]]);
      tone(t, 0.22, 'sine', 190, 55, 0.4);
      for (let i = 0; i < 7; i += 1) tone(t + 0.2 + i * 0.09 + chance(i) * 0.05, 0.05, 'sine', 500 + chance(i * 3) * 700, 900 + chance(i * 5) * 900, 0.05);
    },
    drip: (t, { level = 0.12 } = {}) => { tone(t, 0.06, 'sine', 720, 1500, level); },
    bubbles: (t, { long = 3, many = 14 } = {}) => {
      for (let i = 0; i < many; i += 1) { const f = 240 + chance(i * 7 + long) * 420; tone(t + chance(i * 11 + many) * long, 0.07 + chance(i) * 0.05, 'sine', f, f * 2.1, 0.085); }
    },
    deep: (t, { long = 4 } = {}) => hiss(t, long, 'lowpass', 260, 210, 0.3, 1, [[0.5, 0.3], [long - 0.6, 0.3], [long, 0]]),
    waves: (t, { long = 4 } = {}) => { for (let i = 0; i < long; i += 1.6) hiss(t + i, 1.7, 'lowpass', 500, 1300, 0.12, 0.6, [[0.8, 0.12], [1.7, 0]]); },
    strum: (t, { chord = 'G', level = 0.26, up = false } = {}) => strum(t, chord, level, up),
    pluck: (t, { note = 55, level = 0.4 } = {}) => pluck(t, note, level),
    song: (t, { chords, every = 0.68 }) => chords.forEach((chord, i) => {
      strum(t + i * every, chord, 0.2);
      strum(t + (i + 0.5) * every, chord, 0.12, true);
      strum(t + (i + 0.75) * every, chord, 0.1, true);
    }),
    theme: (t, { beat = 0.135, level = 0.34, notes = THEME.length } = {}) => {
      let at = t;
      THEME.slice(0, notes).forEach(([note, wait]) => { at += wait * beat; pluck(at, note, level, 0.85); });
      for (let i = 0; i * 4 < notes - 1; i += 1) pluck(t + i * 4 * beat, [43, 50, 48, 50, 43, 50, 43][i % 7], level * 0.9, 0.35);
    },
    sting: (t) => { [55, 59, 62, 67].forEach((n, i) => pluck(t + i * 0.1, n, 0.36, 0.85)); strum(t + 0.52, 'D', 0.2); strum(t + 0.85, 'G', 0.32); },
    crickets: (t, { long = 3 } = {}) => {
      for (let at = 0; at < long; at += 0.62) for (let i = 0; i < 3; i += 1) tone(t + at + i * 0.055, 0.04, 'sine', 4350, 4300, 0.045);
    },
    cough: (t) => { hiss(t, 0.12, 'bandpass', 900, 500, 0.3, 1.5); hiss(t + 0.2, 0.16, 'bandpass', 800, 420, 0.22, 1.5); },
    cheer: (t, { long = 1.6, level = 0.3 } = {}) => {
      hiss(t, long, 'bandpass', 1100, 1500, level, 0.6, [[0.12, level], [long * 0.6, level * 0.8], [long, 0]]);
      for (let i = 0; i < 10; i += 1) {
        const f = 260 + chance(i * 3) * 420;
        syllable(t + chance(i * 7) * long * 0.5, 0.35 + chance(i) * 0.4, i % 2 ? 'ee' : 'oo', VOICES.fan3, f, 0.12);
      }
      for (let i = 0; i < 26 * long; i += 1) hiss(t + chance(i * 5 + 2) * long * 0.9, 0.018, 'bandpass', 1500 + chance(i) * 900, 1200, 0.16, 1.6);
    },
    gallop: (t, { long = 1.6, every = 0.36 } = {}) => {
      for (let at = 0; at < long; at += every) [0, 0.09, 0.17].forEach((d, i) => { tone(t + at + d, 0.05, 'triangle', i === 2 ? 330 : 420, 180, 0.3); hiss(t + at + d, 0.03, 'bandpass', 1300, 700, 0.3, 2); });
    },
    neigh: (t, { level = 0.55, rate = 1 } = {}) => file(t, 'horse', level, rate),
    boom: (t, { level = 0.55 } = {}) => file(t, 'boom', level),
    scratch: (t) => { tone(t, 0.09, 'sawtooth', 300, 1500, 0.12); tone(t + 0.09, 0.16, 'sawtooth', 1500, 160, 0.14); hiss(t, 0.25, 'bandpass', 900, 3000, 0.25, 2); },
    ting: (t, { note = 91, level = 0.16 } = {}) => { for (const [m, l] of [[1, 1], [2.76, 0.5], [5.4, 0.2]]) { const f = hz(note) * m; tone(t, 1.1 / m, 'sine', f, f * 0.999, level * l); } },
    sparkle: (t) => [84, 88, 91, 96].forEach((n, i) => NOISES.ting(t + i * 0.07, { note: n, level: 0.07 })),
    coins: (t, { many = 6 } = {}) => { for (let i = 0; i < many; i += 1) NOISES.ting(t + i * 0.11, { note: 88 + Math.floor(chance(i * 3) * 9), level: 0.06 }); },
    wah: (t) => [58, 57, 56, 55].forEach((n, i) => { // the sad trombone
      const long = i === 3 ? 0.95 : 0.3;
      const o = tone(t + i * 0.34, long, 'sawtooth', hz(n), hz(n) * (i === 3 ? 0.95 : 0.985), 0.12);
      if (i === 3) { const v = ctx.createOscillator(); v.frequency.value = 6; const g = ctx.createGain(); g.gain.value = 7; v.connect(g).connect(o.frequency); v.start(t); v.stop(t + 3); }
    }),
    sob: (t, { who = 'lady', many = 4, every = 0.42 } = {}) => {
      for (let i = 0; i < many; i += 1) syllable(t + i * every, 0.3, i % 2 ? 'hoo' : 'haw', VOICES[who], VOICES[who].pitch * (1.35 - 0.06 * i), 0.2);
    },
    pant: (t, { many = 5, every = 0.38 } = {}) => {
      for (let i = 0; i < many; i += 1) hiss(t + i * every, 0.26, 'bandpass', i % 2 ? 1300 : 800, i % 2 ? 800 : 1300, 0.17, 1.3, [[0.1, 0.17], [0.26, 0]]);
    },
    gasp: (t) => { hiss(t, 0.35, 'bandpass', 700, 2600, 0.3, 1.4, [[0.28, 0.3], [0.35, 0]]); },
    ahh: (t, { long = 2 } = {}) => [55, 62, 67, 71].forEach((n, i) => {
      const [f1, f2] = VOWELS.a;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz(n + 5) * (1 + 0.003 * (i - 1.5));
      const out = env(t, [[0.5, 0.11], [long * 0.7, 0.1], [long, 0]]);
      for (const f of [f1, f2]) { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 5; o.connect(b).connect(out); }
      o.start(t);
      o.stop(t + long + 0.05);
    }),
    chug: (t, { long = 3, every = 0.14, level = 0.3 } = {}) => { // a tractor
      for (let at = 0, i = 0; at < long; at += every, i += 1) { tone(t + at, 0.08, 'triangle', i % 4 ? 84 : 104, 46, level); hiss(t + at, 0.05, 'lowpass', 700, 200, level * 0.5); }
    },
    crackle: (t, { long = 3, level = 0.16 } = {}) => {
      hiss(t, long, 'lowpass', 420, 520, level, 0.5, [[0.4, level], [long - 0.4, level], [long, 0]]);
      for (let i = 0; i < long * 11; i += 1) hiss(t + chance(i * 7 + long) * long, 0.02 + 0.02 * chance(i), 'bandpass', 1400 + chance(i * 3) * 2600, 900, level * (0.6 + chance(i * 5)), 3);
    },
    clang: (t, { level = 0.12 } = {}) => {
      for (const [m, l] of [[1, 1], [1.48, 0.8], [2.13, 0.7], [3.17, 0.5]]) tone(t, 1.3 / m, 'square', 196 * m, 194 * m, level * l);
      hiss(t, 0.12, 'bandpass', 2600, 900, level * 3, 0.8);
    },
    siren: (t, { long = 3, level = 0.05 } = {}) => { for (let at = 0, i = 0; at < long; at += 0.45, i += 1) tone(t + at, 0.45, 'triangle', i % 2 ? 960 : 640, i % 2 ? 640 : 960, level); },
    march: (t, { bars = 2, level = 0.2 } = {}) => { // a snare drum
      for (let b = 0; b < bars; b += 1) [0, 0.22, 0.33, 0.44, 0.66, 0.77, 0.825, 0.88, 0.99, 1.1].forEach((d, i) => { hiss(t + b * 1.32 + d, 0.09, 'highpass', 1500, 2400, i % 3 ? level * 0.55 : level, 0.7); tone(t + b * 1.32 + d, 0.05, 'triangle', 210, 150, level * 0.6); });
    },
    boo: (t, { long = 1.6, level = 0.15 } = {}) => {
      for (let i = 0; i < 9; i += 1) syllable(t + chance(i * 7) * 0.3, long * (0.7 + 0.3 * chance(i)), 'boo', VOICES.fan2, 120 + chance(i * 3) * 130, level);
    },
    bang: (t, { level = 0.5 } = {}) => { hiss(t, 0.35, 'lowpass', 5200, 240, level, 0.6); tone(t, 0.25, 'triangle', 150, 38, level); hiss(t + 0.12, 0.9, 'lowpass', 900, 160, level * 0.25, 0.5); },
    burp: (t, { level = 0.3 } = {}) => { for (let i = 0; i < 26; i += 1) tone(t + i * 0.034, 0.05, 'sawtooth', 92 + 26 * chance(i) + 30 * Math.sin(i / 8), 58, level * (0.5 + 0.5 * chance(i * 3)) * (1 - i / 34)); },
    ufo: (t, { long = 3, level = 0.07 } = {}) => { for (let at = 0, i = 0; at < long; at += 0.16, i += 1) { tone(t + at, 0.2, 'sine', 520 + 180 * Math.sin(i * 1.1), 520 + 180 * Math.sin((i + 1) * 1.1), level); tone(t + at, 0.2, 'triangle', 131, 128, level * 0.8); } },
    angel: (t, { long = 2, level = 0.05 } = {}) => { // a light from above, for Trusty
      [60, 64, 67, 72, 76, 79].forEach((note, i) => { const hz = 440 * 2 ** ((note - 69) / 12); tone(t + i * 0.07, long, 'triangle', hz, hz, level); tone(t + i * 0.07, long, 'sine', hz * 2.005, hz * 2.005, level * 0.6); });
    },
    lick: (t, { level = 0.3 } = {}) => { hiss(t, 0.3, 'bandpass', 500, 2400, level, 4); tone(t + 0.05, 0.22, 'sine', 240, 620, level * 0.4); },
    flap: (t, { many = 4, every = 0.42, level = 0.22 } = {}) => { for (let i = 0; i < many; i += 1) hiss(t + i * every, 0.26, 'bandpass', 300, 900, level, 0.9, [[0.12, level], [0.26, 0]]); },
    // A fairground organ: oom-pah-pah under a tune
    carnival: (t, { bars = 4, beat = 0.24, level = 0.085 } = {}) => {
      const low = [48, 43, 48, 43, 53, 48, 43, 48];
      const high = [[64, 67], [62, 65], [64, 67], [62, 65], [65, 69], [64, 67], [62, 65], [64, 67]];
      const tune = [76, 79, 84, 83, 81, 79, 76, 79, 84, 86, 83, 79, 81, 84, 89, 88, 84, 79, 77, 74, 71, 72, 76, 72];
      for (let b = 0; b < bars; b += 1) {
        const at = t + b * 3 * beat;
        tone(at, beat * 0.9, 'triangle', hz(low[b % 8]), hz(low[b % 8]), level * 2.6);
        for (const i of [1, 2]) for (const n of high[b % 8]) tone(at + i * beat, beat * 0.5, 'square', hz(n), hz(n), level * 0.35);
        for (let i = 0; i < 3; i += 1) { const n = tune[(b * 3 + i) % tune.length]; tone(at + i * beat, beat * 0.85, 'square', hz(n), hz(n), level * 0.55); tone(at + i * beat, beat * 0.85, 'sine', hz(n + 12), hz(n + 12), level * 0.5); }
      }
    },
  };

  return {
    noises: Object.keys(NOISES),
    start,
    stop,
    speak,
    play(name, options) {
      if (!NOISES[name]) throw new Error(`No sound called "${name}"`);
      if (ctx) NOISES[name](ctx.currentTime + 0.02, options);
    },
    pause: () => ctx?.suspend(),
    quiet(on) {
      quiet = on;
      if (ctx) master.gain.setTargetAtTime(on ? 0 : LOUD, ctx.currentTime, 0.02);
    },
  };
}

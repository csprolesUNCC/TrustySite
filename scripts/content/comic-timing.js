// How long everything in an animated comic takes: pure, so the tests can check an episode without a browser.
// Speech is timed a syllable at a time. The same syllables move the mouths, write the words into the bubbles, set
// the captions and make the voices, so all four stay together.

export const FLY = 0.85; // the camera's flight from the last panel, which every scene starts with
export const SKETCH = { from: 0.3, to: 1.1 }; // the pencil sketching a scene in
const FIRST_WORD = 1.25;
const SYLLABLE = 0.17;
const WORD_GAP = 0.05;
const LINE_GAP = 0.1;
const DOT = 0.42; // a line with nothing to say in it ("." in a silence)

/** A word in speakable bits: "snickerdoodle" is sni-cke-rdoo-dle. */
export function syllables(word) {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return [];
  const bits = clean.match(/[^aeiouy]*[aeiouy]+(?:[^aeiouy]+$)?/g) ?? [clean];
  // A silent e at the end ("horse", "like") belongs to the bit before it; "-le" and "-ye" don't.
  const last = bits[bits.length - 1];
  if (bits.length > 1 && /[^aeiouyl]e[sd]?$/.test(last)) bits.splice(-2, 2, bits[bits.length - 2] + last);
  return bits;
}

/** One speech, from `start`: when each piece of handwriting is written, and when each syllable is said. */
export function timeSpeech(line, start) {
  const rate = line.rate ?? 1;
  const parts = [];
  const said = [];
  let t = start;
  for (const [piece, text] of Object.entries(line.lines)) {
    const from = t;
    for (const word of text.split(/\s+/)) {
      for (const bit of syllables(word)) {
        const drawl = Math.max(0, (bit.match(/([aeiouy])\1+/)?.[0].length ?? 1) - 2); // "Waaaaa"
        const d = (SYLLABLE * (1 + drawl * 0.8)) / rate;
        said.push({ t, d, bit });
        t += d;
      }
      t += WORD_GAP / rate;
    }
    if (!said.some((s) => s.t >= from)) t += DOT / rate;
    parts.push({ piece, text, from, to: t });
    t += LINE_GAP / rate;
  }
  const end = t - LINE_GAP / rate;
  return { ...line, start, end, parts, said, text: line.caption ?? parts.map((p) => p.text).join(' ') };
}

/** What someone says, for a scene's `say`: 'Is that who I|think it is?' is the next two pieces of handwriting (t1, t2). */
export const says = (who, words, more = {}) => ({ who, words: words.split('|'), ...more });

/** Every scene with its speeches and sounds timed, and when it starts in the whole episode. */
export function buildTimeline(scenes) {
  let at = 0;
  const timed = scenes.map((scene, i) => {
    let from = scene.wait ?? FIRST_WORD;
    let written = 0;
    const speech = (scene.say ?? []).map((line, k) => {
      const lines = line.lines ?? Object.fromEntries(line.words.map((words) => [`t${written += 1}`, words]));
      const one = timeSpeech({ ...line, lines }, line.at ?? (k ? from + (line.after ?? 0.45) : from));
      from = one.end;
      return one;
    });
    const dur = Math.max(scene.dur ?? 2.6, speech.length ? from + (scene.hold ?? 0.9) : 0);
    const sounds = (typeof scene.sounds === 'function' ? scene.sounds(speech) : scene.sounds ?? [])
      .map(([t, name, options]) => ({ t, name, options }))
      .sort((a, b) => a.t - b.t);
    const camera = typeof scene.camera === 'function' ? scene.camera(speech) : scene.camera;
    const out = { ...scene, i, speech, sounds, camera, start: at, dur };
    at += dur;
    return out;
  });
  return { scenes: timed, total: at };
}

/** How open a mouth is, 0 to 1. */
export function mouthAt(speech, t) {
  if (t < speech.start || t > speech.end) return 0;
  const s = speech.said.find((x) => t >= x.t && t < x.t + x.d);
  return s ? Math.sin((Math.PI * (t - s.t)) / s.d) ** 0.6 : 0;
}

export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (k) => { const x = clamp(k); return x * x * (3 - 2 * x); };
/** Past the end and back again: how a bubble pops up. */
export const pop = (k) => { const x = clamp(k) - 1; return 1 + 2.6 * x ** 3 + 1.6 * x ** 2; };
/** Down, with a couple of bounces: how something dropped lands. */
export const bounce = (k) => {
  let x = clamp(k);
  if (x < 1 / 2.75) return 7.5625 * x * x;
  if (x < 2 / 2.75) { x -= 1.5 / 2.75; return 7.5625 * x * x + 0.75; }
  if (x < 2.5 / 2.75) { x -= 2.25 / 2.75; return 7.5625 * x * x + 0.9375; }
  x -= 2.625 / 2.75;
  return 7.5625 * x * x + 0.984375;
};
/** The same "random" number every time for the same n, 0 to 1. */
export const chance = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

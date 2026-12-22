// Plays an animated comic episode: the original pencil drawings, cut into pieces by tools/comics/cut.py, moving on
// their own notebook pages. A scene is one panel. The camera flies to it, a pencil sketches it in, it comes alive,
// and it stays on the page when the camera moves on.
//
// What's on screen depends only on the time, so pausing, skipping and the seek bar all just work: draw(T) works out
// the scene, asks comic-pose.js where every piece of it is at that moment, and draws it. The episodes are in scripts/content/toons/, the sounds in comic-sound.js.
import { h } from '/scripts/core/site.js';
import { mute } from '/scripts/games/game-kit.js';
import { createSound } from '/scripts/content/comic-sound.js';
import { WOBBLE_FPS, pose } from '/scripts/content/comic-pose.js';
import { FLY, SKETCH, buildTimeline, clamp, lerp, smooth, chance } from '/scripts/content/comic-timing.js';

const DESK = '#1e1f23';
const PAPER = '#fdfbf4';
const INK = '#1e1e23';
const PAGE_GAP = 90; // between pages on the desk, in page pixels
const WOBBLES = 3; // versions of every line, swapped a few times a second so the drawing looks alive

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error(`Couldn't load ${src}`));
  img.src = src;
});

function canvasOf(w, ht) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(ht));
  return c;
}

/** The same sheet of pieces as if someone had traced it again: every line a hair off. */
function retrace(img, n) {
  const w = img.naturalWidth;
  const ht = img.naturalHeight;
  const off = (x, k) => 1.1 * Math.sin(x * 0.021 + n * 2.1 + k) + 0.8 * Math.sin(x * 0.053 + n * 4.3 + k * 2) + 0.5 * Math.sin(x * 0.13 + n * 1.7);
  const once = canvasOf(w, ht);
  const a = once.getContext('2d');
  for (let x = 0; x < w; x += 8) a.drawImage(img, x, 0, 8, ht, x, off(x, 0), 8, ht);
  const twice = canvasOf(w, ht);
  const b = twice.getContext('2d');
  for (let y = 0; y < ht; y += 8) b.drawImage(once, 0, y, w, 8, off(y, 5), y, w, 8);
  return twice;
}

/** Strokes of a colored pencil, to fill the sea with. */
function pencilFill(ctx, color) {
  const c = canvasOf(48, 48);
  const p = c.getContext('2d');
  p.strokeStyle = color;
  p.lineCap = 'round';
  for (let i = -48; i < 96; i += 6) {
    p.globalAlpha = 0.5 + 0.4 * chance(((i % 48) + 48) % 48);
    p.lineWidth = 3.4;
    p.beginPath();
    p.moveTo(i, 50);
    p.lineTo(i + 52, -2);
    p.stroke();
  }
  const fill = ctx.createPattern(c, 'repeat');
  fill.setTransform(new DOMMatrix().scale(0.7));
  return fill;
}

const boxOf = (points) => {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

/** Everything that draws: the pages, the camera and the scene that's playing. */
function createStage(canvas, episode, timeline, art, still) {
  const ctx = canvas.getContext('2d');
  const layer = canvasOf(1, 1); // the scene on its own, while the pencil is still sketching it in
  const lctx = layer.getContext('2d');
  const sea = pencilFill(ctx, '#5a9fd8');
  const { base } = episode;

  const pages = Object.entries(art.pages).map(([n, page], i, all) => ({
    ...page,
    n: Number(n),
    x: all.slice(0, i).reduce((x, [, p]) => x + p.size[0] + PAGE_GAP, 0),
    img: null,
    drawn: null, // how much of the page is drawn so far
    upTo: -1,
  }));
  const pageOf = Object.fromEntries(pages.map((p) => [p.n, p]));
  const desk = [0, 0, pages.at(-1).x + pages.at(-1).size[0], Math.max(...pages.map((p) => p.size[1]))];

  const scenes = timeline.scenes.map((scene, i) => {
    const a = art.scenes[i];
    const page = pageOf[a.page];
    const box = boxOf(a.panel);
    const mid = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    // A little more than the panel, so its border is inside
    const grow = ([x, y]) => [x + Math.sign(x - mid[0]) * 3.5, y + Math.sign(y - mid[1]) * 3.5];
    return { ...scene, ...a, page, box, mid, edge: a.panel.map(grow), sheets: null, loading: null };
  });

  // ---- Loading: the scene that's playing and the ones just after it ----
  function load(i) {
    const scene = scenes[i];
    if (!scene) return null;
    scene.loading ??= Promise.all([
      loadImage(`${base}/scene-${i}.webp`),
      scene.page.img ? null : loadImage(`${base}/page-${scene.page.n}.webp`),
      scene.borrow === undefined ? null : loadImage(`${base}/scene-${scene.borrow}.webp`),
    ]).then(([sheet, page, borrowed]) => {
      if (page) scene.page.img = page;
      scene.borrowed = borrowed;
      scene.sheets = still ? [sheet] : Array.from({ length: WOBBLES }, (_, n) => retrace(sheet, n));
    }).catch((err) => { scene.loading = null; throw err; });
    return scene.loading;
  }
  const ready = (i) => Boolean(scenes[i]?.sheets);
  function keep(i) { // let go of the sheets nobody's looking at: each is a few megabytes unpacked
    scenes.forEach((scene, k) => {
      if (scene.sheets && (k < i - 1 || k > i + 2)) { scene.sheets = null; scene.loading = null; scene.borrowed = null; }
    });
  }

  // ---- Size ----
  let W = 1;
  let H = 1;
  let dpr = 1;
  function resize() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, r.width);
    H = Math.max(1, r.height);
    dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(3.2e6 / (W * H)));
    canvas.width = layer.width = Math.round(W * dpr);
    canvas.height = layer.height = Math.round(H * dpr);
  }

  // ---- The camera: a rectangle that has to be in view, on the desk ----
  const onDesk = (scene, r) => [r[0] + scene.page.x, r[1], r[2] + scene.page.x, r[3]];
  const around = (r, m) => { const by = m * Math.max(r[2] - r[0], r[3] - r[1]); return [r[0] - by, r[1] - by, r[2] + by, r[3] + by]; };
  function shotAt(scene, t) {
    const shots = [{ t: 0, r: around(scene.box, 0.02), d: FLY }, ...(scene.camera ?? [])];
    let r = null;
    for (const shot of shots) {
      if (t < shot.t && r) break;
      const to = onDesk(scene, shot.r);
      r = r ? mix(r, to, smooth((t - shot.t) / (shot.d ?? 0.7))) : to;
    }
    return r;
  }
  function mix(a, b, k) {
    if (k <= 0) return a;
    if (k >= 1) return b;
    // Middles go straight, sizes in proportion, and a long flight rises over the desk on the way.
    const size = (r) => [r[2] - r[0], r[3] - r[1]];
    const [aw, ah] = size(a);
    const [bw, bh] = size(b);
    const cx = lerp((a[0] + a[2]) / 2, (b[0] + b[2]) / 2, k);
    const cy = lerp((a[1] + a[3]) / 2, (b[1] + b[3]) / 2, k);
    const far = Math.hypot((a[0] + a[2] - b[0] - b[2]) / 2, (a[1] + a[3] - b[1] - b[3]) / 2) / Math.max(aw, bw);
    const rise = 1 + Math.min(0.9, Math.max(0, far - 0.8) * 0.3) * Math.sin(Math.PI * k);
    const w = Math.exp(lerp(Math.log(aw), Math.log(bw), k)) * rise;
    const ht = Math.exp(lerp(Math.log(ah), Math.log(bh), k)) * rise;
    return [cx - w / 2, cy - ht / 2, cx + w / 2, cy + ht / 2];
  }
  function view(i, t, shake) {
    const scene = scenes[i];
    let r = shotAt(scene, t);
    let tilt = still ? 0 : (chance(i) - 0.5) * 0.022;
    if (i && !still && !scene.cut && t < FLY) {
      const k = smooth(t / FLY);
      r = mix(shotAt(scenes[i - 1], scenes[i - 1].dur), r, k);
      tilt = lerp((chance(i - 1) - 0.5) * 0.022, tilt, k);
    }
    const push = still ? 1 : 1 + 0.045 * smooth((t - FLY) / Math.max(1, scene.dur - FLY)) * smooth(t / FLY);
    const zoom = Math.min(W / (r[2] - r[0]), H / (r[3] - r[1])) * push;
    return { cx: (r[0] + r[2]) / 2 + shake[0], cy: (r[1] + r[3]) / 2 + shake[1], zoom, tilt };
  }
  const aim = (c, cam, dx = 0) => {
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.translate(W / 2, H / 2);
    c.rotate(cam.tilt);
    c.scale(cam.zoom, cam.zoom);
    c.translate(dx - cam.cx, -cam.cy);
  };

  // ---- Paper ----
  const trace = (c, points) => { c.beginPath(); points.forEach(([x, y], n) => (n ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
  function drawPage(page, cam) {
    const [w, ht] = page.size;
    aim(ctx, cam, page.x);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(7, 9, w, ht);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, w, ht);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#cfddef';
    ctx.beginPath();
    for (const [l, r] of page.rules) { ctx.moveTo(0, l); ctx.lineTo(w, r); }
    ctx.stroke();
    ctx.strokeStyle = '#f0a3ac';
    ctx.beginPath();
    ctx.moveTo(page.margin, 0);
    ctx.lineTo(page.margin, ht);
    ctx.stroke();
    ctx.fillStyle = DESK;
    for (const y of [0.115, 0.5, 0.885]) { ctx.beginPath(); ctx.arc(page.margin * 0.62, y * ht, 13, 0, Math.PI * 2); ctx.fill(); }
  }
  /** What's been played already stays on the page. */
  function drawPlayed(page, i, cam) {
    if (!page.img) return;
    if (page.upTo !== i) {
      page.drawn ??= canvasOf(page.img.naturalWidth, page.img.naturalHeight);
      const c = page.drawn.getContext('2d');
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, page.drawn.width, page.drawn.height);
      const k = art.pageScale;
      for (const scene of scenes) {
        if (scene.page !== page || scene.i >= i) continue;
        c.save();
        c.setTransform(k, 0, 0, k, 0, 0);
        trace(c, scene.edge);
        c.clip();
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.drawImage(page.img, 0, 0);
        c.restore();
      }
      page.upTo = i;
    }
    aim(ctx, cam, page.x);
    ctx.drawImage(page.drawn, 0, 0, page.size[0], page.size[1]);
  }

  // ---- A scene ----
  const move = (c, m, at) => {
    if (!m.x && !m.y && !m.rot && (m.sx ?? 1) === 1 && (m.sy ?? 1) === 1) return;
    const [ax, ay] = m.at ?? at;
    c.translate(ax + (m.x ?? 0), ay + (m.y ?? 0));
    if (m.rot) c.rotate(m.rot);
    c.scale(m.sx ?? 1, m.sy ?? 1);
    c.translate(-ax, -ay);
  };
  function drawScene(c, scene, { poses, marks }, t, cam) {
    const under = marks.filter((m) => m.under);
    const over = marks.filter((m) => !m.under);
    const place = () => aim(c, cam, scene.page.x);
    const stroke = () => { c.strokeStyle = INK; c.fillStyle = INK; c.lineWidth = 2.4; c.lineCap = 'round'; c.lineJoin = 'round'; c.globalAlpha = 1; };
    place();
    if (scene.water) {
      const { from = scene.box[0], to = scene.box[2], y, amp = 0, len = 40, speed = 2.4 } = scene.water;
      c.save();
      trace(c, scene.edge);
      c.clip();
      c.beginPath();
      c.moveTo(from, scene.box[3] + 20);
      for (let x = from; x <= to; x += 6) c.lineTo(x, y + (still ? 0 : amp * Math.sin((x / len) * 2 * Math.PI + t * speed)));
      c.lineTo(to, scene.box[3] + 20);
      c.closePath();
      c.globalAlpha = 0.3;
      c.fillStyle = sea;
      c.fill();
      c.restore();
    }
    for (const mark of under) { place(); c.save(); trace(c, scene.edge); c.clip(); stroke(); mark.fn(c); c.restore(); }
    const f = still ? 0 : Math.floor(t * WOBBLE_FPS) % scene.sheets.length;
    for (const it of [...poses.values()].sort((a, b) => b.under - a.under)) {
      if (it.alpha <= 0 || it.show <= 0) continue;
      const own = !it.src.startsWith('+');
      const from = own ? scene : { ...art.scenes[scene.borrow], sheets: [scene.borrowed] };
      const sheet = own ? from.sheets[f] : scene.borrowed;
      const [x, y, w, ht, px, py] = from.pieces[own ? it.src : it.src.slice(1)];
      const k = from.scale;
      const middle = [px + w / k / 2, py + ht / k / 2];
      place();
      c.save();
      if (it.clip) { trace(c, scene.edge); c.clip(); }
      for (let g = it.groups.length - 1; g >= 0; g -= 1) move(c, it.groups[g], middle);
      move(c, it, middle);
      c.globalAlpha = it.alpha;
      if (it.wave) {
        const { amp, len = 40, speed = 2.4 } = it.wave;
        const step = 4 * k;
        for (let sx = 0; sx < w; sx += step) {
          const sw = Math.min(step, w - sx);
          c.drawImage(sheet, x + sx, y, sw, ht, px + sx / k, py + amp * Math.sin(((px + sx / k) / len) * 2 * Math.PI + t * speed), sw / k + 0.15, ht / k);
        }
      } else {
        const m = 1.5; // the retraced lines stray a little outside their box
        const sw = w * it.show;
        c.drawImage(sheet, x - m * k, y - m * k, sw + 2 * m * k * (it.show === 1 ? 1 : 0.5), ht + 2 * m * k, px - m, py - m, sw / k + 2 * m * (it.show === 1 ? 1 : 0.5), ht / k + 2 * m);
      }
      c.restore();
    }
    for (const mark of over) { place(); c.save(); trace(c, scene.edge); c.clip(); stroke(); mark.fn(c); c.restore(); }
  }

  // ---- The pencil that sketches a scene in ----
  function scribble(scene) {
    const [x0, y0, x1, y1] = around(scene.box, 0.05);
    const rows = 9;
    const gap = (y1 - y0) / rows;
    const points = [];
    for (let n = 0; n <= rows; n += 1) {
      points.push([n % 2 ? x1 : x0, y0 + n * gap - (n % 2 ? gap * 0.7 : 0)]);
    }
    let long = 0;
    const at = points.map((pt, n) => { if (n) long += Math.hypot(pt[0] - points[n - 1][0], pt[1] - points[n - 1][1]); return long; });
    return { points, at, long, wide: gap * 2.6 };
  }
  function pencilAt({ points, at, long }, k) {
    const want = k * long;
    const n = Math.max(1, at.findIndex((d) => d >= want));
    const f = (want - at[n - 1]) / (at[n] - at[n - 1] || 1);
    return [lerp(points[n - 1][0], points[n][0], f), lerp(points[n - 1][1], points[n][1], f)];
  }
  function drawPencil(x, y, zoom) {
    const u = Math.max(1, 92 / zoom / 26); // about the same size on any screen
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.62);
    ctx.scale(u, u);
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    const part = (color, points) => { ctx.fillStyle = color; trace(ctx, points); ctx.fill(); ctx.stroke(); };
    part('#f6d9a8', [[0, 0], [6, -2.6], [6, 2.6]]);
    part(INK, [[0, 0], [2.1, -0.9], [2.1, 0.9]]);
    part('#ffd02e', [[6, -2.6], [22, -2.6], [22, 2.6], [6, 2.6]]);
    part('#b9bdc4', [[22, -2.6], [24, -2.6], [24, 2.6], [22, 2.6]]);
    part('#f39aa5', [[24, -2.6], [27.5, -2.2], [27.5, 2.2], [24, 2.6]]);
    ctx.restore();
  }

  /** Draw the moment T. False while that scene's pictures are still loading. */
  function draw(T) {
    const end = timeline.total;
    const i = Math.max(0, scenes.findLastIndex((x) => x.start <= Math.min(T, end - 0.001)));
    const scene = scenes[i];
    const t = Math.min(T, end) - scene.start;
    const now = ready(i) ? pose(scene, t, still) : null;
    let cam = view(i, t, now?.shake ?? [0, 0]);
    // After the last scene: back up until all the pages are in view
    const out = smooth((T - end) / 1.6);
    if (out > 0) {
      const all = around(desk, 0.05);
      const zoom = Math.min(W / (all[2] - all[0]), H / (all[3] - all[1]));
      cam = { cx: lerp(cam.cx, (all[0] + all[2]) / 2, out), cy: lerp(cam.cy, (all[1] + all[3]) / 2, out), zoom: Math.exp(lerp(Math.log(cam.zoom), Math.log(zoom), out)), tilt: cam.tilt * (1 - out) };
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = DESK;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const flying = i > 0 && !still && !scene.cut && t < FLY && ready(i - 1);
    for (const page of pages) {
      drawPage(page, cam);
      drawPlayed(page, out > 0.5 ? scenes.length : flying ? i - 1 : i, cam);
    }
    if (flying) { // the last scene settles back into the page
      const last = scenes[i - 1];
      const k = smooth(t / FLY);
      onLayer(() => drawScene(lctx, last, pose(last, last.dur + t), last.dur + t, cam));
      ctx.globalAlpha = 1 - k;
      ctx.drawImage(layer, 0, 0);
      aim(ctx, cam, last.page.x);
      ctx.save();
      trace(ctx, last.edge);
      ctx.clip();
      ctx.globalAlpha = k;
      if (last.page.img) ctx.drawImage(last.page.img, 0, 0, last.page.size[0], last.page.size[1]);
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // Everything but this panel in the shade
    const shade = i ? 0.62 * (1 - out) : 0;
    if (shade > 0) {
      const from = flying ? scenes[i - 1] : null;
      const k = from ? smooth(t / FLY) : 1;
      for (const [who, a] of [[from, 1 - k], [scene, k]]) {
        if (!who || a <= 0) continue;
        aim(ctx, cam, who.page.x);
        const far = 9000;
        ctx.beginPath();
        ctx.rect(-far, -far, far * 2, far * 2);
        who.edge.forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = `rgba(18,19,23,${shade * a})`;
        ctx.fill('evenodd');
      }
    }
    if (!now || out > 0.5) return Boolean(now);

    const sketching = !still && !scene.cut && t < SKETCH.to;
    const k = sketching ? clamp((t - SKETCH.from) / (SKETCH.to - SKETCH.from)) : 1;
    if (!sketching) { drawScene(ctx, scene, now, t, cam); return true; }
    if (k <= 0) return true;
    const path = scribble(scene);
    onLayer(() => {
      drawScene(lctx, scene, now, t, cam);
      lctx.globalCompositeOperation = 'destination-in';
      aim(lctx, cam, scene.page.x);
      lctx.globalAlpha = 1;
      lctx.strokeStyle = '#000';
      lctx.lineWidth = path.wide;
      lctx.lineCap = 'round';
      lctx.lineJoin = 'round';
      lctx.setLineDash([path.long * k, path.long * 2]);
      lctx.beginPath();
      path.points.forEach(([x, y], n) => (n ? lctx.lineTo(x, y) : lctx.moveTo(x, y)));
      lctx.stroke();
      lctx.setLineDash([]);
      lctx.globalCompositeOperation = 'source-over';
    });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer, 0, 0);
    aim(ctx, cam, scene.page.x);
    drawPencil(...pencilAt(path, k), cam.zoom);
    return true;
  }
  function onLayer(paint) {
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.globalAlpha = 1;
    lctx.clearRect(0, 0, layer.width, layer.height);
    paint();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  return { draw, load, ready, keep, resize };
}

/** A shape filled in, and lines that aren't. */
const icon = ([path, lines]) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const [d, fill] of [[path, 'currentColor'], [lines, 'none']]) {
    if (!d) continue;
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', fill);
    svg.append(p);
  }
  return svg;
};
const ICONS = {
  play: ['M7 4.5v15l12.5-7.5z'],
  pause: ['M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z'],
  back: ['M6 5h2.6v14H6zM19 5v14l-9.5-7z'],
  next: ['M15.4 5H18v14h-2.6zM5 5v14l9.5-7z'],
  loud: ['M4 9v6h4l5 4.5V4.5L8 9z', 'M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12'],
  quiet: ['M4 9v6h4l5 4.5V4.5L8 9z', 'M16 9.5l5 5M21 9.5l-5 5'],
};
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/**
 * The player's dialog. `load` gives the episode (a module from scripts/content/toons/); `onRead` opens the comic
 * itself and `onClose` is told when the player wants to close.
 */
export function createPlayer({ title, label, load, onRead, onClose }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sound = createSound();
  let stage = null;
  let timeline = null;
  let T = 0;
  let playing = false;
  let lastFrame = 0;
  let raf = 0;
  let shown = null; // the caption on screen

  const canvas = h('canvas', { class: 'toon-canvas', 'aria-hidden': 'true' });
  const bigPlay = h('button', { type: 'button', class: 'toon-start btn btn-highlight btn-lg', hidden: true, onclick: () => play() }, '▶ Play');
  const status = h('p', { class: 'toon-status', role: 'status' }, 'Sharpening the pencils…');
  const caption = h('p', { class: 'toon-caption', 'aria-live': 'polite' });
  const button = (name, does, onclick) => h('button', { type: 'button', class: 'toon-btn', 'aria-label': does, title: does, onclick }, icon(ICONS[name]));
  const playBtn = button('play', 'Play', () => toggle());
  const backBtn = button('back', 'Previous panel', () => step(-1));
  const nextBtn = button('next', 'Next panel', () => step(1));
  const muteBtn = button('loud', 'Mute', () => { mute.on = !mute.on; showMute(); });
  const bar = h('input', { type: 'range', class: 'toon-bar', min: '0', max: '1', step: '0.05', value: '0', 'aria-label': 'Where in the episode' });
  const time = h('span', { class: 'toon-time', 'aria-hidden': 'true' }, '0:00');
  const closeBtn = h('button', { type: 'button', class: 'btn btn-outline btn-sm', onclick: () => onClose() }, '✕ Close');
  const readBtn = h('button', { type: 'button', class: 'btn btn-outline btn-sm', onclick: () => onRead() }, 'Read', h('span', { class: 'btn-label' }, ' the comic'));
  const endCard = h('div', { class: 'toon-end', hidden: true },
    h('p', null, 'To be continued…'),
    h('div', { class: 'btn-row' },
      h('button', { type: 'button', class: 'btn btn-highlight', onclick: () => { seek(0); play(); } }, 'Watch it again'),
      h('button', { type: 'button', class: 'btn btn-outline', onclick: () => onRead() }, 'Read the comic')));
  const dialog = h('dialog', { class: 'reader toon', 'aria-labelledby': 'toon-title' },
    h('div', { class: 'reader-bar' },
      h('div', null, closeBtn),
      h('h2', { class: 'reader-title', id: 'toon-title' }, title, h('small', null, label)),
      h('div', { class: 'reader-nav' }, readBtn)),
    h('div', { class: 'toon-stage' }, canvas, status, bigPlay, endCard),
    caption,
    h('div', { class: 'toon-controls' }, backBtn, playBtn, nextBtn, bar, time, muteBtn));
  document.body.append(dialog);

  function showMute() {
    const quiet = mute.on;
    muteBtn.replaceChildren(icon(ICONS[quiet ? 'quiet' : 'loud']));
    muteBtn.setAttribute('aria-label', quiet ? 'Unmute' : 'Mute');
    muteBtn.title = quiet ? 'Unmute' : 'Mute';
    sound.quiet(quiet);
  }
  function showPlaying() {
    playBtn.replaceChildren(icon(ICONS[playing ? 'pause' : 'play']));
    playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    playBtn.title = playing ? 'Pause' : 'Play';
  }

  const sceneAt = (t) => Math.max(0, timeline.scenes.findLastIndex((s) => s.start <= t + 0.0005));
  const END = 1.7; // the camera backing away from the last panel

  function show() {
    const i = sceneAt(Math.min(T, timeline.total - 0.01));
    canvas.dataset.scene = stage.draw(T) ? i : 'loading'; // the smoke test waits for this
    const scene = timeline.scenes[i];
    const t = T - scene.start;
    const line = T >= timeline.total ? null : scene.speech.findLast((s) => t >= s.start - 0.1);
    const key = line ? `${i}:${scene.speech.indexOf(line)}` : scene.sign && T < timeline.total ? `${i}` : '';
    if (key !== shown) {
      shown = key;
      if (line) caption.replaceChildren(h('span', null, h('b', null, `${timeline.names[line.who] ?? line.who}: `), line.text));
      else caption.replaceChildren(scene.sign && key ? h('i', null, scene.sign) : '');
    }
    bar.value = String(Math.min(T, timeline.total));
    bar.setAttribute('aria-valuetext', `Panel ${i} of ${timeline.scenes.length - 1}, ${clock(T)}`);
    time.textContent = `${clock(Math.min(T, timeline.total))} / ${clock(timeline.total)}`;
    backBtn.disabled = T < 0.5;
    nextBtn.disabled = i >= timeline.scenes.length - 1;
  }

  /** Everything that should be heard between two moments. */
  function hear(from, to) {
    for (const scene of timeline.scenes) {
      if (scene.start > to || scene.start + scene.dur < from) continue;
      const a = from - scene.start;
      const b = to - scene.start;
      if (!still && !scene.cut && a <= SKETCH.from && b > SKETCH.from) sound.play('scribble');
      for (const line of scene.speech) {
        if (line.bubble && a <= line.start - 0.28 && b > line.start - 0.28) sound.play('pop');
        if (a <= line.start && b > line.start) sound.speak(line);
      }
      for (const cue of scene.sounds) if (a <= cue.t && b > cue.t) sound.play(cue.name, cue.options);
    }
  }

  function frame(now) {
    raf = 0;
    if (!playing) return;
    const i = sceneAt(Math.min(T, timeline.total - 0.01));
    if (stage.ready(i)) {
      status.hidden = true;
      const dt = Math.min(0.1, (now - lastFrame) / 1000);
      const from = T;
      T = Math.min(timeline.total + END, T + dt);
      hear(from, T);
      get(sceneAt(Math.min(T, timeline.total - 0.01)));
    } else {
      status.hidden = false; // still loading this one: the clock waits for it
      get(i);
    }
    lastFrame = now;
    show();
    if (T >= timeline.total + (still ? 0 : END)) { finish(); return; }
    raf = requestAnimationFrame(frame);
  }
  let asked = -1;
  function get(i) {
    if (i === asked) return;
    asked = i;
    stage.keep(i);
    (async () => {
      for (const k of [i, i + 1, i + 2]) {
        if (asked !== i) return;
        await stage.load(k);
        if (!playing && k === i) show();
      }
    })().catch(() => { asked = -1; fail(); });
  }
  function fail() {
    pause();
    status.hidden = false;
    status.textContent = "This panel didn't load. Check your connection and press play to try again.";
  }

  function play() {
    if (!stage || playing) return;
    if (T >= timeline.total) T = 0;
    playing = true;
    asked = -1;
    status.textContent = 'Sharpening the pencils…';
    endCard.hidden = true;
    bigPlay.hidden = true;
    sound.start();
    showPlaying();
    lastFrame = performance.now();
    raf ||= requestAnimationFrame(frame);
  }
  function pause() {
    playing = false;
    sound.pause();
    showPlaying();
  }
  const toggle = () => (playing ? pause() : play());
  function finish() {
    playing = false;
    showPlaying();
    endCard.hidden = false;
    if (!dialog.contains(document.activeElement) || document.activeElement === playBtn) endCard.querySelector('button').focus();
  }
  function seek(t) {
    if (!stage) return;
    T = clamp(t, 0, timeline.total);
    sound.stop();
    endCard.hidden = true;
    bigPlay.hidden = true;
    status.hidden = true;
    get(sceneAt(Math.min(T, timeline.total - 0.01)));
    show();
  }
  function step(by) {
    if (!timeline) return;
    const i = sceneAt(Math.min(T, timeline.total - 0.01));
    const scene = timeline.scenes[i];
    // Back goes to the start of this panel first, like a music player
    const to = by < 0 && T - scene.start > 1.5 ? i : i + by;
    seek(timeline.scenes[clamp(to, 0, timeline.scenes.length - 1)].start);
  }

  bar.addEventListener('input', () => seek(Number(bar.value)));
  canvas.addEventListener('click', toggle);
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); onClose(); });
  dialog.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); toggle(); }
    if (e.key === 'ArrowLeft' && e.target !== bar) step(-1);
    if (e.key === 'ArrowRight' && e.target !== bar) step(1);
    if (e.key.toLowerCase() === 'm') muteBtn.click();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) pause(); });
  new ResizeObserver(() => { if (stage && dialog.open) { stage.resize(); show(); } }).observe(canvas.parentElement);
  showMute();
  showPlaying();

  async function open({ autoplay = false } = {}) {
    if (!dialog.open) {
      dialog.showModal();
      document.documentElement.classList.add('reader-open');
      playBtn.focus();
    }
    showMute();
    try {
      if (!stage) {
        if (autoplay) sound.start(); // while the click that opened it still counts
        const episode = await load();
        const art = await fetch(`${episode.base}/art.json`).then((r) => { if (!r.ok) throw new Error('No art'); return r.json(); });
        timeline = { ...buildTimeline(episode.scenes), names: episode.names };
        stage = createStage(canvas, episode, timeline, art, still);
        bar.max = String(timeline.total);
      }
      if (!dialog.open) return;
      stage.resize();
      T = 0;
      shown = null;
      get(0);
      show();
      if (autoplay) play();
      else { status.hidden = true; bigPlay.hidden = false; bigPlay.focus(); }
    } catch {
      status.hidden = false;
      status.textContent = "The episode didn't load. Check your connection, then close this and try again.";
    }
  }
  function close() {
    pause();
    sound.stop();
    cancelAnimationFrame(raf);
    raf = 0;
    if (dialog.open) dialog.close();
    document.documentElement.classList.remove('reader-open');
  }
  return { open, close, isOpen: () => dialog.open };
}

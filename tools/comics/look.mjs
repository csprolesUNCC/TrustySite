// Frames of an animated episode on contact sheets, to check it without watching it through:
//   node tools/comics/look.mjs s1e2 <out folder> [scenes] [--at=0.5,0.9]
// Each scene gets a row of frames: `--at` says where in the scene (0 to 1), 5 of them otherwise. It plays the episode
// in the site's own player (its own dev server and Chromium), so what's on the sheets is what people see. Needs
// Playwright and ImageMagick. Problems the page reports are printed.
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTimeline } from '../../scripts/content/comic-timing.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));
const [name, out, ...only] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [, season, number] = name?.match(/^s(\d+)e(\d+)$/) ?? [];
if (!season || !out) throw new Error('node tools/comics/look.mjs s1e2 <out folder> [scenes] [--at=0.5,0.9]');
const at = flags.find((f) => f.startsWith('--at='))?.slice(5).split(',').map(Number) ?? [0.22, 0.4, 0.58, 0.76, 0.95];

const PORT = 8790 + Math.floor(Math.random() * 200);
const SIZE = { width: 720, height: 700 };
const PAGES = 4; // at once
const PER_SHEET = 8; // scenes

const { scenes } = buildTimeline((await import(`../../scripts/content/toons/${name}.js`)).scenes);
const wanted = scenes.filter((s) => !only.length || only.includes(String(s.i)));
const shots = wanted.flatMap((s) => at.map((k) => ({ scene: s.i, t: k * s.dur, T: s.start + k * s.dur })));
const folder = mkdtempSync(join(tmpdir(), 'look-'));
const server = spawn(process.execPath, [join(root, 'tools/dev-server.mjs'), String(PORT)], { stdio: 'ignore' });
const browser = await chromium.launch();
const problems = new Set();
try {
  for (let i = 0; ; i += 1) {
    if (await fetch(`http://localhost:${PORT}/`).then((r) => r.ok, () => false)) break;
    if (i > 50) throw new Error("The dev server didn't start");
    await new Promise((done) => { setTimeout(done, 100); });
  }
  await Promise.all(Array.from({ length: PAGES }, async (_, p) => {
    const page = await browser.newPage({ viewport: SIZE });
    page.on('pageerror', (e) => problems.add(e.stack ?? e.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.add(m.text()); });
    await page.goto(`http://localhost:${PORT}/pages/comics/datractorcrew/season${season}.html#watch-${number}`);
    await page.waitForSelector('.toon-canvas[data-scene="0"]', { timeout: 20000 });
    const mine = shots.slice(Math.floor((p * shots.length) / PAGES), Math.floor(((p + 1) * shots.length) / PAGES));
    for (const shot of mine) {
      const go = (T) => page.$eval('.toon-bar', (bar, to) => { bar.step = 'any'; bar.value = to; bar.dispatchEvent(new Event('input')); }, T);
      const there = (i) => page.waitForFunction((n) => document.querySelector('.toon-canvas').dataset.scene === n, String(i), { timeout: 15000 });
      if (shot.t < 0.9 && shot.scene) { await go(scenes[shot.scene - 1].start + 1); await there(shot.scene - 1); }
      await go(shot.T);
      await there(shot.scene).catch(() => problems.add(`Scene ${shot.scene} never showed up`));
      shot.file = join(folder, `${shot.scene}-${shot.t.toFixed(2)}.png`);
      await page.locator('.toon-stage').screenshot({ path: shot.file });
    }
    await page.close();
  }));
  mkdirSync(resolve(out), { recursive: true });
  for (let i = 0; i < wanted.length; i += PER_SHEET) {
    const on = wanted.slice(i, i + PER_SHEET).map((s) => s.i);
    const file = join(resolve(out), `${name}-look-${i / PER_SHEET}.png`);
    const frames = shots.filter((s) => on.includes(s.scene));
    execFileSync('montage', [...frames.flatMap((s) => ['-label', `${s.scene} at ${s.t.toFixed(1)}s`, s.file]), '-tile', `${at.length}x`, '-geometry', '384x+4+2', '-background', '#ccd', file]);
    console.log(`${file} scenes ${on.join(' ')}`);
  }
} finally {
  await browser.close();
  server.kill();
  rmSync(folder, { recursive: true, force: true });
}
if (problems.size) { console.log([...problems].join('\n')); process.exitCode = 1; }

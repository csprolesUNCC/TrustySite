// Loads every page in a real browser against tools/dev-server.mjs, at phone and desktop widths, logged out
// and logged in, and fails if any page throws, logs an error, requests a missing file, scrolls sideways, has a
// broken image or link, or has an accessibility problem axe-core can find. Then two people play Trusty Fever online
// and a hand of Blackjack for clicks, roll Craps and play a hand of Poker at a table, and one plays Craps alone, spins the Slots
// and plays the Poker bots (the dev server runs the rooms, the tables and a pretend
// click bank), and every online screen gets the same checks.
//   npm run smoke   (needs Playwright: preinstalled in Claude Code cloud sessions, otherwise `npx playwright install chromium`
//                    and `npm i -D playwright`)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { startServer } from './dev-server.mjs';

const require = createRequire(import.meta.url);
function load(name, fallback) {
  try { return require(name); } catch { return fallback ? require(fallback) : null; }
}
const playwright = load('playwright', '/opt/node22/lib/node_modules/playwright');
const axePath = (() => { try { return require.resolve('axe-core/axe.min.js'); } catch { return null; } })();

const PORT = 8799;
const BASE = `http://localhost:${PORT}`;
const sitemapPages = [...fs.readFileSync(new URL('../sitemap.xml', import.meta.url), 'utf8').matchAll(/<loc>https:\/\/trustydahorse\.com([^<]*)<\/loc>/g)].map((m) => m[1] || '/');
const PAGES = [
  ...sitemapPages,
  '/a-page-that-does-not-exist', '/pages/admin.html', '/pages/auth/login.html', '/pages/auth/register.html',
  '/pages/auth/forgot-password.html', '/pages/auth/reset-password.html?token=abc', '/pages/profile.html?u=carson', '/pages/profile.html',
  '/pages/messages.html', '/pages/messages.html?with=hayhound',
];
// Third parties the pages embed (and that may be unreachable from wherever this runs).
const THIRD_PARTY = /youtube|ytimg|googlevideo|open-meteo|bigdatacloud|ajax\.googleapis|gstatic|onlinegames|retrogames|itch\.io|doubleclick/;

const server = await startServer(PORT);
const browser = await playwright.chromium.launch();
const problems = [];
const links = new Set();

async function axeProblems(page) {
  if (!axePath) return [];
  if (!(await page.evaluate(() => Boolean(window.axe)))) await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations
    .filter((v) => v.id !== 'region')
    .map((v) => `a11y (${v.impact}) ${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(', ')}`));
}

for (const auth of ['out', 'in']) {
  for (const width of [375, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 800 } });
    if (auth === 'in') {
      await context.addCookies([{ name: 'mock', value: 'in', url: BASE }]);
      await context.addInitScript(() => { try { localStorage.setItem('isUserLoggedIn', 'true'); localStorage.setItem('username', 'carson'); } catch { /* */ } });
    }
    for (const path of PAGES) {
      const page = await context.newPage();
      const found = [];
      page.on('pageerror', (e) => found.push(`threw: ${e.message}`));
      page.on('console', (m) => {
        if (m.type() !== 'error' && m.type() !== 'warning') return;
        // Only our own code's messages: embeds (YouTube, the arcade games) log plenty of their own.
        const from = m.location().url;
        if (from && !from.startsWith(BASE)) return;
        const text = m.text();
        if (THIRD_PARTY.test(text) || /Failed to load resource|ERR_|GL Driver|WebGL/.test(text)) return;
        found.push(`console.${m.type()}: ${text.slice(0, 200)}`);
      });
      page.on('response', (r) => {
        const url = r.url();
        if (r.status() < 400 || !url.startsWith(BASE) || url.includes('/api/')) return;
        if (path === '/a-page-that-does-not-exist' && url === BASE + path) return;
        found.push(`HTTP ${r.status()}: ${url.replace(BASE, '')}`);
      });
      try {
        await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 20000 });
      } catch (e) {
        found.push(`didn't load: ${e.message.split('\n')[0]}`);
      }
      await page.waitForTimeout(400);
      const checks = await page.evaluate(() => {
        const out = [];
        const w = document.documentElement.clientWidth;
        if (document.documentElement.scrollWidth > w + 1) out.push(`scrolls sideways (${document.documentElement.scrollWidth}px wide in ${w}px)`);
        for (const img of document.images) {
          if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) out.push(`broken image: ${img.getAttribute('src')}`);
        }
        return out;
      });
      found.push(...checks);
      found.push(...await axeProblems(page));
      const here = page.url().split('#')[0];
      for (const href of await page.$$eval('a[href]', (as) => as.map((a) => a.href))) {
        const target = href.split('#')[0];
        if (href.startsWith(BASE) && target !== here) links.add(target); // skip links to the page itself (#main)
      }
      if (found.length) problems.push(`${path} (logged ${auth}, ${width}px)\n    ${[...new Set(found)].join('\n    ')}`);
      await page.close();
    }
    await context.close();
  }
}

// Every page again in a dark Item Shop theme (the dev server's mocktheme cookie), where the page turns dark and
// surfaces drawn on white have to put dark ink back (the list in styles/stylesheet.css). axe-core skips a lot of
// short text (Trustle's letters), so text is also checked against its own background directly.
async function darkThemeContrast() {
  const context = await browser.newContext({ viewport: { width: 375, height: 800 } });
  await context.addCookies([{ name: 'mock', value: 'in', url: BASE }, { name: 'mocktheme', value: 'high-roller', url: BASE }]);
  await context.addInitScript(() => { try { localStorage.setItem('isUserLoggedIn', 'true'); localStorage.setItem('username', 'carson'); localStorage.setItem('trusty:theme', 'high-roller'); } catch { /* */ } });
  for (const path of PAGES) {
    const page = await context.newPage();
    const found = [];
    try { await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 20000 }); } catch { /* the first pass reports it */ }
    await page.waitForTimeout(400);
    if (path.includes('trustle')) { // a guess, so tiles and keys in every color are on screen
      await page.keyboard.type('starting'); await page.keyboard.press('Enter'); await page.waitForTimeout(2500);
      await page.keyboard.type('ab');
    }
    if (axePath) {
      if (!(await page.evaluate(() => Boolean(window.axe)))) await page.addScriptTag({ path: axePath });
      found.push(...await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['color-contrast'], resultTypes: ['violations'] })).violations
        .flatMap((v) => v.nodes.slice(0, 3).map((n) => `contrast: ${n.target.join(' ')}`))));
    }
    found.push(...await page.evaluate(() => {
      const rgb = (c) => { const m = c.match(/^rgba?\(([^)]*)\)/); return m ? m[1].split(/[ ,/]+/).filter(Boolean).map(Number) : null; };
      const lum = (c) => { const f = (x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
      const out = [];
      for (const el of document.querySelectorAll('main *, header *')) {
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        if (el.closest('[aria-hidden="true"], .sr-only, svg') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const box = el.getBoundingClientRect();
        if (box.right <= 0 || box.bottom <= 0 || box.width < 1) continue;
        const fg = rgb(getComputedStyle(el).color);
        let bg = null;
        for (let a = el; a; a = a.parentElement) {
          const st = getComputedStyle(a);
          if (st.backgroundImage !== 'none') break; // a gradient or picture: can't tell
          const c = rgb(st.backgroundColor);
          if (c && (c.length === 3 || c[3] > .85)) { bg = c; break; }
        }
        if (!fg || !bg || (fg.length > 3 && fg[3] < .3)) continue;
        const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x);
        if ((hi + .05) / (lo + .05) < 2) out.push(`unreadable text: ${el.tagName.toLowerCase()}.${[...el.classList].join('.')} "${el.textContent.trim().slice(0, 20)}"`);
      }
      return out.slice(0, 5);
    }));
    if (found.length) problems.push(`${path} (High Roller theme, 375px)\n    ${[...new Set(found)].join('\n    ')}`);
    await page.close();
  }
  await context.close();
}
await darkThemeContrast();

// Two logged-in people (the dev server's pretend accounts), for the online games.
async function twoPeople(found) {
  const people = [];
  for (const name of ['carson', 'luke']) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await context.addCookies([{ name: 'mock', value: 'in', url: BASE }, { name: 'mockuser', value: name, url: BASE }]);
    await context.addInitScript((n) => { try { localStorage.setItem('isUserLoggedIn', 'true'); localStorage.setItem('username', n); } catch { /* */ } }, name);
    const page = await context.newPage();
    page.on('pageerror', (e) => found.push(`${name}'s page threw: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') found.push(`${name}'s console.${m.type()}: ${m.text().slice(0, 200)}`); });
    people.push({ context, page });
  }
  return { pages: people.map((p) => p.page), close: () => Promise.all(people.map((p) => p.context.close())) };
}

// Trusty Fever online: carson makes a room with a stake, luke joins with the link, and they play for a few seconds.
{
  const found = [];
  const { pages: [host, guest], close } = await twoPeople(found);
  const check = async (page, what) => found.push(...(await axeProblems(page)).map((v) => `${what}: ${v}`));
  const scores = (page) => page.$eval('#scores', (el) => el.innerText);
  try {
    await host.goto(`${BASE}/pages/games/fever.html`, { waitUntil: 'networkidle' });
    await host.click('#online-btn');
    // The overlay fades in: check its colors once it's all the way in, not halfway.
    await host.waitForFunction(() => getComputedStyle(document.querySelector('#overlay-online')).opacity === '1', null, { timeout: 5000 });
    await check(host, 'make or join');
    await host.click('#make-btn');
    await host.waitForFunction(() => document.querySelector('#room-sub').textContent.includes('Nobody'), null, { timeout: 5000 });
    const code = await host.$eval('#room-code', (el) => el.textContent);
    await guest.goto(`${BASE}/pages/games/fever.html#room=${code}`, { waitUntil: 'networkidle' });
    await host.waitForFunction(() => document.querySelector('#room-sub').textContent.includes('luke'), null, { timeout: 5000 });
    await host.click('[data-setting="stake"] [data-value="50"]');
    await guest.waitForFunction(() => document.querySelector('#room-sub').textContent.includes('Stake: 50'), null, { timeout: 5000 });
    await check(host, 'room, host');
    await check(guest, 'room, guest');
    await host.click('#room-start');
    for (const page of [host, guest]) await page.waitForFunction(() => document.querySelector('#overlay-room').hidden, null, { timeout: 5000 });
    if (!(await guest.$eval('#target', (el) => el.textContent)).includes('100-click pot')) found.push('luke doesn’t see the pot');
    await host.keyboard.down('ArrowLeft');
    await host.waitForTimeout(3500);
    await host.keyboard.up('ArrowLeft');
    if (!(await scores(guest)).includes('carson')) found.push('luke doesn’t see carson in the game');
    if ((await scores(host)).replace(/you|online/g, '') !== (await scores(guest)).replace(/you|online/g, '')) found.push('the two pages show different scores');
    await host.keyboard.press('Escape');
    await check(host, 'online menu');
  } catch (e) {
    found.push(`didn't get through a game: ${e.message.split('\n')[0]}`);
  }
  await close();
  if (found.length) problems.push(`Trusty Fever online\n    ${[...new Set(found)].join('\n    ')}`);
}

// Trusty Blackjack for clicks: carson plays a hand on his own, then opens a table, luke sits down with the link,
// and they play a hand.
{
  const found = [];
  const { pages: [host, guest], close } = await twoPeople(found);
  const check = async (page, what) => found.push(...(await axeProblems(page)).map((v) => `${what}: ${v}`));
  const status = (page) => page.$eval('#status-text', (el) => el.textContent);
  // The bet starts at 0: put a 10 chip down, then wait for Deal.
  const bet10 = async (page) => {
    await page.waitForFunction(() => !document.querySelector('.chip-btn[data-clicks="10"]').disabled, null, { timeout: 5000 });
    await page.click('.chip-btn[data-clicks="10"]');
    await page.waitForFunction(() => !document.querySelector('#deal-btn').disabled, null, { timeout: 5000 });
  };
  try {
    // On your own first: the site's API deals, no table needed.
    await host.goto(`${BASE}/pages/games/casino.html`, { waitUntil: 'networkidle' });
    await bet10(host);
    const soloDone = /win|takes|Push/;
    await host.click('#deal-btn');
    for (let i = 0; i < 40 && !soloDone.test(await status(host)); i++) {
      const now = await status(host);
      if (/Insurance\?|Even money\?/.test(now) && !(await host.$eval('#no-insure-btn', (b) => b.disabled))) await host.click('#no-insure-btn');
      else if (/Hit/.test(now) && !(await host.$eval('#stand-btn', (b) => b.disabled))) await host.click('#stand-btn');
      await host.waitForTimeout(250);
    }
    if (!soloDone.test(await status(host))) found.push(`the solo hand never finished: "${await status(host)}"`);
    await check(host, 'solo, after a hand');
    await host.click('#open-table');
    await host.waitForFunction(() => document.querySelector('#table-label').textContent.length === 4, null, { timeout: 5000 });
    const code = await host.$eval('#table-label', (el) => el.textContent);
    await guest.goto(`${BASE}/pages/games/casino.html#table=${code}`, { waitUntil: 'networkidle' });
    await guest.waitForFunction(() => document.querySelectorAll('#table-people li').length === 2, null, { timeout: 5000 });
    await host.waitForFunction(() => !document.querySelector('#deal-btn').disabled, null, { timeout: 5000 });
    await host.click('#deal-btn');
    await bet10(guest);
    await guest.click('#deal-btn');
    await host.waitForFunction(() => document.querySelector('#dealer-cards').children.length === 2, null, { timeout: 5000 });
    await check(host, 'table, mid-hand');
    // Whoever is asked: no insurance, and stand.
    const done = /win|takes|Push/;
    for (let i = 0; i < 60 && !done.test(await status(host)); i++) {
      for (const page of [host, guest]) {
        const now = await status(page);
        if (/Insurance\?|Even money\?/.test(now)) await page.click('#no-insure-btn');
        else if (/Your turn/.test(now)) await page.click('#stand-btn');
      }
      await host.waitForTimeout(250);
    }
    if (!done.test(await status(host))) found.push(`the hand never finished: "${await status(host)}"`);
    await check(guest, 'table, after a hand');
  } catch (e) {
    found.push(`didn't get through a hand: ${e.message.split('\n')[0]}`);
  }
  await close();
  if (found.length) problems.push(`Trusty Blackjack for clicks\n    ${[...new Set(found)].join('\n    ')}`);
}

// Trusty Craps for clicks: carson bets the Pass Line and the Field and rolls until the Pass Line is decided, at
// phone and desktop widths.
{
  const found = [];
  const { pages: [player], close } = await twoPeople(found);
  const check = async (what) => found.push(...(await axeProblems(player)).map((v) => `${what}: ${v}`));
  const rolls = () => player.$eval('#history', (el) => el.children.length);
  try {
    for (const width of [375, 1280]) {
      await player.setViewportSize({ width, height: 800 });
      await player.goto(`${BASE}/pages/games/craps.html`, { waitUntil: 'networkidle' });
      await player.waitForFunction(() => document.querySelector('#bank').textContent !== '…', null, { timeout: 5000 });
      await check(`${width}px, before a roll`);
      const passDown = await player.$eval('[data-spot="pass"]', (el) => el.classList.contains('is-down'));
      if (!passDown) await player.click('[data-spot="pass"]');
      await player.click('[data-spot="field"]');
      for (let i = 0; i < 40; i++) {
        const before = await rolls();
        await player.waitForFunction(() => !document.querySelector('#roll-btn').disabled, null, { timeout: 5000 });
        await player.click('#roll-btn');
        await player.waitForFunction((n) => document.querySelector('#history').children.length !== n || document.querySelector('#history').children.length === 12, before, { timeout: 5000 });
        await player.waitForFunction(() => document.querySelector('#roll-btn').textContent === 'Roll', null, { timeout: 5000 });
        if (!(await player.$eval('[data-spot="pass"]', (el) => el.classList.contains('is-down')))) break;
      }
      if (await player.$eval('[data-spot="pass"]', (el) => el.classList.contains('is-down'))) found.push(`${width}px: the Pass Line never got decided`);
      if (!/win|takes|back|natural|craps|out|point/i.test(await player.$eval('#status', (el) => el.textContent))) found.push(`${width}px: no word on the roll`);
      await check(`${width}px, after rolling`);
      const wide = await player.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      if (wide) found.push(`${width}px: scrolls sideways`);
    }
  } catch (e) {
    found.push(`didn't get through a game: ${e.message.split('\n')[0]}`);
  }
  await close();
  if (found.length) problems.push(`Trusty Craps for clicks\n    ${[...new Set(found)].join('\n    ')}`);
}

// Trusty Slots for clicks: carson spins the Hay Day a few times, then (with the dev server's mockslots=bonus
// cookie) wins the Golden Horse bonus and plays its free spins out, then (mockslots=jackpot) wins the Grand Jackpot,
// at phone and desktop widths.
{
  const found = [];
  const { pages: [player], close } = await twoPeople(found);
  const check = async (what) => found.push(...(await axeProblems(player)).map((v) => `${what}: ${v}`));
  const button = () => player.$eval('#spin-btn', (el) => el.textContent);
  // Waits for the Spin button to be ready again, tapping through any full-screen scene on the way.
  const ready = async () => {
    for (let i = 0; i < 150; i++) {
      const state = await player.evaluate(() => ({ scene: !document.querySelector('#cine').hidden, ok: !document.querySelector('#spin-btn').disabled }));
      if (state.ok && !state.scene) return;
      if (state.scene) await player.click('#cine', { position: { x: 20, y: 20 } }).catch(() => {});
      await player.waitForTimeout(200);
    }
    throw new Error('the Spin button never came back');
  };
  const spin = async () => {
    await player.click('#spin-btn');
    await player.waitForFunction(() => document.querySelector('#spin-btn').disabled || !document.querySelector('#cine').hidden, null, { timeout: 3000 }).catch(() => {});
    await ready();
  };
  const stopped = () => player.$$eval('.reel-strip', (els) => els.filter((el) => el.children.length >= 3 && !el.classList.contains('is-loop')).length === 3);
  try {
    for (const width of [375, 1280]) {
      await player.setViewportSize({ width, height: 800 });
      // A player of their own each time, so what one width wins or loses doesn't use up the other's limit for the day.
      await player.context().addCookies([{ name: 'mockuser', value: `spinner${width}`, url: BASE }]);
      await player.goto(`${BASE}/pages/games/slots.html`, { waitUntil: 'networkidle' });
      await player.waitForFunction(() => document.querySelector('#bank').textContent !== '…', null, { timeout: 5000 });
      await check(`${width}px, before a spin`);
      const before = Number((await player.$eval('#spins', (el) => el.textContent)).replace(/\D/g, ''));
      // A few spins. One of them can win the bonus by itself, so go by the button, not by a count of clicks.
      for (let i = 0; i < 30 && Number((await player.$eval('#spins', (el) => el.textContent)).replace(/\D/g, '')) < before + 3; i++) await spin();
      while (/Free spin/.test(await button())) await spin();
      if (/Spinning|jammed|didn’t happen/.test(await player.$eval('#status', (el) => el.textContent))) found.push(`${width}px: no word on the spin`);
      if (!(await stopped())) found.push(`${width}px: the reels didn't stop`);
      await check(`${width}px, after spinning`);

      // The bonus: the next spin stops with a gold tile on every reel.
      await player.context().addCookies([{ name: 'mockslots', value: 'bonus', url: BASE }]);
      await spin();
      await player.context().clearCookies({ name: 'mockslots' });
      if (!/Free spin \(8 left\)/.test(await button())) found.push(`${width}px: no free spins after three gold tiles (the button says "${await button()}")`);
      if ((await player.$eval('#cabinet', (el) => el.dataset.theme)) !== 'golden') found.push(`${width}px: the Golden Horse didn't come up`);
      await check(`${width}px, in the bonus`);
      for (let i = 0; i < 8 && /Free spin/.test(await button()); i++) await spin();
      if ((await button()) !== 'Spin') found.push(`${width}px: the bonus didn't end after 8 free spins (the button says "${await button()}")`);
      if ((await player.$eval('#cabinet', (el) => el.dataset.theme)) !== 'hay') found.push(`${width}px: the Hay Day didn't come back`);
      if (!/Golden Horse/.test(await player.$eval('#status', (el) => el.textContent))) found.push(`${width}px: no word on what the bonus paid`);
      if (!(await stopped())) found.push(`${width}px: the reels didn't stop after the bonus`);
      await check(`${width}px, after the bonus`);

      // The Grand Jackpot: the next spin wins the pot, which then starts again.
      const pot = () => player.$eval('#grand-amount', (el) => Number(el.textContent.replace(/\D/g, '')));
      const full = await pot();
      const clicksBefore = Number((await player.$eval('#bank', (el) => el.textContent)).replace(/\D/g, ''));
      await player.context().addCookies([{ name: 'mockslots', value: 'jackpot', url: BASE }]);
      await spin();
      await player.context().clearCookies({ name: 'mockslots' });
      if (!/Grand Jackpot/.test(await player.$eval('#status', (el) => el.textContent))) found.push(`${width}px: no word on the Grand Jackpot`);
      if (full > 1100 && (await pot()) >= full) found.push(`${width}px: the pot was ${full} and is ${await pot()} after being won`);
      if (full < 1000) found.push(`${width}px: the pot only had ${full} in it`);
      const clicksAfter = Number((await player.$eval('#bank', (el) => el.textContent)).replace(/\D/g, ''));
      if (clicksAfter < clicksBefore + full - 100) found.push(`${width}px: the pot (${full}) didn't reach the player's clicks (${clicksBefore} to ${clicksAfter})`);
      await check(`${width}px, after the Grand Jackpot`);
      // The pot doesn't count towards the day's limit: the winner can spin again.
      const spinsBefore = await player.$eval('#spins', (el) => el.textContent);
      await spin();
      while (/Free spin/.test(await button())) await spin();
      if ((await player.$eval('#spins', (el) => el.textContent)) === spinsBefore) found.push(`${width}px: couldn't spin after winning the Grand Jackpot ("${await player.$eval('#status', (el) => el.textContent)}")`);
      const wide = await player.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      if (wide) found.push(`${width}px: scrolls sideways`);
    }
  } catch (e) {
    found.push(`didn't get through a spin: ${e.message.split('\n')[0]}`);
  }
  await close();
  if (found.length) problems.push(`Trusty Slots for clicks\n    ${[...new Set(found)].join('\n    ')}`);
}

// A Trusty Craps table with friends: carson opens one, luke sits down with the link and bets, and carson shoots.
{
  const found = [];
  const { pages: [host, guest], close } = await twoPeople(found);
  const check = async (page, what) => found.push(...(await axeProblems(page)).map((v) => `${what}: ${v}`));
  try {
    await host.goto(`${BASE}/pages/games/craps.html`, { waitUntil: 'networkidle' });
    await host.waitForFunction(() => !document.querySelector('#friends-panel').hidden, null, { timeout: 5000 });
    await host.click('#open-table');
    await host.waitForFunction(() => document.querySelector('#table-label').textContent.length === 4, null, { timeout: 5000 });
    const code = await host.$eval('#table-label', (el) => el.textContent);
    await guest.goto(`${BASE}/pages/games/craps.html#table=${code}`, { waitUntil: 'networkidle' });
    await guest.waitForFunction(() => document.querySelectorAll('#table-people li').length === 2, null, { timeout: 5000 });
    await guest.click('[data-spot="field"]');
    await guest.click('#roll-btn');
    await host.waitForFunction(() => /bet/.test(document.querySelector('#table-people').textContent), null, { timeout: 5000 });
    await check(guest, 'table, bets down');
    await host.click('[data-spot="field"]');
    await host.click('#roll-btn');
    // The roll is in the last rolls once the dice have stopped tumbling.
    await guest.waitForFunction(() => document.querySelector('#history').children.length === 1 && !/Rolling/.test(document.querySelector('#status-text').textContent), null, { timeout: 5000 });
    const told = await guest.$eval('#status-text', (el) => el.textContent);
    if (!/carson’s roll/.test(told)) found.push(`luke wasn’t told who rolled: "${told}"`);
    await check(host, 'table, after a roll');
  } catch (e) {
    found.push(`didn't get through a roll: ${e.message.split('\n')[0]}`);
  }
  await close();
  if (found.length) problems.push(`Trusty Craps table\n    ${[...new Set(found)].join('\n    ')}`);
}

// Trusty Poker against the bots: carson buys in, calls or checks his way through a hand, gets the next one and
// gets up, at phone and desktop widths.
{
  const found = [];
  const { pages: [player], close } = await twoPeople(found);
  const check = async (what) => found.push(...(await axeProblems(player)).map((v) => `${what}: ${v}`));
  const status = () => player.$eval('#status-text', (el) => el.textContent);
  const handDone = /wins|win the|split/;
  try {
    for (const width of [375, 1280]) {
      await player.setViewportSize({ width, height: 800 });
      await player.context().addCookies([{ name: 'mockuser', value: `poker${width}`, url: BASE }]);
      await player.goto(`${BASE}/pages/games/poker.html`, { waitUntil: 'networkidle' });
      await player.waitForFunction(() => !document.querySelector('#sit-box').hidden && !document.querySelector('#sit-btn').disabled, null, { timeout: 5000 });
      await check(`${width}px, before sitting down`);
      await player.click('[data-buyin="100"]');
      await player.click('#sit-btn');
      // With automatic dealing off, a finished hand stays until Next hand is pressed.
      await player.waitForFunction(() => !document.querySelector('#auto-row').hidden, null, { timeout: 5000 });
      await player.uncheck('#auto-deal');
      for (let i = 0; i < 80 && !handDone.test(await status()); i++) {
        const turn = await player.evaluate(() => !document.querySelector('#act-box').hidden && !document.querySelector('#call-btn').disabled);
        if (turn) {
          if (i === 0) await check(`${width}px, your turn`);
          await player.click('#call-btn');
        }
        await player.waitForTimeout(400);
      }
      if (!handDone.test(await status())) found.push(`${width}px: the hand never finished: "${await status()}"`);
      await player.waitForTimeout(4500);
      if (!handDone.test(await status())) found.push(`${width}px: the next hand dealt itself with that turned off`);
      const review = await player.evaluate(() => (document.querySelector('#review-panel').hidden ? '' : document.querySelector('#review').textContent));
      if (!/You had.*Before the flop.*Result/.test(review)) found.push(`${width}px: no last hand to go back over: "${review}"`);
      await check(`${width}px, after a hand`);
      if (await player.evaluate(() => !document.querySelector('#between-box').hidden)) {
        // The next hand (unless it already dealt itself), then get up: folding, if it's in progress.
        if (await player.evaluate(() => !document.querySelector('#next-btn').hidden && !document.querySelector('#next-btn').disabled)) await player.click('#next-btn');
        // Calling every bet can lose the whole stack, in which case the page has already got the player up.
        await player.waitForFunction(() => (!document.querySelector('#up-btn').disabled && !document.querySelector('#between-box').hidden)
          || /Out of chips/.test(document.querySelector('#status-text').textContent), null, { timeout: 8000 });
        if (!(await player.evaluate(() => /Out of chips/.test(document.querySelector('#status-text').textContent)))) await player.click('#up-btn');
      }
      await player.waitForFunction(() => /got up|Out of chips|cashed you out/.test(document.querySelector('#status-text').textContent), null, { timeout: 8000 });
      await check(`${width}px, after getting up`);
      const wide = await player.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      if (wide) found.push(`${width}px: scrolls sideways`);
    }
  } catch (e) {
    found.push(`didn't get through a hand: ${e.message.split('\n')[0]}`);
  }
  await close();
  if (found.length) problems.push(`Trusty Poker against the bots\n    ${[...new Set(found)].join('\n    ')}`);
}

// A Trusty Poker table with friends: carson opens one and sits down, luke follows the link and sits down too, and
// they play a hand with the bots.
{
  const found = [];
  const { pages: [host, guest], close } = await twoPeople(found);
  const check = async (page, what) => found.push(...(await axeProblems(page)).map((v) => `${what}: ${v}`));
  const status = (page) => page.$eval('#status-text', (el) => el.textContent);
  try {
    await host.goto(`${BASE}/pages/games/poker.html`, { waitUntil: 'networkidle' });
    await host.waitForFunction(() => !document.querySelector('#friends-panel').hidden, null, { timeout: 5000 });
    await host.click('#open-table');
    await host.waitForFunction(() => document.querySelector('#table-label').textContent.length === 4, null, { timeout: 5000 });
    const code = await host.$eval('#table-label', (el) => el.textContent);
    await host.waitForFunction(() => !document.querySelector('#sit-btn').disabled && !document.querySelector('#sit-box').hidden, null, { timeout: 5000 });
    await host.click('#sit-btn');
    await guest.goto(`${BASE}/pages/games/poker.html#table=${code}`, { waitUntil: 'networkidle' });
    await guest.waitForFunction(() => /200-click buy-ins|dealt in next hand|Waiting|turn/.test(document.querySelector('#status-text').textContent), null, { timeout: 8000 });
    await check(guest, 'table, before sitting down');
    if (await guest.evaluate(() => !document.querySelector('#sit-box').hidden)) await guest.click('#sit-btn');
    // Both play (call or check) until luke has been dealt in and a hand he's in has finished.
    let dealt = false;
    let done = false;
    for (let i = 0; i < 240 && !done; i++) {
      for (const page of [host, guest]) {
        const turn = await page.evaluate(() => !document.querySelector('#act-box').hidden && !document.querySelector('#call-btn').disabled);
        if (turn) await page.click('#call-btn');
      }
      const mine = await guest.evaluate(() => document.querySelectorAll('.pk-seat.is-you .card-face:not(.card-back)').length);
      if (mine === 2 && !/wins|win the|split/.test(await status(guest))) dealt = true;
      if (dealt && /wins|win the|split/.test(await status(guest))) done = true;
      await host.waitForTimeout(250);
    }
    if (!dealt) found.push(`luke was never dealt in: "${await status(guest)}"`);
    else if (!done) found.push(`the hand never finished: "${await status(guest)}"`);
    await check(host, 'table, after a hand');
    await check(guest, 'table, after a hand');
  } catch (e) {
    found.push(`didn't get through a hand: ${e.message.split('\n')[0]}`);
  }
  await close();
  if (found.length) problems.push(`Trusty Poker table\n    ${[...new Set(found)].join('\n    ')}`);
}

// Direct messages: carson sends luke a message request, luke accepts it and replies, and carson's open
// conversation picks the reply up on its own.
{
  const found = [];
  const { pages: [carson, luke], close } = await twoPeople(found);
  const check = async (page, what) => found.push(...(await axeProblems(page)).map((v) => `${what}: ${v}`));
  const said = (page, text) => page.waitForFunction((t) => [...document.querySelectorAll('#messages .dm-msg')].some((m) => m.textContent.includes(t)), text, { timeout: 8000 });
  try {
    await carson.goto(`${BASE}/pages/messages.html?with=luke`, { waitUntil: 'networkidle' });
    await carson.waitForFunction(() => !document.querySelector('#thread-body').hidden && !document.querySelector('#text').disabled, null, { timeout: 5000 });
    await carson.fill('#text', 'want to play blackjack?');
    await carson.click('#send');
    await said(carson, 'want to play blackjack?');
    await carson.waitForFunction(() => !document.querySelector('#notice').hidden, null, { timeout: 5000 });
    await check(carson, 'request sent');
    await luke.goto(`${BASE}/pages/messages.html`, { waitUntil: 'networkidle' });
    await luke.click('#tab-requests');
    await luke.click('#requests .dm-row >> text=carson');
    await said(luke, 'want to play blackjack?');
    await check(luke, 'request received');
    await luke.click('#notice-actions >> text=Accept');
    await luke.waitForFunction(() => !document.querySelector('#text').disabled, null, { timeout: 5000 });
    await luke.fill('#text', 'deal me in');
    await luke.keyboard.press('Enter');
    await said(luke, 'deal me in');
    await said(carson, 'deal me in');
    await check(carson, 'conversation');
  } catch (e) {
    found.push(`didn't get through a conversation: ${e.message.split('\n')[0]}`);
  }
  await close();
  if (found.length) problems.push(`Direct messages\n    ${[...new Set(found)].join('\n    ')}`);
}

// Flappy Trusty on a phone: the first tap opens it over the whole screen, the next one starts it, and it ends at the
// first pencil.
{
  const found = [];
  const context = await browser.newContext({ viewport: { width: 375, height: 700 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => found.push(`threw: ${e.message}`));
  try {
    await page.goto(`${BASE}/pages/games/flappy.html`, { waitUntil: 'networkidle' });
    await page.tap('#start-btn:not([disabled])');
    const size = await page.$eval('#game', (c) => [c.clientWidth, c.clientHeight, c.closest('.is-focus') ? 'full' : 'in the page']);
    if (String(size) !== '375,700,full') found.push(`doesn't fill the screen: ${size}`);
    await page.touchscreen.tap(180, 400);
    await page.waitForSelector('#overlay-over:not([hidden])', { timeout: 30000 });
    found.push(...(await axeProblems(page)).map((v) => `game over: ${v}`));
    await page.tap('[data-focus-close]');
    await page.waitForFunction(() => !document.querySelector('.is-focus'), null, { timeout: 5000 });
  } catch (e) {
    found.push(`didn't get through a flight: ${e.message.split('\n')[0]}`);
  }
  await context.close();
  if (found.length) problems.push(`Flappy Trusty on a phone\n    ${[...new Set(found)].join('\n    ')}`);
}

// Trusty Run, Trusty Snake and Trustis on a phone: starting one opens it over the whole screen, Exit pauses it, Resume
// opens it again, and a game left alone ends (Trustis' blocks are dropped till they reach the top).
await Promise.all([['run', '#stage'], ['snake', '#play'], ['trustis', '#play']].map(async ([game, full]) => {
  const found = [];
  const context = await browser.newContext({ viewport: { width: 375, height: 700 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => found.push(`threw: ${e.message}`));
  try {
    await page.goto(`${BASE}/pages/games/${game}.html`, { waitUntil: 'networkidle' });
    await page.tap('#start-btn:not([disabled])');
    await page.waitForSelector(`${full}.is-focus`, { timeout: 5000 });
    const box = await page.$eval(full, (el) => { const r = el.getBoundingClientRect(); return [r.width, r.height]; });
    if (String(box) !== '375,700') found.push(`doesn't fill the screen: ${box}`);
    await page.tap('[data-focus-close]');
    await page.waitForSelector('#overlay-pause:not([hidden])', { timeout: 5000 });
    await page.tap('#resume-btn');
    await page.waitForSelector(`${full}.is-focus`, { timeout: 5000 });
    const off = await page.$$eval(`${full} .pad-btn, ${full} [data-focus-close]`, (els) => els.filter((el) => { const r = el.getBoundingClientRect(); return !r.width || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight; }).length);
    if (off) found.push(`${off} buttons aren't on the screen`);
    if (game === 'trustis') for (let i = 0; i < 14; i++) { await page.tap('[data-act="drop"]'); await page.waitForTimeout(40); }
    await page.waitForSelector('#overlay-over:not([hidden])', { timeout: 30000 });
    found.push(...(await axeProblems(page)).map((v) => `game over: ${v}`));
  } catch (e) {
    found.push(`didn't get through a game: ${e.message.split('\n')[0]}`);
  }
  await context.close();
  if (found.length) problems.push(`${game} on a phone\n    ${[...new Set(found)].join('\n    ')}`);
}));

// The animated comic: Da Tractor Crew's first episode opened from its card at both widths and for someone who asked for
// less motion, played for a moment, then every panel looked at, up to the end card.
await Promise.all([[375, 'no-preference'], [1280, 'no-preference'], [1280, 'reduce']].map(async ([width, reducedMotion]) => {
  const found = [];
  const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion });
  const page = await context.newPage();
  page.on('pageerror', (e) => found.push(`threw: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/api/')) found.push(`HTTP ${r.status()}: ${r.url().replace(BASE, '')}`); });
  const showing = (n) => page.waitForFunction((want) => document.querySelector('.toon-canvas')?.dataset.scene === want, String(n), { timeout: 15000 });
  const seek = (t) => page.$eval('.toon-bar', (bar, to) => { bar.value = to; bar.dispatchEvent(new Event('input')); }, String(t));
  try {
    await page.goto(`${BASE}/pages/comics/datractorcrew/season1.html`, { waitUntil: 'networkidle' });
    await page.click('[data-episode="1"] [data-watch]');
    await showing(0);
    await page.waitForFunction(() => Number(document.querySelector('.toon-bar').value) > 0.5, null, { timeout: 15000 });
    found.push(...(await axeProblems(page)).map((v) => `playing: ${v}`));
    await page.click('.toon-btn[aria-label="Pause"]');
    const { buildTimeline } = await import('../scripts/content/comic-timing.js');
    const timeline = buildTimeline((await import('../scripts/content/toons/s1e1.js')).scenes);
    for (const scene of timeline.scenes) {
      await seek(scene.start + scene.dur * 0.6);
      await showing(scene.i);
    }
    await seek(timeline.total - 0.1);
    await page.click('.toon-btn[aria-label="Play"]');
    await page.waitForFunction(() => !document.querySelector('.toon-end').hidden, null, { timeout: 15000 });
    found.push(...(await axeProblems(page)).map((v) => `at the end: ${v}`));
    await page.click('.toon-end >> text=Read the comic');
    await page.waitForFunction(() => document.querySelector('dialog.reader:not(.toon)').open && !document.querySelector('.toon').open, null, { timeout: 5000 });
    await page.goBack();
    await page.waitForFunction(() => !document.querySelector('dialog[open]') && !location.hash, null, { timeout: 5000 });
  } catch (e) {
    found.push(`didn't get through the episode: ${e.message.split('\n')[0]}`);
  }
  await context.close();
  if (found.length) problems.push(`Da Tractor Crew, animated (${width}px${reducedMotion === 'reduce' ? ', reduced motion' : ''})\n    ${[...new Set(found)].join('\n    ')}`);
}));
// Every other animated episode: opened from its link and every panel looked at
await Promise.all(fs.readdirSync(new URL('../scripts/content/toons/', import.meta.url)).map((file) => file.match(/^s(\d+)e(\d+)\.js$/)).filter((m) => m && m[0] !== 's1e1.js').map(async ([file, season, number]) => {
  const found = [];
  const page = await browser.newPage({ viewport: { width: 375, height: 700 } });
  page.on('pageerror', (e) => found.push(`threw: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/api/')) found.push(`HTTP ${r.status()}: ${r.url().replace(BASE, '')}`); });
  const showing = (n) => page.waitForFunction((want) => document.querySelector('.toon-canvas')?.dataset.scene === want, String(n), { timeout: 15000 });
  try {
    await page.goto(`${BASE}/pages/comics/datractorcrew/season${season}.html#watch-${number}`);
    await showing(0);
    const { buildTimeline } = await import('../scripts/content/comic-timing.js');
    for (const scene of buildTimeline((await import('../scripts/content/toons/' + file)).scenes).scenes) {
      await page.$eval('.toon-bar', (bar, to) => { bar.value = to; bar.dispatchEvent(new Event('input')); }, String(scene.start + scene.dur * 0.6));
      await showing(scene.i);
    }
  } catch (e) {
    found.push(`didn't get through the episode: ${e.message.split('\n')[0]}`);
  }
  await page.close();
  if (found.length) problems.push(`Da Tractor Crew, animated (${file})\n    ${[...new Set(found)].join('\n    ')}`);
}));

for (const href of links) {
  const res = await fetch(href);
  if (res.status >= 400) problems.push(`broken link: ${href.replace(BASE, '')} (${res.status})`);
}

await browser.close();
server.close();
console.log(`${PAGES.length} pages x 4 (phone/desktop, logged out/in) and in a dark theme, ${links.size} links, an online Trusty Fever game, hands of Blackjack for clicks (solo and at a table), Craps for clicks (solo and at a table), spins, a Golden Horse bonus and a Grand Jackpot on the Slots, Poker hands (against the bots and at a table), a conversation between two people, the animated comics${axePath ? '' : ' (axe-core not installed: no accessibility checks)'}`);
if (problems.length) {
  console.log(`\n${problems.length} problem(s):\n\n${problems.join('\n\n')}`);
  process.exit(1);
}
console.log('All clear.');

// The whole app in a real browser, offline: every request is answered from tests/e2e/fixtures, so a deploy never
// depends on TMDB or Supabase being up, and nothing here reaches the real catalogue, profiles or shared learning.
// Local run: npm run e2e (CHROME=/path/to/chrome when Google Chrome is not installed).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..', '..');
const APP = 'http://app.test/';
const CATALOG = 'https://nhhwewykhznnlsorgtax.supabase.co/functions/v1/catalog/';
const POOL = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'pool.json'), 'utf8'));
const MANIFEST = fs.readFileSync(path.join(__dirname, 'fixtures', 'manifest.json'), 'utf8');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqPtfDwAEgAH+ZkT3tgAAAABJRU5ErkJggg==', 'base64');
const TV = 'Mozilla/5.0 (Linux; Android 12; BRAVIA 4K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

function hash(text) { let h = 0; for (const c of text) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
function row(type, key) { const list = POOL.filter((m) => m.type === type); const start = hash(key) % list.length; return list.slice(start).concat(list.slice(0, start)).slice(0, 40); }
function meta(type, id) {
  const m = POOL.find((x) => x.id === id) || Object.assign({}, POOL.find((x) => x.type === type), { id });
  const out = Object.assign({}, m, { type, app_extras: { recommendations: row(type, 'rec' + id).filter((x) => x.id !== id).slice(0, 8) } });
  if (type === 'series') out.videos = [1, 2, 3].map((n) => ({ id: id + ':1:' + n, season: 1, episode: n, title: 'Epizoda ' + n, released: '2020-01-0' + n + 'T00:00:00.000Z' }));
  return out;
}
const STREAMS = { streams: [
  { name: 'Torrentio\n1080p [TB+]', title: 'Film.2024.1080p.WEB-DL.x264.AAC\n💾 2.1 GB', url: 'https://video.test/a.mp4', behaviorHints: { filename: 'Film.2024.1080p.WEB-DL.x264.AAC.mp4' } },
  { name: 'Torrentio\n720p [TB+]', title: 'Film.2024.720p.WEB-DL.x264.AAC\n💾 1.0 GB', url: 'https://video.test/b.mp4', behaviorHints: { filename: 'Film.2024.720p.WEB-DL.x264.AAC.mp4' } },
] };

async function answer(route) {
  const req = route.request();
  const url = new URL(req.url());
  if (url.origin + '/' === APP) {
    let file = decodeURIComponent(url.pathname);
    if (file.endsWith('/')) file += 'index.html';
    const full = path.join(ROOT, file);
    if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { if (file !== '/version.json') missing.push(file); /* version.json is written by the deploy */ return route.fulfill({ status: 404, body: '' }); }
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(full)] || 'application/octet-stream', body: fs.readFileSync(full) });
  }
  if (req.url().startsWith(CATALOG) && req.method() === 'GET') {
    const rest = req.url().slice(CATALOG.length).split('?')[0];
    let m;
    if (rest === 'manifest.json') return route.fulfill({ contentType: 'application/json', body: MANIFEST });
    if ((m = /^catalog\/(movie|series)\/([^/]+)(?:\/(.+))?\.json$/.exec(rest))) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ metas: /skip=([4-9]\d|\d{3,})/.test(m[3] || '') ? [] : row(m[1], rest) }) });
    if ((m = /^meta\/(movie|series)\/([^/]+)\.json$/.exec(rest))) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ meta: meta(m[1], m[2]) }) });
    if (/^subtitles\//.test(rest)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ subtitles: [] }) });
    if (/^health\//.test(rest)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [] }) });
    return route.fulfill({ status: 404, body: '' });
  }
  if (url.hostname === 'torrentio.strem.fun' && /\/manifest\.json$/.test(url.pathname)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 'com.stremio.torrentio.addon', version: '0.0.15', name: 'Torrentio', resources: ['stream'], types: ['movie', 'series'], idPrefixes: ['tt'], catalogs: [] }) });
  if (url.hostname === 'torrentio.strem.fun' && /\/stream\//.test(url.pathname)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify(STREAMS) });
  if (url.hostname === 'video.test') return new Promise(() => {}); // video never loads: the preparing screen stays up
  if (/\.(jpe?g|png|webp)$/i.test(url.pathname) || url.hostname === 'image.tmdb.org') return route.fulfill({ contentType: 'image/png', body: PIXEL });
  return route.abort(); // profiles, shared learning reports, video, trailers, realtime: never reach anything real
}
let missing = [];

function settings(extra) {
  return Object.assign({ addons: [CATALOG + 'manifest.json', 'https://torrentio.strem.fun/torbox=e2e-test-key/manifest.json'], server: '', torrents: false, welcomed: true, profiles: [{ id: 'main', avatar: null, name: 'Test' }], profile: 'main', introSound: false }, extra);
}

async function open(browser, options) {
  const ctx = await browser.newContext(Object.assign({}, options, { settings: undefined }));
  await ctx.route('**/*', answer);
  await ctx.addInitScript((s) => { try { if (!sessionStorage.getItem('e2e')) { localStorage.clear(); localStorage.setItem('luma-tv:v1:settings', JSON.stringify(s)); sessionStorage.setItem('e2e', '1'); } sessionStorage.setItem('luma-intro', '1'); } catch (_) {} }, settings(options.settings));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(APP, { waitUntil: 'load' });
  if (!options.settings || !options.settings.profiles) await page.waitForFunction(() => document.querySelectorAll('.shelf .card').length > 20, null, { timeout: 20000 });
  return { ctx, page, errors };
}
const step = async (page, name, fn) => { try { return await fn(); } catch (e) { await page.screenshot({ path: path.join(require('node:os').tmpdir(), 'e2e-fail.png') }).catch(() => {}); e.message = name + ': ' + e.message + ' (top layer: ' + (await top(page).catch(() => '?')) + ', focus: ' + (await focused(page).catch(() => '?')) + ')'; throw e; } };
const top = (page) => page.evaluate(() => { const l = [...document.querySelectorAll('.layer')].pop(); return l ? l.className : ''; });
const focused = (page) => page.evaluate(() => document.activeElement && (document.activeElement.dataset.focus || document.activeElement.className));

test('app in a browser', async (t) => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
  try {
    await t.test('TV: home, pages, focus, details, play, back', async () => {
      const { ctx, page, errors } = await open(browser, { viewport: { width: 1920, height: 1080 }, userAgent: TV });
      assert.ok(await page.evaluate(() => document.documentElement.classList.contains('tv-lite')), 'TV mode is on');
      assert.ok(await page.evaluate(() => document.querySelectorAll('.shelf').length) >= 10, 'home has rows');
      for (const label of ['Filmovi', 'Serije']) {
        await page.evaluate((text) => [...document.querySelectorAll('nav button, .rail button')].find((b) => b.textContent.trim() === text).click(), label);
        await step(page, 'line 86', () => page.waitForFunction(() => document.querySelectorAll('.shelf .card').length > 10, null, { timeout: 10000 }));
      }
      await page.evaluate(() => [...document.querySelectorAll('nav button, .rail button')].find((b) => b.textContent.trim() === 'Početna').click());
      await step(page, 'line 89', () => page.waitForFunction(() => document.querySelectorAll('.shelf .card').length > 20));

      // The remote moves focus between cards
      await page.focus('.shelf .card');
      const first = await focused(page);
      await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300);
      assert.notStrictEqual(await focused(page), first, 'ArrowRight moves focus');
      await page.keyboard.press('ArrowDown'); await page.waitForTimeout(300);

      // OK opens details with Play focused
      await page.keyboard.press('Enter');
      await step(page, 'line 100', () => page.waitForFunction(() => /\bdetail\b/.test(([...document.querySelectorAll('.layer')].pop() || {}).className || ''), null, { timeout: 10000 }));
      await step(page, 'line 101', () => page.waitForFunction(() => document.activeElement && document.activeElement.dataset.focus === 'detail-play', null, { timeout: 10000 }));

      // "Slično ovome": Back returns to the card it came from
      const similar = await step(page, 'Slično ovome is shown', () => page.waitForSelector('.shelf.similar .card', { timeout: 10000 }));
      {
        const id = await similar.evaluate((n) => { n.focus(); return n.dataset.focus; });
        await page.keyboard.press('Enter');
        await step(page, 'line 108', () => page.waitForFunction(() => document.querySelectorAll('.layer.detail').length === 2, null, { timeout: 10000 }));
        await page.keyboard.press('Escape');
        await step(page, 'line 110', () => page.waitForFunction(() => document.querySelectorAll('.layer.detail').length === 1, null, { timeout: 10000 }));
        await step(page, 'line 111', () => page.waitForFunction((want) => document.activeElement && document.activeElement.dataset.focus === want, id, { timeout: 5000 }));
        await page.focus('[data-focus="detail-play"]');
      }

      // Play (one click): the preparing screen and then the player; Back returns to the details
      await page.keyboard.press('Enter');
      await step(page, 'player opens', () => page.waitForFunction(() => /\bplayer\b/.test(([...document.querySelectorAll('.layer')].pop() || {}).className || ''), null, { timeout: 10000 }));
      await page.keyboard.press('Escape');
      await step(page, 'back from the player lands on details', () => page.waitForFunction(() => /\bdetail\b/.test(([...document.querySelectorAll('.layer')].pop() || {}).className || ''), null, { timeout: 10000 }));

      // Back walks out to home
      for (let i = 0; i < 6 && (await page.evaluate(() => document.querySelectorAll('.layer').length)); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(400); }
      assert.strictEqual(await page.evaluate(() => document.querySelectorAll('.layer').length), 0, 'Back closes every layer');
      assert.deepStrictEqual(errors, [], 'no script errors');
      await ctx.close();
    });

    await t.test('Phone and laptop: rows, search, settings', async () => {
      for (const options of [{ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, { viewport: { width: 1440, height: 900 }, settings: { oneClick: false } }]) {
        const { ctx, page, errors } = await open(browser, options);
        assert.ok(await page.evaluate(() => document.querySelectorAll('.shelf').length) >= 10, 'home has rows');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'nothing runs off the side');
        await page.click('.shelf .card');
        await step(page, 'details open', () => page.waitForFunction(() => /\bdetail\b/.test(([...document.querySelectorAll('.layer')].pop() || {}).className || ''), null, { timeout: 10000 }));
        if (options.settings) {
          await page.click('[data-focus="detail-play"]');
          await step(page, 'sources list shows the sources', () => page.waitForFunction(() => document.querySelectorAll('.layer.sources [data-focus^="source-"]').length >= 2, null, { timeout: 10000 }));
        }
        assert.deepStrictEqual(errors, [], 'no script errors');
        await ctx.close();
      }
    });

    await t.test('Switching profile redraws the rows', async () => {
      const two = { profiles: [{ id: 'main', avatar: null, name: 'Test' }, { id: 'p2', avatar: null, name: 'Drugi' }] };
      const { ctx, page, errors } = await open(browser, { viewport: { width: 1440, height: 900 }, settings: two });
      await step(page, 'Tko gleda? opens at start', () => page.waitForSelector('[data-focus="profile-1"]', { timeout: 10000 }));
      await page.click('[data-focus="profile-1"]');
      await step(page, 'rows for the chosen profile', () => page.waitForFunction(() => !document.querySelector('.layer') && document.querySelectorAll('.shelf .card').length > 20, null, { timeout: 10000 }));
      // Switching again from Postavke: the rows already on screen are drawn again
      await page.evaluate(() => document.querySelectorAll('.shelf').forEach((n) => { n.dataset.old = '1'; }));
      await page.evaluate(() => [...document.querySelectorAll('nav button, .rail button')].find((b) => b.textContent.trim() === 'Postavke').click());
      await step(page, 'Promijeni profil', () => page.click('[data-focus="profile-switch"]', { timeout: 10000 }));
      await step(page, 'picker', () => page.click('[data-focus="profile-0"]', { timeout: 10000 }));
      await step(page, 'rows drawn again after the switch', () => page.waitForFunction(() => !document.querySelector('.shelf[data-old]') && document.querySelectorAll('.shelf .card').length > 20, null, { timeout: 10000 }));
      assert.strictEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('luma-tv:v1:settings')).profile), 'main');
      assert.deepStrictEqual(errors, [], 'no script errors');
      await ctx.close();
    });

    assert.deepStrictEqual([...new Set(missing)], [], 'every file the app asks for exists');
  } finally {
    await browser.close();
  }
});

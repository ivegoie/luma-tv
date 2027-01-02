// The whole app in a real browser, offline: every request is answered from tests/e2e/fixtures, so a deploy never
// depends on TMDB or Supabase being up, and nothing here reaches the real catalogue, profiles or shared learning.
// Local run: npm run e2e (CHROME=/path/to/chrome when Google Chrome is not installed).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..', '..', process.env.SITE_DIR || ''); // SITE_DIR=_site tests the published build
const APP = 'http://app.test/';
const CATALOG = 'https://nhhwewykhznnlsorgtax.supabase.co/functions/v1/catalog/';
const TYPE_API = 'https://nhhwewykhznnlsorgtax.supabase.co/functions/v1/profiles';
const POOL = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'pool.json'), 'utf8'));
const MANIFEST = fs.readFileSync(path.join(__dirname, 'fixtures', 'manifest.json'), 'utf8');
const CLIP = fs.readFileSync(path.join(__dirname, 'fixtures', 'clip.webm')); // 40 s, 160×90, VP9 and Opus
const SRT = Array.from({ length: 19 }, (_, i) => (i + 1) + '\n00:00:' + String(i * 2 + 1).padStart(2, '0') + ',000 --> 00:00:' + String(i * 2 + 2).padStart(2, '0') + ',900\nProbni titl ' + (i + 1) + '\n').join('\n');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqPtfDwAEgAH+ZkT3tgAAAABJRU5ErkJggg==', 'base64');
const TV = 'Mozilla/5.0 (Linux; Android 12; BRAVIA 4K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

function hash(text) { let h = 0; for (const c of text) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
function row(type, key) { const list = POOL.filter((m) => m.type === type); const start = hash(key) % list.length; return list.slice(start).concat(list.slice(0, start)).slice(0, 40); }
function search(type, q) { return POOL.filter((m) => m.type === type && m.name.toLowerCase().includes(q.toLowerCase())); }
function meta(type, id) {
  const m = POOL.find((x) => x.id === id) || Object.assign({}, POOL.find((x) => x.type === type), { id });
  const out = Object.assign({}, m, { type, app_extras: { recommendations: row(type, 'rec' + id).filter((x) => x.id !== id).slice(0, 8) } });
  if (type === 'series') out.videos = [1, 2, 3].map((n) => ({ id: id + ':1:' + n, season: 1, episode: n, title: 'Epizoda ' + n, released: '2020-01-0' + n + 'T00:00:00.000Z' }));
  return out;
}
// The first title of the shipped dub-hr.json: a ready English file and a Croatian dub TorBox must fetch first.
const DUBBED_ID = new RegExp('/' + require('../../dub-hr.json').items[0].id + '\\b');
const DUBBED = { streams: [
  { name: 'Torrentio\n1080p [TB+]', title: 'Film.2018.1080p.BluRay.x264.AAC\n👤 60 💾 2 GB\n🇬🇧', url: 'https://video.test/en.mp4', behaviorHints: { filename: 'Film.2018.1080p.BluRay.x264.AAC.mp4' } },
  { name: 'Torrentio\n1080p [TB download]', title: 'Film.(2018).1080p.crtani.film.hrvatski.sink\n👤 4 💾 1.6 GB\n🇭🇷', url: 'https://video.test/hr.mp4', behaviorHints: { filename: 'Film.2018.1080p.hrvatski.sink.mp4' } }
] };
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
    if ((m = /^catalog\/(movie|series)\/([^/]+)(?:\/(.+))?\.json$/.exec(rest))) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ metas: /skip=([4-9]\d|\d{3,})/.test(m[3] || '') ? [] : /search=/.test(m[3] || '') ? search(m[1], decodeURIComponent(/search=([^/&]*)/.exec(m[3])[1])) : row(m[1], rest) }) });
    if ((m = /^meta\/(movie|series)\/([^/]+)\.json$/.exec(rest))) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ meta: meta(m[1], m[2]) }) });
    if (/^subtitles\//.test(rest)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ subtitles: [{ id: 's1', lang: 'hrv', url: 'https://subs.test/a.srt', releaseName: 'Film.2024.1080p.WEB-DL' }] }) });
    if (/^health\//.test(rest)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [] }) });
    return route.fulfill({ status: 404, body: '' });
  }
  if (url.hostname === 'torrentio.strem.fun' && /\/manifest\.json$/.test(url.pathname)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 'com.stremio.torrentio.addon', version: '0.0.15', name: 'Torrentio', resources: ['stream'], types: ['movie', 'series'], idPrefixes: ['tt'], catalogs: [] }) });
  if (url.hostname === 'torrentio.strem.fun' && /\/stream\//.test(url.pathname)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify(DUBBED_ID.test(url.pathname) ? DUBBED : STREAMS) });
  if (url.hostname === 'video.test') {
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers()['range'] || '');
    if (!range) return route.fulfill({ status: 200, contentType: 'video/webm', headers: { 'accept-ranges': 'bytes' }, body: CLIP });
    const from = Number(range[1]), to = range[2] ? Math.min(Number(range[2]), CLIP.length - 1) : CLIP.length - 1;
    return route.fulfill({ status: 206, contentType: 'video/webm', headers: { 'accept-ranges': 'bytes', 'content-range': 'bytes ' + from + '-' + to + '/' + CLIP.length }, body: CLIP.subarray(from, to + 1) });
  }
  if (url.hostname === 'subs.test') return route.fulfill({ contentType: 'text/plain; charset=utf-8', body: SRT });
  if (/\.(jpe?g|png|webp)$/i.test(url.pathname) || url.hostname === 'image.tmdb.org') return route.fulfill({ contentType: 'image/png', body: PIXEL });
  return route.abort(); // profiles, shared learning reports, video, trailers, realtime: never reach anything real
}
let missing = [];

function settings(extra) {
  return Object.assign({ addons: [CATALOG + 'manifest.json', 'https://torrentio.strem.fun/torbox=e2e-test-key/manifest.json'], server: '', torrents: false, welcomed: true, profiles: [{ id: 'main', avatar: null, name: 'Test' }], profile: 'main', introSound: false }, extra);
}

async function open(browser, options) {
  const ctx = await browser.newContext(Object.assign({}, options, { settings: undefined, route: undefined }));
  await ctx.route('**/*', answer);
  if (options.route) await ctx.route(TYPE_API, options.route); // a stand-in for the profiles service
  await ctx.addInitScript((s) => { try { if (!sessionStorage.getItem('e2e')) { localStorage.clear(); localStorage.setItem('luma-tv:v1:settings', JSON.stringify(s)); sessionStorage.setItem('e2e', '1'); } sessionStorage.setItem('luma-intro', '1'); } catch (_) {} }, settings(options.settings));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(APP, { waitUntil: 'load' });
  if (!options.settings || !options.settings.profiles) await page.waitForFunction(() => document.querySelectorAll('.shelf .card').length > 20, null, { timeout: 20000 });
  return { ctx, page, errors };
}
const step = async (page, name, fn) => { try { return await fn(); } catch (e) { await page.screenshot({ path: path.join(require('node:os').tmpdir(), 'e2e-fail.png') }).catch(() => {}); console.error('e2e step failed: ' + name + ' (top layer: ' + (await top(page).catch(() => '?')) + ', focus: ' + (await focused(page).catch(() => '?')) + ')'); e.message = name + ': ' + e.message + ' (top layer: ' + (await top(page).catch(() => '?')) + ', focus: ' + (await focused(page).catch(() => '?')) + ')'; throw e; } };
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

    await t.test('Player: plays, remote seeks and pauses, Back returns to details', async () => {
      const { ctx, page, errors } = await open(browser, { viewport: { width: 1920, height: 1080 }, userAgent: TV });
      await page.focus('.shelf .card');
      await page.keyboard.press('Enter');
      await step(page, 'details', () => page.waitForFunction(() => document.activeElement && document.activeElement.dataset.focus === 'detail-play', null, { timeout: 10000 }));
      await page.keyboard.press('Enter');
      await step(page, 'video plays', () => page.waitForFunction(() => { const v = document.querySelector('.layer.player video'); return v && v.currentTime > 1 && !v.paused; }, null, { timeout: 15000 }));
      await page.waitForTimeout(4000); // the controls fade, so the arrows seek
      const before = await page.evaluate(() => document.querySelector('.layer.player video').currentTime);
      await page.keyboard.press('ArrowRight');
      await step(page, 'ArrowRight seeks forward', () => page.waitForFunction((t0) => document.querySelector('.layer.player video').currentTime >= t0 + 5, before, { timeout: 5000 }));
      await page.keyboard.press('Space');
      await step(page, 'Space pauses', () => page.waitForFunction(() => document.querySelector('.layer.player video').paused, null, { timeout: 5000 }));
      await page.keyboard.press('Space');
      await step(page, 'Space plays again', () => page.waitForFunction(() => !document.querySelector('.layer.player video').paused, null, { timeout: 5000 }));
      await step(page, 'subtitles shown', () => page.waitForFunction(() => [...document.querySelectorAll('.layer.player *')].some((n) => n.children.length === 0 && /Probni titl/.test(n.textContent)) || [...document.querySelectorAll('.layer.player video')].some((v) => [...v.textTracks].some((t) => t.mode === 'showing')), null, { timeout: 10000 }));
      await page.keyboard.press('Escape');
      await step(page, 'Back: details', () => page.waitForFunction(() => /\bdetail\b/.test(([...document.querySelectorAll('.layer')].pop() || {}).className || ''), null, { timeout: 10000 }));
      assert.deepStrictEqual(errors, [], 'no script errors');
      await ctx.close();
    });

    await t.test('Search and Moja lista', async () => {
      const { ctx, page, errors } = await open(browser, { viewport: { width: 1440, height: 900 } });
      const nav = (label) => page.evaluate((text) => [...document.querySelectorAll('nav button, .rail button')].find((b) => b.textContent.trim() === text).click(), label);
      // Search finds a title by name
      const name = POOL.find((m) => m.type === 'movie' && /^[A-Za-z]{4,}/.test(m.name)).name.split(' ')[0];
      await nav('Traži');
      await step(page, 'search box', () => page.waitForSelector('[data-focus="search-input"]', { timeout: 10000 }));
      await page.fill('[data-focus="search-input"]', name);
      await step(page, 'search results', () => page.waitForFunction((q) => [...document.querySelectorAll('.card')].some((c) => (c.getAttribute('aria-label') || '').toLowerCase().includes(q.toLowerCase())), name, { timeout: 10000 }));
      // Moja lista: saved from details, shown on the page, removed again; the page stays and focus is not lost
      await nav('Početna');
      await page.waitForFunction(() => document.querySelectorAll('.shelf .card').length > 20);
      const title = await page.evaluate(() => document.querySelector('.shelf .card').getAttribute('aria-label'));
      await page.click('.shelf .card');
      await step(page, 'details', () => page.waitForSelector('[data-focus="detail-save"]', { timeout: 10000 }));
      await page.click('[data-focus="detail-save"]');
      await page.keyboard.press('Escape');
      await nav('Moja lista');
      await step(page, 'saved title on Moja lista', () => page.waitForFunction((t) => [...document.querySelectorAll('.card')].some((c) => c.getAttribute('aria-label') === t), title, { timeout: 10000 }));
      await page.evaluate((t) => [...document.querySelectorAll('.card')].find((c) => c.getAttribute('aria-label') === t).click(), title);
      await step(page, 'details again', () => page.waitForSelector('[data-focus="detail-save"]', { timeout: 10000 }));
      await page.click('[data-focus="detail-save"]');
      await page.keyboard.press('Escape');
      await step(page, 'Moja lista is empty and still shown', () => page.waitForSelector('.empty-state [data-focus="saved-search"]', { timeout: 10000 }));
      assert.ok(await page.evaluate(() => !document.querySelector('.layer')), 'no layer left open');
      assert.deepStrictEqual(errors, [], 'no script errors');
      await ctx.close();
    });

    await t.test('Djeca: Sinkronizirani crtići, played dubbed', async () => {
      const { ctx, page, errors } = await open(browser, { viewport: { width: 1920, height: 1080 }, userAgent: TV });
      await page.evaluate(() => [...document.querySelectorAll('nav button, .rail button')].find((b) => /Djeca/.test(b.textContent + b.getAttribute('aria-label'))).click());
      await step(page, 'the dubbed row with HRV cards', () => page.waitForFunction(() => [...document.querySelectorAll('.shelf')].some((s) => /Sinkronizirani crtići/.test(s.textContent) && s.querySelector('.dub-badge')), null, { timeout: 15000 }));
      await page.evaluate(() => [...document.querySelectorAll('.shelf')].find((s) => /Sinkronizirani crtići/.test(s.textContent)).querySelector('.card').focus());
      await page.keyboard.press('Enter');
      await step(page, 'details', () => page.waitForFunction(() => document.activeElement && document.activeElement.dataset.focus === 'detail-play', null, { timeout: 10000 }));
      await page.keyboard.press('Enter');
      await step(page, 'the Croatian dub plays, not the ready English file', () => page.waitForFunction(() => { const v = document.querySelector('.layer.player video'); return v && /hr\.mp4/.test(v.currentSrc || v.src); }, null, { timeout: 15000 }));
      assert.deepStrictEqual(errors, [], 'no script errors');
      await ctx.close();
    });

    await t.test('Account: a like and Moja lista made on the phone show on the TV after a restart', async () => {
      // In-memory profiles service: list, create, push (refused over a newer save, like the real one), pull.
      const rows = [];
      let clock = Date.parse('2027-01-01T00:00:00Z');
      const service = async (route) => {
        const b = JSON.parse(route.request().postData() || '{}');
        const reply = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        const row = rows.find((r) => r.id === b.id);
        const save = (r) => Object.assign(r, { data: b.data, avatar: b.avatar, updated_at: new Date((clock += 1000)).toISOString() });
        if (b.action === 'list') return reply(200, { profiles: rows });
        if (b.action === 'create') return reply(200, rows.find((r) => r.data.client === b.data.client) || rows[rows.push(save({ id: '00000000-0000-4000-8000-00000000000' + rows.length })) - 1]);
        if (b.action === 'pull') return row ? reply(200, row) : reply(404, {});
        if (b.action === 'push') return !row ? reply(404, {}) : b.at && b.at !== row.updated_at ? reply(409, { error: 'stale' }) : reply(200, save(row));
        return reply(400, {});
      };
      const account = { account: { id: 'tb:e2e', session: 's1.e2e' }, profiles: [{ id: 'main', avatar: null, name: 'Ivan' }] };
      const stored = (page) => page.evaluate(() => ({ list: JSON.parse(localStorage.getItem('luma-tv:v1:bookmarks') || '[]').map((m) => m.id), votes: Object.keys(localStorage).filter((k) => /experience:/.test(k)).map((k) => JSON.parse(localStorage.getItem(k)).ratings || {}) }));

      const tv = await open(browser, { viewport: { width: 1920, height: 1080 }, userAgent: TV, settings: account, route: service });
      await step(tv.page, 'the TV saves its profile to the account', () => tv.page.waitForFunction(() => JSON.parse(localStorage.getItem('luma-tv:v1:settings')).profiles[0].cloud, null, { timeout: 15000 }));

      const phone = await open(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, settings: { account: account.account, profiles: [{ id: 'main', avatar: null }] }, route: service });
      await step(phone.page, 'the phone takes the account profile', () => phone.page.waitForFunction(() => JSON.parse(localStorage.getItem('luma-tv:v1:settings')).profiles[0].cloud, null, { timeout: 15000 }));
      await phone.page.waitForFunction(() => document.querySelectorAll('.shelf .card').length > 5, null, { timeout: 20000 });
      await phone.page.evaluate(() => document.querySelector('.shelf .card').click());
      await step(phone.page, 'details on the phone', () => phone.page.waitForSelector('[data-focus="detail-like"]', { timeout: 10000 }));
      await phone.page.click('[data-focus="detail-like"]');
      await phone.page.click('[data-focus="detail-save"]');
      const mine = await stored(phone.page);
      assert.ok(mine.list.length === 1 && mine.votes.some((r) => Object.keys(r).length), 'the phone kept the like and Moja lista');
      // Closed right away: hidden before the 6-second timer, the change still goes up
      await phone.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
      await step(phone.page, 'the change reaches the account at once', async () => { for (let i = 0; i < 30 && !(rows[0].data.bookmarks || []).length; i++) await phone.page.waitForTimeout(100); assert.ok((rows[0].data.bookmarks || []).length, 'bookmarks on the server'); });
      const saved = rows[0].data.bookmarks[0].id;

      // The TV likes something else just before it is switched off (its own timer never fires), then starts again
      await tv.page.evaluate(() => { const c = [...document.querySelectorAll('.shelf .card')][3]; c.click(); });
      await step(tv.page, 'details on the TV', () => tv.page.waitForSelector('[data-focus="detail-like"]', { timeout: 10000 }));
      await tv.page.click('[data-focus="detail-like"]');
      await tv.page.reload({ waitUntil: 'load' });
      await step(tv.page, 'after the restart the TV has the phone\'s Moja lista and both likes', () => tv.page.waitForFunction((want) => { const l = JSON.parse(localStorage.getItem('luma-tv:v1:bookmarks') || '[]').map((m) => m.id); const v = Object.keys(localStorage).filter((k) => /experience:/.test(k)).map((k) => JSON.parse(localStorage.getItem(k)).ratings || {}); const n = v.reduce((a, r) => a + Object.keys(r).filter((k) => r[k].value === 1).length, 0); return l.indexOf(want) >= 0 && n >= 2; }, saved, { timeout: 20000 }));
      await step(tv.page, 'and the account has both likes too', async () => { for (let i = 0; i < 80; i++) { const r = rows[0].data.experience && rows[0].data.experience.ratings || {}; if (Object.keys(r).filter((k) => r[k].value === 1).length >= 2) return; await tv.page.waitForTimeout(100); } assert.fail('the account lacks a like'); });
      assert.deepStrictEqual(tv.errors.concat(phone.errors), [], 'no script errors');
      await tv.ctx.close();
      await phone.ctx.close();
    });

    await t.test('Kids profile: Postavke ask for the PIN', async () => {
      const kids = { profiles: [{ id: 'main', avatar: null, name: 'Dijete', kids: true }], pin: '1234' };
      const { ctx, page, errors } = await open(browser, { viewport: { width: 1440, height: 900 }, settings: Object.assign({ oneProfile: true }, kids) });
      await page.waitForFunction(() => document.querySelectorAll('.shelf .card').length > 5, null, { timeout: 20000 });
      await page.evaluate(() => [...document.querySelectorAll('nav button, .rail button')].find((b) => b.textContent.trim() === 'Postavke').click());
      await step(page, 'PIN pad', () => page.waitForSelector('[data-focus="code-1"]', { timeout: 10000 }));
      for (const d of '9999') await page.click('[data-focus="code-' + d + '"]');
      await page.waitForTimeout(300);
      assert.ok(await page.$('[data-focus="code-1"]'), 'a wrong PIN keeps the pad');
      for (const d of '1234') await page.click('[data-focus="code-' + d + '"]');
      await step(page, 'Postavke open after the right PIN', () => page.waitForSelector('[data-focus="profile-switch"]', { timeout: 10000 }));
      assert.deepStrictEqual(errors, [], 'no script errors');
      await ctx.close();
    });

    assert.deepStrictEqual([...new Set(missing)], [], 'every file the app asks for exists');
  } finally {
    await browser.close();
  }
});

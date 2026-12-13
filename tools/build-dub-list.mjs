// Builds dub-hr.json: children's and animated titles for which a Croatian, Bosnian or Serbian dubbed source is publicly listed.
// LUMA shows these on the Djeca page when the viewer asks for Croatian dubbing. Run: node tools/build-dub-list.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../experience.js');
const CATALOG = 'https://v3-cinemeta.strem.io', STREAMS = 'https://torrentio.strem.fun';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function json(url) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30000) });
      if (r.status === 429 || r.status >= 500) { await sleep(15000 * (attempt + 1)); continue; }
      return r.ok ? await r.json() : null;
    } catch { await sleep(5000); }
  }
  return null;
}

const DUBS = ['hr', 'bs', 'sr']; // E.dubbedIn decides what counts as a real dub

const pages = [['movie', 'Animation', 70], ['movie', 'Family', 30], ['series', 'Animation', 24], ['series', 'Family', 10]]; // 50 titles a page, most popular first
const titles = new Map();
for (const [type, genre, count] of pages) for (let p = 0; p < count; p++) {
  const data = await json(`${CATALOG}/catalog/${type}/top/genre=${genre}${p ? `&skip=${p * 50}` : ''}.json`);
  if (!data || !(data.metas || []).length) break; // the catalogue has no more pages for this genre
  for (const m of (data && data.metas) || []) if (/^tt\d+$/.test(m.id) && !titles.has(m.id))
    titles.set(m.id, { id: m.id, type, name: m.name, poster: m.poster, releaseInfo: m.releaseInfo, genres: (m.genres || m.genre || []).slice(0, 3) });
}
console.log(`${titles.size} titles to check`);

const found = []; let checked = 0, failed = 0;
for (const title of titles.values()) {
  const data = await json(`${STREAMS}/stream/${title.type}/${title.id}${title.type === 'series' ? ':1:1' : ''}.json`);
  if (!data) failed++; else { const dub = DUBS.filter(l => (data.streams || []).some(s => E.dubbedIn(s, DUBS).includes(l))); if (dub.length) found.push({ ...title, dub }); }
  if (++checked % 25 === 0) console.log(`${checked}/${titles.size} checked, ${found.length} dubbed, ${failed} unanswered`);
  await sleep(1200);
}
// More than a fifth unanswered means the source was down or limiting us: keep the previous list rather than ship a thin one.
if (failed > titles.size / 5) { console.error(`Too many unanswered checks (${failed}); list not written.`); process.exit(1); }
fs.writeFileSync(new URL('../dub-hr.json', import.meta.url), JSON.stringify({ updated: new Date().toISOString().slice(0, 10), items: found }) + '\n');
console.log(`done: ${found.length} dubbed titles of ${titles.size}`);

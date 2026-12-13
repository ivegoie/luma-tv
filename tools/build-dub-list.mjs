// Builds dub-hr.json: children's and animated titles for which a Croatian-dubbed source is publicly listed.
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

// A file made for Croatian viewers, not a multi-language pack: TV browsers rarely let the viewer switch audio tracks.
function dubbed(stream) {
  const langs = E.audioLanguages(stream), text = [stream.name, stream.title, stream.behaviorHints && stream.behaviorHints.filename].join(' ');
  return langs.includes('hr') && (langs.length === 1 || /sinkroniz|hrvatski[ ._-]?sink|HR[ ._-]?(?:sync|sink|dub)/i.test(text));
}

const pages = [['movie', 'Animation', 8], ['movie', 'Family', 4], ['series', 'Animation', 4], ['series', 'Family', 2]]; // 50 titles a page
const titles = new Map();
for (const [type, genre, count] of pages) for (let p = 0; p < count; p++) {
  const data = await json(`${CATALOG}/catalog/${type}/top/genre=${genre}${p ? `&skip=${p * 50}` : ''}.json`);
  for (const m of (data && data.metas) || []) if (/^tt\d+$/.test(m.id) && !titles.has(m.id))
    titles.set(m.id, { id: m.id, type, name: m.name, poster: m.poster, releaseInfo: m.releaseInfo, genres: (m.genres || m.genre || []).slice(0, 3) });
}
console.log(`${titles.size} titles to check`);

const found = []; let checked = 0, failed = 0;
for (const title of titles.values()) {
  const data = await json(`${STREAMS}/stream/${title.type}/${title.id}${title.type === 'series' ? ':1:1' : ''}.json`);
  if (!data) failed++; else if ((data.streams || []).some(dubbed)) found.push(title);
  if (++checked % 25 === 0) console.log(`${checked}/${titles.size} checked, ${found.length} dubbed, ${failed} unanswered`);
  await sleep(1200);
}
// More than a fifth unanswered means the source was down or limiting us: keep the previous list rather than ship a thin one.
if (failed > titles.size / 5) { console.error(`Too many unanswered checks (${failed}); list not written.`); process.exit(1); }
fs.writeFileSync(new URL('../dub-hr.json', import.meta.url), JSON.stringify({ updated: new Date().toISOString().slice(0, 10), items: found }) + '\n');
console.log(`done: ${found.length} dubbed titles of ${titles.size}`);

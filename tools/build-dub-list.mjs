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

// Which of Croatian, Bosnian and Serbian a file is dubbed in. Only files made for those viewers count, not multi-language
// packs: TV browsers rarely let the viewer switch audio tracks.
const DUBS = ['hr', 'bs', 'sr'];
function dubs(stream) {
  const langs = E.audioLanguages(stream), own = langs.filter(l => DUBS.includes(l));
  const text = [stream.name, stream.title, stream.behaviorHints && stream.behaviorHints.filename].join(' ');
  return own.length && (own.length === langs.length || /sin[kh]roniz|(?:hrvatski|srpski|bosanski)[ ._-]?sink|HR[ ._-]?(?:sync|sink|dub)/i.test(text)) ? own : [];
}

const pages = [['movie', 'Animation', 30], ['movie', 'Family', 10], ['series', 'Animation', 8], ['series', 'Family', 5]]; // 50 titles a page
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
  if (!data) failed++; else { const dub = DUBS.filter(l => (data.streams || []).some(s => dubs(s).includes(l))); if (dub.length) found.push({ ...title, dub }); }
  if (++checked % 25 === 0) console.log(`${checked}/${titles.size} checked, ${found.length} dubbed, ${failed} unanswered`);
  await sleep(1200);
}
// More than a fifth unanswered means the source was down or limiting us: keep the previous list rather than ship a thin one.
if (failed > titles.size / 5) { console.error(`Too many unanswered checks (${failed}); list not written.`); process.exit(1); }
fs.writeFileSync(new URL('../dub-hr.json', import.meta.url), JSON.stringify({ updated: new Date().toISOString().slice(0, 10), items: found }) + '\n');
console.log(`done: ${found.length} dubbed titles of ${titles.size}`);

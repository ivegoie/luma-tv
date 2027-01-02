// Builds dub-hr.json: children's and animated titles for which a Croatian, Bosnian or Serbian dubbed source is publicly listed.
// tools/check-dub-sources.mjs then keeps only titles with a seeded dubbed torrent a TV can play. ChillDuck shows them on Djeca
// as "Sinkronizirani crtići", and all of Djeca when the viewer asks for Croatian dubbing.
//
//   node tools/build-dub-list.mjs         top up: check only titles never checked before, keep what is already listed
//   node tools/build-dub-list.mjs --all   start over: check every title again and replace the list
//
// tools/dub-checked.json remembers which titles have been looked at, so a top-up is minutes, not hours.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../experience.js');
const CATALOG = 'https://nhhwewykhznnlsorgtax.supabase.co/functions/v1/catalog', STREAMS = 'https://torrentio.strem.fun';
const OUT = new URL('../dub-hr.json', import.meta.url), CHECKED = new URL('./dub-checked.json', import.meta.url);
const ALL = process.argv.includes('--all');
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
const forChildren = m => (m.genres || m.genre || []).some(g => /^(animation|family)$/i.test(g));

// Every page of one catalogue list, most popular first. `keep` narrows a list that is not already about children.
async function list(type, id, genre, keep) {
  const out = []; let read = 0;
  for (let page = 0; page < 200; page++) {
    const data = await json(`${CATALOG}/catalog/${type}/${id}/genre=${encodeURIComponent(genre)}${read ? `&skip=${read}` : ''}.json`);
    const metas = (data && data.metas) || [];
    if (!metas.length) break; // the catalogue has no more pages
    read += metas.length;
    for (const m of metas) if (/^tt\d+$/.test(m.id) && (!keep || keep(m))) out.push({ id: m.id, type, name: m.name, poster: m.poster, releaseInfo: m.releaseInfo, genres: (m.genres || m.genre || []).slice(0, 3) });
  }
  return out;
}

// Candidates: the whole Animation and Family lists for films and series, then the children's films of every year since 1990
// (the genre lists stop at the better known titles; the yearly ones reach further).
const titles = new Map();
const add = items => { for (const t of items) if (!titles.has(t.id)) titles.set(t.id, t); };
for (const [type, genre] of [['movie', 'Animation'], ['movie', 'Family'], ['series', 'Animation'], ['series', 'Family']]) add(await list(type, 'top', genre));
const fromGenres = titles.size;
for (let year = new Date().getFullYear(); year >= 1990; year--) add(await list('movie', 'year', String(year), forChildren));
console.log(`${titles.size} candidates (${fromGenres} from the genre lists, ${titles.size - fromGenres} more from the yearly lists)`);

const before = ALL || !fs.existsSync(OUT) ? [] : JSON.parse(fs.readFileSync(OUT, 'utf8')).items;
const found = new Map(before.map(t => [t.id, t])); // listed titles keep their place: the list is ordered by popularity
const checked = new Set(ALL || !fs.existsSync(CHECKED) ? [] : JSON.parse(fs.readFileSync(CHECKED, 'utf8')));
const todo = [...titles.values()].filter(t => !checked.has(t.id) && !found.has(t.id));
console.log(`${todo.length} to check, ${found.size} already listed, ${checked.size} looked at before`);

function save() {
  fs.writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString().slice(0, 10), items: [...found.values()] }) + '\n');
  fs.writeFileSync(CHECKED, JSON.stringify([...checked]) + '\n');
}

let done = 0, failed = 0;
for (const title of todo) {
  const data = await json(`${STREAMS}/stream/${title.type}/${title.id}${title.type === 'series' ? ':1:1' : ''}.json`);
  if (!data) failed++; // not remembered as checked, so the next run tries it again
  else {
    checked.add(title.id);
    const dub = DUBS.filter(l => (data.streams || []).some(s => E.dubbedIn(s, DUBS).includes(l)));
    if (dub.length) found.set(title.id, { ...title, dub });
  }
  if (++done % 100 === 0) { console.log(`${done}/${todo.length} checked, ${found.size} dubbed in all (${found.size - before.length} new), ${failed} unanswered`); if (!ALL) save(); }
  // More than a fifth unanswered means the source is down or limiting us: stop rather than grind on. A top-up has saved what it
  // found so far; a full rebuild keeps the previous list rather than ship a thin one.
  if (done >= 50 && failed > done / 5) { console.error(`Too many unanswered checks (${failed} of ${done}); stopping.`); if (!ALL) save(); process.exit(1); }
  await sleep(1000);
}
save();
console.log(`done: ${found.size} dubbed titles (${found.size - before.length} new) after ${done} checks, ${failed} unanswered`);

// Keeps in dub-hr.json only the titles a TV can really play dubbed: Torrentio lists a Croatian, Bosnian or Serbian dubbed
// torrent with enough seeders, in a format TVs play (H.264 or HEVC, AAC or Dolby Digital; not DTS, TrueHD, AV1 or Dolby Vision
// alone). Each kept title records the best such torrent's seeders, so the app can list it without checking on the device first.
//
//   node tools/check-dub-sources.mjs            check every title in dub-hr.json again
//   MIN_SEEDS=10 node tools/check-dub-sources.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../experience.js');
const OUT = new URL('../dub-hr.json', import.meta.url);
const STREAMS = 'https://torrentio.strem.fun';
const MIN_SEEDS = Number(process.env.MIN_SEEDS) || 3; // dubbed torrents are thin: 5+ left 26 of 402 titles, 3+ leaves 140
const DUBS = ['hr', 'bs', 'sr'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// What a typical TV browser plays (Android TV, Tizen, webOS, VIDAA): checked with the app's own rule, experience.compatibilityIssue.
const TV = {
  canPlay(type) {
    if (/dts|mlpa|av01|flac/.test(type)) return '';
    return /avc1|hvc1|hev1|mp4a|ac-3|ec-3|opus/.test(type) ? 'probably' : '';
  }
};
export function seeders(stream) {
  const m = /👤\s*(\d+)/.exec(stream.title || stream.description || '');
  return m ? Number(m[1]) : 0;
}
export function playableDub(stream) {
  const text = [stream.name, stream.title, stream.behaviorHints && stream.behaviorHints.filename].join(' ');
  if (/\b(?:dv|dovi|dolby[ ._-]?vision)\b/i.test(text) && !/\bhdr(?:10)?\b/i.test(text)) return false; // Dolby Vision alone
  return E.dubbedIn(stream, DUBS).length > 0 && !E.compatibilityIssue(stream, { canPlay: TV.canPlay }) && seeders(stream) >= MIN_SEEDS;
}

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

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const list = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const kept = [];
  let failed = 0;
  for (const [i, title] of list.items.entries()) {
    const data = await json(`${STREAMS}/stream/${title.type}/${title.id}${title.type === 'series' ? ':1:1' : ''}.json`);
    if (!data) { failed++; kept.push(title); } // unanswered: kept as it was, checked again next time
    else {
      const best = (data.streams || []).filter(playableDub).sort((a, b) => seeders(b) - seeders(a))[0];
      if (best) kept.push(Object.assign({}, title, { dub: DUBS.filter((l) => E.dubbedIn(best, DUBS).includes(l)), seeds: seeders(best) }));
    }
    if ((i + 1) % 50 === 0) console.log(`${i + 1}/${list.items.length} checked, ${kept.length} kept, ${failed} unanswered`);
    if (i >= 50 && failed > (i + 1) / 5) { console.error('Too many unanswered checks; the list is left as it was.'); process.exit(1); }
    await sleep(800);
  }
  fs.writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString().slice(0, 10), minSeeds: MIN_SEEDS, items: kept }) + '\n');
  console.log(`done: ${kept.length} of ${list.items.length} titles have a dubbed torrent a TV can play (${MIN_SEEDS}+ seeders), ${failed} unanswered`);
}

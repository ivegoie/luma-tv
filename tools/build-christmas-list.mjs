// Builds christmas.json: the films behind the seasonal "Božićni filmovi" row. Each id is checked against the catalogue and kept only
// if the title there contains the words expected for it, so a mistyped id cannot put the wrong film in the row.
// Run: node tools/build-christmas-list.mjs
import fs from 'node:fs';
const WANTED = [
  ['tt0099785', 'Home Alone'], ['tt0104431', 'Home Alone 2'], ['tt0319343', 'Elf'], ['tt0170016', 'Grinch'], ['tt2709692', 'Grinch'],
  ['tt0338348', 'Polar Express'], ['tt4729430', 'Klaus'], ['tt0314331', 'Love Actually'], ['tt0457939', 'Holiday'], ['tt0095016', 'Die Hard'],
  ['tt0099423', 'Die Hard 2'], ['tt1067106', 'Christmas Carol'], ['tt1430607', 'Arthur Christmas'], ['tt0107688', 'Nightmare Before Christmas'],
  ['tt0116705', 'Jingle All the Way'], ['tt0111070', 'Santa Clause'], ['tt0304669', 'Santa Clause 2'], ['tt0307987', 'Bad Santa'],
  ['tt0097958', 'Christmas Vacation'], ['tt0110527', 'Miracle on 34th Street'], ['tt0096061', 'Scrooged'], ['tt0087363', 'Gremlins'],
  ['tt2990140', 'Christmas Chronicles'], ['tt12003946', 'Violent Night'], ['tt8623904', 'Last Christmas'], ['tt14948432', 'Red One'],
  ['tt0038650', 'Wonderful Life'], ['tt1446192', 'Rise of the Guardians'], ['tt0486583', 'Fred Claus'], ['tt0369436', 'Four Christmases'],
  ['tt0790604', 'Deck the Halls'], ['tt1711525', 'Office Christmas Party'], ['tt5657846', "Daddy's Home 2"], ['tt3530002', 'Night Before'],
  ['tt3850590', 'Krampus'], ['tt0141109', 'Jack Frost'], ['tt0085334', 'Christmas Story'], ['tt0104940', 'Muppet Christmas Carol'],
  ['tt0388419', 'Christmas with the Kranks'], ['tt0119303', 'Home Alone 3'], ['tt11012066', 'Home Sweet Home Alone'], ['tt0356680', 'Family Stone'],
  ['tt0086465', 'Trading Places'], ['tt0099487', 'Edward Scissorhands'], ['tt0114924', 'While You Were Sleeping'], ['tt0240890', 'Serendipity'],
  ['tt0218967', 'Family Man'], ['tt0252028', 'Surviving Christmas'], ['tt0433400', 'Just Friends'], ['tt2279339', 'Love the Coopers'],
  ['tt8522006', 'Happiest Season'], ['tt10999120', 'Spirited'], ['tt11540284', '8-Bit Christmas'], ['tt14849194', 'Holdovers'],
  ['tt10187208', 'Boy Called Christmas'], ['tt4587656', 'Star'], ['tt11057302', 'Christmas Chronicles'], ['tt14109942', 'Falling for Christmas'],
  ['tt14471346', 'Candy Cane Lane'], ['tt2328900', 'Noelle'], ['tt0085936', "Mickey's Christmas Carol"],
];
// Dubbed cartoons that are Christmas films by their title belong in the row too.
const dubbed = JSON.parse(fs.readFileSync(new URL('../dub-hr.json', import.meta.url), 'utf8')).items
  .filter(m => m.type === 'movie' && /christmas|grinch|santa|polar express|klaus|nutcracker|scrooge/i.test(m.name)).map(m => [m.id, m.name]);

const items = [], seen = new Set(), dropped = [];
for (const [id, expected] of WANTED.concat(dubbed)) {
  if (seen.has(id)) continue; seen.add(id);
  let meta = null;
  try { const r = await fetch(`https://nhhwewykhznnlsorgtax.supabase.co/functions/v1/catalog/meta/movie/${id}.json`, { signal: AbortSignal.timeout(20000) }); meta = r.ok ? (await r.json()).meta : null; } catch { /* dropped below */ }
  if (!meta || !meta.name || !meta.poster || !meta.name.toLowerCase().includes(expected.toLowerCase())) { dropped.push(`${id} wanted "${expected}" got "${meta && meta.name}"`); continue; }
  items.push({ id, type: 'movie', name: meta.name, poster: meta.poster, background: meta.background || '', releaseInfo: String(meta.releaseInfo || meta.year || ''), genres: (meta.genres || meta.genre || []).slice(0, 3) });
}
fs.writeFileSync(new URL('../christmas.json', import.meta.url), JSON.stringify({ updated: new Date().toISOString().slice(0, 10), items }) + '\n');
console.log(`kept ${items.length}, dropped ${dropped.length}`); dropped.forEach(d => console.log('  dropped: ' + d));

// Builds the published site in _site: the repository as it is, stamped with this deploy's version, with the app's own scripts
// minified (ES5, for old TVs). The browser test runs against this folder, so what is tested is what is published.
//   node tools/build-site.mjs            (SHA and RUN come from GitHub Actions; locally "local" and 0)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { minify } from 'terser';
import * as espree from 'espree';
const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const out = path.join(root, '_site');
const sha = (process.env.GITHUB_SHA || 'local').slice(0, 7), run = process.env.GITHUB_RUN_NUMBER || '0';
const skip = new Set(['node_modules', '.git', '_site', '.github']);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
for (const name of fs.readdirSync(root)) if (!skip.has(name)) fs.cpSync(path.join(root, name), path.join(out, name), { recursive: true });

function edit(file, from, to, must) {
  const p = path.join(out, file), text = fs.readFileSync(p, 'utf8'), next = text.replace(from, to);
  if (!next.includes(must)) throw new Error(`${file}: could not stamp ${must}`);
  fs.writeFileSync(p, next);
}
// The app compares its own ?v= with version.json and reloads when idle (checkUpdate); Postavke show 1.<deploy number>.
edit('index.html', /\?v=[0-9a-z.]*/g, `?v=${sha}`, `app.js?v=${sha}`);
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ v: sha }));
edit('app.js', "var VERSION = 'dev'", `var VERSION = '1.${run}'`, `var VERSION = '1.${run}'`);

let before = 0, after = 0;
for (const file of fs.readdirSync(out).filter((f) => f.endsWith('.js'))) {
  const p = path.join(out, file), code = fs.readFileSync(p, 'utf8');
  const result = await minify(code, { ecma: 5, compress: { ecma: 5 }, mangle: true, format: { ecma: 5, comments: false } });
  espree.parse(result.code, { ecmaVersion: 5 }); // throws if anything newer than ES5 slipped in
  fs.writeFileSync(p, result.code);
  before += code.length; after += result.code.length;
}
console.log(`_site built (${sha}, 1.${run}): app scripts ${Math.round(before / 1024)} kB → ${Math.round(after / 1024)} kB`);

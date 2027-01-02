// app.js is what browsers load; its source lives in src/app/ as numbered parts of one function, joined here in order.
// Edit the parts, then run: npm run build. tests/app-build.test.cjs fails when app.js is older than its parts.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
export function joined() {
  const dir = path.join(root, 'src', 'app');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort().map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) fs.writeFileSync(path.join(root, 'app.js'), joined());

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
test('app.js is built from src/app (npm run build)', async () => {
  const { joined } = await import(path.join(__dirname, '..', 'tools', 'build-app.mjs'));
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8') === joined(), 'app.js differs from src/app: run npm run build');
});

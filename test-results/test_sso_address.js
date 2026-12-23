// Run: node test-results/test_sso_address.js
// Which sign-in server and HTML Studio config.js picks for each page address.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'config.js'), 'utf8');
const live = ['https://sso.technikh.com', 'https://htmlstudio.technikh.com'];
const dev = ['https://sso.dev.technikh.com', 'https://htmlstudio.dev.technikh.com'];
const local = ['http://localhost:3001', 'http://localhost:5500'];
const cases = {
  'levelup.technikh.com': live,
  'pragament.github.io': live,
  'levelup.dev.technikh.com': dev,
  'dev.technikh.com.evil.example': live,
  'levelup-dev.technikh.com': live,
  localhost: local,
  '127.0.0.1': local,
};
for (const [hostname, expected] of Object.entries(cases)) {
  const window = {}, store = new Map();
  const localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  vm.runInNewContext(source, { window, location: { hostname }, localStorage });
  assert.deepEqual([window.LEVELUP_SSO_URL, window.LEVELUP_HTMLSTUDIO_ORIGIN], expected, hostname);
}
console.log(`PASS: sign-in server and HTML Studio address for ${Object.keys(cases).length} page addresses`);

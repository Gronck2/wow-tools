const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { LANGS, pickLang, load, t } = require('../src/i18n');

const root = path.join(__dirname, '..');
const tables = Object.fromEntries(LANGS.map((l) => [l, load(l)]));
const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('every language has the same keys, placeholders, no empty strings', () => {
  const ru = tables.ru;
  for (const l of LANGS) {
    assert.deepStrictEqual(Object.keys(tables[l]).sort(), Object.keys(ru).sort(), l);
    for (const [k, v] of Object.entries(tables[l])) {
      assert.ok(v.trim() !== '', `${l}.${k} is empty`);
      assert.strictEqual(ph(v), ph(ru[k]), `${l}.${k} placeholders`);
    }
  }
});

test('every key used in the code exists; every error code has a message', () => {
  const src = ['main.js', 'renderer/renderer.js', 'renderer/index.html'].map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  const used = [...src.matchAll(/\bt\('([\w.]+)'|data-i18n="([\w.]+)"/g)].map((m) => m[1] || m[2]);
  assert.ok(used.length > 20);
  for (const k of used) assert.ok(k in tables.ru, `missing key ${k}`);
  for (const code of ['busy', 'game_running', 'no_wow', 'config_invalid', 'network', 'not_run', 'partial', 'io', 'failed', 'exe_missing', 'spawn', 'crash', 'timeout', 'watch_exited']) {
    assert.ok(`err.${code}` in tables.ru, `err.${code}`);
  }
  for (const k of ['wtf', 'addons']) assert.ok(`kind.${k}` in tables.ru);
  for (const s of ['config', 'detected', 'battlenet', 'none']) assert.ok(`src.${s}` in tables.ru);
});

test('locale choice and substitution', () => {
  assert.strictEqual(pickLang('ru-RU'), 'ru');
  assert.strictEqual(pickLang('de'), 'de');
  assert.strictEqual(pickLang('ja-JP'), 'en');
  assert.strictEqual(pickLang(undefined), 'en');
  assert.strictEqual(t({ a: 'x {n}' }, 'a', { n: 2 }), 'x 2');
  assert.strictEqual(t({}, 'nope'), 'nope');
});

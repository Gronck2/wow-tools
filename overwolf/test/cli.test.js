const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { parseEnvelope, runJson } = require('../src/cli');

const fake = path.join(__dirname, 'fixtures', 'fake.js');
const err = (code, params = {}, data) => JSON.stringify({ v: 1, type: 'error', command: 'x', error: { code, params, detail: 'secret text' }, ...(data ? { data } : {}) });

test('result', () => {
  assert.deepStrictEqual(parseEnvelope('{"v":1,"type":"result","command":"list","data":{"a":1}}\n', 0), { ok: true, data: { a: 1 } });
});

test('error with params', () => {
  const r = parseEnvelope(err('busy', { flavor: '_retail_', pid: 4 }), 1);
  assert.deepStrictEqual(r, { ok: false, kind: 'error', code: 'busy', params: { flavor: '_retail_', pid: 4 }, data: undefined });
});

test('partial and game_running keep data / codes', () => {
  const p = parseEnvelope(err('partial', {}, { created: [], failures: [1] }), 1);
  assert.strictEqual(p.code, 'partial');
  assert.deepStrictEqual(p.data, { created: [], failures: [1] });
  assert.strictEqual(parseEnvelope(err('game_running', { game: 'Wow.exe', flavor: null }), 1).code, 'game_running');
});

test('an unknown code is kept (the UI maps it to failed)', () => {
  assert.strictEqual(parseEnvelope(err('brand_new'), 1).code, 'brand_new');
});

test('exit code 2 is an error envelope too', () => {
  assert.strictEqual(parseEnvelope(err('invalid_args', { kind: 'x' }), 2).code, 'invalid_args');
});

test('crash: non-JSON, empty, two lines, wrong version, exit code mismatch', () => {
  for (const [out, code] of [
    ['thread panicked', 101],
    ['', 0],
    ['{"v":1,"type":"result","data":{}}\n{"v":1,"type":"result","data":{}}', 0],
    ['{"v":2,"type":"result","data":{}}', 0],
    ['{"v":1,"type":"result","data":{}}', 1],
    [err('failed'), 101],
  ]) {
    assert.deepStrictEqual(parseEnvelope(out, code), { ok: false, kind: 'crash' });
  }
});

test('runJson: fake exe result, argv has --config only when env is set', async () => {
  const env = { ...process.env, FAKE_MODE: 'echo' };
  delete env.WOW_TOOLS_CONFIG;
  const a = await runJson(['status'], { exe: process.execPath, prefixArgs: [fake], env });
  assert.deepStrictEqual(a, { ok: true, data: { args: ['--json', 'status'] } });
  const b = await runJson(['status'], { exe: process.execPath, prefixArgs: [fake], env: { ...env, WOW_TOOLS_CONFIG: 'c.toml' } });
  assert.deepStrictEqual(b.data.args, ['--config', 'c.toml', '--json', 'status']);
});

test('runJson: error output and a crash', async () => {
  const env = { ...process.env, FAKE_MODE: 'out', FAKE_OUT: err('busy', { flavor: '_retail_' }), FAKE_EXIT: '1' };
  assert.strictEqual((await runJson(['backup'], { exe: process.execPath, prefixArgs: [fake], env })).code, 'busy');
  const crash = await runJson(['backup'], { exe: process.execPath, prefixArgs: [fake], env: { ...env, FAKE_OUT: '', FAKE_EXIT: '101' } });
  assert.strictEqual(crash.kind, 'crash');
});

test('runJson: a missing exe is a spawn failure; a hung child is killed on timeout', async () => {
  assert.strictEqual((await runJson(['status'], { exe: path.join(__dirname, 'no-such.exe') })).kind, 'spawn');
  const r = await runJson(['status'], { exe: process.execPath, prefixArgs: [fake], env: { ...process.env, FAKE_MODE: 'hang' }, timeoutMs: 300 });
  assert.strictEqual(r.kind, 'timeout');
});

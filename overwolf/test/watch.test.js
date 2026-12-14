const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { initial, reduce, startWatch } = require('../src/watch');

const fake = path.join(__dirname, 'fixtures', 'fake.js');
const lines = fs
  .readFileSync(path.join(__dirname, 'fixtures', 'watch-session.jsonl'), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((l) => JSON.parse(l));

test('reducer: busy until the result event, progress, game, unknown event, stopped', () => {
  const states = [];
  let s = initial();
  for (const l of lines) states.push((s = reduce(s, l)));
  assert.strictEqual(states[0].started.pid, 31720);
  assert.deepStrictEqual(states[1].busy, { work: 'backup', manual: null });
  assert.deepStrictEqual(states[2].progress, { flavor: '_retail_', kind: 'wtf', percent: 0 });
  assert.strictEqual(states[2].busy.work, 'backup');
  assert.strictEqual(states[3].busy, null);
  assert.strictEqual(states[3].progress, null);
  assert.strictEqual(states[3].backup.created.length, 1);
  assert.deepStrictEqual(states[4].games, ['_retail_']);
  assert.deepStrictEqual(states[5], states[4]); // unknown event ignored
  assert.strictEqual(states[6].stopped, true);
});

test('reducer: an error event ends busy and keeps the code; a game close empties games', () => {
  let s = reduce(initial(), { v: 1, type: 'event', event: 'busy', data: { work: 'addons' } });
  s = reduce(s, { v: 1, type: 'event', event: 'error', data: { source: 'addons', error: { code: 'not_run', params: {}, detail: 'x' } } });
  assert.strictEqual(s.busy, null);
  assert.deepStrictEqual(s.error, { source: 'addons', code: 'not_run', params: {} });
  s = reduce({ ...s, games: ['_retail_'] }, { v: 1, type: 'event', event: 'game', data: { state: 'closed', game: 'Wow.exe', flavors: [] } });
  assert.deepStrictEqual(s.games, []);
});

test('reducer: a pre-loop error object', () => {
  const s = reduce(initial(), { v: 1, type: 'error', command: 'watch', error: { code: 'config_invalid', params: { path: 'p' }, detail: 'x' } });
  assert.strictEqual(s.error.code, 'config_invalid');
  assert.strictEqual(s.stopped, true);
});

test('startWatch with a fake child: lines arrive, stop() closes stdin and the child is gone', async () => {
  const got = [];
  let exit;
  const exited = new Promise((r) => (exit = r));
  const w = startWatch({ exe: process.execPath, prefixArgs: [fake], onLine: (l) => got.push(l), onExit: (code, stopping) => exit({ code, stopping }) });
  const deadline = Date.now() + 5000;
  while (!got.length && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
  assert.strictEqual(got[0].event, 'started');
  await w.stop();
  assert.deepStrictEqual(await exited, { code: 0, stopping: true });
  assert.strictEqual(got.at(-1).event, 'stopped');
  assert.throws(() => process.kill(w.pid, 0)); // no orphan
});

test('startWatch: a child that exits early is reported as not stopping; a missing exe too', async () => {
  const env = { ...process.env, FAKE_MODE: 'out', FAKE_EXIT: '3' };
  const r = await new Promise((resolve) => startWatch({ exe: process.execPath, prefixArgs: [fake], env, onLine() {}, onExit: (code, stopping) => resolve({ code, stopping }) }));
  assert.deepStrictEqual(r, { code: 3, stopping: false });
  const m = await new Promise((resolve) => startWatch({ exe: path.join(__dirname, 'no-such.exe'), onLine() {}, onExit: (code, stopping) => resolve({ code, stopping }) }));
  assert.deepStrictEqual(m, { code: null, stopping: false });
});

test('reducer: error -> busy -> backup leaves no error and is idle', () => {
  let s = reduce(initial(), { v: 1, type: 'event', event: 'error', data: { source: 'backup', error: { code: 'io', params: {} } } });
  assert.strictEqual(s.error.code, 'io');
  s = reduce(s, { v: 1, type: 'event', event: 'busy', data: { work: 'backup', manual: null } });
  assert.strictEqual(s.error, null);
  s = reduce(s, { v: 1, type: 'event', event: 'backup', data: { created: [], unchanged: [], failures: [] } });
  assert.strictEqual(s.error, null);
  assert.strictEqual(s.busy, null);
});

test('stop({kill:false}): a busy child is not killed, is still read, finishes its job and exits 0', async () => {
  const env = { ...process.env, FAKE_MODE: 'busy' };
  let exit;
  const exited = new Promise((r) => (exit = r));
  const got = [];
  const w = startWatch({ exe: process.execPath, prefixArgs: [fake], env, onLine: (l) => got.push(l), onExit: (code) => exit(code), stopWaitMs: 50 });
  const deadline = Date.now() + 5000;
  while (got.length < 2 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
  const stopped = w.stop({ kill: false });
  await new Promise((r) => setTimeout(r, 200));
  process.kill(w.pid, 0); // still alive mid-job past stopWaitMs (throws if gone)
  await stopped;
  assert.strictEqual(await exited, 0);
  assert.strictEqual(got.at(-1).event, 'stopped'); // stdout was still read
});

test('reducer: a patch event ends progress (a pre-patch snapshot has no busy before it)', () => {
  let s = reduce(initial(), { v: 1, type: 'progress', data: { flavor: '_retail_', kind: 'wtf', percent: 40 } });
  s = reduce(s, { v: 1, type: 'event', event: 'patch', data: { flavor: '_retail_' } });
  assert.strictEqual(s.progress, null);
  assert.deepStrictEqual(s.patch, { flavor: '_retail_' });
});

test('stop({kill: fn}): fn is asked at timeout; false keeps waiting, the child finishes its job', async () => {
  const env = { ...process.env, FAKE_MODE: 'busy' };
  let exit;
  const exited = new Promise((r) => (exit = r));
  const got = [];
  const w = startWatch({ exe: process.execPath, prefixArgs: [fake], env, onLine: (l) => got.push(l), onExit: (code) => exit(code), stopWaitMs: 50 });
  const deadline = Date.now() + 5000;
  while (got.length < 2 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
  let asked = 0;
  await w.stop({ kill: () => (asked++, false) });
  assert.strictEqual(asked, 1);
  assert.strictEqual(await exited, 0);
  assert.strictEqual(got.at(-1).event, 'stopped');
});

test('stop({kill: fn}): fn returning true kills the child at timeout', async () => {
  const env = { ...process.env, FAKE_MODE: 'busy' };
  let exit;
  const exited = new Promise((r) => (exit = r));
  const got = [];
  const w = startWatch({ exe: process.execPath, prefixArgs: [fake], env, onLine: (l) => got.push(l), onExit: (code) => exit(code), stopWaitMs: 50 });
  const deadline = Date.now() + 5000;
  while (got.length < 2 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
  await w.stop({ kill: () => true });
  await exited;
  assert.throws(() => process.kill(w.pid, 0));
});

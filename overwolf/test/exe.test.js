const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { resolveExe } = require('../src/exe');

const base = { env: {}, resourcesPath: 'R', isPackaged: false, devDir: path.join('X', 'overwolf') };
const dev = path.join('X', 'target', 'release', 'wow-tools.exe');

test('env path wins', () => {
  assert.deepStrictEqual(resolveExe({ ...base, env: { WOW_TOOLS_EXE: 'E' }, exists: () => true }), { path: 'E' });
});

test('a missing env path does not fall through', () => {
  const r = resolveExe({ ...base, env: { WOW_TOOLS_EXE: 'E' }, exists: (p) => p !== 'E' });
  assert.deepStrictEqual(r, { tried: ['E'] });
});

test('packaged: resources first, then dev', () => {
  const res = path.join('R', 'wow-tools.exe');
  assert.deepStrictEqual(resolveExe({ ...base, isPackaged: true, exists: (p) => p === res }), { path: res });
  assert.deepStrictEqual(resolveExe({ ...base, isPackaged: true, exists: (p) => p === dev }), { path: dev });
});

test('dev build; nothing found lists what was tried', () => {
  assert.deepStrictEqual(resolveExe({ ...base, exists: (p) => p === dev }), { path: dev });
  assert.deepStrictEqual(resolveExe({ ...base, exists: () => false }), { tried: [dev] });
  assert.deepStrictEqual(resolveExe({ ...base, isPackaged: true, exists: () => false }).tried, [path.join('R', 'wow-tools.exe'), dev]);
});

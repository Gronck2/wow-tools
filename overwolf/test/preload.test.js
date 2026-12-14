const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

// Load preload.js with a fake `electron`; capture what it exposes and what each call sends.
function loadPreload() {
  const exposed = {};
  const sent = [];
  const fake = {
    contextBridge: { exposeInMainWorld: (name, api) => (exposed[name] = api) },
    ipcRenderer: { invoke: (...a) => sent.push(a), on: (...a) => sent.push(['on', ...a]) },
  };
  const orig = Module._load;
  Module._load = (req, ...rest) => (req === 'electron' ? fake : orig(req, ...rest));
  try {
    delete require.cache[require.resolve('../preload.js')];
    require('../preload.js');
  } finally {
    Module._load = orig;
  }
  return { exposed, sent };
}

test('preload exposes only the fixed command list and forwards no renderer arguments', () => {
  const { exposed, sent } = loadPreload();
  assert.deepStrictEqual(Object.keys(exposed), ['wt']);
  assert.deepStrictEqual(Object.keys(exposed.wt).sort(), ['backup', 'list', 'locale', 'onWatch', 'restartWatch', 'status', 'updateAddons', 'watchState']);
  for (const k of ['status', 'list', 'backup', 'updateAddons', 'locale', 'watchState', 'restartWatch']) exposed.wt[k]('--config', 'evil');
  assert.deepStrictEqual(sent, [['status'], ['list'], ['backup'], ['update-addons'], ['locale'], ['watch-state'], ['restart-watch']]);
});

test('main.js registers handlers only for fixed channels, and every invoked channel has one', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const handled = [...main.matchAll(/ipcMain\.handle\('([\w-]+)'/g)].map((m) => m[1]).sort();
  const { exposed, sent } = loadPreload();
  for (const k of ['status', 'list', 'backup', 'updateAddons', 'locale', 'watchState', 'restartWatch']) exposed.wt[k]();
  assert.deepStrictEqual(handled, sent.map((s) => s[0]).sort());
});

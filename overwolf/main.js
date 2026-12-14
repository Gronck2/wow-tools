const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { resolveExe } = require('./src/exe');
const { runJson, QUIET_TIMEOUT_MS } = require('./src/cli');
const { initial, reduce, startWatch } = require('./src/watch');
const { pickLang, load, FLAVOR_TITLES } = require('./src/i18n');

let win = null;
let watch = null;
let watchState = initial();
let quitting = false;
let restarting = null;
let inflight = 0; // one-shot run() calls in progress
let idle = null; // resolves when the last of them ends

const findExe = () =>
  resolveExe({ env: process.env, resourcesPath: process.resourcesPath, isPackaged: app.isPackaged, devDir: __dirname, exists: fs.existsSync });

// The renderer picks one of these by name; it never chooses arguments.
const COMMANDS = {
  status: { args: ['status'], timeoutMs: QUIET_TIMEOUT_MS },
  list: { args: ['list'], timeoutMs: QUIET_TIMEOUT_MS },
  backup: { args: ['backup'], timeoutMs: 0 },
  'update-addons': { args: ['update-addons'], timeoutMs: 0 },
};

async function run(name) {
  const exe = findExe();
  if (!exe.path) return { ok: false, kind: 'exe_missing', tried: exe.tried };
  inflight++;
  try {
    return await runJson(COMMANDS[name].args, { exe: exe.path, timeoutMs: COMMANDS[name].timeoutMs });
  } finally {
    if (--inflight === 0) idle?.();
  }
}

const watchBusy = () => !!(watchState.busy || watchState.progress);

function pushWatch() {
  if (win && !win.isDestroyed()) win.webContents.send('watch', watchState);
}

function launchWatch() {
  watchState = initial();
  pushWatch();
  const exe = findExe();
  if (!exe.path) {
    const paths = exe.tried.join(', ');
    watchState = { ...watchState, stopped: true, error: { source: null, code: 'exe_missing', params: { paths } } };
    return pushWatch();
  }
  watch = startWatch({
    exe: exe.path,
    onLine: (line) => {
      watchState = reduce(watchState, line);
      pushWatch();
    },
    onExit: (_code, stopping) => {
      if (stopping) return;
      watchState = { ...watchState, busy: null, progress: null, exited: true };
      pushWatch();
    },
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 900,
    height: 700,
    title: 'WoW Tools',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'preload.js') },
  });
  win.on('closed', () => (win = null));
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

ipcMain.handle('status', () => run('status'));
ipcMain.handle('list', () => run('list'));
ipcMain.handle('backup', () => run('backup'));
ipcMain.handle('update-addons', () => run('update-addons'));
ipcMain.handle('locale', () => {
  const lang = pickLang(app.getLocale());
  return { lang, table: load(lang), titles: FLAVOR_TITLES };
});
ipcMain.handle('watch-state', () => watchState);
ipcMain.handle('restart-watch', () => {
  restarting ??= (async () => {
    try {
      if (watch) await watch.stop();
      launchWatch();
    } finally {
      restarting = null;
    }
  })();
  return restarting;
});

app.whenReady().then(() => {
  createWindow();
  launchWatch();
});
app.on('window-all-closed', () => app.quit());
// Closing the watch child's stdin ends it after a running job; never leave an orphan.
app.on('before-quit', (e) => {
  if (quitting) return;
  quitting = true;
  e.preventDefault();
  // Busy: stay alive (stdout stays read; children die with the parent) until the watch child ends its job on EOF
  // and any one-shot backup/update-addons has finished.
  if ((inflight || (watch && watchBusy())) && win && !win.isDestroyed()) win.hide();
  (async () => {
    if (watch) await watch.stop({ kill: () => !watchBusy() });
    if (inflight) await new Promise((r) => (idle = r));
  })().finally(() => app.quit());
});

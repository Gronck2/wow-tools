# Plan 0011

One PR, docs and `overwolf/` only; no Rust change (the contract is consumed as is). Branch `task/0011-overwolf-shell-dev`.

## Facts read
- `docs/cli-json.md`: one JSON line per call, exit 0/1/2; error envelope with `code`/`params`/`detail`; `partial` and some
  errors carry `data`; `status` gives `wow`, `flavors[]`, `games`, `addon_apps`, `addon_updates`; `list` gives
  `series[].snapshots[]`; `backup` gives `created/unchanged/skipped_game/failures`; `update-addons` gives `ran`,
  `entries[]` and starts the addon manager (no check-only mode: `Cmd::UpdateAddons` has no flags).
- `watch --json`: NDJSON events and `progress`; stop by stdin EOF; stderr must be drained; a closed stdin stops it after
  one round; no request channel, so "backup now" is the one-shot command (the lock keeps it apart from the loop).
- No `overwolf/` exists. ow-electron runs with `ow-electron .` and needs no account for apps without game packages (ADR 0005).

## Layout
```
overwolf/
  package.json  package-lock.json  README.md
  main.js          window, IPC handlers, owns the children
  preload.js       contextBridge: the fixed API
  src/exe.js       resolveExe({env, resourcesPath, isPackaged, devDir, exists}) -> {path} | {tried[]}
  src/cli.js       runJson(exe, args, {env}) -> Promise<{ok, data}|{ok:false, code, params, data, kind}>; parseEnvelope(stdout, exitCode)
  src/watch.js     startWatch(exe, onLine) / stop(); reduce(state, line) -> state (pure)
  src/i18n.js      pick(localeTag) -> table; t(table, key, params)
  locales/{ru,en,de,fr,es}.json
  renderer/index.html  renderer.js  style.css
  test/*.test.js
```
(Names are a suggestion; keep it flat if a file stays under ~50 lines.)

## Steps
1. **Scaffold.** `package.json`: `name` (`wow-tools-overwolf`), `productName` (`WoW Tools`), `author.name` — fixed forever (record
   the chosen values in `overwolf/README.md`); `main: main.js`; scripts `start` (`ow-electron .`), `test` (`node --test`),
   `check` (`node --check` over every `.js`, written as one portable command, e.g. a 5-line `scripts/check.js` that walks the
   tree and spawns `process.execPath --check`). devDependency `@overwolf/ow-electron` pinned (44.11.3, exact). No
   `overwolf.packages`. Run `npm install` once to create the lockfile; verify `npm ci` works. `.gitignore`: `overwolf/node_modules`.
   Check once whether `ow-electron .` starts without credentials; if it needs `ow-electron` binary download (postinstall), note it in
   the README.
2. **Exe resolution** (pure, tested): order env `WOW_TOOLS_EXE` -> packaged `resourcesPath/wow-tools.exe` -> dev
   `../target/release/wow-tools.exe`; returns the tried list on failure. An env path that does not exist is an error, not a
   fall-through (an explicit setting must not silently pick another exe).
3. **One-shot runner** (`cli.js`): `spawn(exe, ['--json', ...args], {shell:false, windowsHide:true, stdio:['ignore','pipe','pipe']})`;
   `--config <WOW_TOOLS_CONFIG>` prepended when that env is set; collect stdout, drain stderr (keep the last few KB for the log
   only). `parseEnvelope`: exactly one non-empty line, `JSON.parse`, `v === 1` and `type` in result/error; else `kind:'crash'`
   (no JSON = crash, per the contract). Error -> `{ok:false, code, params, data}`; unknown code -> keep the code, the UI maps it to
   `failed`. `ENOENT`/spawn error -> `kind:'spawn'`. Timeout: none for `backup`/`update-addons` (they can be long); a 30 s one for
   `status`/`list` (a hung child must not freeze the UI), kill on expiry.
4. **Watch child** (`watch.js`): spawn `['--json','watch']`, `readline` over stdout, parse each line (skip unparsable ones with a log),
   forward to the renderer through IPC; drain stderr; `stop()`: `child.stdin.end()`, wait up to ~15 s (a job in progress finishes
   first), then `kill()`; `exit` before a stop = an error state shown with a restart button (no auto-restart loop). A pre-loop
   error object (type `error`, exit 1) = shown as that error. `reduce(state, line)`: `busy` sets `{busy: work}`; `progress` sets
   percent; `backup`/`addons`/`error` end the busy state and store the last result; `game` updates running flavors; `started`/`stopped`
   bookkeeping; unknown events and fields ignored.
5. **Main + preload + window.** `BrowserWindow({webPreferences:{contextIsolation:true, nodeIntegration:false, sandbox:true, preload}})`;
   `setWindowOpenHandler` denies; `will-navigate` prevented; `loadFile` only. IPC handlers (`ipcMain.handle`) for a fixed set of channels:
   `status`, `list`, `backup`, `update-addons`, `locale`; main -> renderer `watch` events. `contextBridge.exposeInMainWorld('wt', {...})`
   with one function per channel, no arguments from the renderer except none (flavor filters come later). Locale from
   `app.getLocale()` is resolved in main and the table sent to the renderer. Quit: `before-quit` -> `watch.stop()` then exit.
   While "Backup now"/"Update addons" run, the buttons are disabled (and the watch `busy` state also disables them).
6. **Renderer** (plain DOM, `textContent` only, never `innerHTML`, so no injection from paths in the data): header (version, WoW
   root or the `no_wow`/error message), flavor cards (title, version, selected, characters, last wtf/addons snapshot, running
   badge), snapshot table (top N per series), two buttons with the confirm for addons, a status line (watch state + progress
   bar), a result area. CSP meta: `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'`.
   Messages by `code` through the locale table: `busy` (`{flavor}`, holder pid/operation not shown beyond the flavor name),
   `game_running`, `no_wow`, `config_invalid`, `network`, `not_run`, `partial`, `io`, `failed` (also the fallback for unknown codes),
   plus the shell's own `exe_missing` (lists tried paths), `crash`, `watch_exited`.
7. **Locales.** `ru.json` first (source), then `en`, `de`, `fr`, `es`; flat keys. Flavor titles in a table in `i18n.js` (`_retail_`,
   `_classic_`, `_classic_era_`, `_ptr_`, `_beta_`, ...), else the folder name. `app.getLocale()` -> `ru-RU` -> `ru`; unsupported ->
   `en`.
8. **Tests** (`node --test`, in `overwolf/test/`): `exe.test.js` (all branches with an injected `exists`); `cli.test.js`
   (envelope: result, error, `partial` with data, `busy`, `game_running`, unknown code, non-JSON, empty, two lines, exit 2; spawn
   with a fake exe — a Node script run through `process.execPath` is not an exe, so the fake is a tiny `.cmd` file written to a temp
   dir that prints a recorded line, or `runJson` takes `{command, prefixArgs}` so the test runs `node fake.js`; pick the latter,
   documented as the seam); `watch.test.js` (reducer on a recorded line sequence; a fake watch script that prints lines and exits on
   stdin EOF with a `stopped` line: `stop()` returns and the process is gone); `i18n.test.js` (five files, identical key sets,
   identical `{placeholder}` sets, no empty strings; every key used in `renderer/` and `main.js` via a `t('...')` scan exists — cheap
   grep-style test like the core's); fixtures in `test/fixtures/*.jsonl` recorded by hand from the examples in `docs/cli-json.md`.
9. **Docs and contract.** `overwolf/README.md` (prerequisites: Node, the built exe; `cargo build --release` with the PATH from
   CLAUDE.md; `npm ci`, `npm start`; `WOW_TOOLS_EXE`, `WOW_TOOLS_CONFIG` for a scratch config; security rules; fixed identity fields;
   what is not done: the follow-ups). `docs/arch/overview.md`: a bullet in the layout and a paragraph in "Shells" (the Overwolf shell,
   ADR 0005). `CLAUDE.md`: a Layout line (`overwolf/`: what, how to run, where its strings live), a gate part in the Pipeline contract
   (below), `overwolf/main.js` and `overwolf/preload.js` and `overwolf/src/cli.js` in "Security-shaped paths", and one line in "Extra
   rules" that `overwolf/locales/*.json` is the shell's equivalent of the locale rule. No `CHANGELOG.md` change.
10. **Verify.** The gates; a manual `npm start` with the Rust exe (build it first with the CLAUDE.md PATH; do not replace
    `target\release\wow-tools.exe` while the tray runs from it: build to a scratch `--target-dir` and point `WOW_TOOLS_EXE` at that),
    `WOW_TOOLS_CONFIG` = a scratch config with a fake WoW tree; screenshots are not taken (the owner plays WoW: no screen
    capture); the window is checked by the tests of its pure parts and a headless smoke if it is cheap, else by the owner's run.
    After a run check no `wow-tools.exe` child is left that this task started (not the tray).

## Gate part to add to CLAUDE.md
- `overwolf/` (also when `docs/cli-json.md` changes):
  - install: `npm ci --prefix overwolf`
  - lint/smoke: `npm run check --prefix overwolf` (`node --check` on every `.js` file; no Overwolf account or window needed)
  - tests: `npm test --prefix overwolf`

## Files likely touched
New: everything under `overwolf/`, `.gitignore` (node_modules). Edited: `CLAUDE.md`, `docs/arch/overview.md`. Already written:
`docs/adr/0005-overwolf-shell-ow-electron.md`, this plan and the task. Not touched: any Rust file, `CHANGELOG.md`, READMEs, `site/`.

## Tradeoffs considered
- **Overwolf native instead of ow-electron**: rejected (ADR 0005): no process spawning without a .NET plugin DLL and whitelisting.
- **A napi binding to the core**: rejected already by ADR 0002; the CLI is the contract and the lock semantics come with it.
- **A separate repo for the shell**: rejected; the contract and its consumer change together, one PR and one set of gates.
- **A framework or bundler** (React, Vite): rejected; one window with a handful of elements; no build step keeps `npm start` simple
  and the preload/CSP auditable.
- **eslint**: skipped; `node --check` plus the tests catch what matters at this size. Revisit with the CI job.
- **A stdin request channel for watch**: not available (ADR 0004); "backup now" is a one-shot command and the lock arbitrates.
- **Check-only mode for addons**: does not exist; a confirm dialog instead of changing the CLI here.
- **Auto-restart of the watch child**: rejected; a crash loop would hide bugs. A visible message and a manual restart button.
- **English-only strings for a dev preview**: rejected; CLAUDE.md requires locale files and the cost is small.
- **Registering with the Overwolf Console now**: not needed for dev mode (ADR 0005); a follow-up.

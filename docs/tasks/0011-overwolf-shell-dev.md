# 0011 Overwolf shell (ow-electron): the smallest useful app, dev mode

## Goal
A minimal ow-electron app in `overwolf/` that runs locally (`npm start` -> `ow-electron .`) over the `wow-tools` CLI JSON
contract (ADRs 0003, 0004; platform choice: ADR 0005). It shows the WoW install, its flavors and the snapshots, and can
run "Backup now" and "Update addons", with live state from a `--json watch` child.

## Why
The owner's Overwolf developer application was approved; WoW Tools should be available as an Overwolf app like
CurseForge. The CLI side (tasks 0006-0010) is done; this is the first consumer, which also proves the contract from a
non-Rust program. No store submission, ads, release or signing in this task.

## Scope
- `overwolf/`: `package.json` (+ committed `package-lock.json`), main process, preload, one window of plain HTML/CSS/JS
  (no framework, no bundler). `name`, `productName`, `author.name` chosen once and final (ADR 0005); `overwolf.packages`
  empty or absent.
- Exe lookup: env `WOW_TOOLS_EXE`, else `process.resourcesPath/wow-tools.exe` when packaged, else
  `../target/release/wow-tools.exe`; none = an error screen that says which paths were tried.
- Views (data only from the JSON contract, no human text):
  - install and flavors from `--json status`: `wow.root`/`source`/`wow.error`, `flavors[]` (name, version,
    `selected`, `characters`, last snapshot per kind), running `games`, the addon app in use (`addon_apps`, `addon_updates`);
  - snapshots from `--json list` (newest first; flavor, kind, label, time, size).
- Operations end to end:
  - "Backup now" = `--json backup`; the result is shown as created / unchanged / skipped by a running game / failures
    (`partial`, per-failure codes).
  - "Update addons" = `--json update-addons`. There is no check-only mode (the command starts the chosen addon manager),
    so the button asks to confirm first; the result shows `entries[]` (updated / failed / outdated / by_hand counts).
  - Live state from one long-running `--json watch` child: `started`, `busy`, `progress` (percent per flavor/kind),
    `backup`, `addons`, `game`, `patch`, `error`, `stopped`. The state rule of `docs/cli-json.md` (busy until the result
    event). The child is started when the window opens and stopped on quit by closing its stdin (then a short wait, then
    kill); its stderr is drained and kept for diagnostics only.
- Error handling: the envelope and exit codes (0 result, 1 error, 2 wrong use, none/other = crash); specific messages for
  `busy` (names the flavor from `params`) and `game_running`, `no_wow`, `config_invalid`, `network`, `not_run`, `partial`;
  every other code, and an unknown one, = the generic `failed` message. A spawn failure (exe missing, not runnable), a
  non-JSON stdout, a watch child that exits early: each a visible message, never a blank screen. `error.detail` is not
  shown.
- Locales: `overwolf/locales/{ru,en,de,fr,es}.json`, Russian is the source, picked from `app.getLocale()` (language part;
  English fallback). Small key set (title, labels, buttons, one message per error code, status words).
  Flavor titles: a small table in the shell for the known folders, else the folder name.
- Security (ADR 0005): `contextIsolation` on, `nodeIntegration` off, `sandbox` on, no remote content, a CSP in the HTML,
  a preload API of a fixed command list (`status`, `list`, `backup`, `updateAddons`, plus watch subscribe), `spawn` with
  `shell:false` and array args; the renderer chooses no arguments.
- Tests (`node --test`, pure parts, never the real WoW install): exe path resolution; the NDJSON line parser and envelope
  handling (result, error, `partial` with data, `busy`, `game_running`, unknown code -> `failed`, non-JSON line, empty
  stdout, exit code 2); the watch state reducer (`busy` -> result -> idle; progress; `error`); locale key parity across
  the five files (same keys, same `{placeholders}`); a spawn test with a fake exe (a tiny Node script or `.cmd` printing
  recorded JSON lines, `WOW_TOOLS_EXE`), including a missing exe and a fake watch that stops on stdin EOF.
- Lint: no eslint (a dependency tree and a config for a few hundred lines). `node --check` on every `.js` file.
  Revisit with a CI job.
- Docs: `overwolf/README.md` (build the Rust exe, `npm ci`, `npm start`, `WOW_TOOLS_EXE`, what needs no account);
  `docs/arch/overview.md` (Shells); `CLAUDE.md` (Layout line for `overwolf/`, the new gate part in the Pipeline contract,
  a "Security-shaped paths" entry for `overwolf/main.js` and `overwolf/preload.js`); ADR 0005 is already written.
- CHANGELOG: no line. Nothing ships to users (no release artifact contains the shell); add one when it is released.

## Out of scope (follow-ups, for ROADMAP.md)
- Overwolf Console app registration and the app UID.
- Packaging with `ow-electron-builder` and the bundled exe (`extraResources`; check that it works under
  `ow-electron-builder`, and whether an empty `overwolf.packages` is accepted).
- Monetization (ads SDK with consent screen, or Tebex): Overwolf approves only monetized apps.
- Code signing: Overwolf requires the developer's own trusted certificate after the first QA submission; this conflicts
  with the standing "no certificate" decision, so the owner decides (ADR 0005, "Known costs").
- Public Terms of Use and Privacy Policy pages (the landing page `site/` could host them).
- QA submission (DevRel form), `OW_BUILD_KEY`, store listing.
- Auto-update of the shell; a bundled exe's own updates.
- More operations: restore (with `--yes` and a confirm), profiles, cleanup, macros check, settings (`config get/set`).
- A CI job for `overwolf/` (`npm ci`, `node --check`, `npm test`).
- Behavior with Overwolf's overlay/game events (GEP): not needed.

## Acceptance
- Gates (see the plan): `overwolf/` part passes: `npm ci --prefix overwolf`, `node --check` of every file,
  `npm test --prefix overwolf`. Root and `site/` untouched, so their gates are not required (run the root ones anyway if
  any Rust file is touched; none should be).
- `npm start --prefix overwolf` opens the window on a machine without an Overwolf account; with the release exe built it
  shows the real status and snapshots (read-only `status`, `list` only for the manual check; "Backup now" and "Update
  addons" are exercised against a scratch config with a fake tree, via `WOW_TOOLS_EXE` plus `--config` passed by env
  `WOW_TOOLS_CONFIG` or the fake exe; never the real install, never starting the real addon manager).
- Missing exe, busy lock (two runs), a running game and a failing child each show their specific message in every
  language (the keys exist: the parity test).
- Closing the window stops the `watch` child (no orphan `wow-tools.exe` left); the tray of the owner is never stopped or
  touched.
- No renderer access to Node; the preload exposes no generic "run this command".

## Open questions (owner), with recommendation
Resolved 2026-12-14: all recommendations taken (1 locale files, 2 yes, 3 confirm dialog); 1 follows CLAUDE.md, 2 and 3
add no new behavior to the CLI and follow the brief's "no real WoW folder in checks" rule.
1. **Shell strings in `overwolf/locales/*.json` (5 languages)** vs English-only dev preview. Recommend **locale files**: CLAUDE.md
   requires it and a later store release needs them anyway; the cost is five small files and a parity test.
2. **`--config` for the shell.** The dev checks need a scratch config, so the shell passes `--config <path>` when env
   `WOW_TOOLS_CONFIG` is set, never otherwise. Recommend **yes** (one env var, no UI).
3. **Update addons without a check-only mode.** Recommend a **confirm dialog** in the UI; a real check-only CLI mode is a
   separate task if wanted.
4. **ADR 0005** records the platform choice: written; the release costs (monetization, signing certificate) are the owner's
   later decisions and block nothing here.
5. **Significant architectural decision:** yes (ADR 0005, a new shell and toolchain).

## Owner-specific values
Nothing is needed for dev mode. Later: Console app registration and app UID, `OW_BUILD_KEY`, a developer API key
(only if game packages are ever used), the monetization decision, the signing-certificate decision, ToU and Privacy Policy URLs.

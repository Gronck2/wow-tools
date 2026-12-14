# WoW Tools for Overwolf (dev shell)

A minimal ow-electron app over the `wow-tools` CLI JSON contract (`docs/cli-json.md`, ADRs 0003, 0004, 0005). It shows the
WoW install, its flavors and snapshots, runs "Backup now" and "Update addons" (with a confirm: there is no check-only mode,
the command starts the addon manager) and shows live state from a `--json watch` child. Plain HTML/CSS/JS, no bundler.

Identity, fixed once and never renamed (Overwolf derives the app id from it): `name` `wow-tools-overwolf`,
`productName` `WoW Tools`, `author.name` `Gronck2`. `overwolf.packages` is absent. No Overwolf account is needed to run it.

## Run

1. Build the exe (PATH from the repo `CLAUDE.md`): `cargo build --release` -> `target/release/wow-tools.exe`.
2. `npm ci` (downloads the Electron binary), then `npm start`. The first start may first finish ow-electron's own
   download (`install.js`): 1–2 minutes with no window, then it opens.

Environment: `WOW_TOOLS_EXE` = another exe (a wrong path is an error, no fallback); `WOW_TOOLS_CONFIG` = pass
`--config <file>` to every call (use a scratch config with a fake WoW tree for any try-out of backup/update). Order without it:
`resources/wow-tools.exe` when packaged, then `../target/release/wow-tools.exe`.

Gates: `npm run check` (`node --check` on every `.js`), `npm test` (pure parts, a fake exe; never the real WoW install).

## Security

`contextIsolation` on, `nodeIntegration` off, `sandbox` on, local files only, a CSP in the HTML. The preload exposes a fixed
list of commands; the renderer chooses no arguments. `spawn` uses `shell: false` and an args array. `error.detail` and
stderr are never shown. Strings: `locales/{ru,en,de,fr,es}.json` (Russian is the source).

## Not done (follow-ups)

Console registration and app UID, packaging (`ow-electron-builder`, bundled exe), monetization, code signing, ToU and
Privacy pages, QA submission, shell auto-update, more operations (restore, profiles, cleanup, macros, settings), a CI job.

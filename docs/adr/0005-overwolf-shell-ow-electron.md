# 0005. Overwolf shell: ow-electron in `overwolf/`

Status: accepted (2026-12-14)

## Context

ADR 0002 planned a second shell in another language that runs the `wow-tools` CLI as a child process; ADRs 0003 and 0004
gave it the JSON contract (`--json` one-shot commands, `--json watch` NDJSON stream). The owner's Overwolf developer
application was approved, so WoW Tools can be offered as an Overwolf app (as CurseForge is). Overwolf has two app
platforms, and the choice decides whether the contract of 0003/0004 can be used at all.

## Decision

- **Platform: ow-electron**, Overwolf's Electron fork (`@overwolf/ow-electron` 44.11.3 on npm, 2026-12-03; builder
  `@overwolf/ow-electron-builder` 26.18.2), not Overwolf native (HTML/JS in Overwolf's own runtime). Reasons:
  - A native app cannot start processes from HTML/JS. It needs a .NET Framework 4.8 plugin DLL (`extra-objects`; the
    official Process Manager plugin, https://dev.overwolf.com/ow-native/guides/dev-tools/plugins/the-process-manager-plugin,
    whose stdout events carry no process id), plus developer whitelisting of an unpacked app. That is a second protocol
    and a second native component next to a CLI that already exists.
  - ow-electron's main process is Node: `child_process.spawn` plus `readline` over `wow-tools --json ...` and
    `--json watch` is exactly the model of ADR 0002 and the contract of ADRs 0003/0004, unchanged.
  - Dev run is `ow-electron .` (https://dev.overwolf.com/ow-electron/guides/test-your-app/how-to-test-your-app). Without
    Overwolf credentials "the app itself still runs"; only the GEP, Overlay and Recorder packages are off
    (https://dev.overwolf.com/ow-electron/guides/dev-tools/dev-mode). We need no game packages, so development needs no
    Overwolf account.
  - CurseForge's desktop app on the owner's PC is an ow-electron app (Electron files, `owutility.dll`, `integrity.dll`,
    CompanyName Overwolf), so the platform fits this kind of tool.
- **Location: the folder `overwolf/` in this repo.** The JSON contract and the shell change together in one PR, and the
  gates cover both. It is not a cargo member; it has its own `package.json` and committed lockfile (`npm ci`).
- **Identity.** `name`, `productName` and `author.name` in `overwolf/package.json` are fixed once and never renamed:
  Overwolf derives the app id from them. `overwolf.packages` stays empty or absent.
- **How the shell finds the exe**, in order: env `WOW_TOOLS_EXE`; `process.resourcesPath/wow-tools.exe` when packaged
  (later, as `extraResources`, outside `app.asar`); `../target/release/wow-tools.exe` in a dev checkout. None found = an
  error screen, never a silent failure.
- **The shell speaks only the CLI JSON contract** (`docs/cli-json.md`, `v:1`). It reads the error envelope and the exit
  code, maps `error.code` (specifically `busy` and `game_running`; an unknown code is handled as `failed`) to its own
  localized message, and never shows or parses `error.detail` or stderr text. A long-running `--json watch` child is
  kept for the session and stopped by closing its stdin; its stderr is always drained.
- **Interface language.** Every user-facing string of the shell lives in `overwolf/locales/{ru,en,de,fr,es}.json`
  (Russian is the source, as in the core), chosen by `app.getLocale()` with English as the fallback; a test checks that
  every language has the same keys. Flavor titles come from a small table in the shell (the contract gives folder
  names only).
- **Security.** The window runs with `contextIsolation` on, `nodeIntegration` off and `sandbox` on, loads only local
  files (no remote content) under a CSP in the HTML. A preload exposes a narrow API: a fixed list of commands, no
  arguments chosen by the renderer. The main process spawns with `shell: false` and args as an array.

## Known costs of release (not decided here; the owner decides later)

Development and local runs cost nothing. Publishing in Overwolf's store has requirements that conflict with earlier
decisions or need the owner's work:

- Overwolf approves only monetized apps: an ads SDK with a consent screen, or Tebex
  (https://dev.overwolf.com/ow-electron/getting-started/release-your-app).
- The developer must sign the exe with their own trusted code-signing certificate; only the first QA submission may be
  unsigned (https://dev.overwolf.com/ow-electron/getting-started/onboarding-resources/ow-electron-faq,
  https://dev.overwolf.com/ow-electron/guides/dev-tools/app-signing). **This conflicts with the standing "no code signing
  certificate" decision in `CLAUDE.md`.**
- A QA review through Overwolf's DevRel form; public Terms of Use and Privacy Policy URLs; an `OW_BUILD_KEY` from the
  Console for release builds; a developer API key (`OW_CLI_EMAIL` / `OW_CLI_API_KEY`) only if game packages are ever used.
- Unverified: whether an empty `overwolf.packages` is accepted; whether `extraResources` works under
  `ow-electron-builder`; whether the app can be distributed outside the store.

If the owner will not monetize or sign, the shell stays a local dev tool and this ADR's platform choice is still
harmless (it is a plain Electron-shaped app over the CLI).

## Consequences

- The Rust side gains nothing: the shell consumes ADR 0003/0004 as they are. A contract change needs the shell and its
  tests updated in the same PR.
- A Node toolchain (npm, a pinned `@overwolf/ow-electron`) enters the repo, in `overwolf/` only; the root gates are
  unchanged and `overwolf/` has its own gate part (`CLAUDE.md`).
- The shell has its own localization (JSON files), separate from the core's `locales/*.toml`, because it must not
  import Rust data.
- Not decided: store submission, monetization, signing, packaging, auto-update of the shell, a CI job (follow-ups of
  task 0011).

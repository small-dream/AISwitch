<div align="center">

# AISwitch

**One-click model & provider switching for [Claude Code](https://claude.com/claude-code) and [Codex CLI](https://github.com/openai/codex).**

No more hand-editing `~/.claude/settings.json` or `~/.codex/config.toml`.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Tauri](https://img.shields.io/badge/Tauri-2-orange.svg)](https://tauri.app)
[![React](https://img.shields.io/badge/React-19-61dafb.svg)](https://react.dev)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey.svg)](#development)

English | [简体中文](./README.zh-CN.md)

![AISwitch main window (dark theme)](docs/screenshot.jpg)

</div>

---

## Why

If you switch between the official API and third-party providers (GLM, DeepSeek, Kimi, relay endpoints, …) while coding with Claude Code or Codex CLI, you probably do this several times a day:

1. Open `~/.claude/settings.json` / `~/.codex/config.toml` + `auth.json`
2. Paste a long API key, fix the base URL, pick the model name
3. Hope you didn't break the JSON/TOML

AISwitch turns that into a single click — with validation, backups, and instant rollback.

## Highlights

- 🔒 **Privacy by design** — 100% local. No account, no cloud, no telemetry, no analytics. Your API keys are stored only in `~/.aiswitch/` on your own disk and are sent nowhere except the provider endpoint you explicitly configure.
- 🛡 **Security hardened** — strict CSP, no shell/dialog plugins, owner-only permissions (0600/0700) on every key-bearing file, HTTPS-only network probes (plain HTTP allowed only for loopback), and keys always masked in the UI.
- 🎯 **Does one thing, well** — AISwitch only reads and writes the config files of Claude Code & Codex CLI. No built-in proxy, no request logging, no extra layer between you and your provider. Remove it and your CLI goes back to exactly how it was — that's a feature, see [one-click restore](#features).

## Features

- 🔍 **Auto-detection** — on launch, reads the global config of Claude Code & Codex CLI and shows the currently active provider/model for each (no dependency on CLI being on `PATH`).
- 🗂 **Presets** — save reusable provider profiles (Base URL + API Key + model names). Keys are masked by default; delete requires confirmation; names are unique per tool.
- ⚡ **One-click switch** — writes the target config via temp-file + atomic replace, reads it back to verify, typically under 1 second.
- 🔙 **Automatic backup & rollback** — every write is preceded by a backup; failed writes roll back automatically; restore any backup in one click.
- ♻️ **One-click restore to pre-install state** — a baseline of your configs is captured before the first switch; a three-step dialog (preview → confirm → per-file report) puts every file back exactly as it was, or cleanly removes what AISwitch created. User-owned files and presets are never touched.
- 🧪 **Connectivity test** — probe a preset's endpoint before switching (HTTPS enforced; plain HTTP only for `localhost`/`127.0.0.1`/`[::1]`, so your key can never leak in plaintext).
- 🧩 **Codex `models.json` hosting** — paste a single entry or a whole `models.json`; the file is stored verbatim and family models all appear in the picker. `display_name` is auto-filled when missing.
- 🧰 **Provider templates + local models** — built-in templates for OpenCode Zen/Go / GLM / DeepSeek / Kimi / Qwen / Doubao / Ollama / LM Studio; official endpoints are not templates but the built-in "official subscription" entry; Ollama and LM Studio need no API key.
- 🔑 **Switch back to an official subscription (via login)** — the preset list ships a built-in "official subscription" entry (one per tool, nothing to create or fill in): one click hands the key, base URL and model back to the CLI, auth goes to its own login state (`/login` for Claude Code, `codex login` for Codex), and the model is picked in the CLI with `/model`. The row badges the login state and reveals the detected state plus a direct "Open browser to sign in" action and a one-click copy of the login command on hover; Codex prefers the resolved CLI path, so a ChatGPT-desktop-only install does not need `codex` on the terminal `PATH`, and credentials always stay with the CLI.
- 🖥 **Tray menu** — switch presets straight from the system tray; the active preset is check-marked.
- 🌐 **Bilingual UI** — Chinese & English, following your system language by default with a one-click toggle.
- 🌗 **Light / dark theme** — semantic token theming with a one-click toggle.

## VS Code Extension

For machines where only whitelisted software can be installed, `extension/` contains a
switch-only VS Code extension. It reuses the same presets, backups and config writers as
the desktop app, so both forms share `~/.aiswitch/` and the Claude Code / Codex configs.

```bash
pnpm --dir extension install
pnpm --dir extension run package
code --install-extension extension/aiswitch-0.1.0.vsix --force
```

Click the **AISwitch** icon in the Activity Bar and click a preset to switch; preset
create/edit uses a single-screen form (all fields at once, including Codex
`models.json` metadata), and rollback plus the
official-subscription entry are available from the same view. Extension ID: `small-dream.aiswitch` — enterprise policies can allow-list it
via `extensions.allowed` without enabling the public Marketplace. The extension is
local-only and makes no network requests. See [extension/README.md](./extension/README.md).

## Privacy & Security

AISwitch handles your API keys, so it holds itself to a higher bar:

| Layer      | Guarantee                                                                                                                                                                                                                                                  |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data       | Everything lives on your machine (`~/.aiswitch/`). No account, no sync, no telemetry — nothing to phish or breach.                                                                                                                                         |
| Filesystem | Key-bearing files (`presets.json`, backups, baselines) are restricted to owner-only (0600/0700); the temp file used by atomic writes is restricted _before_ rename, so crash leftovers never leak secrets. Legacy loose permissions are tightened on load. |
| Network    | The only outbound requests are connectivity probes you trigger, and only to `https://` URLs (or plain HTTP on loopback) — validated by a shared rule at both save time and probe time. No proxy, no request interception.                                  |
| App        | Strict CSP (`script-src 'self'` + nonces, `object-src 'none'`, IPC-only `connect-src`); unused plugins (shell, dialog) removed to shrink the attack surface.                                                                                               |
| UI         | Keys are always masked — even short ones are fully hidden, not partially shown.                                                                                                                                                                            |

## Tech Stack

Tauri 2 (thin Rust shell) · React 19 · TypeScript (strict) · Vite · Tailwind CSS v4 · Zustand · TanStack Query · Zod · Vitest

## Development

### Prerequisites

| Item | Requirement                                 |
| ---- | ------------------------------------------- |
| Node | ≥ 20 (24 LTS recommended)                   |
| Rust | ≥ 1.82 (MSVC toolchain required on Windows) |

### Common commands

```bash
pnpm install        # install dependencies (package manager: pnpm)
pnpm desktop:run    # run the desktop app in dev mode
pnpm desktop:build  # compile a Release binary (no installer, fast)
pnpm desktop:bundle # bundle installers (msi/nsis · dmg/app · deb/appimage)
pnpm dev            # frontend-only dev in the browser
pnpm test           # unit tests
pnpm lint           # ESLint (incl. 300-line / 50-line hard limits)
pnpm typecheck      # strict TypeScript check
pnpm icon           # regenerate app icons (scripts/app-icon.png → src-tauri/icons)
```

### Release (GitHub Actions)

1. Add an English `CHANGELOG.md` section for the version, including `Added`, `Changed`, `Fixed`, or `Security` items.
2. Bump `version` in both `package.json` and `src-tauri/tauri.conf.json`.
3. Use an English Conventional Commit, then tag and push: `git tag vX.Y.Z && git push origin vX.Y.Z`.
4. The [Release workflow](.github/workflows/release.yml) validates the changelog, builds signed updater artifacts for all platforms, publishes the release notes, and generates `latest.json` for in-app updates.

The updater requires the `TAURI_UPDATER_PUBLIC_KEY`, `TAURI_SIGNING_PRIVATE_KEY`, and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` GitHub secrets. The public key must match the private key used to sign release artifacts. Generate a pair with `pnpm tauri signer generate` and keep the private key out of Git.

Every push/PR also runs the [CI workflow](.github/workflows/ci.yml): lint / typecheck / tests plus a `cargo check` matrix across macOS, Windows & Linux (platform-conditional code can't be fully verified on a single dev machine).

Installers are currently unsigned. If you downloaded one from [Releases](https://github.com/small-dream/AISwitch/releases):

- **macOS** — after dragging the app into `Applications`, remove the quarantine flag so Gatekeeper lets it open:

  ```bash
  xattr -cr /Applications/AISwitch.app
  ```

- **Windows** — if SmartScreen blocks the installer, click _More info_ → _Run anyway_, or clear the mark of the web first:

  ```powershell
  Unblock-File .\AISwitch_<version>_x64-setup.exe
  ```

- **Linux** — `.deb` / `.rpm` / `.AppImage` install directly without prompts.

## Project Structure

Layered for testability — UI never touches the filesystem directly:

```text
src/ui        → rendering (React components)
src/hooks     → interaction
src/services  → use cases
src/domain    → pure logic (fully unit-tested)
src/adapters  → infrastructure (strategy pattern, one adapter per target CLI)
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full tour.

## Documentation

- [docs/PRD.md](docs/PRD.md) — product requirements
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — architecture & design decisions
- [docs/CODING_STANDARDS.md](docs/CODING_STANDARDS.md) — coding standards & anti-rot rules

## Contributing

Issues and PRs are welcome. For non-trivial changes, please open an issue first to discuss what you'd like to change, and make sure `pnpm lint && pnpm typecheck && pnpm test` passes.

## License

[MIT](./LICENSE) © small-dream

# AISwitch for VS Code

Switch Claude Code / Codex CLI providers and models from Quick Pick, with the same
backup, atomic write, verification and rollback pipeline as the AISwitch desktop app.

## What it does

- Reads presets from `~/.aiswitch/presets.json` (same version-1 schema as the desktop app).
- Switches Claude Code (`~/.claude/settings.json`) and Codex CLI
  (`~/.codex/config.toml`, `auth.json`, `models.json`).
- Creates, edits and deletes presets without leaving VS Code, including Codex
  `models.json` metadata pasted as a single entry or a whole file.
- Rolls back the latest switch.
- Switches back to the official subscription by removing all AISwitch-managed keys.
- Adds an **AISwitch icon in the Activity Bar**: click a preset to switch, with inline
  edit/delete actions and a create button in the view title.
- Shows the active model in the status bar (optional).

Every write is preceded by a backup under `~/.aiswitch/backups/<tool>/`, written via a
temp file + atomic rename, read back for verification, and rolled back automatically if
verification fails.

## Usage

Click the **AISwitch** icon in the Activity Bar. The sidebar lists both tools, the
official subscription and every preset; the currently active item is marked with a check.
Click any item to switch. Use the title buttons to create a preset or refresh, and hover a
preset to edit or delete it. Create/edit opens a single-screen form with every field at
once; editing pre-fills the current values and leaves the API key blank so you only change
what you need.

Everything is also available from the Command Palette (type `AISwitch`):

| Command                                       | Description                                                   |
| --------------------------------------------- | ------------------------------------------------------------- |
| Switch Model                                  | Pick a preset (or the official subscription) for either tool  |
| Switch Claude Code Model / Switch Codex Model | Same, scoped to one tool                                      |
| Switch to Official Subscription               | Remove managed keys and hand auth back to the CLI             |
| Create / Edit / Delete Preset                 | Single-screen form (Codex: paste models.json); confirm delete |
| Roll Back Last Switch                         | Restore the latest backup for a tool                          |
| Refresh Status                                | Re-read the current configuration                             |

## Install from VSIX

```bash
pnpm install
pnpm run build
pnpm run package
code --install-extension aiswitch-0.1.0.vsix --force
```

The extension ID is `small-dream.aiswitch`; enterprise policies can allow-list it with
`extensions.allowed` without enabling the public Marketplace.

## Privacy and security

- **Local only.** No telemetry, no account, no cloud.
- **No network requests.** The extension only reads and writes local configuration files.
- API keys live in `~/.aiswitch/presets.json` with owner-only permissions (0600/0700 on
  Unix); keys are never printed to logs, Quick Pick details or notifications.
- The extension runs with the same user privileges as VS Code and reads/writes only the
  paths above.

## Notes

- Requires VS Code 1.85 or newer.
- When using Remote-SSH / Dev Containers, install the extension on the remote so it can
  read the remote machine's `~/.claude` and `~/.codex`.
- Presets, backups and baselines are shared with the desktop app; either tool can read
  what the other wrote.

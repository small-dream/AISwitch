# Changelog

## 0.1.0

- Initial VS Code extension: Activity Bar preset view (click a preset to switch), Quick
  Pick switching, preset management, rollback and the official-subscription entry,
  reusing the desktop app's presets, backups and baselines.
- Preset create/edit uses a single-screen form with all fields visible; editing only
  changes the fields you touch and keeps the stored API key unless you replace or remove it.
- Codex presets can paste a single `models.json` entry or a whole catalog file into the
  form; the field is validated against the model slug and saved verbatim.

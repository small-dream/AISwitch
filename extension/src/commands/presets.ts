import { window } from 'vscode'

import { TOOL_META } from '@/constants/tools'
import type { Preset } from '@/domain/entities/preset'

import type { Services } from '../composition'
import { msg } from '../l10n'
import type { Log } from '../log'
import { openPresetForm } from '../preset-form-panel'

async function pickPreset(services: Services, placeHolder: string): Promise<Preset | undefined> {
  const presets = await services.presets.list()
  if (presets.length === 0) {
    window.showInformationMessage(msg('No presets yet. Create one now?'))
    return undefined
  }
  const picked = await window.showQuickPick(
    presets.map((preset) => ({
      label: preset.name,
      description: `${TOOL_META[preset.tool].label} · ${preset.model}`,
      preset,
    })),
    { placeHolder, matchOnDescription: true }
  )
  return picked?.preset
}

export function createPreset(
  services: Services,
  log: Log,
  refresh: () => Promise<void>
): Promise<void> {
  openPresetForm({ mode: 'create', services, log, refresh })
  return Promise.resolve()
}

export async function editPreset(
  services: Services,
  log: Log,
  refresh: () => Promise<void>,
  preset?: Preset
): Promise<void> {
  const target = preset ?? (await pickPreset(services, msg('Choose a preset to edit')))
  if (!target) {
    return
  }
  openPresetForm({ mode: 'edit', preset: target, services, log, refresh })
}

export async function deletePreset(services: Services, preset?: Preset): Promise<void> {
  const target = preset ?? (await pickPreset(services, msg('Choose a preset to delete')))
  if (!target) {
    return
  }
  const remove = msg('Delete')
  const confirmed = await window.showWarningMessage(
    msg('Delete preset "{0}"? This cannot be undone.', target.name),
    { modal: true },
    remove
  )
  if (confirmed !== remove) {
    return
  }
  await services.presets.remove(target.id)
  window.showInformationMessage(msg('Preset "{0}" deleted.', target.name))
}

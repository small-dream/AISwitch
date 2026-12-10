import { ProgressLocation, QuickPickItemKind, window, type QuickPickItem } from 'vscode'

import { TARGET_TOOLS, TOOL_META } from '@/constants/tools'
import { detectAllTools } from '@/services/detect-service'
import type { Preset, TargetTool } from '@/domain/entities/preset'

import type { Services } from '../composition'
import { msg } from '../l10n'
import type { Log } from '../log'
import { buildPresetPicks, type PickStrings, type PresetPick } from '../quick-pick'
import { createPreset } from './presets'
import { switchToOfficial } from './subscription'

interface SwitchPickItem extends QuickPickItem {
  readonly pick: PresetPick
}

function pickStrings(): PickStrings {
  return {
    tools: {
      'claude-code': TOOL_META['claude-code'].label,
      codex: TOOL_META.codex.label,
    },
    official: msg('Official subscription'),
    officialApi: msg('Official API'),
    subscriptionDescription: msg('Hand auth and model back to the CLI'),
  }
}

function toItems(picks: readonly PresetPick[]): SwitchPickItem[] {
  return picks.map((pick) =>
    pick.kind === 'separator'
      ? { label: pick.label, kind: QuickPickItemKind.Separator, pick }
      : {
          label: pick.label,
          kind: QuickPickItemKind.Default,
          description: pick.description,
          detail: pick.detail,
          picked: pick.picked,
          pick,
        }
  )
}

async function applyPreset(services: Services, pick: PresetPick, log: Log): Promise<void> {
  const tool = pick.tool
  const presetId = pick.presetId
  if (!tool || !presetId) {
    return
  }
  await window.withProgress(
    {
      location: ProgressLocation.Notification,
      title: msg('Switching to "{0}"...', pick.label),
    },
    async () => {
      const result = await services.switchService.switch(tool, presetId)
      log.info(`switch ${tool} -> ${presetId}; backup=${result.backupPath ?? 'none'}`)
    }
  )
  window.showInformationMessage(msg('Switched to "{0}".', pick.label))
}

/** 侧边栏直接点击预设：复用同一个 apply 链路，跳过 QuickPick。 */
export async function switchToPreset(services: Services, log: Log, preset: Preset): Promise<void> {
  await applyPreset(
    services,
    { kind: 'item', label: preset.name, tool: preset.tool, presetId: preset.id },
    log
  )
}

/** 合并/单工具切换入口：QuickPick 选择后走桌面端同一条 switch 链路。 */
export async function pickAndSwitch(
  services: Services,
  log: Log,
  refresh: () => Promise<void>,
  onlyTool?: TargetTool
): Promise<void> {
  const tools = onlyTool ? [onlyTool] : TARGET_TOOLS
  const presets = await services.presets.list()
  const relevant = presets.filter((preset) => tools.includes(preset.tool))
  if (relevant.length === 0) {
    const action = await window.showInformationMessage(
      msg('No presets yet. Create one now?'),
      msg('Create Preset')
    )
    if (action) {
      await createPreset(services, log, refresh)
    }
    return
  }

  const statuses = await detectAllTools()
  const picks = buildPresetPicks(relevant, statuses, pickStrings(), tools)
  const selected = await window.showQuickPick(toItems(picks), {
    placeHolder: msg('Choose a preset'),
    matchOnDescription: true,
    matchOnDetail: true,
  })
  if (!selected) {
    return
  }

  if (selected.pick.official) {
    if (selected.pick.tool) {
      await switchToOfficial(services, selected.pick.tool, log)
    }
  } else {
    await applyPreset(services, selected.pick, log)
  }
  await refresh()
}

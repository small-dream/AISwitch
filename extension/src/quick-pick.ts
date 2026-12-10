import { TARGET_TOOLS } from '@/constants/tools'
import { isActivePreset } from '@/domain/rules/active-preset'
import { isSubscriptionActive } from '@/domain/rules/subscription-active'
import type { Preset, TargetTool, ToolStatus } from '@/domain/entities/preset'

export interface PickStrings {
  tools: Record<TargetTool, string>
  official: string
  officialApi: string
  subscriptionDescription: string
}

export interface PresetPick {
  kind: 'separator' | 'item'
  label: string
  description?: string
  detail?: string
  picked?: boolean
  tool?: TargetTool
  presetId?: string
  official?: boolean
}

function hostOf(baseUrl: string): string {
  try {
    return new URL(baseUrl).host
  } catch {
    return baseUrl
  }
}

function presetPick(
  preset: Preset,
  status: ToolStatus | undefined,
  strings: PickStrings
): PresetPick {
  return {
    kind: 'item',
    label: preset.name,
    description: preset.model,
    detail: preset.baseUrl
      ? `${preset.providerName} · ${hostOf(preset.baseUrl)}`
      : `${preset.providerName} · ${strings.officialApi}`,
    picked: isActivePreset(preset, status),
    tool: preset.tool,
    presetId: preset.id,
  }
}

function officialPick(
  tool: TargetTool,
  status: ToolStatus | undefined,
  toolPresets: readonly Preset[],
  strings: PickStrings
): PresetPick {
  return {
    kind: 'item',
    label: strings.official,
    description: strings.subscriptionDescription,
    picked: isSubscriptionActive(status, toolPresets),
    tool,
    official: true,
  }
}

/** 预设 → QuickPick 条目（纯函数；绝不包含 apiKey，detail 只展示供应商与 host）。 */
export function buildPresetPicks(
  presets: readonly Preset[],
  statuses: readonly ToolStatus[],
  strings: PickStrings,
  tools: readonly TargetTool[] = TARGET_TOOLS
): PresetPick[] {
  const picks: PresetPick[] = []
  for (const tool of tools) {
    const status = statuses.find((item) => item.tool === tool)
    const toolPresets = presets.filter((preset) => preset.tool === tool)
    picks.push({ kind: 'separator', label: strings.tools[tool] })
    picks.push(officialPick(tool, status, toolPresets, strings))
    for (const preset of toolPresets) {
      picks.push(presetPick(preset, status, strings))
    }
  }
  return picks
}

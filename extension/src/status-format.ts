import { TOOL_META } from '@/constants/tools'
import type { ToolStatus } from '@/domain/entities/preset'

export interface StatusLabels {
  notConfigured: string
  unknown: string
  provider: string
  config: string
}

function stateOf(status: ToolStatus, labels: StatusLabels): string {
  switch (status.status) {
    case 'installed':
      return status.activeModel ?? labels.unknown
    case 'unknown':
      return labels.unknown
    case 'not-configured':
      return labels.notConfigured
  }
}

/** 状态栏单行文案：`Claude Code: glm-4.6 · Codex CLI: gpt-5.2` */
export function formatStatusBar(statuses: readonly ToolStatus[], labels: StatusLabels): string {
  if (statuses.length === 0) {
    return labels.unknown
  }
  return statuses
    .map((status) => `${TOOL_META[status.tool].label}: ${stateOf(status, labels)}`)
    .join(' · ')
}

/** 悬停提示：模型、供应商与配置文件路径 */
export function formatStatusTooltip(statuses: readonly ToolStatus[], labels: StatusLabels): string {
  return statuses
    .map((status) => {
      const lines = [
        `${TOOL_META[status.tool].label}: ${stateOf(status, labels)}`,
        `${labels.config}: ${TOOL_META[status.tool].configPath}`,
      ]
      if (status.activeProviderName) {
        lines.push(`${labels.provider}: ${status.activeProviderName}`)
      }
      return lines.join('\n')
    })
    .join('\n\n')
}

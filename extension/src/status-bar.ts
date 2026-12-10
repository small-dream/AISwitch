import { StatusBarAlignment, window, workspace } from 'vscode'

import { detectAllTools } from '@/services/detect-service'

import { msg } from './l10n'
import type { Log } from './log'
import { formatStatusBar, formatStatusTooltip, type StatusLabels } from './status-format'

export interface StatusBar {
  refresh(): Promise<void>
  dispose(): void
}

/** 状态栏：当前生效模型 + 点击切换。设置关闭时隐藏，但命令仍可用。 */
export function createStatusBar(log: Log): StatusBar {
  const item = window.createStatusBarItem(StatusBarAlignment.Left, 100)
  item.name = 'AISwitch'
  item.command = 'aiswitch.switch'

  const labels: StatusLabels = {
    notConfigured: msg('not configured'),
    unknown: msg('unknown'),
    provider: msg('Provider'),
    config: msg('Config'),
  }

  const updateVisibility = (): void => {
    const enabled = workspace.getConfiguration('aiswitch').get<boolean>('statusBar.enabled', true)
    if (enabled) {
      item.show()
    } else {
      item.hide()
    }
  }

  const refresh = async (): Promise<void> => {
    try {
      const statuses = await detectAllTools()
      item.text = `$(arrow-swap) ${formatStatusBar(statuses, labels)}`
      item.tooltip = formatStatusTooltip(statuses, labels)
    } catch (error) {
      log.error('status refresh failed', error)
      item.text = '$(warning) AISwitch'
      item.tooltip = msg('Unexpected error')
    }
    updateVisibility()
  }

  const configListener = workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration('aiswitch.statusBar.enabled')) {
      updateVisibility()
    }
  })
  updateVisibility()

  return {
    refresh,
    dispose() {
      configListener.dispose()
      item.dispose()
    },
  }
}

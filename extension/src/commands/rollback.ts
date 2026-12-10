import { window } from 'vscode'

import { TOOL_META } from '@/constants/tools'
import { detectAllTools } from '@/services/detect-service'

import type { Services } from '../composition'
import { msg } from '../l10n'
import type { Log } from '../log'

export async function rollbackLatest(
  services: Services,
  log: Log,
  refresh: () => Promise<void>
): Promise<void> {
  const statuses = await detectAllTools()
  const picked = await window.showQuickPick(
    statuses.map((status) => ({
      label: TOOL_META[status.tool].label,
      tool: status.tool,
    })),
    { placeHolder: msg('Choose a tool to roll back') }
  )
  if (!picked) {
    return
  }
  const rollback = msg('Roll Back')
  const confirmed = await window.showWarningMessage(
    msg('Roll back the latest switch for {0}?', picked.label),
    { modal: true },
    rollback
  )
  if (confirmed !== rollback) {
    return
  }
  const restored = await services.switchService.rollback(picked.tool)
  log.info(`rollback ${picked.tool}: ${String(restored)}`)
  window.showInformationMessage(
    restored
      ? msg('Rolled back {0}.', picked.label)
      : msg('No backup available for {0}.', picked.label)
  )
  await refresh()
}

import { window } from 'vscode'

import { toAppError } from '@/domain/errors'

import { msg } from '../l10n'
import type { Log } from '../log'

/** 命令统一兜底：归一化错误 → 日志（敏感字段脱敏）→ 用户提示。 */
export async function runCommand(log: Log, task: () => Promise<void>): Promise<void> {
  try {
    await task()
  } catch (error) {
    const appError = toAppError(error, 'E_UNKNOWN', msg('Unexpected error'))
    log.error(appError.message, appError)
    const action = await window.showErrorMessage(appError.message, msg('View Log'))
    if (action) {
      log.show()
    }
  }
}

import { env, ProgressLocation, window } from 'vscode'

import { getTarget } from '@/adapters/target-registry'
import { isAppError, toAppError } from '@/domain/errors'
import { buildCodexLoginCommand } from '@/domain/rules/subscription-login-command'
import type { TargetTool } from '@/domain/entities/preset'
import type { ClearManagedOptions, ConfigTarget } from '@/types/config-target'

import type { Services } from '../composition'
import { msg } from '../l10n'
import type { Log } from '../log'
import { pickTool } from './pick-tool'

async function clearManaged(
  services: Services,
  tool: TargetTool,
  log: Log,
  options?: ClearManagedOptions
): Promise<void> {
  await window.withProgress(
    {
      location: ProgressLocation.Notification,
      title: msg('Switching to the official subscription...'),
    },
    async () => {
      await services.switchService.clearManaged(tool, options)
    }
  )
  log.info(`cleared managed keys for ${tool}`)
  window.showInformationMessage(
    msg('AISwitch-managed keys were removed. Auth and model are back with the CLI.')
  )
}

async function copyLoginCommand(target: ConfigTarget): Promise<void> {
  const auth = await window.withProgress({ location: ProgressLocation.Window }, () =>
    target.authStatus()
  )
  await env.clipboard.writeText(buildCodexLoginCommand(auth.cliExecutable))
  window.showInformationMessage(msg('Login command copied.'))
}

async function startLogin(target: ConfigTarget): Promise<void> {
  if (!target.startSubscriptionLogin) {
    return
  }
  try {
    await target.startSubscriptionLogin()
    window.showInformationMessage(
      msg('Started Codex login. Complete authorization in the browser.')
    )
  } catch (error) {
    throw toAppError(
      error,
      'E_SUBSCRIPTION_LOGIN_START_FAILED',
      msg('Codex login could not be started.')
    )
  }
}

async function handleLoginRequired(
  target: ConfigTarget,
  services: Services,
  tool: TargetTool,
  log: Log
): Promise<void> {
  const open = msg('Open Browser Login')
  const copy = msg('Copy Login Command')
  const retry = msg('Retry')
  const choice = await window.showWarningMessage(
    msg('Codex login required'),
    {
      modal: true,
      detail: msg(
        'Codex is not logged in. Switching to the official subscription would remove your API key, and Codex would not be able to load your account. Log in first, then retry.'
      ),
    },
    open,
    copy,
    retry
  )
  if (!choice) {
    return
  }
  if (choice === retry) {
    await switchToOfficial(services, tool, log)
    return
  }
  if (choice === copy) {
    await copyLoginCommand(target)
    return
  }
  await startLogin(target)
}

async function handleConflict(services: Services, tool: TargetTool, log: Log): Promise<void> {
  const remove = msg('Remove and Retry')
  const action = await window.showWarningMessage(
    msg(
      'Codex config contains forced_login_method = "api", which blocks the subscription account. Remove it and retry?'
    ),
    { modal: true },
    remove
  )
  if (action !== remove) {
    return
  }
  try {
    await clearManaged(services, tool, log, { removeConflicts: true })
  } catch (error) {
    // 移除冲突后才会做登录检查；这里必须接住，否则用户看到的是泛化错误而不是登录引导。
    if (isAppError(error) && error.code === 'E_SUBSCRIPTION_LOGIN_REQUIRED') {
      await handleLoginRequired(getTarget(tool), services, tool, log)
      return
    }
    throw error
  }
}

/** 官方订阅：清空托管键，把鉴权与模型交回 CLI（PRD §5.13）。 */
export async function switchToOfficial(
  services: Services,
  tool: TargetTool,
  log: Log
): Promise<void> {
  try {
    await clearManaged(services, tool, log)
  } catch (error) {
    if (!isAppError(error)) {
      throw error
    }
    if (error.code === 'E_SUBSCRIPTION_CONFLICT_REQUIRED') {
      await handleConflict(services, tool, log)
      return
    }
    if (error.code === 'E_SUBSCRIPTION_LOGIN_REQUIRED') {
      await handleLoginRequired(getTarget(tool), services, tool, log)
      return
    }
    throw error
  }
}

/** 命令面板入口：先选工具，再走官方订阅守卫。 */
export async function pickAndSwitchOfficial(
  services: Services,
  log: Log,
  refresh: () => Promise<void>
): Promise<void> {
  const tool = await pickTool(msg('Choose a tool'))
  if (!tool) {
    return
  }
  await switchToOfficial(services, tool, log)
  await refresh()
}

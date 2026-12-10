import { commands, window, type ExtensionContext } from 'vscode'

import { createServices, type Services } from './composition'
import { createStatusBar } from './status-bar'
import { PresetTreeProvider, type PresetNode } from './presets-view'
import { createLog, type Log } from './log'
import { createPreset, deletePreset, editPreset } from './commands/presets'
import { rollbackLatest } from './commands/rollback'
import { runCommand } from './commands/run'
import { pickAndSwitch, switchToPreset } from './commands/switch'
import { pickAndSwitchOfficial, switchToOfficial } from './commands/subscription'

function registerBasicCommands(
  context: ExtensionContext,
  services: Services,
  log: Log,
  refresh: () => Promise<void>
): void {
  const register = (id: string, task: () => Promise<void>): void => {
    context.subscriptions.push(commands.registerCommand(id, () => runCommand(log, task)))
  }

  register('aiswitch.switch', () => pickAndSwitch(services, log, refresh))
  register('aiswitch.switchClaude', () => pickAndSwitch(services, log, refresh, 'claude-code'))
  register('aiswitch.switchCodex', () => pickAndSwitch(services, log, refresh, 'codex'))
  register('aiswitch.officialSubscription', () => pickAndSwitchOfficial(services, log, refresh))
  register('aiswitch.createPreset', async () => {
    await createPreset(services)
    await refresh()
  })
  register('aiswitch.rollback', () => rollbackLatest(services, log, refresh))
  register('aiswitch.refreshStatus', refresh)
}

function registerTreeCommands(
  context: ExtensionContext,
  services: Services,
  log: Log,
  refresh: () => Promise<void>
): void {
  context.subscriptions.push(
    commands.registerCommand('aiswitch.switchPreset', (node?: PresetNode) => {
      if (node?.kind !== 'preset') {
        return
      }
      return runCommand(log, async () => {
        await switchToPreset(services, log, node.preset)
        await refresh()
      })
    }),
    commands.registerCommand('aiswitch.switchOfficialItem', (node?: PresetNode) => {
      if (node?.kind !== 'official') {
        return
      }
      return runCommand(log, async () => {
        await switchToOfficial(services, node.tool, log)
        await refresh()
      })
    }),
    commands.registerCommand('aiswitch.editPreset', (node?: PresetNode) =>
      runCommand(log, async () => {
        await editPreset(services, node?.kind === 'preset' ? node.preset : undefined)
        await refresh()
      })
    ),
    commands.registerCommand('aiswitch.deletePreset', (node?: PresetNode) =>
      runCommand(log, async () => {
        await deletePreset(services, node?.kind === 'preset' ? node.preset : undefined)
        await refresh()
      })
    )
  )
}

export function activate(context: ExtensionContext): void {
  const services = createServices()
  const log = createLog()
  const statusBar = createStatusBar(log)
  const presetsView = new PresetTreeProvider(services, log)
  const treeView = window.createTreeView('aiswitch.presets', {
    treeDataProvider: presetsView,
    showCollapseAll: true,
  })
  const refresh = async (): Promise<void> => {
    await Promise.all([statusBar.refresh(), presetsView.refresh()])
  }

  registerBasicCommands(context, services, log, refresh)
  registerTreeCommands(context, services, log, refresh)

  const focusListener = window.onDidChangeWindowState((state) => {
    if (state.focused) {
      void refresh()
    }
  })
  context.subscriptions.push(log, statusBar, presetsView, treeView, focusListener)
  void refresh()
}

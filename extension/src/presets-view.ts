import {
  EventEmitter,
  ThemeIcon,
  TreeItem,
  TreeItemCollapsibleState,
  type TreeDataProvider,
} from 'vscode'

import { TARGET_TOOLS, TOOL_META } from '@/constants/tools'
import { detectAllTools } from '@/services/detect-service'
import { isActivePreset } from '@/domain/rules/active-preset'
import { isSubscriptionActive } from '@/domain/rules/subscription-active'
import type { Preset, TargetTool, ToolStatus } from '@/domain/entities/preset'

import type { Services } from './composition'
import { msg } from './l10n'
import type { Log } from './log'

export type PresetNode =
  | { kind: 'group'; tool: TargetTool }
  | { kind: 'preset'; preset: Preset }
  | { kind: 'official'; tool: TargetTool }

type OfficialNode = Extract<PresetNode, { kind: 'official' }>
type PresetLeafNode = Extract<PresetNode, { kind: 'preset' }>

/**
 * Activity Bar 预设视图：点击预设直接切换，官方订阅也是一等条目。
 * 数据与状态栏同源（PresetService + detectAllTools），不引入独立缓存层。
 */
export class PresetTreeProvider implements TreeDataProvider<PresetNode> {
  private presets: readonly Preset[] = []
  private statuses: readonly ToolStatus[] = []
  private readonly changed = new EventEmitter<void>()

  readonly onDidChangeTreeData = this.changed.event

  constructor(
    private readonly services: Services,
    private readonly log: Log
  ) {}

  async refresh(): Promise<void> {
    try {
      const [presets, statuses] = await Promise.all([
        this.services.presets.list(),
        detectAllTools(),
      ])
      this.presets = presets
      this.statuses = statuses
    } catch (error) {
      this.log.error('preset view refresh failed', error)
      this.presets = []
      this.statuses = []
    }
    this.changed.fire()
  }

  getChildren(node?: PresetNode): PresetNode[] {
    if (!node) {
      return this.presets.length === 0
        ? []
        : TARGET_TOOLS.map((tool) => ({ kind: 'group' as const, tool }))
    }
    if (node.kind !== 'group') {
      return []
    }
    return [
      { kind: 'official' as const, tool: node.tool },
      ...this.presets
        .filter((preset) => preset.tool === node.tool)
        .map((preset) => ({ kind: 'preset' as const, preset })),
    ]
  }

  getTreeItem(node: PresetNode): TreeItem {
    switch (node.kind) {
      case 'group':
        return this.groupItem(node.tool)
      case 'official':
        return this.officialItem(node)
      case 'preset':
        return this.presetItem(node)
    }
  }

  dispose(): void {
    this.changed.dispose()
  }

  private statusOf(tool: TargetTool): ToolStatus | undefined {
    return this.statuses.find((status) => status.tool === tool)
  }

  private groupItem(tool: TargetTool): TreeItem {
    const item = new TreeItem(TOOL_META[tool].label, TreeItemCollapsibleState.Expanded)
    item.id = `group:${tool}`
    item.contextValue = 'tool'
    item.description = this.statusOf(tool)?.activeModel
    return item
  }

  private officialItem(node: OfficialNode): TreeItem {
    const toolPresets = this.presets.filter((preset) => preset.tool === node.tool)
    const active = isSubscriptionActive(this.statusOf(node.tool), toolPresets)
    const item = new TreeItem(msg('Official subscription'), TreeItemCollapsibleState.None)
    item.id = `official:${node.tool}`
    item.contextValue = 'official'
    item.description = active ? msg('active') : undefined
    item.iconPath = new ThemeIcon(active ? 'check' : 'cloud')
    item.tooltip = msg('Hand auth and model back to the CLI')
    item.command = {
      command: 'aiswitch.switchOfficialItem',
      title: msg('Switch'),
      arguments: [node],
    }
    return item
  }

  private presetItem(node: PresetLeafNode): TreeItem {
    const { preset } = node
    const active = isActivePreset(preset, this.statusOf(preset.tool))
    const item = new TreeItem(preset.name, TreeItemCollapsibleState.None)
    item.id = `preset:${preset.id}`
    item.contextValue = 'preset'
    item.description = preset.model
    item.tooltip = [preset.providerName, preset.baseUrl ?? msg('Official API'), preset.model].join(
      '\n'
    )
    item.iconPath = new ThemeIcon(active ? 'check' : 'circle-outline')
    item.command = {
      command: 'aiswitch.switchPreset',
      title: msg('Switch'),
      arguments: [node],
    }
    return item
  }
}

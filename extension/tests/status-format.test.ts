import { describe, expect, it } from 'vitest'

import type { ToolStatus } from '@/domain/entities/preset'

import { formatStatusBar, formatStatusTooltip, type StatusLabels } from '../src/status-format'

const labels: StatusLabels = {
  notConfigured: 'not configured',
  unknown: 'unknown',
  provider: 'Provider',
  config: 'Config',
}

const statuses: ToolStatus[] = [
  {
    tool: 'claude-code',
    status: 'installed',
    activeModel: 'glm-4.6',
    activeProviderName: 'GLM',
    activeProviderUrl: 'https://open.bigmodel.cn/api/anthropic',
  },
  { tool: 'codex', status: 'not-configured' },
]

describe('status formatting', () => {
  it('renders one line with both tools', () => {
    expect(formatStatusBar(statuses, labels)).toBe(
      'Claude Code: glm-4.6 · Codex CLI: not configured'
    )
  })

  it('renders unknown and empty states', () => {
    expect(formatStatusBar([{ tool: 'codex', status: 'unknown' }], labels)).toBe(
      'Codex CLI: unknown'
    )
    expect(formatStatusBar([], labels)).toBe('unknown')
  })

  it('includes provider and config path in the tooltip', () => {
    const tooltip = formatStatusTooltip(statuses, labels)
    expect(tooltip).toContain('Provider: GLM')
    expect(tooltip).toContain('Config: ~/.claude/settings.json')
    expect(tooltip).toContain('Codex CLI: not configured')
  })
})

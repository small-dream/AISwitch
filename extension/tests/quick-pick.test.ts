import { describe, expect, it } from 'vitest'

import type { Preset, ToolStatus } from '@/domain/entities/preset'

import { buildPresetPicks, type PickStrings } from '../src/quick-pick'

const strings: PickStrings = {
  tools: { 'claude-code': 'Claude Code', codex: 'Codex CLI' },
  official: 'Official subscription',
  officialApi: 'Official API',
  subscriptionDescription: 'Hand auth and model back to the CLI',
}

function preset(overrides: Partial<Preset>): Preset {
  return {
    id: 'preset-1',
    name: 'GLM',
    tool: 'claude-code',
    providerName: 'GLM',
    baseUrl: 'https://open.bigmodel.cn/api/anthropic',
    apiKey: 'sk-super-secret',
    model: 'glm-4.6',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const activeClaude: ToolStatus = {
  tool: 'claude-code',
  status: 'installed',
  activeModel: 'glm-4.6',
  activeProviderUrl: 'https://open.bigmodel.cn/api/anthropic',
}

describe('buildPresetPicks', () => {
  it('groups tools with a separator and puts the official entry first', () => {
    const picks = buildPresetPicks([preset({})], [activeClaude], strings)
    expect(picks[0]).toEqual({ kind: 'separator', label: 'Claude Code' })
    expect(picks[1]?.official).toBe(true)
    expect(picks[2]?.label).toBe('GLM')
  })

  it('marks the active preset and shows the host without the key', () => {
    const picks = buildPresetPicks([preset({})], [activeClaude], strings)
    expect(picks[2]?.picked).toBe(true)
    expect(picks[2]?.detail).toBe('GLM · open.bigmodel.cn')
    expect(JSON.stringify(picks)).not.toContain('sk-super-secret')
  })

  it('marks the official entry when no preset matches', () => {
    const picks = buildPresetPicks(
      [preset({ model: 'other' })],
      [{ tool: 'claude-code', status: 'installed', activeModel: 'glm-4.6' }],
      strings
    )
    expect(picks[1]?.picked).toBe(true)
  })

  it('scopes output when only one tool is requested', () => {
    const picks = buildPresetPicks(
      [preset({}), preset({ id: 'codex-1', tool: 'codex', name: 'Codex' })],
      [],
      strings,
      ['codex']
    )
    expect(picks).toHaveLength(3)
    expect(picks[0]).toEqual({ kind: 'separator', label: 'Codex CLI' })
    expect(picks[2]?.label).toBe('Codex')
  })
})

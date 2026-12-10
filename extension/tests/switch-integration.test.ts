import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CLAUDE_ENV_KEYS } from '@/constants/config-keys'
import type { Preset } from '@/domain/entities/preset'

import { createServices } from '../src/composition'
import { createNodeFs } from '../src/ports/node-fs-port'

const ORIGINAL = JSON.stringify({
  env: { OTHER_KEY: 'keep-me' },
  permissions: { allow: ['Bash'] },
})

const PRESET: Preset = {
  id: 'preset-1',
  name: 'GLM',
  tool: 'claude-code',
  providerName: 'GLM',
  baseUrl: 'https://open.bigmodel.cn/api/anthropic',
  apiKey: 'sk-test',
  model: 'glm-4.6',
  smallFastModel: 'glm-4.5-air',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

let home: string

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), 'aiswitch-switch-'))
  await mkdir(path.join(home, '.claude'), { recursive: true })
  await mkdir(path.join(home, '.aiswitch'), { recursive: true })
  await writeFile(path.join(home, '.claude/settings.json'), ORIGINAL)
  await writeFile(
    path.join(home, '.aiswitch/presets.json'),
    JSON.stringify({ version: 1, presets: [PRESET] })
  )
})

afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

function services() {
  return createServices(createNodeFs(home))
}

async function readSettings(): Promise<{
  env: Record<string, string>
  permissions: unknown
}> {
  const raw = await readFile(path.join(home, '.claude/settings.json'), 'utf8')
  return JSON.parse(raw) as { env: Record<string, string>; permissions: unknown }
}

describe('extension switch pipeline', () => {
  it('applies a preset through the shared core and creates a backup', async () => {
    const app = services()
    const result = await app.switchService.switch('claude-code', PRESET.id)

    const written = await readSettings()
    expect(written.env[CLAUDE_ENV_KEYS.baseUrl]).toBe(PRESET.baseUrl)
    expect(written.env[CLAUDE_ENV_KEYS.authToken]).toBe(PRESET.apiKey)
    expect(written.env[CLAUDE_ENV_KEYS.model]).toBe('glm-4.6')
    expect(written.env[CLAUDE_ENV_KEYS.smallFastModel]).toBe('glm-4.5-air')
    expect(written.env.OTHER_KEY).toBe('keep-me')
    expect(written.permissions).toEqual({ allow: ['Bash'] })

    expect(result.backupPath).toMatch(/--settings\.json$/)
    const backups = await readdir(path.join(home, '.aiswitch/backups/claude-code'))
    expect(backups).toHaveLength(1)
    expect(backups[0]).toMatch(/--settings\.json$/)
  })

  it.skipIf(process.platform === 'win32')('tightens permissions on key-bearing files', async () => {
    await services().switchService.switch('claude-code', PRESET.id)
    const mode = (await stat(path.join(home, '.claude/settings.json'))).mode & 0o777
    expect(mode).toBe(0o600)
  })

  it('rolls back to the previous configuration', async () => {
    const app = services()
    await app.switchService.switch('claude-code', PRESET.id)

    expect(await app.switchService.rollback('claude-code')).toBe(true)
    expect(await readFile(path.join(home, '.claude/settings.json'), 'utf8')).toBe(ORIGINAL)
  })

  it('clears managed keys for the official subscription and keeps user keys', async () => {
    const app = services()
    await app.switchService.switch('claude-code', PRESET.id)

    await app.switchService.clearManaged('claude-code')

    const written = await readSettings()
    expect(written.env.OTHER_KEY).toBe('keep-me')
    expect(written.env[CLAUDE_ENV_KEYS.model]).toBeUndefined()
    expect(written.env[CLAUDE_ENV_KEYS.authToken]).toBeUndefined()
    expect(written.env[CLAUDE_ENV_KEYS.baseUrl]).toBeUndefined()
    expect(written.permissions).toEqual({ allow: ['Bash'] })
  })
})

import { mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createNodeFs } from '../src/ports/node-fs-port'

let home: string

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), 'aiswitch-fs-'))
})

afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

describe('createNodeFs', () => {
  it('resolves home-relative paths and round-trips text', async () => {
    const fs = createNodeFs(home)
    await fs.mkdir('.aiswitch')
    await fs.writeTextFile('.aiswitch/presets.json', '{"version":1,"presets":[]}')

    expect(await fs.exists('.aiswitch/presets.json')).toBe(true)
    expect(await fs.readTextFile('.aiswitch/presets.json')).toContain('"version":1')
    expect(await fs.homeDir()).toBe(path.resolve(home))
  })

  it('returns false / empty array for missing paths', async () => {
    const fs = createNodeFs(home)
    expect(await fs.exists('.codex/config.toml')).toBe(false)
    expect(await fs.readDir('.codex')).toEqual([])
  })

  it('creates nested directories and renames files', async () => {
    const fs = createNodeFs(home)
    await fs.mkdir('.aiswitch/backups/claude-code')
    await fs.writeTextFile('.aiswitch/tmp', 'content')
    await fs.rename('.aiswitch/tmp', '.aiswitch/backups/claude-code/a--settings.json')

    expect(await fs.exists('.aiswitch/tmp')).toBe(false)
    expect(await fs.readTextFile('.aiswitch/backups/claude-code/a--settings.json')).toBe('content')
    expect(await fs.readDir('.aiswitch/backups/claude-code')).toEqual(['a--settings.json'])
  })

  it('rejects absolute paths and traversal', async () => {
    const fs = createNodeFs(home)
    await expect(fs.exists('/etc/passwd')).rejects.toThrow('Invalid relative path')
    await expect(fs.exists('../escape')).rejects.toThrow('Path escapes home directory')
    await expect(fs.exists('a/../../escape')).rejects.toThrow('Path escapes home directory')
  })

  it.skipIf(process.platform === 'win32')('tightens file permissions to 0600', async () => {
    const fs = createNodeFs(home)
    await fs.writeTextFile('secret.json', '{}')
    await fs.restrictPermissions('secret.json')

    const mode = (await stat(path.join(home, 'secret.json'))).mode & 0o777
    expect(mode).toBe(0o600)
  })

  it.skipIf(process.platform === 'win32')('refuses to tighten a symlink', async () => {
    const target = path.join(home, 'target.json')
    await writeFile(target, '{}')
    await symlink(target, path.join(home, 'link.json'))

    const fs = createNodeFs(home)
    await expect(fs.restrictPermissions('link.json')).rejects.toThrow('symlink')
    expect(await readFile(target, 'utf8')).toBe('{}')
  })
})

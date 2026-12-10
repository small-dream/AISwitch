import { createClaudeTarget } from '@/adapters/claude'
import { createCodexTarget } from '@/adapters/codex'
import { BackupManager } from '@/adapters/backup/backup-manager'
import { BaselineManager } from '@/adapters/baseline/baseline-manager'
import { PresetRepository } from '@/adapters/presets/preset-repository'
import { registerTarget } from '@/adapters/target-registry'
import { PresetService } from '@/services/preset-service'
import { SwitchService } from '@/services/switch-service'
import type { FileSystemPort } from '@/types/fs-port'

import { createNodeCodexCli } from './ports/node-codex-cli'
import { createNodeFs } from './ports/node-fs-port'

export interface Services {
  readonly fs: FileSystemPort
  readonly presets: PresetService
  readonly switchService: SwitchService
}

/**
 * 扩展侧组合根：与 src/app/composition.ts 同构，只替换 IO 端口。
 * 两个 target 的写入链路、Schema 与备份语义完全复用桌面端实现。
 */
export function createServices(fs: FileSystemPort = createNodeFs()): Services {
  const backups = new BackupManager(fs)
  registerTarget(createClaudeTarget(fs))
  registerTarget(createCodexTarget(fs, createNodeCodexCli()))

  const repository = new PresetRepository(fs)
  return {
    fs,
    presets: new PresetService(repository),
    switchService: new SwitchService(repository, new BaselineManager(fs, backups)),
  }
}

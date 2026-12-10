import {
  chmod,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'

import type { FileSystemPort } from '@/types/fs-port'

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

function resolveInside(root: string, relativePath: string): string {
  const normalized = relativePath.replaceAll('\\', '/')
  if (normalized.length === 0 || path.isAbsolute(normalized)) {
    throw new Error(`Invalid relative path: ${relativePath}`)
  }
  const absolute = path.resolve(root, normalized)
  const relative = path.relative(root, absolute)
  if (relative.length === 0 || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Path escapes home directory: ${relativePath}`)
  }
  return absolute
}

async function readNames(absolute: string): Promise<string[]> {
  try {
    const entries = await readdir(absolute, { withFileTypes: true })
    return entries.map((entry) => entry.name)
  } catch (error) {
    if (isMissing(error)) {
      return []
    }
    throw error
  }
}

async function tighten(absolute: string): Promise<void> {
  // Windows 没有 POSIX mode 位；与桌面端一致，显式 no-op。
  if (process.platform === 'win32') {
    return
  }
  const info = await lstat(absolute)
  if (info.isSymbolicLink()) {
    throw new Error(`Refusing to tighten permissions on a symlink: ${absolute}`)
  }
  await chmod(absolute, info.isDirectory() ? 0o700 : 0o600)
}

/**
 * FileSystemPort 的 Node 实现：所有入参都是相对 HOME 的正斜杠路径。
 * 语义对齐 Tauri 版本：写入不自动建父目录、目录不存在时 readDir 返回空。
 */
export function createNodeFs(home: string = homedir()): FileSystemPort {
  const root = path.resolve(home)
  const absoluteOf = (relativePath: string): string => resolveInside(root, relativePath)

  return {
    homeDir() {
      return Promise.resolve(root)
    },
    async exists(relativePath) {
      try {
        await stat(absoluteOf(relativePath))
        return true
      } catch (error) {
        if (isMissing(error)) {
          return false
        }
        throw error
      }
    },
    async readTextFile(relativePath) {
      return readFile(absoluteOf(relativePath), 'utf8')
    },
    async writeTextFile(relativePath, contents) {
      await writeFile(absoluteOf(relativePath), contents, 'utf8')
    },
    async readDir(relativePath) {
      return readNames(absoluteOf(relativePath))
    },
    async mkdir(relativePath) {
      await mkdir(absoluteOf(relativePath), { recursive: true })
    },
    async remove(relativePath) {
      await rm(absoluteOf(relativePath), { force: true })
    },
    async rename(from, to) {
      await rename(absoluteOf(from), absoluteOf(to))
    },
    async restrictPermissions(relativePath) {
      await tighten(absoluteOf(relativePath))
    },
  }
}

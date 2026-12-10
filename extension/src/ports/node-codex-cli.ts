import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import path from 'node:path'

import { AppError } from '@/domain/errors'
import type { CodexCliPort, CodexCliResult } from '@/types/codex-cli-port'

const STATUS_TIMEOUT_MS = 5_000
const LOGIN_START_GRACE_MS = 250

interface CodexCliOutput {
  stdout: string
  stderr: string
  exitCode: number | null
  executable?: string
}

function isFile(candidate: string): boolean {
  try {
    return statSync(candidate).isFile()
  } catch {
    return false
  }
}

function executableName(): string {
  return process.platform === 'win32' ? 'codex.exe' : 'codex'
}

function candidateDirs(): string[] {
  const dirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)
  // VS Code 的 GUI 进程不一定继承终端 PATH，补上常见的包管理器目录。
  if (process.platform !== 'win32') {
    dirs.push('/opt/homebrew/bin', '/usr/local/bin')
  }
  return dirs
}

function platformCandidates(): string[] {
  if (process.platform !== 'darwin') {
    return []
  }
  return [
    '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex',
    '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex',
  ]
}

function candidates(): string[] {
  const all = [
    ...candidateDirs().map((dir) => path.join(dir, executableName())),
    ...platformCandidates(),
  ]
  return [...new Set(all)].filter(isFile)
}

function failureReason(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function runStatus(executable: string): Promise<CodexCliOutput> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['login', 'status'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    let stdout = ''
    let stderr = ''
    let settled = false
    const finish = (action: () => void): void => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timer)
      action()
    }
    const timer = setTimeout(() => {
      finish(() => {
        child.kill()
        reject(new Error('codex login status timed out'))
      })
    }, STATUS_TIMEOUT_MS)
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString()
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.on('error', (error) => {
      finish(() => {
        reject(error)
      })
    })
    child.on('close', (code) => {
      finish(() => {
        resolve({
          stdout,
          stderr,
          exitCode: code,
          executable: process.platform === 'darwin' ? executable : undefined,
        })
      })
    })
  })
}

function startLogin(executable: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['login'], {
      stdio: 'ignore',
      windowsHide: true,
    })
    let settled = false
    const finish = (action: () => void): void => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timer)
      action()
    }
    const timer = setTimeout(() => {
      finish(() => {
        child.unref()
        resolve()
      })
    }, LOGIN_START_GRACE_MS)
    child.on('error', (error) => {
      finish(() => {
        reject(error)
      })
    })
    child.on('exit', (code) => {
      finish(() => {
        if (code === 0) {
          resolve()
          return
        }
        reject(new Error(`codex login exited early with ${String(code)}`))
      })
    })
  })
}

function unavailable(reason: string): CodexCliResult {
  return { status: 'unavailable', reason }
}

/** Node 版 Codex CLI 端口：参数固定，不接受任意命令，语义对齐 Rust 窄命令。 */
export function createNodeCodexCli(): CodexCliPort {
  return {
    async loginStatus() {
      const executables = candidates()
      if (executables.length === 0) {
        return unavailable('Codex CLI not found in PATH or the ChatGPT app bundle')
      }
      let lastError: unknown
      for (const executable of executables) {
        try {
          return { status: 'ran', ...(await runStatus(executable)) }
        } catch (error) {
          lastError = error
        }
      }
      return unavailable(`Codex CLI could not be started: ${failureReason(lastError)}`)
    },

    async startLogin() {
      const executables = candidates()
      if (executables.length === 0) {
        throw new AppError(
          'E_SUBSCRIPTION_LOGIN_START_FAILED',
          'Codex CLI not found in PATH or the ChatGPT app bundle'
        )
      }
      let lastError: unknown
      for (const executable of executables) {
        try {
          await startLogin(executable)
          return
        } catch (error) {
          lastError = error
        }
      }
      throw new AppError(
        'E_SUBSCRIPTION_LOGIN_START_FAILED',
        `Codex CLI could not be started: ${failureReason(lastError)}`
      )
    },
  }
}

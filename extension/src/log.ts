import { window } from 'vscode'

import { isAppError } from '@/domain/errors'

const SECRET_KEY = /(key|token|secret|password|authorization)/i
const MAX_DEPTH = 3

export interface Log {
  info(message: string): void
  error(message: string, error?: unknown): void
  show(): void
  dispose(): void
}

function redact(value: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH || value === null || typeof value !== 'object') {
    return value
  }
  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1))
  }
  const record = value as Record<string, unknown>
  const result: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(record)) {
    result[key] = SECRET_KEY.test(key) ? '[redacted]' : redact(item, depth + 1)
  }
  return result
}

export function formatError(error: unknown): string {
  if (isAppError(error)) {
    return JSON.stringify(
      { code: error.code, message: error.message, context: redact(error.context, 0) },
      null,
      2
    )
  }
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`
  }
  return String(error)
}

/** 输出通道：错误详情与切换审计（备份名）只进日志，不进弹窗，避免泄露密钥。 */
export function createLog(): Log {
  const channel = window.createOutputChannel('AISwitch')
  return {
    info(message) {
      channel.appendLine(`[info] ${message}`)
    },
    error(message, error) {
      channel.appendLine(`[error] ${message}`)
      if (error !== undefined) {
        channel.appendLine(formatError(error))
      }
    },
    show() {
      channel.show(true)
    },
    dispose() {
      channel.dispose()
    },
  }
}

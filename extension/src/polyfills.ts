import { webcrypto } from 'node:crypto'

/**
 * VS Code 1.85 的扩展宿主是 Node 18：文件上下文没有全局 Web Crypto（Node 19+ 才有），
 * 而共享的 PresetService 使用 `crypto.randomUUID()`。这里只在缺失时补上，Node 20+ 无操作。
 */
const scope = globalThis as { crypto?: unknown }

if (scope.crypto === undefined) {
  Object.defineProperty(scope, 'crypto', { value: webcrypto, configurable: true })
}

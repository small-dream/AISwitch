/**
 * 共享代码里仅 `adapters/codex/cli-status.ts` 静态引用 Tauri。
 * 扩展运行时始终注入 Node 版 CodexCliPort，这个桩只用于让打包器解析 import。
 */
export function invoke(): never {
  throw new Error('Tauri API is not available in the VS Code extension')
}

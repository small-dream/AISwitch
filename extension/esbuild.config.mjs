import { build } from 'esbuild'
import { statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const sharedSrc = path.resolve(here, '../src')
const stub = path.join(here, 'src/ports/tauri-stub.ts')

/** 解析 `@/x` 到共享 src；esbuild 不读 tsconfig paths，这里按文件/目录逐一探测。 */
function resolveShared(importPath) {
  const target = path.join(sharedSrc, importPath.slice(2))
  const candidates = [
    target,
    `${target}.ts`,
    `${target}.tsx`,
    path.join(target, 'index.ts'),
    path.join(target, 'index.tsx'),
  ]
  for (const candidate of candidates) {
    try {
      if (statSync(candidate).isFile()) {
        return candidate
      }
    } catch {
      // 继续尝试下一个候选
    }
  }
  return null
}

const sharedAliasPlugin = {
  name: 'shared-src-alias',
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^@\// }, (args) => {
      const resolved = resolveShared(args.path)
      if (!resolved) {
        throw new Error(`Cannot resolve ${args.path} from ${args.importer}`)
      }
      return { path: resolved }
    })
    // 共享代码里仅 codex/cli-status 静态引用 Tauri；运行时始终注入 Node 端口，桩永不执行。
    pluginBuild.onResolve({ filter: /^@tauri-apps\/api\/core$/ }, () => ({ path: stub }))
  },
}

await build({
  entryPoints: [path.join(here, 'src/extension.ts')],
  outfile: path.join(here, 'dist/extension.js'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  // VS Code 1.85 的扩展宿主是 Node 18；共享代码只用到 structuredClone / randomUUID 等 18 已有 API
  target: 'node18',
  external: ['vscode'],
  plugins: [sharedAliasPlugin],
  sourcemap: false,
  logLevel: 'info',
})

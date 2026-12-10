# AISwitch · 架构设计文档（ARCHITECTURE）

| 项目     | 内容                                                   |
| -------- | ------------------------------------------------------ |
| 文档版本 | v0.1（Phase 1 基线，已评审确认）                       |
| 维护角色 | 首席架构师 / Tech Lead                                 |
| 同步要求 | **活文档**：架构或选型变更必须先更新本文档，再进入开发 |

---

## 1. 技术选型与理由

| 层            | 选型                                            | 选择理由（AI 友好视角）                                                                                                                      |
| ------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 桌面框架      | **Tauri 2**                                     | 包体 ~10MB、内存占用低、跨平台、安全模型好；**Rust 层保持极薄**（优先官方插件，仅特权操作），95% 代码在 TS 层——AI 高频修改的只有一个语言体系 |
| 前端          | **React 19 + TypeScript(strict) + Vite**        | 语料最丰富的生态，AI 生成准确率最高；strict 类型系统是「可执行的规格说明」，重构有编译器兜底                                                 |
| 样式          | **Tailwind CSS v4**                             | 原子类即改即生效，无命名冲突，AI 修改 UI 不易引发连锁错误                                                                                    |
| 客户端状态    | **Zustand**                                     | API 极简、零样板，天然按 store 切片成小文件                                                                                                  |
| 磁盘/异步数据 | **TanStack Query**                              | 预设列表、探测结果等「来自文件系统的服务端状态」统一缓存 / 重试 / 失效范式                                                                   |
| 表单与校验    | **React Hook Form + Zod**                       | Zod Schema 是配置结构的**单一事实来源**，同时服务运行时校验与类型推导                                                                        |
| 配置解析      | `smol-toml` + 原生 JSON                         | Claude（JSON）/ Codex（TOML）各有专职解析器                                                                                                  |
| 数据存储      | 用户目录下 Zod 校验的 JSON 文件                 | 该量级无需数据库；经 Repository 接口抽象，未来可无痛换 SQLite                                                                                |
| 质量工具      | ESLint(strict-type-checked) + Prettier + Vitest | 静态防线 + 单测双保险；红线规则见 `CODING_STANDARDS.md`                                                                                      |

## 2. 分层架构

### 2.1 架构图

```mermaid
graph TB
    subgraph L1["🖥️ 表现层 Presentation (React)"]
        UI["ui/components 原子组件<br/>ui/features 功能视图（SwitchPanel）"]
        HK["hooks/ 交互逻辑"]
        ST["stores/ Zustand (仅UI状态)"]
    end

    subgraph L2["⚙️ 应用层 Application"]
        SVC["services/<br/>SwitchService<br/>DetectService · PresetService · BackupService<br/>SubscriptionAuthService"]
    end

    subgraph L3["🧠 领域层 Domain (纯TS·零IO)"]
        ENT["entities: Preset / ToolStatus / SubscriptionAuthStatus"]
        RULE["rules: 配置合并/校验/差异计算"]
        SCH["schemas: Zod 单一事实来源"]
    end

    subgraph L4["🔌 基础设施层 Infrastructure"]
        REG["targetRegistry 工具注册表"]
        CA["adapters/claude<br/>ClaudeConfigTarget"]
        CO["adapters/codex<br/>CodexConfigTarget"]
        PR["adapters/presets · project-config<br/>PresetRepository · ProjectConfigService"]
        BK["adapters/backup<br/>BackupManager"]
    end

    subgraph L5["🦀 Tauri 薄壳"]
        FS["fs 插件 + commands/"]
    end

    OS["OS 配置文件<br/>~/.claude/settings.json<br/>~/.codex/config.toml + auth.json (+ models.json)<br/>~/.aiswitch/*"]

    UI --> HK --> SVC
    ST --> HK
    SVC --> ENT & RULE
    SVC --> REG
    REG -.策略模式.-> CA & CO
    CA & CO & PR & BK --> FS --> OS
```

### 2.2 分层职责与依赖规则

| 层           | 职责                                 | 允许依赖                              | 禁止                                        |
| ------------ | ------------------------------------ | ------------------------------------- | ------------------------------------------- |
| `ui/`        | 纯渲染（props 进、事件出）           | hooks、stores、原子组件               | 直接 import adapters / services / Tauri API |
| `hooks/`     | 交互逻辑、连接 services 与视图       | services、stores、types               | 直接操作文件 / Tauri API                    |
| `services/`  | 用例编排（切换、探测、备份流程）     | domain、types（接口）、targetRegistry | import 具体 adapter 实现类                  |
| `domain/`    | 实体、纯业务规则、Zod Schema         | 仅 zod（零 IO、零框架）               | 依赖任何上层或 Tauri                        |
| `adapters/`  | 接口实现（读写配置、预设存储、备份） | domain、types、Tauri API              | 被 ui 直接引用                              |
| `src-tauri/` | 特权操作薄壳，逐命令拆分小文件       | tauri 及官方插件                      | 业务逻辑（一律上移 TS 层）                  |

数据流向固定单向：`UI → hooks → services → domain/adapters → 回调刷新 → UI`。

### 2.3 关键设计决策

**D1 · ConfigTarget 策略 + 注册表（核心扩展点）**

```ts
// src/types/config-target.ts —— 所有目标工具的统一契约
export interface ConfigTarget {
  readonly tool: TargetTool
  detect(): Promise<ToolStatus>
  apply(preset: Preset): Promise<ApplyResult> // 备份→写入→校验 三段式
  verify(preset: Preset): Promise<boolean>
  rollback(): Promise<void>
  clearManaged(): Promise<ApplyResult> // 交回 CLI：删除全部托管键（官方订阅条目，US-27）
  authStatus(): Promise<SubscriptionAuthStatus> // 官方订阅登录态只读探测（US-27）
}
```

新增一个 CLI 工具支持 = `adapters/<tool>/` 新目录 + 注册一行，**零修改既有代码**（严格 OCP）。

**D2 · Zod 单一事实来源**：`domain/schemas/` 中的 Schema 同时承担「运行时校验（读写配置文件的第一道防线）」与「类型推导（`z.infer`）」。

**D3 · FileSystemPort 依赖倒置**：adapter 依赖注入的文件系统接口（而非直接调 Tauri API），单测注入内存替身即可覆盖。

**D4 · 写入三段式**：`apply = backup → 原子写（临时文件+替换）→ verify`，写入或校验任一步失败自动 rollback。回滚只恢复**本次 apply 实际备份过的文件**（按备份名精确恢复，不用「最新备份」），首次写入（源文件原先不存在）的失败场景删除新建文件；回滚自身失败会写入抛出错误的 context（`rollbackFailed` / `rolledBack`），消息不谎称已回滚。

**D5 · Rust 薄壳原则**：优先使用官方插件（当前 fs / http / notification / single-instance，未用的插件一律不注册）；确需自定义命令时按组放入 `src-tauri/src/commands/`，每命令组一个小文件，逻辑保持 ≤ 20 行。

**D6 · 托盘数据流（US-08）**：业务数据仅存 TS 侧——前端经 `tray_update` 命令推送预设快照、Rust（`src-tauri/src/tray.rs`）只做菜单装配；托盘点击经 `tray://switch` 事件回到前端，复用 `SwitchService` 单一切换链路。Rust 不持有业务状态，切换语义与主窗口完全一致。

**D7 · 主题令牌体系（US-15）**：UI 一律使用语义工具类（`bg-app-*` / `text-app-*` / `border-app-*`，定义于 `src/styles/global.css` 的 `@theme`），**禁止硬编码 zinc-_/emerald-_/indigo-\_ 等色值**（StatusDot 等双主题通用色除外）；品牌色统一走 `--color-app-accent` 系列令牌（accent / accent-hover / accent-soft / accent-text），亮色用 indigo-600 系、暗色提亮至 indigo-300 系保证对比度。暗色主题通过 `.dark` 作用域整体覆盖同名变量实现，主题选择持久化于 localStorage 并在首帧前应用（防闪烁）。统一动效（`animate-dialog-in` / `animate-toast-in` / `animate-fade-in` / `animate-pulse-dot`）亦定义于 global.css，全部包裹在 `prefers-reduced-motion: no-preference` 媒体查询内；图标统一使用 `lucide-react`，禁止 emoji 充当图标。

**D8 · 供应商模板库（US-19）**：静态常量 `constants/provider-templates.ts` + 纯函数 `domain/rules/apply-provider-template.ts`（零 IO、可单测）；表单顶部 picker 经 `form.setValue` 预填，模板永不内嵌 Key，**也不清空用户已填的 Key**，换模板时清空与该模型强绑定的 `modelMetadataJson`。本地模型以 `apiKey` 可选表达——写入链与探测链在空 Key 时删除鉴权头/键（PRD §5.9）。**模板按工具声明预填值**（`variants: Partial<Record<TargetTool, ProviderTemplateVariant>>`）：`templatesForTool(tool)` 过滤出适用模板，`applyProviderTemplate(template, tool)` 取该工具的 Base URL / 建议模型 / `smallFastModel`（Claude）；未声明某工具的模板不进该工具表单，从机制上杜绝「把 A 工具的地址填进 B 工具」。**地址形态由协议决定**：Claude Code 只会请求 `<base>/v1/messages`，故 Claude 侧基址只能是 Anthropic 协议端点且**不得带 `/v1`、`/v3` 版本段**；Codex 只会请求 `<base>/responses`，故 Codex 侧只能是 OpenAI 兼容端点、绝不能是 `/api/anthropic`。单测对**全部模板**校验这三条（Claude 侧不带版本段 / Codex 侧不含 `/anthropic` / 两侧地址不同），而不是只覆盖个别模板。**不收录官方端点**：官方 API / 官方订阅由内建「官方订阅」条目承担（D12），模板只覆盖第三方与本地供应商，避免预填的官方模型名覆盖 CLI 内 `/model` 的选择。

**D9 · 不注册全局快捷键**：应用不引入 `tauri-plugin-global-shortcut`，也不注册任何系统级热键，避免与系统或其他软件冲突；呼出窗口依赖 Dock、托盘「显示主窗口」与单实例重复启动。配置读写、托盘切换与界面内键盘导航不受影响。

**D10 · 应用更新（US-24）**：`adapters/updater/tauri-updater.ts` 封装 Tauri updater 与 process 插件；`UpdateService.prepare()` 负责「检查 → 预下载」，`hooks/use-app-update.ts` 同时提供启动查询与手动 `refetch`，并将无更新或失败结果统一反馈给 Toast；`UpdateButton` 依据查询状态呈现「检查更新 → 检查中 → 更新」的单一入口。更新元数据和下载包均由 Tauri 签名校验，Rust 侧只注册官方插件，不承载业务状态。

**D11 · 模型名下拉候选（US-19）**：候选由三条来源拼成——离线模板反查 `domain/rules/model-options.ts`（纯函数，baseUrl 归一化后匹配模板变体）、按需拉取的供应商目录 `adapters/connectivity/model-catalog-fetcher.ts` → `services/model-catalog-service.ts` → `hooks/use-model-catalog.ts`、以及用户手填。URL 与鉴权头复用 `domain/rules/probe-url.ts` 与 `adapters/connectivity/provider-headers.ts`，与连通性探测共用「明文 http 仅回环」守卫（PRD §5.6）。该 hook 刻意用组件局部 state 而非 TanStack Query：结果只服务当前弹窗、无需缓存，也避免表单组件依赖 QueryClientProvider。响应解析收敛在纯函数 `domain/rules/model-catalog.ts`（`data[]` / `models[]` / 顶层数组均容错，非预期结构返回空数组）。 交互层为独立组件 `ui/features/preset-form/ModelComboBox.tsx`：输入框 + 常驻 ▼ 按钮，弹层经 `createPortal` + fixed 定位渲染到 `body`（不被弹窗滚动区裁切、不随内容滚动错位），点外部 / Esc 收起，按当前输入做子串过滤；无候选时弹层渲染 `role="status"` 提示，而不是静默隐藏按钮。 交互层为独立组件 `ui/features/preset-form/ModelComboBox.tsx`：输入框 + 常驻 ▼ 按钮，弹层经 `createPortal` + fixed 定位渲染到 `body`（不被弹窗滚动区裁切、不随内容滚动错位），点外部 / Esc 收起，按当前输入做子串过滤；无候选时弹层渲染 `role="status"` 提示，而不是静默隐藏按钮。**「点外部」判定必须同时包含弹层自身**：弹层不在输入框容器的 DOM 子树内，若只判断容器，`mousedown` 会先卸载弹层、随后的 `click` 落不到候选项上（表现为「点了没反应」）。 过滤规则：空输入或输入与某候选**完全一致**（= 刚从列表选中）时列出全部，否则按子串匹配——否则选中后重开会只剩一条，看起来像「列表出不来了」。弹层定位由 `popupStyle()` 计算：优先向下展开，下方空间不足则翻到上方并按住得下的一侧限制 `maxHeight`（固定向下时靠近窗口底部的字段会把尾段推出可视区），打开期间监听 `resize` 与 `scroll`（capture）重算位置。 候选**按来源分组**（`groupModelOptions()`：推荐在前，目录去掉与推荐重复的条目），弹层用分组标题标注出处——模板推荐只是人工挑选子集，合并成一个列表会让用户误以为那几条就是全部；因此 `ModelFields` 在**首次打开下拉时**自动静默补拉一次目录（`ensureCatalog`，`useRef` 保证只一次，失败不弹红字），显式「获取模型」按钮仍可重拉并显示成败。
**D12 · 官方订阅登录态（US-27）**：订阅是**内建条目**而非用户预设：`ConfigTarget.clearManaged()` 是它唯一的写入通道（删除该工具的全部托管键，与 apply 共用「备份 → 原子写 → 校验」三段式），UI 在 `PresetList` 置顶渲染 `SubscriptionPresetRow` 并经 `useSubscriptionSwitchGuard` 调 `SwitchService.clearManaged(tool)`；生效判定由 `domain/rules/subscription-active.ts` 按「无托管覆盖」给出（订阅不写模型，无法按模型名比对）。**生效判定只看 `ToolStatus.activeProviderUrl`**（自定义供应商才有值），不看 `activeProviderName`——后者是展示名，Codex 用户自建 provider 块时就是块内任意 `name`（如 `DeepSeek`），按「是否以 http 开头」判断会把自定义供应商误判成官方，导致订阅条目被错误标成「当前」而真正的预设不高亮。预设数据模型里没有 `authMode`——Claude / Codex 的 strip 规则（`stripManagedClaudeKeys` / `stripManagedCodexConfig`）直接充当清空语义，Codex 目录键仅在指向托管 `models.json` 时移除（用户自维护指向不动）。目录决策收敛在 `domain/rules/codex-catalog.ts`：自定义模型没有元数据时由 `codex-catalog-entry.ts` 生成一条 Codex 必需字段齐全的最小条目（含 low / medium / high 推理档位，否则 effort 选择器为空），否则 Codex Desktop 的模型选择器无法解析该 slug，会退回官方模型并写回 config.toml，形成「第三方 provider + 官方模型名」的错配；模型已内置时仍移除指向键以保留官方元数据（`~/.codex/models_cache.json` 仅作只读提示）。`adapters/codex/index.ts` 只做编排；清理与冲突处理在 `clear-managed.ts`，备份回滚与错误包装在 `file-transaction.ts`，避免单个适配器文件越过 300 行红线。**登录方式冲突**：`domain/rules/subscription-switch-conflicts.ts` 只把 `forced_login_method = "api"` 视为阻断项；用户确认后 `SwitchService` 先备份并只移除该字段，再检测登录态，最后才清理托管键。`preferred_auth_method` 已被 Codex 忽略，只宽松解析，不阻断、不静默删除。登录态探测实现为 `ConfigTarget.authStatus()`（`adapters/<tool>/auth-status.ts` + 纯解析器），经 `SubscriptionAuthService` 暴露给 `hooks/use-subscription-auth.ts`，结果**只含 state / plan / account / expiresAt / hasSubscriptionCredentials / cliExecutable，绝不携带 token**；Codex 优先通过固定参数窄命令 `codex_login_status` 执行 `codex login status`，Rust 命令名和参数都写死、不接受前端传命令，5 秒超时且只读；CLI 不可用时回退 macOS `ChatGPT.app/Contents/Resources/codex-cli` 下的二进制，并把实际执行路径一并返回。CLI 不可读或输出无法识别时才用 `auth.json` 的 tokens 作为**已登录辅助证据**，没有 tokens 只能判 `unknown`。登录本身由 CLI 完成，AISwitch 不代持凭据：Codex 通过另一个固定参数窄命令 `codex_login` 启动 `codex login` 后立即返回，由 CLI 自己打开浏览器并等待回调，Rust 在后台线程回收子进程，不阻塞 IPC；`ConfigTarget.startSubscriptionLogin()` 经 `SubscriptionAuthService.startLogin()` 与 `hooks/use-start-subscription-login.ts` 暴露给登录弹窗、成功引导与气泡。仍保留命令复制与官方文档入口（`constants/subscription-login.ts`）作为回退；命令由 `domain/rules/subscription-login-command.ts` 基于 `cliExecutable` 生成，避免只装 ChatGPT 桌面端时用户终端里没有 `codex` 而复制到一条必然 `command not found` 的命令。**Codex 切换守卫**：`domain/rules/subscription-switch-guard.ts` 在 Codex 未登录 / 登录态未知且没有任何 tokens 时拦截 `clearManaged`，`SwitchService` 抛 `E_SUBSCRIPTION_LOGIN_REQUIRED` 且不写任何文件；有 tokens 时允许切回，避免 API Key 登录状态下误拦。`useSubscriptionSwitchGuard` 把登录 / 冲突错误转成对应弹窗（直接启动登录、复制解析后的登录命令、登录后原地重试）；成功后展示 `SubscriptionSuccessGuideDialog` 持久引导，提示桌面端若报 `couldn't load your account` 可直接启动登录或复制同一命令。Claude Code 因系统钥匙串探测可能假阴性，不做硬拦截。**登录引导不常驻**：列表上方不再有提示条，改由行内登录态徽标 `SubscriptionStatusBadge` 承载——常态只占一枚徽标，鼠标悬停（或键盘聚焦）才展开 `SubscriptionLoginPopover`，直接登录按钮、命令、账号查询、复制与文档都收在气泡内，空闲状态不占版面；Codex 未登录时额外在条目内给一行前置登录提示。该查询在窗口重新聚焦时重查，用户完成浏览器登录后回到窗口徽标即更新。

## 3. 目录结构

```text
AISwitch/
├── docs/                        # 三活文档：PRD / ARCHITECTURE / CODING_STANDARDS
├── scripts/                     # 工程脚本（图标生成等）
├── src-tauri/                   # Rust 薄壳（保持极薄）
│   ├── src/
│   │   ├── main.rs              # ≤20 行，仅装配
│   │   ├── lib.rs               # 注册插件与命令
│   │   └── commands/            # 每个特权操作一个小文件
│   ├── capabilities/            # Tauri 权限声明（最小权限）
│   └── icons/
├── src/
│   ├── app/                     # 应用装配：入口、Providers、ErrorBoundary
│   ├── ui/
│   │   ├── components/          # 原子组件（一组件一文件，≤150 行）
│   │   ├── features/            # 功能视图：preset-manage / switch-panel / backup
│   │   └── layouts/
│   ├── hooks/                   # 跨功能复用的自定义 hooks
│   ├── services/                # 应用服务：switch / detect / preset / backup / restore
│   ├── domain/
│   │   ├── entities/            # Preset、ToolStatus、SubscriptionAuthStatus 类型与不变式
│   │   ├── rules/               # 纯函数：merge-config / subscription-credentials / subscription-active / diff-config / validate / active-preset / import-preset / duplicate-preset
│   │   └── schemas/             # Zod：claude-config / codex-config / preset
│   ├── adapters/
│   │   ├── updater/              # Tauri 更新适配器
│   │   ├── claude/              # reader.ts / writer.ts / transformer.ts
│   │   ├── codex/               # 同上结构，TOML 专属逻辑隔离于此
│   │   ├── presets/             # PresetRepository（JSON 存储）
│   │   ├── backup/              # BackupManager
│   │   ├── baseline/            # BaselineManager（安装前基线，一键还原锚点）
│   │   └── target-registry.ts   # ConfigTarget 注册表
│   ├── stores/                  # Zustand：ui-store / theme-store（按域切片）
│   ├── types/                   # 跨层共享接口（ConfigTarget 等）
│   ├── utils/                   # 无状态纯工具
│   └── constants/               # 错误码、路径、枚举
├── extension/                   # VS Code 扩展（切换核心；独立工具链，复用 src/）
│   ├── src/
│   │   ├── extension.ts          # 激活、命令注册、Activity Bar 视图
│   │   ├── composition.ts        # 扩展侧组合根：注入 Node 端口
│   │   ├── ports/                # FileSystemPort / CodexCliPort 的 Node 实现
│   │   ├── commands/             # switch / presets / subscription / rollback
│   │   └── presets-view.ts       # Activity Bar 预设树（点击即切换）
│   ├── l10n/                     # 运行时中文文案
│   ├── package.nls*.json         # manifest 中英双语
│   └── resources/                # Activity Bar 图标
└── tests/                       # 单测镜像 src 结构；fixtures/ 放真实配置样本
```

> 目录即架构：每个 adapter 内部强制再拆 reader / writer / transformer，任何文件想膨胀到 300 行以上都没有物理空间。

## 4. 状态管理与数据流

| 状态类别                        | 归属地                          | 禁止事项                  |
| ------------------------------- | ------------------------------- | ------------------------- |
| 磁盘/环境数据（预设、探测结果） | TanStack Query + Service        | 复制进全局 store 造成双源 |
| 全局 UI 状态（当前 Tab、主题）  | Zustand（按域切片）             | store 里放业务函数        |
| 局部交互/表单状态               | 组件 useState / React Hook Form | 局部状态提升为全局        |

「一键切换」时序（示例）：

```mermaid
sequenceDiagram
    participant V as SwitchPanel(视图)
    participant H as useSwitchPreset(hook)
    participant S as SwitchService
    participant R as targetRegistry
    participant T as ClaudeConfigTarget
    V->>H: 点击切换(presetId)
    H->>S: switch(tool, presetId)
    S->>R: getTarget('claude-code')
    S->>T: apply(preset)
    T->>T: ① 备份原配置
    T->>T: ② 原子写入 settings.json
    T->>T: ③ verify 回读校验(失败→rollback)
    T-->>S: ApplyResult
    S-->>H: 结果
    H->>H: invalidate 探测状态 Query
    H-->>V: Toast 成功/失败反馈
```

「一键还原」数据流（US-16，入口在顶栏 RestoreButton）：

- **捕获**：`SwitchService.switch()` 在 `apply()` 之前调用 `BaselineManager.captureIfAbsent(tool)`，把受管文件的安装前状态（内容副本 / absent 标记 / degraded 标记）写入 `~/.aiswitch/baseline/`（独立于 backups 目录，不受滚动清理影响）；捕获失败仅降级告警，不阻断切换。**副本经 `writeTextAtomic` 落盘**——基线是「精确还原」的锚点，半截副本一旦被还原将把坏配置写回磁盘，代价高于一次写失败。**写入证据**：`apply` / `clearManaged` 成功后返回 `ApplyResult.writtenFiles`，`SwitchService` 把它转交 `BaselineManager.markWritten()` 记为 `written` 标记——这是还原时「该文件确由应用写过」的唯一依据（捕获先于写入，`absent` 本身不能证明应用真的创建过它）。清单是整体回写，捕获 / 标记都经进程内串行队列，避免两个工具同时首切时互相覆盖。
- **项目级配置（US-21）**：`ProjectConfigService` 接收 HOME 相对目录与预设，复用 Claude/Codex transformer 写入 `<project>/.claude/settings.json` 或 `<project>/.codex/config.toml + auth.json (+ models.json)`；不调用全局 target、不修改全局文件。多文件写入先做快照，任一文件写入失败按快照回滚（恢复原内容 / 删除新建文件），错误消息与 context（`rolledBack`）**都**如实标注回滚结果。项目配置存在时由 UI 标注「项目 > 全局」优先级，路径规则拒绝绝对路径与 `..` 逃逸。UI 通过顶层 `AppScope` 与 `ScopeTabs` 切换全局/项目工作区（页签支持方向键切换）：全局工作区渲染状态与预设，项目工作区先选一次目录，再由两个 `ProjectToolConfigSection` 分别渲染 Claude/Codex 配置；项目区不读取全局 `activeTool`。
- **项目配置记录与移除**：`ProjectConfigRepository` 将已写入的 HOME 相对目录与工具索引到 `~/.aiswitch/project-configs.json`，不保存配置内容或密钥；`ProjectConfigService.remove()` 复用 `stripManagedClaudeKeys` / `stripManagedCodexConfig` / `stripManagedCodexAuth`，只删除 AISwitch 托管键并同步删除索引记录；剥离后为空才删除文件，Codex `models.json` 不自动删除。UI 列表直接使用记录目录执行移除，无需重新选择目录；记录文件的读-改-写经串行队列，并发写入不丢记录，解析失败在列表上方如实报错而不是静默显示空列表。
- **写入后重置**：项目写入 mutation 成功回调清空当前目录与预设选择，项目记录 Query 保持有效并刷新列表；因此表单回到初始态而不影响已写入配置。
- **开发监听隔离**：Vite watch 忽略 `.claude`、`.codex`、`.aiswitch` 配置目录，项目配置写入不会触发开发界面整页刷新。
- **计划**：`RestoreService.plan()` 只读不写——逐文件判定动作（精确还原 / 近似还原最早备份 / 剥离托管键 / 删除 / 跳过），UI 预览如实展示近似性。判定带**证据门槛**：`absent` 仅在基线记录带 `written` 时删除；既无基线也无备份（无法证明应用写过）时一律跳过，绝不改写或删除用户自维护的配置。
- **执行**：`RestoreService.execute()` 逐文件 try/catch（单文件失败不中断、结果如实上报）；仅删除有写入证据的 absent 文件，目录仅在「应用创建 + 已空」时移除；还原重建目录时仅对新创建目录收紧权限（0700），**用户已有目录权限不被改动**；计划与执行间的竞态（文件已不存在）按已达成目标跳过；`~/.aiswitch` 完全不动。
- **交互**：三步弹窗（预览 → 输入「还原」确认 → 结果），经 `hooks/use-restore.ts` 的 Query/Mutation，与既有 hooks 模式一致。

## 5. 错误处理架构

- 统一错误类型 `AppError { code, message, context }`，错误码枚举分域见 `src/constants/error-codes.ts`；
- 分层职责：**Adapter 抛**带上下文的 AppError → **Service 包装/转换** → **UI 层统一拦截**（全局 ErrorBoundary + Toast）；
- 任何层禁止吞错、禁止裸 `try-catch`；详见 `CODING_STANDARDS.md` §6。

## 6. 测试策略

| 层级                   | 手段                                              | 目标             |
| ---------------------- | ------------------------------------------------- | ---------------- |
| domain/rules（纯函数） | Vitest 单测，零 mock                              | 覆盖率 ≥ 90%     |
| services               | Vitest + 注入替身（假 target / 假 repo）          | 覆盖率 ≥ 90%     |
| adapters               | `tests/fixtures/` 真实配置样本做 golden-file 快照 | 全部读写路径覆盖 |
| ui                     | Testing Library 行为测试                          | 关键交互路径     |

## 7. 安全模型

1. **最小权限**：fs 静态读写仅限 `~/.claude`、`~/.codex`、`~/.aiswitch` 三目录；`~/.claude.json` 仅开放 exists / read-text-file（官方订阅登录态兜底信号，US-27 只读，不含写路径）；`~/.vscode*` 目录仅开放 exists / read-dir（插件迹象探测，只读）；未使用的插件（shell / dialog / global-shortcut 等）一律不注册。Codex 登录态探测使用固定参数窄命令 `codex_login_status`，直接启动登录使用固定参数窄命令 `codex_login`（均在 `commands/codex_cli.rs`）；两者命令名与参数都写死、不接受前端传命令，不开放 shell 插件或任意命令执行。**项目目录（US-21）不占用静态 scope**：用户经目录选择器显式选择后，由自定义命令 `allow_project_dirs`（`commands/fs_scope.rs`）把所选目录以递归方式加入当次会话的 fs scope；选择器挑选瞬间与启动时（按 `project-configs.json` 记录）各授权一次，重启后静态权限仍只剩三目录。**授权即边界**：命令先 `canonicalize`、要求绝对路径、必须是真实目录且是主目录的严格子孙（符号链接逃逸同样被拒），再写入 scope；启动重授权会把记录重新过一遍 `normalizeProjectPath`（`domain/rules/project-path.ts`），越界记录直接跳过而不是授权；选择器先校验、再显式授权，对话框本身不再带 `recursive: true`，被拒绝的选择不会留下递归范围。
2. **HTTP 出口**：连通性测试经 tauri-plugin-http，scope 为 `https://**` + 本机回环 `http`（`localhost` / `127.0.0.1`，含端口通配；Tauri URL pattern 不支持 IPv6 字面量，故不含 `[::1]`）；明文 http 出口被 capability 与 domain 规则（`domain/rules/base-url.ts`，表单与探测器共用）双重拦截，防止 API Key 明文外发；
3. **文件权限**：所有含密钥文件（presets.json、备份、基线副本、settings.json、auth.json、config.toml）落盘时经 `restrict_to_owner` 命令收紧到 0600，`~/.aiswitch` 目录 0700（见 `adapters/fs/atomic-write.ts` 与 `commands/permissions.rs`）；写路径收紧失败视为硬失败（回滚链路兜底），读路径 best-effort 收紧历史文件；
4. **API Key**：仅本地存储（v0.1 JSON + 0600 文件权限；v0.2 评估 OS Keychain，见 PRD §7.3）；
5. **CSP**：已配置严格 CSP（`script-src 'self'`，IPC 白名单），探测请求在 Rust 侧发起、不占 webview connect-src。

## 8. 环境要求与开发命令

| 项     | 要求                              |
| ------ | --------------------------------- |
| Node   | ≥ 20（推荐 24 LTS）               |
| Rust   | ≥ 1.82（MSVC 工具链，Windows）    |
| 包管理 | pnpm（依赖锁定于 pnpm-lock.yaml） |

```bash
pnpm install        # 安装依赖
pnpm dev            # 前端开发服务器（纯 Web 调试）
pnpm desktop:run    # 桌面应用开发模式（跨平台封装）
pnpm desktop:build  # 编译桌面 Release 二进制（不打包安装器）
pnpm desktop:bundle # 打包各平台安装器
pnpm test           # 单元测试
pnpm lint           # ESLint（含红线规则）
pnpm typecheck      # TypeScript 严格检查
```

## 9. 扩展指南：新增一个目标工具（以 Gemini CLI 为例）

1. `src/domain/schemas/gemini-config.ts`：定义其配置 Schema（Zod 单一事实来源）；
2. `src/adapters/gemini/`：新建 `reader.ts` / `writer.ts` / `transformer.ts` / `auth-status.ts` / `index.ts`（实现 `ConfigTarget`，含官方订阅登录态探测）；
3. `src/adapters/gemini/index.ts` 末尾调用 `registerTarget(...)` 完成注册；
4. `src/constants/` 中扩展工具枚举与展示元数据；
5. `tests/fixtures/gemini/` 放真实配置样本 + 完成单测；
6. 同步更新本文档与 `PRD.md`。

既有 claude / codex 代码**零修改**。

## 10. 决策记录（ADR）

| 编号    | 决策                                | 理由与代价                                                                                           |
| ------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| ADR-001 | Tauri 2 而非 Electron               | 包体/内存/安全全面占优；接受 Rust 心智成本，以「薄壳原则」缓解                                       |
| ADR-002 | JSON 文件存储而非 SQLite            | 量级小、可读可 diff；Repository 接口保留未来替换权                                                   |
| ADR-003 | Zustand + TanStack Query 而非 Redux | 低样板，边界清晰（UI 状态 vs 服务端状态）                                                            |
| ADR-004 | Tailwind CSS v4                     | 原子化 + CSS-first 配置，AI 修改安全性高                                                             |
| ADR-005 | 依赖策略：全部使用最新稳定版        | 安装时解析 latest，`npm outdated` 复核，锁文件锁定                                                   |
| ADR-006 | TypeScript 锁定 6.x（暂不升 7.0）   | TS 7.0 为原生编译器（无 JS API），typescript-eslint 生态尚未支持；待其支持后升级                     |
| ADR-007 | VS Code 扩展复用 TS 核心而非重写    | `extension/` 独立工具链 + Node 端口直接复用 domain/services/adapters；桌面端零修改，数据格式天然一致 |

## 11. 交付形态：VS Code 扩展（切换核心）

公司只允许安装白名单软件时，桌面版无法分发；扩展以 VSIX 侧载，由 IT 将扩展 ID
`small-dream.aiswitch` 加入 `extensions.allowed` 即可。扩展只保留切换闭环，不复制
桌面端 UI。

### 11.1 边界

| 保留                                         | 不做                               |
| -------------------------------------------- | ---------------------------------- |
| 读取 `~/.aiswitch/presets.json`              | 系统托盘 / 常驻后台                |
| 切换（备份 → 原子写 → 校验 → 失败回滚）      | Webview 主窗口 / React             |
| 预设单屏表单增删改、回滚最近一次             | 项目级配置、连通性测试、供应商模板 |
| 官方订阅 `clearManaged` 与 Codex 登录守卫    | 应用内更新、一键还原 UI            |
| Activity Bar 预设树 + QuickPick + 可选状态栏 | 托盘通知                           |

### 11.2 复用与端口

- 扩展直接 import `src/domain/**`、`src/services/**`、`src/adapters/{claude,codex,presets,backup,baseline}/**`；
  写入语义、Zod Schema、备份命名、基线证据与桌面端完全同一份实现。
- 新增两个 Node 端口：`FileSystemPort`（`node:fs`，HOME 相对路径 + 0600/0700）与
  `CodexCliPort`（`child_process`，固定参数窄命令）。
- `src/adapters/codex` 对 Tauri 的静态引用在 esbuild 构建时指向空桩；运行时始终注入
  Node 端口，桩永不执行。
- 组合根在 `extension/src/composition.ts`，与 `src/app/composition.ts` 同构。
- 预设新建/编辑使用一个轻量 Webview 单屏表单（无框架、CSP nonce、无外部资源）；表单
  初值与保存结果都经 `postMessage` 传递并在宿主侧用 Zod 校验。其余 UI 保持
  QuickPick / TreeView / StatusBar 原生控件。

### 11.3 数据兼容

预设 `presets.json`（version 1）、备份目录、基线目录、`~/.claude` 与 `~/.codex`
全部沿用桌面端路径与格式；两端可互相读取对方写入的预设、备份与「当前」状态。扩展
不做 schema 迁移，也不新增字段。

### 11.4 隔离

- `extension/` 拥有独立 `package.json`、lockfile、`tsconfig.json`、ESLint、Vitest 与
  esbuild；根 `eslint.config.js`、`.prettierignore` 显式忽略该目录。
- 根命令 `pnpm lint / format:check / typecheck / test / build` 的行为不变。
- CI 只新增独立 `extension` job；`web` 与 `rust` job 不动。
- 版本目标为 VS Code `^1.85.0`（扩展宿主 Node 18），共享代码只依赖
  `structuredClone` / `crypto.randomUUID` 等 API；Node 18 文件上下文没有全局
  Web Crypto，扩展入口会在缺失时注入 `node:crypto.webcrypto`。

### 11.5 安全

扩展仅读写上述本地配置文件，**不发起任何网络请求**、无遥测；API Key 只存在于
`presets.json`，落盘权限 0600/0700，QuickPick 与日志均不输出 Key（日志字段按
`key|token|secret|password|authorization` 脱敏）。表单 Webview 的 CSP 为
`default-src 'none'`，脚本/样式仅允许 nonce；编辑时**不回传**已保存的 Key，输入框留空
表示保留原值，勾选「删除已保存的 API Key」才会清除。

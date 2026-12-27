# ADR 0076：首次配置向导、诊断页体检总览与错误自助（T4）

- 状态：已实施（CL-264）
- 日期：2026-12-27

## 背景

T1–T3 已具备数据库备份/恢复、更新回滚与发布取证，但新装用户第一次打开时缺少「模型服务在哪、密钥怎么填、工作区与数据在哪」的引导；诊断与维护页把服务状态、完整性、备份、更新分散在不同区块，用户看不出「现在整体是否健康、下一步该点哪个按钮」；错误横幅只有错误码与人话，遇到 `FILE_READ_ONLY`、`DB_MIGRATION_FAILED` 等仍不知道去哪里查。

## 决策

### E1 体检总览

- 纯函数 `src/kernel/health-report.ts` 定义 `buildHealthReport(input): { overall, items }`，只汇总既有状态字段，零 IO、不自动修复；三态 `ok / warn / fail`，`overall` 取各项最差。
- 固定六项：数据库与笔记一致性、损坏恢复、数据库备份、索引漂移、服务健康、更新与回滚（未注入 updater 时整项不出现）。规则：未做过体检 → `warn`「还没做过体检」并给 `check-integrity`；不一致 → `warn`「发现 N 处不一致」并给 `export`；检查失败 → `fail`；损坏恢复有记录 → `warn` 并建议导出；备份仅统计 `kind='state'` 的自动备份，最新一份不超过 7 天（`BACKUP_FRESH_MS`）为 `ok`，超过 7 天/没有备份/时间无法识别 → `warn`，读取失败 → `fail`；索引 `drift=false` → `ok`，`true` → `warn` + `rebuild-index`，`null` 或无快照 → `warn` + `refresh`；服务任一 `status='warn'` → `warn` 并列出不可用服务名（`off` 视为未启用不算异常）；更新有回滚候选或曾回滚 → `warn`，读取失败 → `warn`。
- `src/ui/settings/HealthOverview.tsx` 只负责渲染三态与至多一个真实动作按钮；`DiagnosticsPanel` 在首次加载与点刷新时并行取快照、完整性、备份列表、损坏恢复与回滚信息，并在动作回调里复用页面已有能力：`refresh` → 刷新、`export` → 导出诊断包、`check-integrity` → 完整性检查、`rebuild-index` → `ragAdmin.rebuild()` + `reload()` 后刷新、`view-backups` / `check-update` → 滚动到对应区块。未注入 `ragAdmin` 或 `supportsIntegrity === false` 时不渲染对应动作（不显示死按钮）。
- 状态点沿用 `settings-diagnostics__dot--*` 类，新增少量 `health-overview*` 类只写进 `src/styles/features/settings-diagnostics.css`；不新增 CSS 文件、不改 `app.css` 的 `@import` 清单。

### E2 首次配置向导

- 纯函数 `src/kernel/onboarding.ts`：`shouldShowOnboarding({ pref, llmUrl, llmModel })` 仅在偏好不是 `done/skipped` 且接口地址或模型为空（没有可用模型配置）时返回 `true`；新装默认配置带接口地址但没有模型名，因此首次打开会引导一次；已配置可用模型的老用户永不弹。偏好键 `touchstone.onboarding` 经 `src/ui/settings/prefs.ts` 读写，损坏值按未完成处理。
- `src/ui/onboarding/OnboardingWizard.tsx` 三步：模型服务（显示 oMLX 默认地址 `http://127.0.0.1:8000`、可改地址、可填 API Key 走 `useSecretKey` 既有 secret 链路、「检测连接」复用诊断快照 / 模型列表探测、失败只提示不阻断）、工作区与存储（只读展示当前工作区并说明只存本地）、开始使用（摘要 +「开始使用」）。任意步骤可「跳过，先写笔记」、Esc、点空白或右上关闭 → 写 `skipped` 并关闭；「开始使用」写 `done` 并关闭；不自动创建笔记、不写任何用户数据。
- `App` 仅在注入设置服务时读取配置并判断是否弹向导；读取失败不弹，避免误扰；设置「通用与个性化」底部提供「重新打开初始引导」（先清偏好再通过 `touchstone:restart-onboarding` 事件重新打开向导）。
- 浏览器预览默认不注入设置服务；E2E 专用 `memorySettings` 预览开关（对齐既有 `memoryAgentTools` 入口）注入 `src/adapters/memory/{config,secrets}.ts` 内存实现，让完成路径真实走 `saveConfig` 与凭据保存链路。`e2e/builtin-host.ts` 默认预置 `touchstone.onboarding='done'`，`firstRun: true` 时不预置，供 `e2e/onboarding.spec.ts` 使用。

### E3 错误自助

- `ErrorGuidance` 每个错误码新增必填 `docAnchor`，指向 `docs/10-TROUBLESHOOTING.md` 第十节按家族划分的真实标题；`errorHelpUrl(code)` 固定前缀拼锚点；`redactHomePath(text)` 把 `/Users/<name>`、`/home/<name>` 替换为 `<home>`，与发布取证脱敏口径一致。
- `ErrorBanner` 新增可选 `detail`（第二行折叠 `<details>`，渲染前脱敏主目录）与 `onHelp`（仅在带错误码且调用方提供外链打开回调时渲染「查看帮助」按钮）。`App` 的 `onOpenExternal` 沿 props 注入设置窗口、诊断与更新面板、RAG/导入面板、发布面板、启动对账横幅与对话消息；无注入时不渲染死按钮。
- 位点收口：IntegrityBanner、DiagnosticsPanel、DiagnosticsBackups、UpdatePanel、RagPanel、PublishPanel 全部走带 `code` 的 `ErrorBanner`；原始后端文本降到折叠详情，主文案是中文动作上下文；Composer 朗读失败补「下一步：到设置 → 语音检查」。
- 新增门禁 `scripts/gates/error-help.test.mjs`（走 `pnpm test:gates`）：自实现标题 slug 并做中文样例断言；校验每个 `ERROR_CODES` 有非空 `docAnchor`、帮助链接前缀固定、锚点位于排障文档标题集合；校验第十节覆盖全部错误码且无未知码、文档不出现 `/Users/` 本机路径样例。

### E4 引用回跳复核

既有链路复核：`AskService` 按发布记录把历史文档映射到 noteId；`CitationInspector` 回跳只认 `noteId`；聊天引用高亮与版本提示已有测试；E2E 覆盖 [n]→检查器→回跳。覆盖最弱的一环是「改名重发后引用仍停留在旧发布标题时的 UI 回跳」，补一条 `CitationInspector.test.tsx` 回归断言锁定该契约。

## 影响

- 不新增后端命令、不新增错误码、不修改默认配置值；Rust 侧无改动。
- 诊断与维护页首次加载会多并行取一次备份列表/恢复告知/回滚信息，均为既有只读命令；预览环境 `supportsIntegrity === false` 时不自动触发完整性检查。
- CSS 棘轮 `docs/baselines/css-lines.json` 因新增样式主动登记 `settings-diagnostics.css` 新基线（原 100 → 新实测值），其余 31 个样式文件不变。
- E2E 用例 28 → 30（新增 `e2e/onboarding.spec.ts` 两条）；视觉快照仅诊断页允许变化（体检总览位于页首），其余 11 张必须零像素差异。

## 备选与否决

- 否决在 kernel 之外承载体检规则：会破坏「kernel 纯函数 + 单测」的可复用与可测性。
- 否决把「是否已完成引导」写进后端配置/新命令：偏好属于界面偏好，走单轨 `prefs.ts`，避免跨层扩面。
- 否决用 `navigator.webdriver` 或测试环境判断隐藏向导：改为预览默认无设置服务 + 显式 `memorySettings` 入口。

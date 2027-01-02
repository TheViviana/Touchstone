# 02 · 模块清单与依赖规则

本文是架构契约：既是给人看的边界说明，也是 `gate:deps` 与 ESLint `no-restricted-imports` 的来源。改一边必须改另一边。

## 一、六层清单

| 层       | 路径            | 职责                                                                                                                                                                                                                                                        | 唯一公开出口            |
| -------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| kernel   | `src/kernel/`   | 领域模型与纯函数：笔记类型、状态机、覆盖判定、发布身份、引用定位、Markdown 解析与知识索引、模板、统计。零 IO、无副作用；允许无副作用的纯解析依赖（ADR 0013）。                                                                                              | `src/kernel/index.ts`   |
| ports    | `src/ports/`    | 端口契约：应用需要外部世界提供什么。只有类型与接口（`NoteRepository`、`FileWatcher`、`FileDropSubscribe`、`Importer`、`Cleaner` 等）。                                                                                                                      | `src/ports/index.ts`    |
| adapters | `src/adapters/` | 端口实现：Tauri 文件/数据库/本地凭据、内置 RAG（嵌入/重排/索引/检索适配）、媒体生成/语音合成/语音转写（oMLX 与 OpenAI 兼容 HTTP，Rust 出口）、过渡期外部 RAG2/oMLX HTTP、PDF/HTML/EPUB/Markdown 导入器与图片/OCR/插图模块（ADR 0083）、发布写入、内存实现。 | `src/adapters/index.ts` |
| services | `src/services/` | 用例编排：工作区、导入、清洗、审核、发布、问答、翻译、写作、全景、任务。状态唯一写入口。                                                                                                                                                                    | `src/services/index.ts` |
| ui       | `src/ui/`       | React 组件与样式消费方：三栏、编辑器、列表、覆盖报告、发布面板、问答与引用、设置。                                                                                                                                                                          | `src/ui/index.ts`       |
| theme    | `src/theme/`    | 主题令牌（以 Crucible 为源）的预留出口；当前仍是占位层（仅 `export {};`），外观偏好与令牌实际在 `src/ui/settings/preferences.ts` 实现，后续应收敛回本层。                                                                                                   | `src/theme/index.ts`    |

非层位置：

- `src/main.tsx`：唯一入口，只做宿主探测与挂载，调用 `compose.ts` 的 `composeApp`。
- `src/compose.ts` 与 `src/compose-{import,rag,assist,media}.ts`：组合根，唯一允许同时 import `adapters`、`services`、`ui` 的位置。`main.tsx` 仅入口（宿主探测与挂载），调用 `compose.ts` 的 `composeApp`；`compose.ts` 只负责顺序与共享状态（配置 → 仓储 → 导入 → 工作区 → 检索与发布 → 外围服务），四条链路各自一个文件：`compose-import`（原件留存/导入器/暂存/保真基线/附件）、`compose-rag`（检索、问答、发布与索引维护）、`compose-assist`（设置、翻译、写作、诊断、全景）、`compose-media`（图像生成、语音合成、语音转写服务装配）。
- `src/test/`：测试夹具与 setup，不受层规则约束。
- `src-tauri/`：Rust 宿主，独立依赖图，由 `gate:deps` 的 Rust 规则约束。

## 二、依赖方向

```
ui ──→ services ──→ ports ──→ kernel
 │         │           ▲
 │         └──→ kernel │
 ├──→ theme            │
 └──→ kernel      adapters ──→ ports / kernel
                     ▲
             compose.ts / compose-*.ts（组合根）
```

架构图（六层依赖 + 发布链路 + RAG 交互，文字版）：

```text
                 ┌────────────────── compose.ts / compose-*.ts（组合根）───────────────────┐
                 │ composeApp 依序装配 adapters → services → ui，注入 store/pipeline/translate/theme │
                 │ main.tsx 仅入口：宿主探测与挂载，调用 composeApp                                   │
                 └────────────────────────────────────────────────────────────────────────────┘
   ui (React) ──store/pipeline──▶ services ──ports──▶ ports(接口) ◀──实现── adapters
        │                            │                     │                    │
        └──render/theme tokens       └──kernel rules       └──types             ├─ Tauri 文件/数据库/监听
                                                                                 ├─ HTTP RAG/oMLX 适配器
                                                                                 └─ 导入器(pdf/html/epub/markdown)

发布链路：Note ─▶ PublishService/PublishPipeline（预检 内置健康检查+oMLX → 写 custom-documents → 重建索引 → 重载 → 校验 /docs）
          ─▶ PublishLog（唯一发布态真源）+ PublishVerifier（失败回滚保持旧版）
          ─▶ 内置检索/问答（ADR 0045）──▶ CitationLocator 按 noteId 回跳笔记

RAG 交互：默认 `rag_engine='builtin'`：kernel 切块（非空零块回退）/BM25（含标题/章节与检索词项扩展 `tokenizeForSearch`）/脚本判定与跨脚本归一（`detectScript`/`isCrossScript`，ADR 0073）/RRF/预算 → adapters 嵌入与向量库 → Rust `rag_index_*` 原子索引；快排 topK 主命中之外由 `retrieval-aux` 从入选文档补至多 2 块辅助上下文（`RetrievalOutcome.auxiliary_hits`，首块相邻优先、次块章节多样且预算兜底，原因追问优先取高相关原因小节开头两块；方式/方法追问且主命中是章节开头时取同章节后续两块并优先预算，单面独立预算 ≤ min(budgetChars, 5400)、多面按变体数扩展至 ≤7000 字，ADR 0072/0077/0078/0079/0080），仅用于回答与引用映射、不计入文档级命中；生成后引用在显式编号与 Markdown 来源链接之外，由 kernel 引用校准补入至多 4 个未引用的高相关原始正文来源（排除导读/索引/概览与已有引用文档、按文档去重；同文档候选优先选与答案词项重叠更高的块，ADR 0079/0080）；
          `rag_engine='external'` 仅在过渡期保留旧 8010 HTTP 桥；WebView 不出网，嵌入/重排经 `llm_embed`/`llm_rerank`。
```

依赖矩阵（行 = 发起依赖，列 = 被依赖）：

| ↓依赖→   | kernel | ports | adapters | services | ui  | theme |
| -------- | ------ | ----- | -------- | -------- | --- | ----- |
| kernel   | —      | ✗     | ✗        | ✗        | ✗   | ✗     |
| ports    | ✓      | —     | ✗        | ✗        | ✗   | ✗     |
| adapters | ✓      | ✓     | —        | ✗        | ✗   | ✗     |
| services | ✓      | ✓     | ✗        | —        | ✗   | ✗     |
| ui       | ✓      | ✗     | ✗        | ✓        | —   | ✓     |
| theme    | ✗      | ✗     | ✗        | ✗        | ✗   | —     |

`✓` 只能写层的公开出口；`✗` 由 ESLint 与 `gate:deps` 拦下。

## 三、硬性禁令

1. **kernel 零 IO**：不得 import React、Tauri、Node、任何其他层；必须能在纯 Node 里裸跑；依赖只允许无副作用的纯函数库（当前为 zod 与 micromark/mdast，见 ADR 0013）。
2. **services 只认 kernel + ports**：不得 import adapters；实现由构造参数注入。
3. **ui 不 import adapters/ports**：界面只认 services 暴露的 store 与命令。界面偏好读写只经 `src/ui/settings/prefs.ts`，不得直连 `localStorage`/`sessionStorage`（ADR 0049，ESLint `no-restricted-syntax` 强制）。
4. **跨层禁止深路径**：不允许 `@kernel/note`、`@services/vault-store`、`../../services/x`；层内可用相对路径。
5. **状态只有一个写入口**：组件不得直接 `fetch`、`invoke`、读文件或拼领域统计。
6. **adapters 只做 IO 翻译**：不判断 verdict 文案、不算统计、不决定能否发布。
7. **theme 独立**：不依赖 kernel/services。
8. **Rust 宿主不承载业务规则**：只做文件、路径、数据库、进程、窗口、配置写入（`config_save`）、本地凭据文件（ADR 0036/0038）、索引文件存储与近邻查询（ADR 0045）与错误映射；LLM 请求的 Bearer 鉴权头与 MinerU 官方 API 的 `MINERU_API_KEY` 只在 Rust 侧从本地凭据读取并注入，Key 不进入 WebView、argv 或日志；`mineru_run` 只接受固定区段 argv（`parse/--output/--format zip/--tier/--ocr-mode/--remote`），拒绝 `--api-key`/`--remote-url`（ADR 0012/0038）。`run_job` 只接受白名单固定形态（索引重建，见 ADR 0026），不做「透传任意命令」的通用执行器。
9. **WebView 不出网**：桌面端外部 HTTP 请求只经 Rust 受约束命令（`rag_http` / `rag_ask_stream` / `llm_http` / `llm_chat_stream` / `llm_models` / `llm_embed` / `llm_rerank` / `translate_http`，ADR 0028/0045/0046）与媒体出口（`image_models` / `image_generate` / `image_fetch` / `tts_models` / `tts_speech` / `stt_models` / `stt_transcribe`，ADR 0046；图片 URL 下载不带鉴权头、专用媒体 Key 缺失回退模型服务 Key；STT 专用 Key 按 `stt → tts → omlx` 回落，经 `stt_key_status` / `stt_key_set` / `stt_key_clear` 管理；macOS 麦克风用途说明在 `src-tauri/Info.plist` 的 `NSMicrophoneUsageDescription`），base URL 由 Rust 读取配置，前端不得直连外网；Tauri 分支经 `http-bridge` 注入 `FetchLike`，`connect-src` 仅保留 IPC 自身。oMLX API Key 只存应用配置目录的本地凭据文件（0600），经 `llm_key_status` / `llm_key_set` / `llm_key_clear` 管理（ADR 0036）。
10. **命令层只认命令上下文**：Rust 命令不得直接读配置/环境变量或解析工作区根，只能注入 `State<'_, AppState>` 取 `state.workspace()` 与 `state.config()`（ADR 0058）；错误构造只能使用 `ErrorCode` 枚举，禁止 `AppError::new("...")` 字符串码字面量（ADR 0059，`gate:ipc` 校验 TS 生成表同步）；诊断包出口 `diagnostics_export` 是唯一允许写系统日志目录的命令，内容按白名单脱敏且不含笔记正文/prompt（ADR 0060）；只读完整性对账模块 `integrity` 归属 Rust 服务侧（`db` / `rag_index` / `workspace` 之上，与 kernel 无关），只依赖 `db` / `rag_index` / `fs_ops` 边界内的只读能力，仅由命令层 `commands/maintenance.rs::integrity_check` 调用，禁止被 `ui` 直接 import（ADR 0061）。数据库自动修复与恢复分属 `db/sync.rs`（写路径增量 `sync_path` 与启动 `reconcile`，幂等收敛 `notes`/`note_versions`，不删除磁盘缺失行）、`db/backup.rs`（`state-*.db` 轮转 5 份、`list_backups`、`restore_backup` 前备份与校验回滚）与 `db/recovery.rs`（`DB_CORRUPT` 隔离为 `corrupt-*.db` 后从 Markdown 重建，前向不兼容/只读/忙不隔离），由 `AppState::init` 在 `integrity_check` 之前自动执行（ADR 0074）；对应 IPC 命令 `db_list_backups` / `db_restore_backup` / `db_recovery_status`（T2 时为 73 条命令、41 个错误码；T3/ADR 0075 新增 6 条 `updater_*` 命令后共 79 条命令、仍为 41 个错误码；CL-423 回收站一键清空新增 1 条 `trash_clear` 命令后共 80 条命令、仍为 41 个错误码；P1-6 B3 新增 `ocr_image` 命令后共 81 条命令、42 个错误码，新增 `OCR_UNAVAILABLE`），前端仍经 `DiagnosticsService` 访问（诊断页 `DiagnosticsBackups` 区块），`ui` 不直接 `invoke`。
11. **`img-src` 的 http(s) 例外**：CSP 的 `img-src` 放行 `https:` 与 `http:`，只为笔记正文里指向远端图片的 `<img>` 能显示（导入 HTML/PDF 时保留原图地址）；这是唯一放宽的取源指令，`connect-src` / `script-src` / `object-src` / `frame-ancestors` 仍为最小集。允许集合由 `tests/config/tauri-config.test.ts` 锁定，增删必须同时改本节与测试。

12. **应用更新与回滚（ADR 0075）**：`src/ports/updater.ts` 定义 `UpdaterPort`（`currentVersion` / `check` / `downloadAndInstall` / `relaunch` / `markReady` / `rollbackInfo` / `rollback`）；`src/adapters/tauri/updater.ts` 经 Rust IPC 命令封装并逐字段校验返回值，`src/adapters/memory/updater.ts` 提供内存与不可用回退；`src/services/updater-service.ts` 编排检查→下载（不自动重启）→用户显式 `relaunch`，错误映射为既有 `ErrorCode`（网络/签名/磁盘/权限），不新增错误码；`src/ui/settings/UpdatePanel.tsx` 只读服务与 `prefs.ts`（`touchstone.update.startupCheck` 默认关），`ui` 不直接 `invoke`。Rust 侧 `src-tauri/src/updater.rs`（插件命令胶水、错误映射、启动守卫）、`src-tauri/src/rollback.rs`（`<appData>/rollback/` 单份备份、`launch-state.json` 连续 3 次失败回滚、手动回滚）与 `src-tauri/src/commands/updater.rs`（`updater_check` / `updater_download_install` / `updater_relaunch` / `updater_mark_ready` / `updater_rollback_info` / `updater_rollback`）由 `lib.rs` 在日志插件之后注册 `tauri-plugin-updater`/`tauri-plugin-process`；能力仅追加 `updater:default`、`process:allow-restart`；`tauri.conf.json` 配 GitHub Releases `latest.json` 端点、已配置 minisign 公钥与 ad-hoc 签名 `-`、`createUpdaterArtifacts`。发布侧脚本 `scripts/release/sanitize.mjs`、`scripts/release/ci-evidence.mjs`、`scripts/release/latest-json.mjs`、`scripts/rollback-app.mjs` 与 `.github/workflows/release.yml` 不进入六层运行时代码。

13. **i18n 约定（ADR 0094）**：kernel 的 `src/kernel/i18n/**` 零 IO，只存放三语消息目录（`messages/*.ts`，三列 `[zh-Hans, zh-Hant, en]`，`as const satisfies MessageCatalog`）与纯函数（`translate`、`parseLocale`、`outputLanguageInstruction` 等）；services 只经 `@kernel` 取文案，会展示给用户的动态文案函数接受可选 `locale: Locale = 'zh-Hans'`（缺省简体逐字不变）；ui 组件用 `useT`/`useLocale`，非 React 模块/事件处理用 `documentLocale()`；`src/ui/**` 非测试源码禁止中文字面量（`src/ui/i18n/**` 豁免），由 `pnpm gate:i18n` 的零容忍 `I18N_UI_CJK` 强制校验，不保留白名单。错误协议（P5）：Rust `AppError.message/detail`、启动失败弹窗与前端服务/适配器会进入 `TouchstoneError.message/detail` 的固定技术错误统一英文；界面主文案仍按错误码由 `error-guidance`/`errorDisplay` 按当前 locale 本地化，原始英文技术消息仅作 `ErrorBanner` 折叠 detail 与日志，`ErrorCode` 枚举、IPC 字段/命令/返回结构与持久化格式不变。

## 四、强制方式

- `eslint.config.js` 用 `no-restricted-imports` 按层拦截，界面层另用 `no-restricted-syntax` 禁止直连 `localStorage`/`sessionStorage`（仅 `src/ui/settings/prefs.ts` 豁免，`tests/config/eslint-storage-rule.test.ts` 锁定）；`scripts/gates/deps.mjs` 另有一份同名 `ALLOWED` 表，扫描 `src/**` 的 import 做静态校验。
- 例外仅限：`src/main.tsx`、`**/*.test.{ts,tsx}`、`src/test/**/*.ts`；偏好存储的界面入口 `src/ui/settings/prefs.ts` 例外于直连存储规则。
- 三处必须一致：本文的依赖矩阵、`eslint.config.js` 的分层规则、`deps.mjs` 的 `ALLOWED`。`gate:deps` 会解析本文矩阵与 ESLint 规则，与本表逐层比对，不一致输出 `MATRIX_DRIFT <source> <layer>` 并退出 1；因此新增层或例外只需改一处而漏改其余两处，门禁会直接失败。
- IPC 生成物（ADR 0068）：`src/adapters/tauri/ipc-bindings.generated.ts` 由 `pnpm gen:ipc-bindings` 从 Rust 命令签名导出（当前试点为 `trash_list` / `trash_restore` / `trash_clear`），前端只以 `import type` 消费类型；运行时调用仍保留 `InvokeFn` 注入与结构校验，不得用生成调用桩替换适配器封装。生成物不手改，`gate:ipc` 静态校验 `// source-digest` 与试点命令，prettier/eslint/覆盖率按该精确路径忽略（仅生成物）。
- `pnpm lint` 或 `pnpm gate:deps` 失败即视为违反契约。

## 五、新增功能放哪一层

1. 是领域规则吗？→ `kernel`，纯函数 + 单测。
2. 需要外部世界（文件、网络、数据库）吗？→ 先加 `port`，再在 `adapters` 实现。
3. 要协调多步或维护状态吗？→ `services`。
4. 只关乎呈现与交互吗？→ `ui`。
5. 只关乎主题令牌吗？→ `theme`。

## 六、文件与测试

- 源码单文件不超过 600 行；超过必须拆分。
- 每层只有 `index.ts` 作为公开出口；内部文件不对外暴露。
- kernel、services、adapters 的行覆盖率不低于 90%，整体不低于 80%；各层与整体分支覆盖率不低于 80%；`pdf.ts` 与 `WorkspaceView.tsx` 不低于 85%；`src/ui/**` 行覆盖率 90% 门槛已下线（由 E2E 承担，ADR 0069），仅保留 `src/ui/**` 分支 ≥ 80%（`vite.config.ts` 阈值，分支下限见 `config/quality-gates.json`）。行覆盖率整体仍为 0 容差棘轮（ADR 0010）。
- 测试金字塔（ADR 0069）：kernel 纯函数由 `tests/property/` 的 `fast-check@5.0.1` 固定 seed 属性测试兜底；服务层测试以行为/契约断言为准，不保留只断言私有 mock 调用次数/顺序的冗余用例；P0-1 十类坏输入/故障由 `pnpm test:fault-injection`（`scripts/test-fault-injection.mjs`）统一汇总；Linux 真实二进制桌面 E2E 固定 6 个会话 / 20 项断言（`scripts/e2e-desktop/`），`--list` 可离线查看清单。
- 门禁覆盖：`pnpm gate:deps`、`gate:ipc`（Tauri 命令注册与前端调用一致）、`gate:adr`、`gate:changelog`、`gate:flaky`、`gate:test-count`；错误码帮助锚点与排障文档第十节由 `scripts/gates/error-help.test.mjs`（`pnpm test:gates`）校验（T4 · E3）。
- T4 新增公开纯函数模块：`src/kernel/health-report.ts`（诊断页体检总览模型）、`src/kernel/onboarding.ts`（首次配置向导判定）；浏览器预览内存设置适配器 `src/adapters/memory/{config,secrets}.ts` 仅在显式开启 `memorySettings` 时由组合根注入，默认预览不注入设置服务。
- PDF 内置导入器模块拆分：`src/adapters/importers/pdf-paragraph.ts`（段落续接几何判定、页眉页脚识别与句末标点判断的纯函数，供 `pdf-reflow.ts` 与 `pdf-layout.ts` 复用；ADR 0081）与 `src/adapters/importers/pdf-code.ts`（等宽代码行判定、连续代码块聚类与围栏生成纯函数，供 `pdf-layout.ts` 与 `pdf-reflow.ts` 复用）、`src/adapters/importers/pdf-table.ts`（无规则线逐字排版表格的列聚类、记录切分、单元格折行合并、跨列溢出行片段拆分与横向合并检测纯函数）、`src/adapters/importers/pdf-table-block.ts`（表格块跨页续表合并、表内链接还原、HTML `colspan`/GFM 渲染纯函数），两者供 `pdf-layout.ts` 调用；ADR 0082）。四者仍属 adapters 层，不新增跨层依赖；`pdf-layout.ts` 与 `pdf-reflow.ts` 保持单文件 ≤ 600 行。
- 跨来源软换行合并：`src/kernel/markdown/soft-wrap.ts`（`mergeSoftWraps` 纯函数，保留硬换行、列表/引用/标题/表格/围栏/缩进块与代码块；Markdown 原生导入与 HTML/EPUB 经 `markdown-convert.ts` 共用，经 `src/kernel/markdown/index.ts` 导出，kernel 零 IO）。
- 图片与插图契约（ADR 0083，CL-444）：`Importer.kind` 增加 `image` 与可选 `importMany`；`ImportResult` 增加 `ocr`；`ImportRecord` 增加 `pages`/`sourcePaths`；`ImportStore` 增加 `hashInputs` 与可选 `readRelated`；`CoverageReport` 增加 `ocr` 与 `brokenRefs`，`CoverageSourceKind` 与 `Note.source.kind` 增加 `image`；配置新增 `image_engine`（`builtin`/`mineru`/`auto`，默认 `builtin`）。B3 已落地原生 Vision OCR（`src-tauri/src/ocr.rs`、`commands/ocr.rs::ocr_image`、`src/ports/ocr.ts`、`src/adapters/ocr/vision.ts`、`src/adapters/importers/image-layout.ts`、`image.ts`、`src/services/image-engine-import.ts`，`OCR_UNAVAILABLE` 仅 macOS Vision 可用）与单张图片导入；MinerU 图片通道、批量图片与插图/引用在 B4–B7 落地。
- PDF 解析预检与整书路由（ADR 0104，CL-451）：`src/kernel/pdf-preflight.ts` 为纯函数（`analyzePdfPreflight`、`PDF_TEXT_PAGE_MIN_CHARS=20`、`PDF_TEXT_LAYER_MIN_CHARS_PER_PAGE=40`、`PDF_SCANNED_ROUTE_RATIO=0.1`、`PDF_COMPLEX_LAYOUT_RATIO=0.5`），零 IO；`src/ports/pdf-engine.ts` 为 `PdfParseEngine` 增加可选 `preflight`；`src/adapters/importers/pdf.ts` 的 `PdfImporter.preflight` 只读统计文本层/图片/规则线表格/多栏版面与不可读页，`pdf-builtin-engine.ts` 透出；`src/services/pdf-engine-import.ts` 的 `auto` 档按预检整书路由到内置或 MinerU（选项 A 不拆页、不改 MinerU argv），回退写 warning；`pdf-layout-grid.ts` 新增预检用 `multiColumnLayout`，不复用易误判的 `multiColumnText`。
- 适配器测试优先使用临时目录与假 HTTP 服务，不访问真实端口。
- 新增不可逆决策时，在 `docs/adr/` 补一份 ADR，并更新本文的依赖矩阵或禁令。

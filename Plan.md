# 砚 Touchstone · Plan.md —— 里程碑与验证步骤（v1.0）

> **用途**：把 `Prompt.md` 拆成一圈一圈能做完、能验证的里程碑，并为每个里程碑写好验收标准与验证命令。
> **谁来读**：每轮执行编码的 AI 代理、验收人。
> **何时读**：每轮开始前读"当前里程碑"整块；每轮结束后只更新状态与完成记录栏。
> **最后更新**：2026-12-25
> **当前状态**：M0 地基、M1 Markdown 核心、M2 导入与清洗、M1.5 阅读与编辑内核、M3 发布与 RAG 闭环、M3.1 三视图/对话视图、M4 翻译与 AI 写作（CL-098/101/108/130/133/140/141/142/143，ADR 0023/0025/0030/0031/0032/0033/0034）、M5 全景/模块与诊断（CL-144、ADR 0035）均已验收；M6（内置 RAG 接管，ADR 0045）已实施但未完成验收（🔄：真机停服冷启动与真实嵌入端点下的 10 万块基准未执行，见 `docs/benchmarks/rag-builtin.md`）。 2026-12-25 补充（ADR 0046、CL-166～CL-171）：图像生成、语音朗读 TTS、语音输入 STT（CL-171，用户确认接受麦克风权限与打包配置）、模型路由与系统提示词变量落地；计划任务与 AnythingLLM 非目标项见用户指南第十节。2026-12-26 补充（ADR 0058/0059、CL-215/CL-216）：Rust 运行时状态收口到 `AppState`、错误码收口到 `ErrorCode` 枚举并由 Rust 生成前端表；本轮只做工程治理，不改用户可见行为。

**当前纪律（P0-5 收口）**：**P0/P1 期间冻结新功能，只接受崩溃与数据丢失修复；P1 全绿后解冻。**

**上位约束**：本文件只能拆解 `Prompt.md`，不得新增需求。此处出现的任何需求，都必须能在 `Prompt.md` 第二至九节找到出处；找不到即视为越界，需先改 `Prompt.md`。

**任务级计划**：已完成里程碑的步骤见 git 历史与 `docs/ChangeLog.md`；本文件只定里程碑边界与验收，后续任务按当前里程碑范围拆解并在 ChangeLog 留痕。

---

## 一、状态图例与推进铁律

| 图例 | 含义                                       |
| ---- | ------------------------------------------ |
| ⬜   | 待做：尚未开始，或尚未走完验收             |
| 🔄   | 进行中：本轮正在改，只能有一个             |
| ✅   | 已验收：验收标准全部满足，验证输出已登记   |
| ⛔   | 阻塞：撞上外部依赖或规格矛盾，已上报等决策 |

**推进铁律**

1. **一次只推进一个里程碑**：同一轮不允许出现两个 🔄。
2. **验证失败先修完再往下**：当前里程碑未 ✅ 之前，不得开始下一个里程碑的任何代码改动，也不得"顺手"带上下一个里程碑的文件。
3. **验收逐条勾选**：每条都要有命令输出或测试断言支撑，不允许"看起来没问题"。
4. **状态只由验证结果改写**：⬜ → ✅ 的前提是当轮真跑过验证命令并通过，并填完成记录栏。
5. **开工需要明确指令**：计划完成不等于开工。需求方明确说"开始 M0"之前，不写产品代码、不装依赖、不执行 `pnpm bootstrap`。

---

## 二、里程碑概览

| ID   | 里程碑                          | 状态 | 依据                                   | 任务计划                                                                                    |
| ---- | ------------------------------- | ---- | -------------------------------------- | ------------------------------------------------------------------------------------------- |
| M0   | 地基与门禁                      | ✅   | `Prompt.md` 三·G8、七、8.1             | M0–M3 计划 Task 1–5                                                                         |
| M1   | Markdown 核心                   | ✅   | `Prompt.md` 三·G1/G2、8.2              | Task 3、6、7                                                                                |
| M2   | 导入与清洗                      | ✅   | `Prompt.md` 三·G3、五·5.2、六·6.3、8.3 | Task 8–11                                                                                   |
| M1.5 | Markdown 阅读与编辑内核         | ✅   | `Prompt.md` 三·G1/G2、8.2.1            | ADR 0013、CL-052/054                                                                        |
| M3   | 发布与 RAG 闭环（首个可用版本） | ✅   | `Prompt.md` 三·G4/G5、九·9.2–9.6、8.4  | Task 12–14                                                                                  |
| M3.1 | 界面信息架构与对话视图（P0+P1） | ✅   | `Prompt.md` 9.7、ADR 0015–0018         | Task 1–8（本轮完成）                                                                        |
| M4   | 翻译与 AI 写作                  | ✅   | `Prompt.md` 三·G6、8.5                 | 已验收：翻译/缓存、提示词包、AI 写作、生成记录与 fixture（CL-098/101/108/130/133/140～143） |
| M5   | 全景、模块与诊断                | ✅   | `Prompt.md` 三·G7、8.5                 | 已验收：全景、模块注册表、设置与诊断、数据库重建（ADR 0035、CL-144）                        |
| M6   | 内置 RAG 接管（ADR 0045）       | 🔄   | `Prompt.md` 6.4/7/8.6、ADR 0045        | 已实施、未验收：真机停服冷启动与 10 万块基准待跑（CL-161/CL-176）                           |

---

## M0 · 地基与门禁 ✅

**目标**：建立可复现的工程底座：Tauri 壳与窗口、六层骨架、配置外置、SQLite 迁移、门禁脚本、假服务与 CI。M0 结束时，干净环境能一条命令检查，窗口能启动且可拖拽，但还没有知识工作功能。

**范围**：允许创建/修改 `src-tauri/`、`src/` 六层骨架、`scripts/`、`package.json`、`tsconfig.json`、`vite.config.ts`（含 Vitest 配置）、`eslint.config.js`、`.github/workflows/ci.yml`、`src/styles/tokens.css`、`index.html`、`docs/02-MODULES.md`、`docs/adr/*`。
**不做**：不实现导入、发布、问答；不写业务 UI。

**验收标准**

- [x] `pnpm bootstrap` 在干净环境完成依赖安装、版本校验与工作区骨架创建；重复执行不覆盖已有配置
- [x] `pnpm check` 退出码 0，覆盖 format/lint/typecheck/gate/test/build/Rust
- [x] `pnpm gate:file-size`、`gate:deps`、`gate:docs`、`gate:license` 均退出码 0，且各有失败用例测试（`scripts/gates/gates.test.mjs` 当前 26 用例；新增门禁必须同时补失败用例）
- [x] `gate:docs` 能拒绝生成器 frontmatter/元数据；仓库无旧演示代码、旧文档、旧日志、旧截图、旧备份
- [x] 六层 `index.ts` 存在，`eslint.config.js` 的 `ALLOWED` 表能拦截违规 import；`docs/02-MODULES.md` 与 ESLint 表逐项对应
- [x] Tauri 窗口 `titleBarStyle=Overlay`、`hiddenTitle=true`、`decorations=true`；拖拽区只调用 `startDragging()`，capability 含 `core:window:allow-start-dragging`
- [x] 无 `-webkit-app-region`、无全屏透明拖拽层；输入框与按钮不在拖拽区
- [x] 配置外置：默认配置生成在用户配置目录（带注释），四个环境变量 `TOUCHSTONE_WORKSPACE`、`TOUCHSTONE_RAG_URL`、`TOUCHSTONE_LLM_URL`、`TOUCHSTONE_ANYTHINGLLM_URL` 可覆盖；测试不读用户真实配置
- [x] SQLite 迁移可重复执行；`schema_migrations` 有记录；空库可启动并写入最小元数据（口径见 `docs/adr/0006-minimal-metadata.md`）
- [x] 假 RAG/LLM/AnythingLLM 服务与契约测试全绿；测试不访问真实 3000/8010/8000
- [x] `pnpm check:rust` 通过（fmt、clippy `-D warnings`、test）
- [x] 把 M0 首次构建的真实体积、测试数、覆盖率写入 `docs/ChangeLog.md`，并只更新 `Prompt.md` 第七节的"当前基线"数字，不改阈值

**验证命令**

```bash
pnpm bootstrap
pnpm check
pnpm gate:deps
pnpm gate:file-size
pnpm gate:docs
pnpm gate:license
pnpm test:contract
pnpm check:rust
```

**手工烟雾**

```bash
pnpm tauri dev
```

判定：窗口无系统标题文字；拖拽顶栏空白可移动；点击按钮不触发拖拽；关闭后重开窗口尺寸恢复。

**遇错即停规则**：`pnpm check` 任一环节失败即停止，不进入 M1。Tauri 构建失败先确认 Rust 工具链与 Xcode Command Line Tools，再重试一次；仍失败按 `Implement.md` 第五节上报。

**完成记录栏**

| 日期       | 验证输出摘要                                                                                                                                                                                                        | ChangeLog 条目 |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 2026-12-20 | 部分基线：`pnpm check` 全绿；单测 1 文件 1 用例；门禁 8 用例；契约 3 用例；JS 69.92 kB gzip / CSS 2.52 kB gzip；Rust、Tauri、SQLite、假服务尚未启用                                                                 | CL-002         |
| 2026-12-20 | M0 验收：`pnpm check` 全绿（含 `check:rust`）；单测 11 文件 39 用例；门禁 8 用例；契约 8 用例；覆盖率 100% 行 / 95.23% 语句；JS 73.90 kB gzip / CSS 2.55 kB gzip；Rust 11 测试；窗口 1280×820、无系统标题、拖拽可用 | CL-005         |
| 2026-12-21 | M0 复核：license 负向用例补齐（门禁 11 用例）、四个环境变量覆盖、最小元数据 ADR 0006 与 settings 种子、02-MODULES 描述修正、窗口尺寸恢复 ADR 0007；Rust 17 测试；手工烟雾四项全过                                   | CL-009         |

---

## M1 · Markdown 核心 ✅

**目标**：把"打开、编辑、保存、检索、证伪"做成可重复验证的日常动作。M1 结束时，用户可以在真实工作区里读写笔记，外部改动不会静默覆盖。

**范围**：`src/kernel/`、`src/ports/`、`src/adapters/tauri/`、`src/adapters/memory/`、`src/services/`、`src/ui/editor/`、`src/ui/library/`、`src/ui/shell/`、`src/theme/`。
**不做**：不做导入、清洗、发布、问答、翻译、写作。

**验收标准**

- [x] 工作区目录按 `Prompt.md` 5.1 创建；路径逃逸（`..`、绝对路径、符号链接）被拒绝为 `FILE_ESCAPE`
- [x] 保存走"备份 → 临时文件 → fsync → rename"；覆盖前旧版本出现在 `.touchstone/trash/`
- [x] 外部改动后保存进入 `conflict`，提供"放弃本地/另存副本/强制覆盖"三条路径，测试覆盖
- [x] CodeMirror 6 可编辑 Markdown（懒加载）；`Cmd+S` 保存；关闭重开内容一致（`src/ui/editor/MarkdownEditor.test.tsx` 与 `REG-011` 覆盖）；自动保存去抖 1200ms、文件监听轮询 1500ms（`useAutosave.test.ts`、`file-watcher.test.ts`、`REG-012`–`REG-015` 覆盖）
- [x] 知识库列表显示标题、标签、verdict 徽标、摘录；空查询保持原顺序
- [x] 检索 `备份` 收敛为命中的笔记，摘录在命中点开窗；大小写不敏感
- [x] verdict 可改为支持/证伪/待验证；统计等于逐篇重算，界面显示笔记数、标签数、已验证与待验证
- [x] 删除 `state.db` 后重启，列表仍能从 `library/` 的 Markdown 重建（`src/adapters/tauri/note-repository.test.ts` 覆盖；仓库不读数据库）
- [x] `pnpm test:unit` 全绿，用例数不少于 M0 记录值；kernel/services 覆盖率达到阈值
- [x] `pnpm gate:file-size` 通过；没有 > 600 行的源码文件

**验证命令**

```bash
pnpm check
pnpm test:unit
pnpm test:coverage
pnpm gate:deps
pnpm gate:file-size
```

**手工烟雾**

1. 新建一篇笔记，输入中文与代码块，`Cmd+S`；
2. 在 Finder 里用其他编辑器改同一文件，回到砚保存 → 出现冲突提示；
3. 检索一个只出现在正文里的词 → 列表命中并显示摘录；
4. 改 verdict → 概览统计同步变化。

**遇错即停规则**：冲突处理未通过测试前，不得进入 M2；不得用"关闭自动保存"绕过冲突问题。

**完成记录栏**

| 日期       | 验证输出摘要                                                                                                                                                | ChangeLog 条目 |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 2026-12-20 | M1 可用切片：工作台新建/打开/编辑/保存/搜索/结论标记/表格预览/冲突三路径；13 文件 56 单测；覆盖率 86.57% 行（全源码）；Playwright E2E 2 用例；M1 未整体验收 | CL-006         |
| 2026-12-20 | M1 补齐：概览统计面板、摘录默认 96 窗口、删库重建自动验证；13 文件 60 单测；覆盖率 87.7% 行；`pnpm check` 全绿；仅剩 CodeMirror                             | CL-007         |
| 2026-12-20 | M1 验收：CodeMirror 6 懒加载编辑器、`Cmd+S`、重开一致、真实窗口烟雾；14 文件 64 单测；覆盖率 88.18% 行；E2E 2 passed；`pnpm check` 全绿                     | CL-008         |
| 2026-12-21 | M1 收尾：ErrorCode 对齐 6.6；自动保存与文件监听；16 文件 77 单测；覆盖率 88.97% 行 / 70.74% 分支；E2E 2 passed；`pnpm check` 全绿                           | CL-012         |
| 2026-12-21 | 质量补强：默认常量断言、E2E 3 条、Rust 20 测试与行覆盖率门禁、Node 版本同源、clippy `--all-targets`、回归手册补齐                                           | CL-013         |

---

## M2 · 导入与清洗 ✅

**目标**：把 PDF/HTML/EPUB/Markdown 变成可审核的 Markdown，并且让"丢没丢内容"可测、可看、可回退。M2 结束时，不达标的导入无法进入审核。

**范围**：`src/adapters/importers/`、`src/adapters/cleaners/`、`src/kernel/coverage.ts`、`src/services/import-service.ts`、`src/services/clean-service.ts`、`src/ui/staging/`、`fixtures/import/`、`src-tauri/src/commands/jobs.rs`。
**不做**：不做 OCR；不做版面分析；不做发布。

**验收标准**

- [x] 同一哈希重复导入不生成第二份原件；不支持类型返回 `IMPORT_UNSUPPORTED`
- [x] PDF 文本层导入保留页锚点与标题；扫描件返回 `IMPORT_NO_TEXT`，不产出空笔记
- [x] HTML 导入去掉脚本/导航，保留表格、链接、代码块；相对链接转绝对
- [x] EPUB 按 spine 顺序输出章节；图片落 `attachments/` 并带哈希
- [x] Markdown 导入只规范化格式，不改正文
- [x] 四个导入器的 `fixtures/import/expected/*.md` 金样逐字一致（Task 8–10 全部通过）
- [x] `fidelity` 模式字符保留 < 0.999 判 fail；`clean` 模式按 `Prompt.md` 6.3 阈值判定
- [x] 被删块带源偏移、文本、理由；界面可查看并逐块恢复
- [x] 手写笔记生成 `origin=manual` 的保真基线，需确认后才能进入审核
- [x] 不达标时"进入审核"按钮禁用，界面写明失败项
- [x] 真实 Tauri 窗口导入落盘烟雾通过；M2 评估写明 E2E 只覆盖浏览器内的内存适配器，Tauri IPC 出口豁免到 M3（补桩或随 M3 假宿主覆盖）
- [x] `pnpm test:import` 全绿；`pnpm check` 全绿

**验证命令**

```bash
pnpm test:import
pnpm test:unit
pnpm check
```

**手工烟雾**

1. 导入 `fixtures/import/pdf/text-layer.pdf`，查看覆盖报告；
2. 用测试夹具把脚注保留率降到 0.90，确认按钮禁用；
3. 恢复达标夹具，确认后笔记出现在 `library/`；
4. 打开 `coverage/<note-id>.json`，确认 `removedBlocks` 有源偏移；
5. 在真实 Tauri 窗口拖入 `fixtures/import/markdown/*.md`，确认 `staging/<note-id>.md` 落盘、frontmatter 可被 `parseNoteMeta` 解析、列表无标红；同一文件再拖一次，确认不新增原件。

E2E 出口口径（写入 M2 评估）：`e2e/*.spec.ts` 只跑 `vite preview` + 浏览器内存适配器，`main.tsx` 的 Tauri 分支不在 E2E 覆盖内；Tauri IPC 出口豁免到 M3，由假宿主 E2E 或 IPC 桩补齐，不得用"E2E 通过"宣称 IPC 已验证。

**遇错即停规则**：金样不一致时先判断是解析器缺陷还是有意变更；有意变更必须更新快照并在 ChangeLog 说明，不得直接覆盖期望文件。扫描件不得通过"输出空正文 + 警告"放行。

**完成记录栏**

| 日期       | 验证输出摘要                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | ChangeLog 条目 |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 2026-12-21 | Task 8：`expected/markdown.md` 逐字一致；`pnpm test:unit` 95 passed（20 文件，新增 15 条）、`pnpm test:import` 13 passed、Rust 23 passed、`pnpm check` 全绿；覆盖率 90.53% 行 / 72.35% 分支，`gate:coverage-delta` ok                                                                                                                                                                                                                                                                                                                                                                                                           | CL-016         |
| 2026-12-21 | Task 9：`expected/pdf.md` 逐字一致；`pnpm test:unit` 102 passed（21 文件）、`pnpm test:import` 13 passed、Rust 24 passed、`pnpm check` 全绿；覆盖率 90.33% 行 / 71.29% 分支，`gate:coverage-delta` ok                                                                                                                                                                                                                                                                                                                                                                                                                           | CL-017         |
| 2026-12-21 | Task 10：`expected/html.md`、`expected/epub.md` 逐字一致；`pnpm test:unit` 127 passed（25 文件）、`pnpm test:import` 13 passed、Rust 25 passed、`pnpm check` 全绿；覆盖率 89.86% 行 / 71.25% 分支，`gate:coverage-delta` ok                                                                                                                                                                                                                                                                                                                                                                                                     | CL-018         |
| 2026-12-21 | M2 预备（frontmatter 契约 + 门禁补盲）：`pnpm test:unit` 138 passed（26 文件）、`pnpm test:gates` 26 passed、`gate:test-count` ok（runtime 138 / source 138）、`gate:docs` ok、`pnpm test:import` 13 passed、Rust 25 passed、`pnpm check` 全绿；覆盖率 90.08% 行 / 71.62% 分支，`gate:coverage-delta` ok                                                                                                                                                                                                                                                                                                                        | CL-019         |
| 2026-12-21 | B1：`judgeCoverage` 与清洗阈值落地（fidelity 0.999、clean 0.98/0.99/0.95），`config/quality-gates.json` 增阈值键、`gate:docs` 校验 6.3 数字；`pnpm test:unit` 147 passed（27 文件）、`pnpm test:gates` 26 passed、`gate:test-count` ok（runtime 147 / source 147）、`pnpm test:import` 13 passed、Rust 25 passed、`pnpm check` 全绿；覆盖率 90.23% 行 / 72.36% 分支，`gate:coverage-delta` ok                                                                                                                                                                                                                                   | CL-020         |
| 2026-12-21 | B2：覆盖报告生成并回填 `cleaning`（`ImportResult.source` + `countMarkdown`/DOM 计数 + `writeCoverage`），四个金样源/输出字符比实测为 1；`pnpm test:unit` 158 passed（28 文件）、`pnpm test:gates` 26 passed、`gate:test-count` ok（runtime 158 / source 158）、`gate:docs` ok、`pnpm test:import` 13 passed、Rust 25 passed、`pnpm check` 全绿；覆盖率 91.11% 行 / 73.43% 分支，`gate:coverage-delta` ok                                                                                                                                                                                                                        | CL-021         |
| 2026-12-21 | B3：待审核区与"进入审核"闸门（`staging-service` + `CoverageReport`/`StagingPanel` + 组合根装配，状态下拉去掉 `reviewed`）；`pnpm test:unit` 177 passed（31 文件）、`pnpm test:gates` 26 passed、`gate:test-count` ok（runtime 177 / source 177）、`gate:docs` ok、`pnpm test:import` 13 passed、Rust 25 passed、`pnpm check` 全绿；覆盖率 91.73% 行 / 89.19% 语句 / 75% 分支，`gate:coverage-delta` ok                                                                                                                                                                                                                          | CL-022         |
| 2026-12-21 | B4：手写保真基线（`clean-service` + `ensureReviewable` + `BaselinePanel`，新建时回填 `cleaning`，未勾选核对不能进入审核）；`pnpm test:unit` 193 passed（33 文件）、`pnpm test:gates` 26 passed、`gate:test-count` ok（runtime 193 / source 193）、`gate:docs` ok、`pnpm test:import` 13 passed、Rust 25 passed、`pnpm check` 全绿；覆盖率 91.97% 行 / 89.51% 语句 / 75.91% 分支，`gate:coverage-delta` ok                                                                                                                                                                                                                       | CL-023         |
| 2026-12-21 | B5：真实窗口烟雾（`TOUCHSTONE_WORKSPACE=/tmp/touchstone-b5-smoke pnpm tauri dev`）跑通「拖入 → 原件 sha 留存 → staging md → coverage json → 进入审核 → library 落盘」，同文件再拖不新增原件；烟雾查出三处宿主差异并修复（原生拖放订阅、pdfjs worker、`fs_stat` 缺失语义）。`pnpm test:unit` 202 passed（34 文件）、`pnpm test:gates` 26 passed、`gate:test-count` ok（runtime 202 / source 202）、`gate:docs` ok、`pnpm test:import` 13 passed、`pnpm test:e2e` 3 passed、`gate:bundle-size` ok（js gzip 1047337 B）、Rust 25 passed、`pnpm check` 全绿；覆盖率 91.87% 行 / 89.39% 语句 / 76.45% 分支，`gate:coverage-delta` ok | CL-024         |
| 2026-12-21 | M2 收尾：删块记账、逐块确认与恢复（`confirmBlock`/`restoreBlock`/`appendRestoredBlock`/`remeasure` + HTML 导入器偏移 + 服务写回报告与暂存正文 + 面板接线）；真机点过确认与恢复（报告 `confirmed` 落盘、正文出现 `<!-- restored: … -->`）。`pnpm test:unit` 214 passed（34 文件）、`pnpm test:gates` 26 passed、`gate:test-count` ok（runtime 214 / source 214）、`pnpm test:import` 13 passed、`pnpm test:e2e` 3 passed、Rust 25 passed、`pnpm check` 全绿；覆盖率 92.03% 行 / 89.64% 语句 / 76.42% 分支，`gate:coverage-delta` ok                                                                                              | CL-025         |
| 2026-12-21 | 任务队列（`Prompt.md` 8.3 补齐）：`JobQueue` 契约为建记录即 `running`、单次收尾、`list` 倒序；记录双写 `state.db` 的 `jobs` 表与 `.touchstone/jobs/<job-id>.jsonl`；导入服务逐文件记 `succeeded`/`failed`（去重也记），Tauri 四个 job 命令 + 界面只读最近 10 条任务日志。`pnpm test:unit` 238 passed（38 文件）、`gate:test-count` ok（runtime 238 / source 238）、`pnpm test:import` 13 passed、Rust 33 passed、`pnpm check` 全绿；覆盖率 92.28% 行 / 89.70% 语句 / 77.07% 分支，`gate:coverage-delta` ok、`gate:rust-coverage` ok（72.71% 行）                                                                                | CL-027         |

**M2 评估（12 项验收达成；8.3 交付清单除 `clean` 清洗器外达成）**：12 项验收由 CL-019～CL-025 逐项关闭，最后一项（删块记账与逐块恢复）已在真机点过；`Prompt.md` 8.3 交付清单里当时唯一缺口「任务队列」由 CL-027 补齐——`jobs` 表与 `.touchstone/jobs/<job-id>.jsonl` 双写、导入逐文件记 `running → succeeded/failed`（去重也记）、Tauri 四个 job 命令、界面只读最近 10 条。收口当日验证：`pnpm test:unit` 238 passed（38 文件）、`gate:test-count` ok（runtime 238 / source 238）、`pnpm test:import` 13 passed、`pnpm test:gates` 26 passed、Rust 33 passed、`pnpm check` 全绿；覆盖率 92.28% 行 / 89.70% 语句 / 77.07% 分支，`gate:coverage-delta` ok、`gate:rust-coverage` ok（72.71% 行）。E2E 出口口径不变：`e2e/*.spec.ts` 只跑 `vite preview` + 浏览器内存适配器（`main.tsx` 的 Tauri 分支不在覆盖内），Tauri IPC 出口（含新增 job 命令）豁免到 M3，由假宿主 E2E 或 IPC 桩补齐；CL-024 的三个缺陷正属于该盲区，不能用"E2E 通过"替代真机烟雾。遗留缺口：`clean` 清洗器与 `src/adapters/cleaners/` 未实现，导入链路仍只出 `fidelity` 报告——2026-12-21 裁决把该条从 `Prompt.md` 8.3 拆到 8.5（M4），CL-028 记录了这次口径修正；任务进度事件推送（设计 6 的 `job://progress`）随 M3 发布任务再接。

---

**M2 验收判定命令（原 `docs/06-TESTING.md §八`，2026-12-24 搬回本处）**

M2 的四条准入标准只认命令结论，不认"看起来没问题"：

| `Plan.md` M2 验收标准   | 判定命令                                                                                                                        | 判定逻辑                                                                                                                                                                                                   | 当前状态                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 四格式金样逐字一致      | 导入器测试调用 `tests/import/golden.mjs` 的 `compareGolden()`（Task 8–10 落地）                                                 | 逐行比较，差异打印行号与两侧内容；`pnpm test:import` 锁定 `expected/*.md` 哈希                                                                                                                             | Markdown/PDF/HTML/EPUB 已逐字通过（Task 8–10）                                      |
| `fidelity`/`clean` 阈值 | `pnpm vitest run src/kernel/coverage.test.ts src/services/staging-service.test.ts`                                              | `judgeCoverage()` 严格按 `Prompt.md` 6.3 阈值表判定                                                                                                                                                        | 已实现（CL-020 判定、CL-022 闸门）                                                  |
| 被删块可查看可逐块恢复  | `pnpm vitest run src/ui/staging/CoverageReport.test.tsx`                                                                        | 断言 `removedBlocks` 的 `sourceOffset`/`text`/`reason` 与恢复按钮状态                                                                                                                                      | 已实现（HTML 导入器记账；确认/恢复经 `staging-service` 写回报告与暂存正文，CL-025） |
| 手写笔记保真基线需确认  | `pnpm vitest run src/services/clean-service.test.ts src/ui/staging/BaselinePanel.test.tsx`                                      | 断言 `origin === 'manual'`、`ratios.chars === 1`、未确认时"进入审核"禁用                                                                                                                                   | 已实现（CL-023）                                                                    |
| 复杂夹具结构不下降      | `pnpm test:import`；`pnpm vitest run src/adapters/importers/html.test.ts src/adapters/importers/pdf.test.ts`                    | 8 个复杂夹具逐项断言 `tables`/`tableRows`/`tableCells`/`links`/`images` 源与输出不下降                                                                                                                     | 已实现（CL-045）                                                                    |
| 导入失败可恢复          | `pnpm vitest run src/services/staging-service.test.ts src/ui/staging/StagingPanel.test.tsx`                                     | `list`/`acknowledge`/`remeasure`/`retransform`/`discard` 全链路；空理由抛 `STATE_INVALID`                                                                                                                  | 已实现（CL-045）                                                                    |
| PDF 引擎三档选择        | `pnpm vitest run src/services/pdf-engine-import.test.ts src/services/import-service.test.ts`                                    | `builtin` 不碰外部进程；`auto` 回退必须写 warning；`mineru` 不可用或失败报 `IMPORT_PARSE_FAILED`；`parser` 与报告 `engine` 记版本与档位                                                                    | 已实现（CL-048/CL-049；默认仍 `builtin`，需在配置里显式切档）                       |
| MinerU 进程桥           | `pnpm vitest run src/adapters/tauri/mineru.test.ts src/adapters/tauri/pdf-engines.test.ts`；`cd src-tauri && cargo test mineru` | argv 白名单外一律拒绝（只认 `parse … --format zip`）；只读 `inbox/originals/`、只写 `.touchstone/tmp/mineru/<job>/`；解压只解临时目录内的 zip 且拒绝符号链接；超时杀进程组并清理；配置读到前保持 `builtin` | 已实现（CL-049/CL-051，实测 MinerU 4.4.6）                                          |
| 块级交叉校验            | `pnpm vitest run src/kernel/coverage-blocks.test.ts src/adapters/importers/mineru`                                              | 块统计与 `countMarkdown` 不一致写 `warnings` + `limitations`；表格无结构、图片无资产记 `unreachable`；越界路径抛 `FILE_ESCAPE`                                                                             | 已实现（CL-048）                                                                    |

---

## M1.5 · Markdown 阅读与编辑内核 ✅

**目标**：把阅读区从手写解析器换成 CommonMark + GFM + 项目方言，补齐大纲、双链、反链、标签、命令面板与图片/公式/高亮；编辑仍是源码 + 分栏，不改落盘契约。

**范围**：`src/kernel/markdown/`、`src/kernel/knowledge.ts`、`src/ui/markdown/`、`src/ui/reading/`、`src/ui/notes/`、`src/ui/editor/`、`src/services/asset-service.ts`、`src/services/attachment-service.ts`、`docs/adr/0013-markdown-render-kernel.md`。
**不做**：不做富文本所见即所得；不展开 `![[笔记#章节]]` 的章节嵌入；不接入 Mermaid（单块体积超门禁）。

**验收标准**

- [x] GFM、脚注、任务列表、数学、图片、双链与 callout 均有单元测试（`src/kernel/markdown/*.test.ts`、`src/ui/markdown/*.test.tsx`）
- [x] 危险 HTML 只按白名单渲染，`javascript:` 链接降级为文本（`html.test.tsx`、`MarkdownView.test.tsx`）
- [x] 图片缺失占位、外部图片延迟加载与灯箱开关有断言（`MarkdownImage.test.tsx`）
- [x] 大纲跳转、滚动同步与反链回跳有断言（`ReadingPane.test.tsx`）
- [x] 命令面板、格式快捷键、双链补全与图片粘贴落附件有断言（`CommandPalette.test.tsx`、`format.test.ts`、`completion.test.ts`、`extensions.test.ts`）
- [x] `pnpm check` 全绿；覆盖率门禁不低于基线（CL-054 补测后 JS 92.60% 行、Rust 73.5294% 行）

**验证命令**

```bash
pnpm check
pnpm test:coverage
pnpm gate:coverage-delta
pnpm gate:rust-coverage
```

**完成记录栏**

| 日期       | 验证输出摘要                                                                                                                                                                                 | ChangeLog 条目 |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 2026-12-22 | M1.5 落地：`pnpm check` 全绿；单测 59 文件 / 399 passed、Rust 46 passed；js gzip 1233048 B。收口时两条覆盖率门禁因新增 UI/Rust 代码未覆盖而变红，由本栏下一行关闭                            | CL-052         |
| 2026-12-22 | M1.5 收口：补测后单测 65 文件 / 432 passed、Rust 51 passed；覆盖率 92.60% 行 / 89.72% 语句 / 90.54% 函数 / 78.13% 分支，Rust 73.5294% 行；`gate:coverage-delta` 与 `gate:rust-coverage` 转绿 | CL-054         |

---

## M3 · 发布与 RAG 闭环（首个可用版本）✅

**目标**：完成"审核 → 发布 → 重建 → 重载 → 校验 → 问答 → 引用回跳 → 撤回"的真实闭环，并保证失败可回滚、生产库零写入。

**范围**：`src/ports/rag-*.ts`、`src/adapters/rag/`、`src/adapters/publishers/anythingllm.ts`、`src/services/publish-service.ts`、`publish-verifier.ts`、`ask-service.ts`、`src/kernel/publish.ts`、`citation.ts`、`src/ui/ask/`、`scripts/test-smoke-isolated.mjs`、`e2e/`、`playwright.config.ts`。
**不做**：不做翻译、写作、全景；不做 AnythingLLM API 集成（只走文件契约）；不写生产库。

**验收标准**

- [x] `docIdFor(noteId)` 只由笔记 ID 决定；正文变化不换 `doc_id`，重复发布覆盖同一文件
- [x] 发布写入格式符合 `Prompt.md` 6.5；`publish-log` 保存 `published_title`、`content_hash`、`previous_doc_path`
- [x] 发布前检查 RAG 桥与 oMLX；任一不可用返回 `RAG_PUBLISH_FAILED` 且 `detail.cause=LLM_UNAVAILABLE`，不写半成品、不 reload
- [x] 重建成功但 `/health.drift=true` 或 `/docs` 无该文档 → `RAG_VERIFY_FAILED` 并回滚
- [x] 回滚恢复旧文档、重建、重载、`/health` 无漂移；回滚失败抛 `RAG_ROLLBACK_FAILED` 并阻断后续发布
- [x] 改名/改标签重发：旧 `published_title` 仍映射到笔记，历史答案可回跳并显示版本提示
- [x] 问答流式展示；引用卡片显示标题、章节、块 ID、`rr_score`；点击定位正文片段
- [x] 笔记已修改时引用显示"基于旧版本"；定位失败展示片段，不跳到错误位置
- [x] 历史文档显示「历史文档，无对应笔记」，不显示"打开笔记"
- [x] 撤回后 `/docs` 文档消失，`library/` 原文仍在，状态 `withdrawn`
- [x] `pnpm test:smoke:isolated` 在 8011 + 临时目录通过，生产 8010 与 `custom-documents` 零写入
- [x] Playwright 假宿主 E2E 覆盖导入 → 审核 → 发布 → 提问 → 引用 → 撤回
- [x] `pnpm check`、`pnpm test:coverage`、`pnpm test:contract` 全绿

**验证命令**

```bash
pnpm check
pnpm test:coverage
pnpm test:contract
pnpm exec playwright test
pnpm test:smoke:isolated
```

**手工烟雾（需求方在场）**

1. 启动隔离桥 8011，应用配置指向 8011；
2. 导入一篇 Markdown，审核，发布；
3. 界面依次显示重建、重载、`drift=false`、文档命中；
4. 提问并点击引用，回到对应段落；
5. 修改正文不发布，再提旧问题，确认版本提示；
6. 撤回，确认 `/docs` 消失且原文仍在。

**遇错即停规则**：任何一步写入生产 `custom-documents` 立即停止，检查配置与端口；回滚失败时不得继续发布，必须先人工处置并在 ChangeLog 记录事故。

**完成记录栏**

| 日期       | 验证输出摘要                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | ChangeLog 条目 |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 2026-12-23 | Task 12 完成，余 Task 13/14。目标测试 39 passed（3 文件）；`pnpm test:unit` 471 passed（68 文件）；覆盖率 92.99% 行 / 90.22% 语句 / 90.91% 函数 / 78.42% 分支；`gate:coverage-delta` ok；`gate:docs` §8.4 bound=2 pending=6                                                                                                                                                                                                                                                                                                                    | CL-066、CL-067 |
| 2026-12-23 | Task 13 完成，余 Task 14。目标测试 19 passed（2 文件）；`pnpm test:unit` 491 passed（70 文件）；覆盖率 93.08% 行 / 90.33% 语句 / 91.07% 函数 / 78.56% 分支；`gate:docs` §8.4 bound=5 pending=3；`test:smoke:isolated` mode=embed、drift=false、search_hits=2、withdraw_ok=true                                                                                                                                                                                                                                                                 | CL-068         |
| 2026-12-23 | Task 14 完成，§8.4 交付项全绑（bound=8 pending=0）。目标测试 35 passed（4 文件）；`pnpm test:unit` 518 passed（73 文件）；覆盖率 93.18% 行 / 90.45% 语句 / 91.12% 函数 / 78.94% 分支；`pnpm check` 19 步全绿（Rust 55 passed）；`playwright test` 8 passed（含新增问答/引用回跳）；`test:smoke:isolated` drift=false、search_hits=2、withdraw_ok=true。余缺口：发布预检与发布编排未接界面、E2E 未覆盖导入→审核→发布→撤回段、问答未流式，M3 保持 🔄                                                                                             | CL-069         |
| 2026-12-23 | Task 15 完成（R13–R16），发布预检/发布锁/编排接入界面，E2E 覆盖导入→发布→撤回。目标测试 37 passed（8 文件）；`pnpm test:unit` 551 passed（80 文件）；覆盖率 93.27% 行 / 90.56% 语句 / 91.25% 函数 / 78.92% 分支；`pnpm check` 19 步全绿（Rust 59 passed，Rust 行覆盖率 73.8928%）；`playwright test` 9 passed（新增导入→审核→发布→重建/重载/无漂移/文档命中→撤回）；`test:smoke:isolated` drift=false、search_hits=2、withdraw_ok=true；生产 8010 与 `custom-documents` 零写入。余缺口：问答仍非流式，M3 保持 🔄                               | CL-070、CL-071 |
| 2026-12-23 | Task 16（M3 验收收口），问答改为桥的 SSE 流式（ADR 0014），`/ask` 改发 `query` 并显式 `stream`，旧桥回退 JSON；引用定位器改用 publish-log 的当前/历史标题。M3 验收 13 条全部勾选。`pnpm test:unit` 566 passed（80 文件）；覆盖率 93.35% 行 / 90.68% 语句 / 91.30% 函数 / 79.15% 分支；`pnpm check` 19 步全绿（Rust 59 passed，Rust 行覆盖率 73.8928%）；`playwright test` 9 passed（同一 E2E 含导入→审核→发布→提问→引用回跳→撤回）；`test:smoke:isolated` drift=false、search_hits=2、withdraw_ok=true；生产 8010 与 `custom-documents` 零写入 | CL-072、CL-073 |

---

## M3.1 · 界面信息架构与对话视图（P0+P1）✅

**目标**：把问答从 340px 右栏提升为独立对话视图，建立工作台/对话/知识库三视图与左侧图标导航；本轮只开放前两个，知识库占位。

**验收标准**

- [x] 左侧 64px 图标导航常驻，hash 路由 `#/workspace`、`#/chat`、`#/knowledge`，刷新保持视图
- [x] 对话视图三栏：会话列表 / 消息流 / 引用检查器；会话可新建、切换、删除，标题取首个问题
- [x] 流式生命周期 `streaming/done/stopped/error`；「停止生成」真正中断请求，不显示为失败
- [x] 引用编号点选进检查器，显示标题/章节/块 ID/重排分与原文；历史文档无回跳按钮
- [x] 「打开笔记」切回工作台并打开对应笔记；工作台右栏不再承载问答
- [x] 标题栏显示 `M3 · 发布与流式问答`；不新增运行时依赖

**任务分解**

| #   | 任务           | 交付                                                               |
| --- | -------------- | ------------------------------------------------------------------ |
| 1   | 应用壳与路由   | `router.ts`、`LeftNav`、`App` 改造，工作台拆为 `WorkspaceView`     |
| 2   | 对话状态与会话 | `services/chat-sessions.ts` 纯 store（新建/切换/删除/重命名/补丁） |
| 3   | 对话视图       | `ui/chat/*`：会话列表、消息流、输入区、引用检查器                  |
| 4   | 停止生成       | `CitationStreamHandlers.signal` + 适配器 abort 转发                |
| 5   | 验收           | 单测 + E2E 三视图切换、流式、引用检查器与回跳                      |
| 6   | 界面密度优化   | 知识库两行、左右侧栏折叠、任务浮层、待审核差异预览（CL-076）       |
| 7   | 视觉体系优化   | 统一 6/12 圆角、12px 元信息、玻璃层级与微动效（CL-077）            |
| 8   | 右栏与卡片化   | 全高审核台分段、Ember2 卡片构图、计数与自动切段（CL-078）          |

**验证命令**

```bash
pnpm check
pnpm test:coverage
pnpm exec playwright test
pnpm gate:docs
```

**完成记录栏**

| 日期       | 验证输出摘要                                                                                                                                                                                                                                                                                                                                                                                                                                            | ChangeLog 条目 |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 2026-12-23 | P0+P1 完成。`pnpm test:unit` 578 passed（83 文件）；覆盖率 93.46% 行 / 90.78% 语句 / 91.76% 函数 / 79.33% 分支；`pnpm check` 19 步全绿（Rust 59 passed，Rust 行覆盖率 73.8928%）；`playwright test` 9 passed（含对话视图流式/引用检查器/回跳）；`test:smoke:isolated` drift=false、search_hits=2、withdraw_ok=true；生产 8010 与 `custom-documents` 零写入                                                                                              | CL-074、CL-075 |
| 2026-12-23 | 工作台密度优化。知识库列表压到「标题 + 状态 · 结论」两行、左右侧栏可折叠、任务日志改为标题栏浮层、待审核改为与原件行级差异预览。`pnpm test:coverage` 596 passed（85 文件）；覆盖率 93.59% 行 / 91.00% 语句 / 91.91% 函数 / 79.62% 分支；JS gzip 1242562 B、CSS gzip 14972 B；`pnpm check` 全绿；`playwright test` 9 passed                                                                                                                              | CL-076         |
| 2026-12-23 | 视觉体系优化。按钮/徽章/输入框统一 6px、面板/浮层 12px，元信息统一 12px，三档表面与发丝高光，列表 hover/active/focus 与折叠态竖排标签。`pnpm test:coverage` 598 passed（85 文件）；覆盖率 93.60% 行 / 91.01% 语句 / 91.91% 函数 / 79.63% 分支；JS gzip 1242642 B、CSS gzip 15394 B；`pnpm check` 全绿；`playwright test` 9 passed                                                                                                                       | CL-077         |
| 2026-12-23 | 右栏全高审核台与 Ember2 卡片化。右栏改为单张全高卡，头部 +「待审核 / 阅读预览」分段；无笔记时只保留待审核并占满全高，打开笔记默认阅读，导入自动切回待审核；三块内容区改为 12px 卡片 + 8px 间隙，宽度 248/320；右栏拆到 `ReviewRail` 以守住单文件 600 行门禁。`pnpm test:coverage` 602 passed（85 文件）；覆盖率 93.69% 行 / 91.12% 语句 / 92.30% 函数 / 79.77% 分支；`pnpm check` 全绿；`playwright test` 9 passed；CSS gzip 15632 B、JS gzip 1242994 B | CL-078         |

---

## M4 · 翻译与 AI 写作 ✅

**目标**：在不覆盖原文的前提下，提供分块翻译、提示词包与 AI 写作。

**范围**：`src/adapters/llm/`、`src/adapters/cleaners/`、`src/services/translate-service.ts`、`writing-service.ts`、`src/ui/translate/`、`src/ui/write/`、`prompts/`。
**不做**：不做译文自动入库；不自动接受生成内容。

**交付摘要（2026-12-24 验收）**：阅读态工具栏「翻译」按段落对照显示译文，支持 AI 翻译与联网翻译，目标语言在左下角设置浮层选择，不覆盖原文；代码、公式围栏与纯 URL 段落不送模型，正文 URL 发送前用占位符遮住（CL-140）；译文与对齐映射写入 `translations/<note-id>/<lang>.md` / `.json`，原文哈希不变、译文不入 RAG（ADR 0032、CL-141）；缓存按原文哈希与逐段原文核对复用，取消/失败写回完整段落（ADR 0033、CL-142）。oMLX API Key 只存系统钥匙串并在设置浮层管理（ADR 0030、CL-130），`clean` 清洗器已交付（ADR 0031、CL-133）。提示词包在 `prompts/<pack-id>.yaml` 内可编辑、实时校验并保存，AI 写作生成只返回差异提案，接受后才写入并保存，每次生成记录模型、提示词哈希、耗时与 token 估算到 `.touchstone/generations/<id>.json`（ADR 0034、CL-143）。默认测试使用 `fixtures/writing/` 与假模型，不连接真实 oMLX。

**验收标准**

- [x] oMLX API Key 只存 Keychain；未配置时功能禁用并提示（ADR 0030、CL-130）
- [x] `clean` 清洗器按 `Prompt.md` 6.3 的 clean 阈值判定（去页眉页脚、合并断行，删除块仍可查看与恢复）（ADR 0031、CL-133）
- [x] 翻译按标题/段落分块，代码块与 URL 不送模型；失败只重试该块（段落分块、代码/公式围栏不送、单块失败重试一次已达成：CL-108；URL 不送模型已达成：CL-140）
- [x] 译文写 `translations/<note-id>/<lang>.md` 与对齐映射，原文哈希不变（ADR 0032、CL-141）
- [x] 缓存命中不再请求模型；取消后已完成块保留（ADR 0033、CL-142）
- [x] 提示词包 YAML 可校验、可编辑；生成先进入差异预览，接受才写入（ADR 0034、CL-143）
- [x] 每次生成记录模型、提示词哈希、耗时、token 估算（ADR 0034、CL-143）
- [x] 默认测试全部使用 fixture，不依赖真实模型输出（`fixtures/writing/`、`tests/wiring/writing-fixture.test.ts`、CL-143）

**验证命令**

```bash
pnpm check
pnpm test:unit
pnpm test:contract
```

**完成记录栏**

| 日期       | 验证输出摘要                                                                                                                                                                                                                                                                                                                                                                                | ChangeLog 条目 |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 2026-12-23 | 对照翻译部分交付（单测 106 文件 / 756 用例、`pnpm check` 19 步全绿、E2E 12 passed）；M4 其余条款未开工，里程碑保持进行中                                                                                                                                                                                                                                                                    | CL-108         |
| 2026-12-24 | oMLX API Key 接入系统钥匙串（ADR 0030）：设置浮层「模型与密钥」保存/清除、只回是否已配置、未配置时 AI 翻译禁用并由服务层阻断；Rust 出口注入 `Authorization: Bearer`；单测 124 文件 / 934 运行时用例、覆盖率 97.58% 行 / 89.36% 分支、Rust 116 passed、Rust 行覆盖率 78.5238%；真机验证保存/清除/重启持久化、桩收到正确 Bearer 头、真实 oMLX 错误 Key 提示「oMLX 鉴权失败」、无 Key 不发请求 | CL-130         |
| 2026-12-24 | clean 清洗器（ADR 0031）：规则化去页眉页脚/页码、合并断行、删除块原位恢复；待审核面板新增「清洗正文」；clean 报告按 6.3 阈值判定（未确认删除块 → needs-confirmation，全部确认后 pass）；单测 125 文件 / 948 运行时用例、覆盖率 97.62% 行 / 89.26% 分支                                                                                                                                      | CL-133         |
| 2026-12-24 | 翻译 URL 不送模型（ADR 0023 修订）：`maskTranslateUrls` / `restoreTranslateUrls` 在 AI 与联网模式发送前用 `[[URLn]]` 遮住 URL、返回后还原；纯 URL 段落跳过；单测 130 文件 / 989 运行时用例、覆盖率 97.72% 行 / 89.21% 分支、`pnpm check` 全过、E2E 17 passed、`test:contract` 13 pass                                                                                                       | CL-140         |
| 2026-12-24 | 译文落盘与对齐映射（ADR 0032）：翻译完成后写 `translations/<note-id>/<lang>.md` 与同目录 `.json`（段落号/源行号/原文/译文/原文哈希），原文哈希不变、不入 RAG；Tauri 走 `writeAtomic`、预览走内存存储；单测 134 文件 / 1009 运行时用例、覆盖率 97.76% 行 / 89.33% 分支、`pnpm check` 全过、E2E 17 passed、`test:contract` 13 pass                                                            | CL-141         |
| 2026-12-24 | 译文缓存复用与取消保留（ADR 0033）：整篇/部分命中不再请求已缓存段落，AI 与联网模式只翻剩余段落；取消/失败时把完整段落写回对齐映射（半截长段不写），`pendingSave` 串行化续译读取；单测 137 文件 / 1033 运行时用例、覆盖率 97.76% 行 / 89.56% 分支、`pnpm check` 全过、E2E 17 passed、`test:contract` 13 pass                                                                                 | CL-142         |
| 2026-12-24 | 提示词包 YAML 校验编辑、AI 写作差异预览与生成记录、默认写作 fixture（ADR 0034）：工作区 `prompts/<id>.yaml` 与 `.touchstone/generations/<id>.json`，生成只出提案、接受才写入并保存；单测 145 文件 / 1071 运行时用例、覆盖率 97.88% 行 / 96.07% 语句 / 89.77% 分支、`pnpm check` 全绿、E2E 17 passed、`test:contract` 13 pass、Rust 118 passed；M4 全部验收项完成，里程碑 ✅                 | CL-143         |

---

## M5 · 全景、模块与诊断 ✅

**目标**：从已发布知识生成可追溯的全景，并把导入器/清洗器/翻译器/RAG 提供者变成可校验的内置模块；设置页能定位服务与索引问题。

**范围**：`src/services/panorama-service.ts`、`src/ui/panorama/`、`src/services/module-registry.ts`、`src/ui/settings/`、`docs/`。
**不做**：不加载第三方 JS 插件；不自动把全景写回 `library/`。

**验收标准**

- [x] 全景节点全部带 `note_id`；模型推断与知识库事实分开标注
- [x] 全景可重跑、可 diff；另存为笔记时走审核闸门
- [x] 模块清单校验 ID 唯一、kind 合法、entry 存在；失败模块禁用且不影响其他模块
- [x] 设置页显示三个服务健康、索引漂移、工作区路径、日志位置
- [x] 诊断页能触发"从 Markdown 重建数据库"并给出结果
- [x] `pnpm check` 全绿；文档一致性门通过

**任务拆解**（ADR 0035）

- **Task 1 · 模块注册表**：`src/services/module-registry.ts` 校验 ID 唯一、kind 合法、entry 存在，入口工厂异常只禁用该模块；组合根注入内置模块清单。
- **Task 2 · 设置与诊断**：`diagnostics-service` 聚合 RAG2 桥 / oMLX / MinerU 健康、索引漂移、工作区路径、日志位置与模块状态；Rust `db::rebuild_from_markdown` + 端口/适配器 + 设置页诊断分区触发重建并展示结果。
- **Task 3 · 项目全景**：`kernel/panorama` 出带 `note_id` 的事实节点与模型推断（分栏标注、结构图、可 diff）；`panorama-service` 只读已发布知识并落 `projects/<project-id>/`；另存为笔记写 `staging/` + 保真基线走审核闸门；知识库视图挂全景面板。
- **Task 4 · 验收收口**：全量门禁、覆盖率与基线、用户手册/FAQ/README/Implement/评审记录同步，勾选验收。

**验证命令**

```bash
pnpm check
pnpm gate:docs
```

**完成记录栏**

| 日期       | 验证输出摘要                                                                                                                                                                                                   | ChangeLog 条目 |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 2026-12-24 | `pnpm check` 全绿（`[check] all steps passed`）；单测 156 文件 / 1111 用例；覆盖率 97.98% 行 / 96.07% 语句 / 96.13% 函数 / 89.45% 分支；Rust 121 passed（行覆盖 80.0939%）；E2E 17 passed；`pnpm gate:docs` ok | CL-144         |

---

## M6 · 内置 RAG 接管（ADR 0045）🔄

**目标**：检索、索引、问答、诊断由砚自身实现，默认 `rag_engine='builtin'`，external 只作过渡；停掉 RAG2 桥（8010）与 AnythingLLM（3001）后仍可完成导入 → 清洗 → 审核 → 发布 → 提问带引用 → 撤回 → 重建。

**范围**：`src/kernel/rag/*`、`src/ports/rag-engine.ts`、`src/adapters/rag/builtin/*`、`src/adapters/{memory,tauri}/rag-index.ts`、`src/services/{index,retrieval,rag-admin}-service.ts`、`src/compose.ts`、`src/ui/settings/RagPanel.tsx`、`src-tauri/src/rag_index.rs` 与 `http_egress/extra.rs`、`docs/`。
**不做**：不内嵌生成/嵌入模型（仍走 OpenAI 兼容本地端点）；不删除 `custom-documents` 文件契约与 docId 规则；不引入新前端运行时依赖与离线不可得 crate。

**验收标准**

- [x] 切块按标题与段落边界、重叠窗口与字符上下限，代码块/表格/脚注不切断；块 id 为确定性哈希，重建幂等
- [x] 嵌入走 `{llm_url}/v1/embeddings`，批量/超时/重试/取消，维度写 manifest，失败不写半成品
- [x] 向量索引目录 `.touchstone/index/`，staging + 原子换目录 + `.prev` 回滚；纯 Rust 平坦余弦（不新增依赖）；增量/墓碑/维度变化全量重建/drift
- [x] BM25（CJK 逐字 + 拉丁切分）+ 向量 → RRF(k=60) → 可选重排（失败降级并记 warning）→ 预算拼装 → 显式 abstain 原因
- [x] 发布/撤回使用内置 `IndexMaintenancePort` 与发布锁；重建失败不 reload、失败回滚旧文档与旧索引
- [x] 设置页可选引擎并展示块数/维度/索引版本/最近构建时间/漂移/上次错误；参数与重建摘要可见
- [x] 旧 chunks 不读取，默认从 `custom-documents` 全量重建；`pnpm test:unit` / `test:coverage` / `gate:*` 通过
- [ ] 真机手工验收：停 8010/3001 后冷启动全链路、真实嵌入端点下 10 万块基准（需本机模型端点与真实文档，见 ChangeLog 遗留项）

**验证命令**

```bash
pnpm test:unit
pnpm test:coverage
pnpm gate:deps && pnpm gate:file-size && pnpm gate:docs && pnpm gate:adr && pnpm gate:ipc && pnpm gate:baseline && pnpm gate:test-count
cd src-tauri && cargo test --offline && cargo clippy --offline --all-targets -- -D warnings
```

**完成记录栏**

| 日期       | 验证输出摘要                                                                                                                                                                                                                          | ChangeLog 条目 |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 2026-12-24 | 单测 180 文件 / 1265 声明用例（运行时 1275）全绿；覆盖率 98.20% 行 / 96.22% 语句 / 96.51% 函数 / 88.90% 分支；Rust 158 passed + clippy 通过；`gate:deps/file-size/docs/adr/ipc/flaky/test-count/license/coverage-delta/baseline` 通过 | CL-161         |

> 2026-12-25 状态修正：真机停服冷启动与真实嵌入端点下 10 万块基准仍未执行（见 `Prompt.md` 第七节与 `docs/benchmarks/rag-builtin.md`），按验收铁律恢复为 🔄；这两项通过前不得标 ✅，发布检查也用 `builtin` live 证据门禁兜底（CL-176）。

---

## M7 · 后续优化（Wave 1–3：ADR 0051～0055，ADR 0012 修订）🔄

**目标**：按用户已确认的 `docs/11-FOLLOWUP-OPTIMIZATION.md` 方案落地 7 项后续优化：Wave 1 项 3 推理模型适配与结构化输出 → 项 1 上下文检索 → 项 2 引用核验与答案自检；Wave 2 项 6 本地隐私网关 → 项 5 向量化长期记忆 → 项 7 MinerU 升级跟进；Wave 3 项 4a 受控内置工具（4b MCP 不实现）。

**范围**：`src/kernel/{structured,privacy,assistant-memory,coverage,coverage-blocks,rag/contextual,rag/claim-check,agent/tools}.ts`、`src/ports/{assistant-model,rag-engine,answer-check,assistant-records,agent-tools,citations,config}.ts`、`src/adapters/llm/{omlx,context-model,claim-judge,egress-guard,tool-chat}.ts`、`src/services/{model-chat,index-service,answer-check-service,ask-service,assistant-memory,tool-loop,diagnostics-service,pdf-engine-import}.ts`、`src/ui/{chat,settings,import}/**`、`src-tauri/src/{mineru.rs,mineru/version.rs,config.rs,config/files.rs}`、`Prompt.md`、ADR、`docs/` 与账本。
**不做**：4b MCP 客户端（安全评审前置）、流式 `tool_calls` 增量拼接、隐私模型 NER、嵌入/重排脱敏、回环/局域网分流与流式占位符还原；不改对话历史/笔记/发布文档格式。

**验收标准**

- [x] 项 3：双字段思考分离不落盘、`response_format` 降级重试一次、`parseStructured` 与消费点迁移；`Prompt.md` 6.2/6.4 与 ADR 0050、CL-202
- [x] 项 1：`ragContextual` 三档、上下文行 ≤60 字与缓存、预算降级、块 ID/偏移不变并入指纹；ADR 0051、CL-203；2026-12-26 CL-211 补齐 8 块/批分批、120s 单批超时与文档默认 `off` 口径统一
- [x] 项 2：`ClaimJudgePort`/`answer-check-service` 三档核验、越界降级、UI 徽标与写入限制、`answer-eval` 追加 `claimSupport`；ADR 0052、CL-204
- [x] 项 6：出网 fetch 包装按 JSON 字符串递归遮蔽四类高置信形态、只记计数、诊断展示、开关五处同步；ADR 0053、CL-205
- [x] 项 5：`assistant/memories.json` 文件真相与旧 KV 迁移、`assistantMemory` 三档、向量缓存与失败回退关键词；ADR 0054、CL-206
- [x] 项 7：Rust 探测版本、TS 支持 1.x–4.x 并给提示、覆盖报告 `blockTypes` 与 `unknown` 不静默丢；ADR 0012 修订、CL-207
- [x] 项 4a：工具清单/参数校验、`tool-loop`、`propose_note` 仅待确认且只写 staging、UI 卡片与确认、默认关闭、REG-024；ADR 0055、CL-208
- [x] `pnpm typecheck`、`pnpm lint`、`pnpm test:unit`、`pnpm test:contract`、`pnpm test:import`、`pnpm test:rag-regression`、`pnpm check:rust` 通过
- [x] `pnpm test:coverage` + `pnpm gate:coverage-delta` + `pnpm gate:baseline` 通过；`docs/04`、`docs/05`、`docs/08`、`docs/10` 已同步
- [ ] 真实环境遗留验证（2026-12-26 CL-209/211/212 更新）：
  - [x] `rag-regression --live`（重排开启 22/23 = 0.9565 通过；默认 RRF 10/23 = 0.4348 失败，已如实入历史，风险未消除）
  - [x] `answer-eval --live`（隔离旧桥 2741 块：`accuracy=0.871 (27/31)`、`citationHitRate=0.8824 (15/17)`，达标）
  - [x] `perf:rag` 默认 RRF（`p95=48.0ms limit=800ms` 通过；重排开启路径约 6.3s 超脚本 5s 超时）
  - [x] 4a 工具卡片→staging E2E（浏览器预览 + 假宿主，新增 `e2e/tools.spec.ts`：`propose_note` 待确认 → 确认写入 staging，通过；非原生 Tauri 磁盘链路）
  - [x] `ragContextual='model'` 小样本真实实测（4 块：冷 21.5s / 5 次调用、暖 9.3s / 2 次调用、缓存命中 3/4，失败自动降级；6 篇 149 块 deterministic 较 off 增加约 1.9%）
  - [x] 上下文 `model` 分批与超时改造（CL-211：每批 8 块、单批重试 1 次、120s 超时、2048 token；10 块真实浅量模型实测 2 批 `[8,2]`、28.4s、缓存 10/10）
  - [ ] `ragContextual='model'` 10 万块全量重建耗时/缓存命中率与 31 题 `retCov` 对比（单轮预算 60 次 / 12000 字上限决定单轮无法覆盖全部块，全量需长时预热；未测，不伪造）
  - [x] MinerU 新样本 `bench:pdf`（2026-12-26 CL-210 补充 2 份本机真实样本：15 页 0.9264/0.9752、17 页 0.7522/0.9785，均 fail；默认 `builtin` 不变；上游新块类型样本仍需随上游变更补样）
  - [ ] 默认 RRF 检索覆盖达标路径（CL-212 本地重排 P0：MPS fp16 候选截断到 8–40 时覆盖 0.6957–0.8261、p95 2.2–9.5s，完整候选 0.9565 但约 6.3s；两项门槛未同时达标，需更快运行时/更小模型后再进入 P1，默认仍 `ragRerank=false`）
  - [x] 60 题 v3 与 S0 基线（CL-213，ADR 0056）：默认 RRF、温度 0、单轮 → 答案 0.9000（54/60）、引用 0.6333（19/30）、fact 前 8 覆盖 0.6333（19/30），引用与召回未达标；已定「默认快排 + 0.90 + 3 轮取最差」
  - [ ] S1 快排（CL-214，ADR 0057）：默认 `rankMode=fast`、BM25 纳入标题/章节、同文档配额 2、地板 0.18 → 答案 0.9167（55/60）、引用 0.7000（21/30）、fact 前 8 覆盖 0.7333（22/30）；引用与覆盖未达标，稳定性 1/3 轮。下一步：双语原版文档与 Google 评审子文档的召回/路由，补满 3 轮后再谈 0.85

**验证命令**

```bash
pnpm typecheck && pnpm lint
pnpm test:unit && pnpm test:coverage && pnpm gate:coverage-delta && pnpm gate:baseline
pnpm test:contract && pnpm test:import && pnpm test:rag-regression && pnpm test:answer-eval
pnpm test:e2e
pnpm check:rust && pnpm gate:rust-coverage
pnpm gate:deps && pnpm gate:file-size && pnpm gate:test-count && pnpm gate:flaky && pnpm gate:docs && pnpm gate:adr && pnpm gate:reg && pnpm gate:changelog && pnpm check
```

**完成记录栏**

| 日期       | 验证输出摘要                                                                                                                                                                                                                                                                                                               | ChangeLog 条目 |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 2026-12-26 | `pnpm check` / `pnpm check:full` 全绿；244 文件 / 1668 声明用例（运行时 1678）；覆盖率 98.37% 行 / 96.60% 语句 / 96.84% 函数 / 89.60% 分支；Rust 199 passed、行覆盖 82.3011%；E2E 19 passed；contract 15、import 13、gates 123；`gate:baseline`/`gate:coverage-delta`/`gate:rust-coverage` 均 ok；真实环境遗留项见未勾选项 | CL-202～CL-208 |
| 2026-12-26 | 真实环境复测：内置引擎 live 重排开启 `retCov=0.9565` 通过（默认 RRF `0.4348` 失败）；答案评测 `0.871 / 0.8824` 通过；默认 `perf:rag p95=48.0ms`；上下文 model 档 4 块实测冷 21.5s / 暖 9.3s、缓存命中 3/4；新增 4a 工具卡片 E2E 通过；全量校验结果见 CL-209                                                                | CL-209         |
| 2026-12-26 | 补充 2 份本机真实 PDF 样本跑 `bench:pdf`：15 页样本 coverage 0.9264 / inOrder 0.9752、17 页样本 0.7522 / 0.9785，均 `fail`；MinerU 4.4.6 耗时 101.5s / 193.4s，未超 10 分钟；默认 `builtin` 不变；`gate:docs` / `gate:changelog` 通过                                                                                      | CL-210         |
| 2026-12-26 | 上下文 `model` 分批/超时改造：每批 8 块、单批重试 1 次、120s 超时 / 2048 token；10 块真实浅量模型实测 2 批 `[8,2]`、28.4s、缓存 10/10；默认口径统一为 `off`（未改运行时代码默认）；`test:coverage` 244 文件 / 1683 运行时用例，98.38% 行 / 96.60% 语句 / 96.84% 函数 / 89.62% 分支                                         | CL-211         |
| 2026-12-26 | 默认 RRF 本地重排 P0：MPS fp16 候选截断 8–40 覆盖 0.6957–0.8261 / p95 2.2–9.5s，完整候选 0.9565 但约 6.3s；覆盖与延迟未同时达标，未改默认 `ragRerank=false`、未放宽阈值、未进入 P1                                                                                                                                         | CL-212         |

---

## 三、里程碑粒度规则与反例

**粒度规则**：一个里程碑内的任务必须能在一轮循环里完成并验证；任务步骤按当前里程碑验收标准拆解并记录验证。出现以下情况立即停：

- 需要改 `Prompt.md` 的目标、非目标、阈值或契约；
- 需要新增运行时依赖但没有 ADR；
- 验收标准无法用命令或断言验证；
- 当前里程碑未 ✅，却想"顺手"完成下一个里程碑的文件。

**反例（出现即视为越界）**

1. "先把发布做了，导入以后补"——跳过 M2 的覆盖闸门。
2. "先接真实 AnythingLLM API，文件契约以后再说"——改变已批准的发布方式。
3. "测试太慢，先跳过隔离烟雾"——降低验收标准。
4. "这个文件 700 行但逻辑集中，先不拆"——违反 600 行门。
5. "历史文档也补个假回跳"——违反 A1 与 G5。
6. "译文直接写回原文，省一个文件"——违反 G6 与"永不覆盖原文"。

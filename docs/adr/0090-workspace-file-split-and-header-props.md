# ADR 0090 · 贴近 600 行文件拆分与 NoteHeader 分组契约治理

- 状态：已实施
- 日期：2026-12-30
- 关联：`AGENTS.md` 文件长度硬规则、`docs/02-MODULES.md` 依赖方向、CL-355 遗留项；CL-359

## 背景

多个源码与样式文件已逼近或达到 600 行门禁（`WorkspaceView.tsx` 516 行、`pdf-layout.ts` 599 行、`RagPanel.tsx` 589 行、`DiagnosticsPanel.tsx` 566 行、`StagingPanel.tsx` 541 行、`config.rs` 599 行、`note-header.css` 加入结论历史/句级标注后 631 行），`NoteHeader` 还通过 20 余个扁平 props 透传，后续维护与测试成本高。需要在保持行为、依赖方向与公开出口不变的前提下治理。

## 决策

1. **`WorkspaceView` 拆 hooks 与分组 props**：
   - 新增 `src/ui/workspace/useWorkspaceModel.ts`（快照订阅、正文延迟解析、知识索引、检索筛选与 inline tag cache、统计、自动保存、翻译、大纲、视图偏好、发布状态、metaText）。
   - 新增 `src/ui/workspace/useWorkspaceNavigation.ts`（73 行：返回栈包装、`openWiki`、`openNoteRef`、`backTitle`、`copyWikiLink`；`previousNote` 以传入 `notes` 为准）。
   - `NoteHeaderProps` 由扁平 20 余项改为语义分组 `{ document, tools, actions }`，唯一调用方 `WorkspaceView` 按组传值；`NoteHeader` 同时承载 `SentencePanel`。
2. **按职责拆分贴近 600 行的文件**：
   - `src/adapters/importers/pdf-layout.ts`（599→383 行）拆出 `pdf-layout-grid.ts`（224 行：行聚类/网格/规则线表格/多栏与 inTable 判定）；`pdf-layout.ts` 保留 `PdfPageLayout` 导出并消费拆出函数。
   - `src/ui/settings/RagPanel.tsx`（589→338 行）拆出 `RagIndexParamsCard.tsx`（259 行：`INDEX_DEFAULTS` 与「检索引擎与索引参数」卡片）。
   - `src/ui/settings/DiagnosticsPanel.tsx`（566→483 行）拆出 `DiagnosticsResults.tsx`（134 行：完整性报告视图与回收站区块）。
   - `src/ui/staging/StagingPanel.tsx`（541→410 行）拆出 `StagingDiffPreview.tsx`（176 行：差异对比区、暂存正文入口与 `createPortal` 编辑器浮窗）。
   - `src-tauri/src/config.rs`（599→314 行）拆出 `src-tauri/src/config/validate.rs`（295 行：全部 `validate_*`、`validate_text`/`validate_url`、`normalize_config`、`validate_config`）；`config.rs` 保留 `mod validate` 与公开导出，`config/files.rs`、`config/tests.rs` 改用 `super::validate`。
3. **样式拆分**：结论检验/记录/证据/AI/句级标注/历史样式从 `note-header.css`（449→261 行）抽到 `src/styles/features/verdict.css`（372 行），`src/styles/app.css` 保持有序 `@import` 清单并新增该导入；`docs/baselines/css-lines.json` 同步登记（app 35、note-header 261、verdict 372）。

## 后果

- 好处：上述源码与样式文件全部回到 600 行门禁内并留出余量；界面职责更清晰，`NoteHeader` 传参按语义分组；依赖方向与公开出口不变，未新增全局状态库或端口。
- 代价：新增若干同层模块与文件，测试需覆盖拆分后的调用关系；拆分后公共行为由既有单测全量回归验证（含 `WorkspaceView.test.tsx`、`pdf-layout.test.ts`、`RagPanel.test.tsx`、`DiagnosticsPanel.test.tsx`、`StagingPanel.test.tsx`、`cargo test --lib config::`）。
- 不做的事：不改变页面布局、交互或对外契约；不新增功能；不调整文件长度阈值。

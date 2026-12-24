# 砚 Touchstone · docs/ChangeLog.md

> 用途：记录每次改动的依据、改动文件与真实验证结果，作为文档与代码一致性的唯一账本。
> 读者：编码代理、验收人、后续开发者。
> 更新：2026-12-24

## 一、规则

- 一次改动一条，编号连续，倒序排列，新的在最上面。
- 只记事实：依据、改了什么、跑了什么命令、输出是什么、结论是什么。
- 不写需求，不写计划，不写与本次改动无关的历史。
- 验证输出必须来自真实命令；未运行的命令写"未运行"。
- 文件只写在 `docs/ChangeLog.md`，仓库根目录不保留 `ChangeLog.md`。

## 二、模板

```text
### CL-<三位编号> · <YYYY-MM-DD> · <范围> · <一句话标题>

- 依据：<文件> 第 <章节>：<一句话>
- 改动文件：<逐条列出>
- 验证命令与结果：<命令> → <关键输出>，退出码 <0/非0>
- 结论：<通过 / 部分通过 / 回退>，<一句话>
- 遗留项：<没有写"无">
```

## 三、归档索引

| 归档文件                                       | 范围           | 条目数 | 说明                                |
| ---------------------------------------------- | -------------- | ------ | ----------------------------------- |
| [changelog/2026-12.md](./changelog/2026-12.md) | CL-001～CL-111 | 111    | 2026-12-24 从主账本迁出，按编号倒序 |

## 四、记录（倒序）

### CL-128 · 2026-12-24 · 工程化/依赖 · 单独升级 ESLint 与 @eslint/js 至 10 并清理远端旧分支

- 依据：用户授权删除 3 个已关闭未合并的远端 Dependabot 分支（`dependabot/cargo/src-tauri/sha2-0.11.3`、`dependabot/github_actions/pnpm/action-setup-6`、`dependabot/npm_and_yarn/tooling-de113aed64`），并要求在不升级 Vite / `@vitejs/plugin-react` / Vitest 的前提下单独升级 ESLint 10；`docs/ChangeLog.md` CL-127 遗留项。
- 改动文件：`package.json`、`pnpm-lock.yaml`（`eslint` 9.39.5 → 10.17.0、`@eslint/js` 9.39.5 → 10.0.1，保持精确版本）；`scripts/fake-services/llm.mjs`、`scripts/gates/versions.mjs`、`src/adapters/importers/epub.ts`（修正 ESLint 10 recommended 新增的 `no-useless-assignment`：去掉随后必被覆盖的初始赋值，不改业务行为、不关闭规则）；`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm lint` → 0 error / 0 warning，退出码 0；`pnpm typecheck` → 通过，退出码 0；`pnpm format:check` → 通过，退出码 0；`pnpm test:gates` → 111 passed，退出码 0；`pnpm test:e2e` → 16 passed，退出码 0；`node scripts/check.mjs --ci` → `[check] all steps passed`（覆盖率 行 97.56% / 语句 95.70% / 函数 95.43% / 分支 89.31%，与基线一致；bundle-size js gzip 1260712 B / css gzip 18250 B；baseline 用例 907 个；`release:check: ok (0.5.0)`），退出码 0；`pnpm release:check:final` → `release-check: ok (0.5.0)`，退出码 0；`pnpm gate:docs` → `docs: ok`，退出码 0；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-128, archived 111)`，退出码 0；`pnpm gate:coverage-delta` → ok，退出码 0。
- 结论：通过。ESLint 10 升级完成且无规则放宽，覆盖率与基线未受影响；远端 3 个旧分支已删除，`git branch -r` 仅剩 `origin/main`；未升级 Vite 8 / `@vitejs/plugin-react` 6，也不采用旧 Dependabot 分支 `tooling-de113aed64`。
- 遗留项：`@vitejs/plugin-react` 6 需要 `vite ^8.0.0`，Vite 8 + plugin-react 6 升级另案处理。

### CL-127 · 2026-12-24 · 工程化/测试 · 复跑答案级 live 评测并清掉剩余单文件分支覆盖低位

- 依据：用户要求解决 CL-126 遗留项（`test:answer-eval --live` 未复跑、20 个单文件分支覆盖率低于 80%），并核对远端分支是否已合并进 `main`；`docs/ChangeLog.md` CL-126 遗留项与 `docs/08-RAG-REGRESSION.md` 的 live 评测口径。
- 改动文件：新增测试 `src/adapters/importers/markdown-convert.test.ts`、`src/kernel/markdown/transform.test.ts`、`src/ui/chat/CitationInspector.test.tsx`；补充测试 `src/adapters/importers/html-table.test.ts`、`html.test.ts`、`src/adapters/llm/omlx.test.ts`、`src/adapters/memory/publish-lock.test.ts`、`src/kernel/markdown-count.test.ts`、`src/kernel/markdown/links.test.ts`、`src/services/clean-service.test.ts`、`src/services/workspace-store.test.ts`、`src/ui/editor/completion.test.ts`、`extensions.test.ts`、`src/ui/markdown/html.test.tsx`、`src/ui/reading/ArticleOutline.test.tsx`、`useTranslation.test.ts`、`src/ui/shell/TaskMenu.test.tsx`、`useTheme.test.tsx`、`src/ui/staging/CoverageReport.test.tsx`；清理不可达空值兜底 `src/kernel/markdown/links.ts`、`src/ui/staging/preview-diff.ts`；同步 `Prompt.md`、`docs/baselines/coverage.json`、`docs/baselines/rag-answer-history.jsonl`（live 追加）、`docs/ChangeLog.md`。
- 验证命令与结果：`node scripts/rag-answer-eval.mjs --live` → `accuracy=0.9355 (29/31) citationHitRate=0.8824 (15/17)`，历史追加 `status=passed`，退出码 0；`pnpm test:coverage` → 122 文件 / 921 用例通过，行 97.56% / 语句 95.70% / 函数 95.43% / 分支 89.31%，全部单文件分支覆盖率 ≥ 80%，退出码 0；`pnpm test:gates` → 通过；`pnpm typecheck`、`pnpm lint` → 通过；`pnpm build` → 成功，2.15 s，665 modules；`pnpm gate:bundle-size` → js gzip 1260714 B；`pnpm gate:baseline`、`pnpm gate:coverage-delta`、`pnpm gate:changelog`、`pnpm gate:docs`、`pnpm release:check:final` → 通过；`node scripts/check.mjs --ci` → `[check] all steps passed`，退出码 0。
- 结论：通过。CL-126 两项遗留均已关闭；远端分支经 `git fetch --prune origin` 与 `git branch -r --merged origin/main` 核对后，除 `origin/main` 外无已合并分支，3 个 `dependabot/*` 分支对应 PR 均为 CLOSED 且未合并、内容未进入 `main`，按条件保留未删除。
- 遗留项：远端 3 个未合并的 `dependabot/*` 分支（`sha2-0.11.3`、`pnpm/action-setup-6`、`tooling-de113aed64`）PR 已关闭但未合并，如确认放弃应单独删除。

### CL-126 · 2026-12-24 · 工程化/测试 · 组合根抽 composeApp 工厂、抬升单文件分支覆盖、CI 触发矩阵分派与 live 回归复跑

- 依据：用户要求完成 `src/main.tsx` 抽 `composeApp` 工厂、抬升单文件分支低位覆盖、`trigger:matrix` 接入 CI 强制分派并复跑 `--live` RAG 回归；`docs/06-TESTING.md` 与 `docs/08-RAG-REGRESSION.md §八` 记录的组合根不可测与触发矩阵未接线项。
- 改动文件：`src/compose.ts`（新增组合根工厂，注入宿主 `invoke` / 环境变量 / 内存源文件）、`src/main.tsx`（只保留宿主探测、滚动条与挂载）、`src/ui/index.ts`（导出 `AppProps`）；`tests/wiring/compose.test.ts`（新增，覆盖浏览器/Tauri 两条装配与失败回落）、`tests/config/tauri-config.test.ts`；`src/ui/editor/MarkdownEditor.test.tsx`、`src/ui/editor/commands.test.ts`、`src/ui/staging/ImportDropZone.test.tsx`、`src/ui/publish/PublishPanel.test.tsx`、`src/ui/markdown/render.test.tsx`（新增）、`src/adapters/importers/{epub.test.ts,epub-open.test.ts,assets.test.ts,pdf-builtin-engine.test.ts}`；`scripts/trigger-matrix.mjs`（新增 `requiredJobs` / `formatDispatch` 与 `--dispatch` / `--full`）、`scripts/gates/trigger-matrix.test.mjs`、`.github/workflows/ci.yml`（新增 `dispatch` job，PR 按 diff 强制分派 `quality` / `rust` / `e2e`，未命中回退全量）；`docs/02-MODULES.md`、`docs/06-TESTING.md`、`docs/08-RAG-REGRESSION.md`、`Prompt.md`、`docs/baselines/coverage.json`、`docs/baselines/rag-regression-history.jsonl`（live 追加）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:gates` → 111 passed，退出码 0；`pnpm test:coverage` → 119 文件 / 887 用例通过，行 96.98% / 语句 94.61% / 函数 94.89% / 分支 86.25%（目标单文件分支：MarkdownEditor 41.2%→82.4%、pdf-builtin-engine 50%→100%、epub 54.3%→87.0%、editor/commands 66.7%→100%、ImportDropZone 68.4%→97.4%、assets 68.8%→90.6%、render 69.4%→98.2%、PublishPanel 69.8%→94.3%），退出码 0；`pnpm typecheck` → 通过；`pnpm lint` → 0 error / 0 warning；`pnpm check:rust` → 109 passed、fmt/clippy 通过；`pnpm test:e2e` → 16 passed，退出码 0；`node scripts/rag-regression.mjs --live` → `rag-regression: retCov=0.9565 (22/23) threshold=0.95`，退出码 0；`node scripts/check.mjs --ci` → `[check] all steps passed`（含 `gate:baseline` 96.98%/86.25%、用例 873 个、gzip 1260732 B、`release:check: ok (0.5.0)`），退出码 0。
- 结论：通过。组合根两条装配分支由工厂测试直接覆盖；八个低位文件分支覆盖率均抬升至 80% 以上；CI 已按 PR diff 强制分派并保留未知文件全量回退；本机 8010 桥在线，live 检索回归复跑达标。
- 遗留项：`test:answer-eval --live` 本轮未复跑（CL-123 已通过，最近答案历史仍为 29/31）；其余单文件分支低位（如 `html-table.ts` 71.4%、`markdown-count.ts` 72.6%）留待后续；本次提交包含此前 CL-112～CL-125 未提交改动。

### CL-125 · 2026-12-24 · 审查修复 · 修复 2026-12-24 全量审查发现的中低优先级问题与文档漂移

- 依据：用户要求按 2026-12-24 全量审查结论顺序修复（P1 文档指引/答案级评测历史/层边界；P2 文档断表与重复行、死配置、Rust 取消墓碑与任务日志孤儿、触发矩阵盲区、CI 重复跑单测等）。
- 改动文件：`docs/04-USER-GUIDE.md`、`docs/08-RAG-REGRESSION.md`、`docs/06-TESTING.md`、`docs/10-TROUBLESHOOTING.md`、`docs/03-COMMITS.md`、`Plan.md`、`Prompt.md`、`docs/ChangeLog.md`；`scripts/gates/rag-history.mjs`、`scripts/rag-answer-eval.mjs`、`scripts/release-check.mjs`、`scripts/gates/deps.mjs`、`scripts/gates/gates.test.mjs`、`scripts/gates/rag-history.test.mjs`（抽出 RAG 历史与答案历史测试）、`scripts/trigger-matrix.mjs`、`scripts/gates/trigger-matrix.test.mjs`、`scripts/install-hooks.mjs`、`scripts/check.mjs`、`eslint.config.js`；`vite.config.ts`（覆盖率阈值改为读取 `config/quality-gates.json` 的 `branchMinPct` 等）；`tests/config/tauri-config.test.ts`（组合根关键装配契约）；`src-tauri/src/http_egress/state.rs`（拆出取消表与有界墓碑）、`src-tauri/src/http_egress.rs`（`send_once` 单总超时）、`src-tauri/src/http_egress/tests.rs`、`src-tauri/src/jobs/prune.rs`（孤儿 jsonl 清理）、`src-tauri/src/jobs.rs`、`src-tauri/src/job_guard.rs`。
- 验证命令与结果：`pnpm test:gates` → 110 passed，退出码 0；`pnpm test:coverage` → 115 文件 / 841 用例通过，覆盖率 96.23% / 83.69%；`pnpm typecheck` → 通过；`pnpm lint` → 0 error / 0 warning；`node scripts/check.mjs --ci` → `[check] all steps passed`（含 `gate:file-size`、`gate:docs`、`gate:baseline`：用例 832 个、gzip 1260645 B、`release:check: ok (0.5.0)`），退出码 0；`cargo test --locked` → 109 passed；`pnpm test:e2e` → 16 passed。
- 结论：通过。审查发现的中低优先级问题已逐项修复，阈值、用例数与体积基线已同步实测值。
- 遗留项：`src/main.tsx` 仍未抽 `composeApp` 工厂（现由 `tests/config/tauri-config.test.ts` 关键装配契约兜底）；单文件分支低位未抬升；`trigger:matrix` 规则补齐后仍只提示、未在 CI 强制分派；未提交/未推送。

### CL-124 · 2026-12-24 · 清理 · 移除死代码、未使用依赖与历史文档数据

- 依据：用户要求清理死代码和无用内容，文档只保留当前有效部分，历史无用文档与数据全部清理。
- 改动文件：`src/adapters/importers/{markdown.ts,markdown-convert.ts,mineru/client.ts,mineru/probe.ts,pdf.ts,pdf-layout.ts}`、`src/adapters/tauri/{mineru.ts,http-bridge.ts}`、`src/adapters/llm/omlx.ts`、`src/adapters/memory/import-store.ts`、`src/adapters/translate/online.ts`、`src/services/publish-verifier.ts`、`src/ui/{App.tsx,WorkspaceView.tsx,markdown/MarkdownView.tsx,rail/useConceptNotes.ts,editor/useAutosave.ts,notes/NoteList.tsx,rail/ArticleRail.tsx,reading/ArticleOutline.tsx,reading/ArticleStage.tsx,reading/useTranslation.ts,shell/TitleBar.tsx,staging/preview-diff.ts}`、`tests/import/{golden.mjs,golden.d.mts}`（去掉 17 个未使用导出、20 个未使用导出类型与 3 个未用默认导出）；`package.json`、`pnpm-lock.yaml`（移除未直接使用的 `mdast-util-find-and-replace`、`micromark`、`@types/unist`）；删除 `docs/superpowers/`、`docs/design/`、4 份历史评审、`docs/brand/` 候选图标与 `docs/brand/sheet.html`、`docs/releases/0.3.0.md`、`docs/releases/0.4.0.md`；`docs/changelog/2026-12.md`（历史记录压缩为 111 条编号/日期/范围/标题索引）、`docs/changelog/README.md`、`docs/09-UI-STYLE-PROMPT.md`（移除历史修订、改版前对照与原型截图引用）、`docs/00-INDEX.md`、`docs/03-COMMITS.md`、`docs/06-TESTING.md`、`docs/07-RELEASE.md`、`docs/adr/{0001,0002,0003,0004,0005,0006,0008}-*.md`、`README.md`、`AGENTS.md`、`Prompt.md`、`Plan.md`、`Implement.md`、`.prettierignore`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm dlx knip --include files,exports,types` → 无未使用文件/导出/类型，退出码 0；`pnpm typecheck` → 通过；`pnpm lint` → 0 error / 0 warning；`pnpm test:gates` → 106 passed；`pnpm test:coverage` → 115 文件 / 840 用例通过，覆盖率 96.23% / 83.69%（与基线一致）；`pnpm gate:baseline` → ok；`pnpm gate:changelog` → `CL-001..CL-123, archived 111`；`pnpm gate:adr` → `adr: ok (29 docs)`；`pnpm gate:docs` → `docs: ok`；`pnpm check` → `[check] all steps passed`（含 Rust 107 passed、fmt/clippy `--locked`），退出码 0；`pnpm test:e2e` → 16 passed，退出码 0。
- 结论：通过。死代码与未使用依赖已移除；文档树只保留当前有效文档、当前审计与编号索引，历史计划/设计/评审/旧版发布说明及候选素材已清理，所有门禁与全量检查通过。
- 遗留项：`docs/ChangeLog.md` 既有条目中仍保留当时的历史文件路径文字（账本事实不改写）；未提交/未推送。

### CL-123 · 2026-12-24 · 工程化/性能 · F12 发布 rename 原子移动优化 + live/真机冒烟

- 依据：用户要求检测 F12 `rename` 短时 3 份同内容副本的优化办法，并在检查无问题后跑 `--live` 类回归与 `pnpm tauri dev` 真机冒烟。
- 改动文件：`src-tauri/src/fs_ops.rs`（新增 `move_file` 原子移动：旧目标先备份进 trash 再同盘 `rename`，补 Rust 回归测试）、`src-tauri/src/commands/fs.rs`（新增 `fs_move_file` 命令）、`src-tauri/src/lib.rs`（注册命令）、`src/adapters/tauri/fs.ts`（`FsPort.moveFile`）、`src/adapters/tauri/publish-storage.ts`（`rename` 改走 `moveFile`，不再 read+write+trash）、`src/adapters/tauri/publish-storage.test.ts`、`src/adapters/tauri/fs.test.ts`、`src/adapters/tauri/pdf-engines.test.ts`、`src/adapters/tauri/import-store.test.ts`、`src/adapters/tauri/mineru.test.ts`、`src/adapters/tauri/note-repository.test.ts`、`Prompt.md`、`docs/baselines/coverage.json`、`docs/baselines/rag-regression-history.jsonl`、`docs/baselines/rag-answer-history.jsonl`（live 评测生成）、`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm check:rust` → 107 passed、fmt/clippy `--locked` 通过，退出码 0；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 78.0735%, baseline 77.7225%)`；`pnpm test:coverage` → 115 文件 / 840 用例通过，行 96.23% / 语句 93.79% / 函数 95.38% / 分支 83.69%，退出码 0；`pnpm test:live` → `live: chunks=2440 drift=false strategy=bm25_first+vector_fallback`；`pnpm test:rag-regression --live` → `rag-regression: retCov=0.9565 (22/23) threshold=0.95`，退出码 0；`pnpm test:answer-eval --live` → `rag-answer-eval: accuracy=0.9355 (29/31) citationHitRate=0.8824 (15/17)`，退出码 0；`TOUCHSTONE_RAG_TOOLS=/Users/zero/RAG2/output/tools pnpm test:smoke:isolated` → `smoke: mode=embed`、`drift=false`、`search_hits=2`、`withdraw_ok=true`、`smoke: ok`，退出码 0；`pnpm tauri dev` → Vite ready `http://localhost:1420/`、`Finished dev`、`Running target/debug/touchstone`，进程持续约 4 分 44 秒无 panic/错误后由我停止；`node scripts/check.mjs --ci` → 退出码 0（`[check] all steps passed`）。
- 结论：通过。`rename` 从「readText + writeAtomic（备份旧目标）+ moveToTrash(temp)」改为「Rust 备份旧目标 + 同盘 atomic rename」，短时副本从 3 份降为 2 份（新目标 + trash 中旧目标备份，保留回滚能力）；live 检索/答案回归与隔离烟雾全部达到阈值。
- 遗留项：`pnpm tauri dev` 已完成启动级真机冒烟（窗口进程存活、Vite/IPC 初始化无报错），但桌面自动化 `omni_device_use` 两次 preparation 超时，未完成界面点击级真机交互（问答流式、发布预览、修改 rag_url 生效）；`trigger:matrix` 自动分派仍未接 CI；未提交/未推送。

### CL-122 · 2026-12-24 · 工程化/质量 · 批量修 F7～F12 与测试/CI 加固

- 依据：`docs/reviews/2026-12-24-audit.md` F7～F12 与建议顺序第 4 项（分支阈值、ESLint type-aware、CI Rust 缓存与 `--locked`、REG 映射门禁）。
- 改动文件：`src/ports/citations.ts`、`src/services/ask-service.ts`、`src/services/ask-service.test.ts`（F7 批量定位与读缓存）；`src-tauri/src/mineru.rs`、`src-tauri/src/mineru/tests.rs`（F8 临时文件探测，避免管道阻塞）；`src-tauri/src/job_guard.rs`、`src/adapters/tauri/app-config.ts`、`src/adapters/tauri/app-config.test.ts`、`scripts/test-smoke-isolated.mjs`、`scripts/smoke/README.md`、`docs/09-UI-STYLE-PROMPT.md`、`docs/adr/0018-full-height-review-rail.md`、`docs/adr/0026-run-job-whitelist-and-csp.md`、`tests/fixtures/rag2/gold_set_v2.json`、`docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md`（F9 移除个人路径兜底与脱敏）；`src-tauri/src/jobs.rs`、`src-tauri/src/jobs/prune.rs`（新增，原 `jobs/tests.rs` 恢复内联避免测试文件被排除出覆盖统计）、`src-tauri/src/lib.rs`、`docs/adr/0009-job-queue.md`（F10 任务记录 30 天/200 条清理）；`src/ui/WorkspaceView.tsx`（F11 合并 error-banner）；`src/services/publish-preflight.ts`、`src/services/publish-preflight.test.ts`（F12 锁释放不覆盖原始异常）；`vite.config.ts`、`config/quality-gates.json`、`eslint.config.js`、`package.json`、`pnpm-lock.yaml`、`.github/workflows/ci.yml`、`scripts/check.mjs`、`scripts/gates/rust-coverage.mjs`、`scripts/gates/reg.mjs`（新增）、`scripts/gates/reg.test.mjs`（新增）、`docs/08-RAG-REGRESSION.md`、`src/kernel/outline.test.ts`、`src/kernel/translate.test.ts`、`src/services/publish-pipeline.test.ts`、`src/ui/reading/ArticleOutline.test.tsx`、`src/services/workspace-store.test.ts`（REG 标记与门禁）、`src/ui/editor/MarkdownEditor.tsx`、`src/ui/markdown/MathNode.test.tsx`、`e2e/visual.spec.ts`、`docs/adr/0029-quality-gate-hardening.md`（新增）、`docs/adr/README.md`、`Prompt.md`、`AGENTS.md`、`docs/02-MODULES.md`、`docs/06-TESTING.md`、`docs/10-TROUBLESHOOTING.md`、`docs/baselines/coverage.json`、`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:gates` → 106 passed，退出码 0；`pnpm test:coverage` → 115 文件 / 840 用例通过，行 96.23% / 语句 93.79% / 95.37% 函数 / 分支 83.69%（各层分支 ≥ 80% 通过），退出码 0；`pnpm lint` → 0 error / 0 warning（type-aware + react-hooks），退出码 0；`pnpm typecheck` → 退出码 0；`pnpm check:rust` → fmt/clippy `--locked` 通过、106 passed，退出码 0；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 78.1635%, baseline 77.7225%)`，退出码 0；`pnpm gate:reg` → `reg: ok (23 entries)`；`pnpm gate:adr` → `adr: ok (29 docs)`；`pnpm gate:docs` → `docs: ok`；`node scripts/check.mjs --ci` → `[check] all steps passed`，退出码 0；`pnpm test:e2e` → 16 passed，退出码 0。
- 结论：通过，F7～F12 与审计建议第 4 项落地；Rust 覆盖基线未下调，JS 分支阈值升至整体/各层 80%，REG 映射纳入 CI 门禁。
- 遗留项：F12 `rename` 仍保留「原子写 + 旧目标备份 + 临时文件进垃圾箱」的短时 3 份副本（为原子替换与可恢复性，不新增删除 IPC 面）；`scripts/trigger-matrix.mjs` 仍只输出建议命令、未按 diff 强制分派；`--live` 类回归与 `pnpm tauri dev` 真机烟雾未运行。

### CL-121 · 2026-12-24 · 工程化/文档 · 批量修 F3～F6 文档与门禁漂移

- 依据：`docs/reviews/2026-12-24-audit.md` F3～F6（建议顺序第 3 项）。
- 改动文件：`scripts/gates/adr.test.mjs`（新增）、`docs/adr/0006-minimal-metadata.md`、`docs/10-TROUBLESHOOTING.md`、`docs/releases/0.5.0.md`、`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm test:gates` → 102 passed，退出码 0；`pnpm gate:adr` → `adr: ok (28 docs)`；`pnpm gate:docs` → `docs: ok`；`pnpm gate:changelog` → `changelog: ok (CL-001..CL-121, archived 111)`；`node scripts/check.mjs --ci` → `[check] all steps passed`，退出码 0。
- 结论：通过，F3～F6 全部关闭。
- 遗留项：无

### CL-120 · 2026-12-24 · 架构 · 修复 F2：外部 HTTP 请求下沉 Rust，CSP `connect-src` 收敛为 IPC 自身

- 依据：`docs/reviews/2026-12-24-audit.md` F2 与 ADR 0028（状态：已实施）；用户指示“修复#2”。
- 改动文件：`src-tauri/src/http_egress.rs`（新增）、`src-tauri/src/http_egress/tests.rs`（新增）、`src-tauri/src/http_egress/tests/extra.rs`（新增）、`src-tauri/src/commands/http.rs`（新增）、`src-tauri/src/commands/mod.rs`、`src-tauri/src/lib.rs`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`、`src/adapters/tauri/http-bridge.ts`（新增）、`src/adapters/tauri/http-bridge.test.ts`（新增）、`src/adapters/index.ts`、`src/main.tsx`、`src-tauri/tauri.conf.json`、`tests/config/tauri-config.test.ts`、`Prompt.md`、`docs/baselines/coverage.json`、`docs/adr/0028-http-egress-in-rust.md`、`docs/adr/README.md`、`docs/adr/0026-run-job-whitelist-and-csp.md`、`docs/02-MODULES.md`、`docs/10-TROUBLESHOOTING.md`、`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm check:rust` → 103 passed（fmt/clippy 通过），退出码 0；`pnpm gate:rust-coverage` → `rust-coverage: ok (lines 77.9003%, baseline 77.7225%)`，退出码 0；`pnpm test:coverage` → 115 文件 / 835 用例通过，行 96.19% / 语句 93.76% / 函数 95.41% / 分支 83.64%，退出码 0；`pnpm gate:coverage-delta` → ok；`pnpm gate:baseline` → ok（覆盖率基线 96.19%/83.64%、Rust 77.7225%、用例 826 个）；`pnpm exec vitest run tests/config/tauri-config.test.ts` → 7 passed；`node scripts/gates/ipc.mjs` → `ipc: ok (32 commands, 0 unmatched)`；`node scripts/check.mjs --ci` → 19 步全过，退出码 0；`pnpm test:e2e` → 16 passed，退出码 0。
- 结论：通过，F2 关闭：桌面端外部 HTTP 只经 Rust 受约束命令，WebView `connect-src` 仅保留 `'self' ipc: http://ipc.localhost`，改 `rag_url`/`llm_url` 不再受静态 CSP 限制。
- 遗留项：真机 `pnpm tauri dev` 冒烟（问答流式、发布预检、联网翻译、取消、改 `rag_url` 端口验证改配置即生效）与 `--live` 类回归未运行；TS 适配器保留 `AbortController` 计时器用于浏览器回落与统一取消，桌面端以 Rust 硬超时为上限（数值一致，见 ADR 0028 实施记录）；审计 F3～F12 未在本轮处理。

### CL-119 · 2026-12-24 · 文档 · 全量审计报告落档 `docs/reviews/2026-12-24-audit.md`

- 依据：2026-12-24 全量审查任务：把全量审查发现与工程化流程评估（知识 / 设计 / 文档 / 测试 / 回归）落成评审记录并补账本。
- 改动文件：`docs/reviews/2026-12-24-audit.md`、`docs/ChangeLog.md`。
- 验证命令与结果：`node scripts/check.mjs --ci` → `[check] all steps passed`，退出码 0；`pnpm test:e2e` → 16 passed，退出码 0；`pnpm check:rust` → 77 passed，退出码 0；`pnpm test:gates` → 97 passed，退出码 0；`pnpm gate:docs` → `docs: ok`、`pnpm gate:adr` → `adr: ok (28 docs)`、`pnpm gate:changelog` → 通过，退出码 0；`pnpm release:check:final` → `release-check: ok (0.5.0)`；`pnpm test:answer-eval` → `offline schema ok (31 items)`。
- 结论：通过，审计结论（F1～F12）与五维度流程评估入库。
- 遗留项：F2 待实施、F3～F12 为审计建议项未在本轮处理；`--live` 类回归与 `pnpm tauri dev` 真机烟雾未运行。

### CL-118 · 2026-12-24 · 设计 · ADR 0028：外部 HTTP 请求下沉 Rust（方案定稿）

- 依据：`docs/reviews/2026-12-24-audit.md` F2 与需求方裁决：桌面端 `rag_url` / `llm_url` 可配置但被静态 CSP `connect-src` 拦死，方案定为外部 HTTP 请求整体下沉 Rust 受约束命令。
- 改动文件：`docs/adr/0028-http-egress-in-rust.md`（新增）、`docs/adr/README.md`（登记 0028、下一位 0029、取代说明）、`docs/adr/0026-run-job-whitelist-and-csp.md`（追加 2026-12-24 修订）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm gate:adr` → `adr: ok (28 docs)`，退出码 0；`pnpm gate:docs` → `docs: ok`，退出码 0；本 ADR 为设计决策，未改运行时代码，实施验证未运行。
- 结论：通过，F2 方案定稿（状态已接受，尚未实施）。
- 遗留项：按 ADR 0028「实施步骤」1–5 排期实现：Rust `http_egress.rs` / `commands/http.rs`、TS `http-bridge.ts`、`main.tsx` 切换、CSP 收敛与契约测试、真机冒烟。

### CL-117 · 2026-12-24 · 工程化 · 修复 Rust 覆盖率门禁精度误报（基线 77.7225 + 4 位截断同精度比较）

- 依据：`docs/reviews/2026-12-24-audit.md` F1：`docs/baselines/rust-coverage.json` 基线写成四舍五入值 77.7226，实测全精度 77.722567%，零容差比较下 `pnpm gate:rust-coverage` 必红并报"差 0pp"自相矛盾；ADR 0010 修订约定基线应为实测 4 位截断值。
- 改动文件：`scripts/gates/rust-coverage.mjs`（新增 `trunc4()`，实测与基线同精度截断后 0 容差比较，报错追加全精度实测原值）、`scripts/gates/gates.test.mjs`（新增 1 条回归用例：全精度实测=截断基线不误报、浮点边界 72.71 不掉位、真下降报 `-0.0001pp` 与实测原值）、`docs/baselines/rust-coverage.json`（基线改 77.7225 并更正说明）、`Prompt.md`（第七节基线 77.7226% → 77.7225%）、`docs/releases/0.5.0.md`（验证行数字同步）、`docs/adr/0010-coverage-ratchet.md`（追加 2026-12-24 修订）、`docs/ChangeLog.md`。
- 验证命令与结果：`pnpm gate:rust-coverage` → 修复前 `RUST_COV lines 77.7226% 低于基线 77.7226%（差 0pp，允许 0pp）` 退出码 1；修复后 `rust-coverage: ok (lines 77.7225%, baseline 77.7225%)` 退出码 0；`pnpm test:gates` → 97 passed（原 96）；`pnpm gate:baseline` → `baseline: ok（覆盖率基线 96.09%/83.24%、Rust 77.7225%、用例 804 个）`；`node scripts/check.mjs --ci` → 19 步全过，退出码 0。
- 结论：通过，Rust 覆盖率门禁恢复可复现的 0 容差判定，CI `rust` job 不再必红。
- 遗留项：无

### CL-116 · 2026-12-24 · 工程化 · 修正 `check.mjs --ci` 误跑 Rust 检查

- 依据：复检时发现 `scripts/check.mjs` 的 `--ci` 分支仍拼接了 `check:rust`，与注释/`docs/06-TESTING.md` 的“CI quality 不含 Rust，由独立 rust job 负责”不一致；quality job 未安装 Tauri Linux 依赖，跑 Rust 会失败。
- 改动文件：`scripts/check.mjs`、`docs/ChangeLog.md`。
- 验证命令与结果：`node scripts/check.mjs --ci` → web 全部步骤通过且不再执行 `check:rust`（退出码 0）；`pnpm check` 仍包含 `check:rust`（77 passed）。
- 结论：通过，本地与 CI quality 的 Rust 分工恢复一致。
- 遗留项：无

### CL-115 · 2026-12-24 · 文档 · 文档整理：AGENTS/索引/排障手册/架构图/ChangeLog 归档

- 依据：用户要求清理文档与建立工程化入口；`docs/06-TESTING.md §八` M2 验收表与 Plan 双处维护易漂移；`docs/08-RAG-REGRESSION.md` 缺视觉快照与答案级评测说明。
- 改动文件：`AGENTS.md`、`docs/00-INDEX.md`、`docs/10-TROUBLESHOOTING.md`、`docs/02-MODULES.md`、`docs/03-COMMITS.md`、`docs/06-TESTING.md`、`docs/08-RAG-REGRESSION.md`、`Plan.md`、`README.md`、`Implement.md`、`docs/ChangeLog.md`、`docs/changelog/2026-12.md`、`docs/changelog/README.md`、`scripts/install-hooks.mjs`、`Prompt.md`、`docs/baselines/coverage.json`。
- 验证命令与结果：`pnpm check` → all steps passed（含 format/lint/typecheck/全部门禁/单测 114 文件 815 用例/导入/契约/build/bundle/baseline/release:check/Rust 77 passed）；`pnpm test:coverage` → 行 96.09% / 语句 93.63% / 函数 95.32% / 分支 83.24%，`gate:coverage-delta` ok；`pnpm gate:rust-coverage` → 77.7226%（基线抬升至 77.7226%）；`pnpm test:e2e` → 16 passed；`pnpm release:check:final` → ok (0.5.0)；`pnpm gate:docs/adr/changelog/flaky/ipc/versions` 全部通过；`pnpm exec vitest run tests/config/docs-consistency.test.ts` → 4 passed。
- 结论：通过，文档入口与单一来源收口完成。
- 遗留项：RAG 答案级评测 `--live` 需本机 8010 桥，本次仅离线校验；视觉快照仅本机 darwin 基线。

### CL-114 · 2026-12-24 · 质量 · 版本切分 0.5.0、视觉快照、低覆盖补测与模块覆盖率下限

- 依据：审计报告与用户确认的修复顺序第 7、12、13 项；两处最低覆盖文件（`pdf.ts` 65.68%、`WorkspaceView.tsx` 73.79%）缺分支测试；模块级覆盖率只约束 kernel/services。
- 改动文件：`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`docs/releases/0.5.0.md`、`docs/releases/0.4.0.md`、`docs/07-RELEASE.md`、`e2e/visual.spec.ts`、`e2e/visual.spec.ts-snapshots/*.png`、`src/adapters/importers/pdf.test.ts`、`src/ui/WorkspaceView.test.tsx`、`vite.config.ts`、`docs/baselines/coverage.json`。
- 验证命令与结果：`pnpm test:coverage` → 114 文件 / 815 用例通过，行 96.09% / 语句 93.63% / 函数 95.32% / 分支 83.24%；`pnpm exec playwright test e2e/visual.spec.ts` → 4 passed（基线已生成且复跑稳定）；`pnpm gate:versions`、`pnpm gate:bundle-size`、`pnpm gate:coverage-delta` 通过（详见当轮输出）；`cargo test` 77 passed；`pnpm gate:rust-coverage` → 77.7226%（CL-115 抬升基线）。
- 结论：通过，0.5.0 版本号四处一致并具备发布说明；低覆盖文件与目录下限已收紧。
- 遗留项：视觉快照在 CI 按设计跳过；Rust 覆盖率重测与抬升见 CL-115。

### CL-113 · 2026-12-24 · 工程化 · 新门禁、CI 单一来源、隔离烟雾假桥、性质测试、答案级评测与触发矩阵

- 依据：审计报告工程化流程缺口：门禁脚本缺 flaky/ADR/ChangeLog/IPC 校验，CI 手抄步骤与本地 `check.mjs` 漂移，隔离烟雾依赖本机工具路径，缺性质测试与答案级评测。
- 改动文件：`scripts/gates/flaky.mjs`、`scripts/gates/adr.mjs`、`scripts/gates/changelog.mjs`、`scripts/gates/ipc.mjs`、`scripts/gates/trigger-matrix.test.mjs` 及对应 `.test.mjs`；`scripts/trigger-matrix.mjs`；`scripts/rag-answer-eval.mjs`、`scripts/fake-services/rag.mjs`、`scripts/check.mjs`、`.github/workflows/ci.yml`、`.githooks/commit-msg`、`config/quality-gates.json`、`package.json`、`tests/contract/rag-answer-eval.test.mjs`、`tests/wiring/isolated-smoke.test.ts`、`tests/property/parsers.property.test.ts`、`docs/adr/0013-markdown-render-kernel.md`、`docs/adr/README.md`。
- 验证命令与结果：`pnpm test:gates`、`pnpm test:contract`（含答案级评测 5 用例）、`pnpm exec vitest run tests/wiring/isolated-smoke.test.ts tests/property/parsers.property.test.ts`、`pnpm test:answer-eval`（offline schema ok，31 items）、`pnpm trigger:matrix`、`pnpm gate:adr/changelog/flaky/ipc` 均通过（退出码 0）。
- 结论：通过，防复发门禁与 CI 入口单一来源生效。
- 遗留项：答案级评测与隔离人工烟雾的 `--live` 依赖真实 8010/8011，本次未在线验证。

### CL-112 · 2026-12-24 · 缺陷修复 · 审计整改：发布态收口、删除守卫、主题单一状态、小观察项

- 依据：`docs/reviews/2026-12-22-audit.md` 及本轮全量审计：2 个 P2（撤回后重发失败误报回滚失败；已发布笔记删除守卫因 `rag.docId` 从不写入而失效）、1 个 P3（App 与 WorkspaceView 各起一份 `useTheme` 导致主题失步）与小观察（单行 `$$` 被翻译、`.touchstone/tmp` 启动不清理、file-watcher 轮询可重入）。
- 改动文件：`src/services/publish-verifier.ts`（`rollbackExpectation`）及测试；`src/services/workspace-store.ts`（`publishRecords` 删除守卫 fail-closed、`saveCopy` 重置 `rag`）及测试；`src/main.tsx`；`src/ui/WorkspaceView.tsx`、`src/ui/App.tsx` 及 `WorkspaceViewProps` 主题 props；`src/ui/App.test.tsx`；`src/kernel/translate.ts` 及测试；`src/adapters/tauri/file-watcher.ts` 及测试；`src-tauri/src/workspace.rs`（`prune_tmp`）与 `src-tauri/src/lib.rs`；`e2e/publish.spec.ts`；新增 `src/services/publish-state-matrix.test.ts`、`tests/wiring/publish-wiring.test.ts`；`docs/adr/0003-publish-file-contract.md`、`docs/adr/README.md`。
- 验证命令与结果：`pnpm exec vitest run` 相关套件（publish-verifier 20、workspace-store 23、App 22、publish-state-matrix 17、translate、file-watcher、wiring 3、isolated-smoke）全部通过；`cargo test workspace` → 7 passed；`pnpm gate:ipc` → 26 commands，0 unmatched。
- 结论：通过，发布态唯一真源为 publish-log，删除守卫与主题同步由回归用例锁住。
- 遗留项：真机 Tauri 烟雾未在本轮重跑；E2E 全量在 CL-114 后统一复跑。

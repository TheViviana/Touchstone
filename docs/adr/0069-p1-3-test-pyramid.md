# ADR 0069 · P1-3 测试金字塔：单元政策调整、属性测试、故障注入套件与桌面端 20 项断言

- 状态：已实施
- 日期：2026-12-27
- 关联：ADR 0010（测试与覆盖率基线）、ADR 0047（真机 IPC 端到端延期与补偿控制）、ADR 0064（Linux 桌面 WebDriver E2E 草案）、ADR 0068（P1-1 IPC 契约试点）、`docs/06-TESTING.md`、`docs/02-MODULES.md`、CL-254

## 背景

`Prompt.md` 第七节长期要求「单元测试用例数不得减少」，并把 UI 层行覆盖率设为 ≥ 90%。这导致：服务层只断言私有 mock 调用次数/顺序的冗余用例无法清理；UI 行覆盖门槛与真实用户路径脱节（E2E 已覆盖主流程）；P0-1 的十类坏输入/故障测试散落在 `fs_ops`/`atomic_file`/`db`/`workspace`/`tmp_cleanup` 等文件，缺少一套可重复执行的汇总套件；Linux 真实二进制 WebDriver E2E 仅有 3 条链路，未覆盖问答、引用回跳、撤回、设置、诊断、迁移与日志健康。

## 决策

1. **单元测试政策调整**：`Prompt.md` 第七节不再要求「用例数不得减少」，改为「全绿；运行时 ≥ 源码声明，超出须由 `each`/`for` 展开解释」。允许删除/合并仅限「只断言私有协作者 mock 调用次数/调用顺序、且同一行为已有行为级/契约级测试覆盖」的冗余用例；禁止删除缺陷回归（REG）、安全/权限、契约、导入金样、门禁测试、flaky 登记测试与属性测试；禁止改断言迁就实现。任何删除/合并逐条记入 CL-254（文件/用例/理由/替代覆盖）；无删除项时写明审计结论。
2. **UI 行覆盖门槛下线**：`vite.config.ts` 只删除 `src/ui/**` 的 `lines` 阈值（由 E2E 承担），保留 `kernel`/`services`/`adapters` 行 ≥ 90%、各层与整体分支 ≥ 80%、整体行 ≥ 80%、`src/ui/**` 分支 ≥ 80%、`WorkspaceView.tsx` 与 `pdf.ts` 行 ≥ 85%；`config/quality-gates.json` 现有键与值不变；不新增覆盖率排除文件（`ipc-bindings.generated.ts` 例外保持）；`docs/baselines/coverage.json` 仍为 98.41% 行 / 89.72% 分支，整体行 0 容差棘轮不变。
3. **确定性属性测试**：新增 devDependency `fast-check@5.0.1`（MIT，精确锁版），测试放 `tests/property/`，从公开层出口（`@kernel`/`@adapters`）导入；每个 `fc.assert` 固定 `seed` 与 `numRuns`（50–100），覆盖 `parseMarkdownDocument`、`chunkDocument`、`locateSnippet`、`parseNote ∘ serializeNote` 往返。若暴露真实缺陷则先补最小回归单测再做最小修复。
4. **故障注入 10 类套件**：新增 `scripts/test-fault-injection.mjs`（`pnpm test:fault-injection`）与门禁单测 `scripts/gates/fault-injection.test.mjs`。矩阵固定 10 类：0 字节、GBK+BOM、只读目录/权限、符号链接环、超长路径、磁盘满模拟、并发双写、移走的工作区、iCloud 占位、断电/崩溃半写；脚本在 `src-tauri` 逐锚点运行 `cargo test --locked <filter> -- --exact`，任一 filter 0 命中或失败退出 1，输出真实 `N passed`。测试隔离（`IsolatedConfigDir` 等）不变。
5. **真实二进制桌面端 E2E 20 项 / 6 会话**：`scripts/e2e-desktop/` 拆分为 `assertions.mjs` / `environment.mjs` / `flows.mjs` / `run.mjs`（单文件 ≤ 600 行），固定 6 个会话、20 条断言（RB-01～RB-20），覆盖导入/发布/问答/引用回跳/撤回/设置/诊断/完整性/旧配置迁移/数据库重建/重启持久化/日志健康。`node scripts/e2e-desktop/run.mjs --list` 不启动驱动/mock/应用即可列出清单并退出 0。每会话独立 `createSession` 冷启动；沿用 90s 单次建会话 / 120s 总等待、单命令 30s 超时、mock `closeAllConnections`；看门狗默认 15 分钟（`TOUCHSTONE_E2E_TIMEOUT_MS` 可覆盖），失败 2 秒后强制退出；`.github/workflows/ci.yml` 的 `e2e-desktop` job `timeout-minutes` 调为 30。`summary.json` 记录 `{ ok, failure, sessions: 6, assertionsTotal: 20, assertionsPassed, assertions }`，日志逐条 `PASS RB-xx` / `FAIL RB-xx`，失败保存会话截图与日志。
6. **测试选择器**：仅允许新增 `open-settings`（SettingsButton）、`chat-input`（Composer 输入框）、`rag-message`（RagPanel 消息 `<p>`）三个 `data-testid`（缺失才加，不改行为/样式/文案）；其余复用已有 testid；改动 `src/ui` 必须跑 `env -u CI pnpm test:e2e`（28 passed、视觉快照零差异）。
7. **门禁与基线同步**：`scripts/gates/e2e-desktop-harness.test.mjs` 扩展校验 `--list` 的 6 会话/20 条 ID 不重号、覆盖六类流程、看门狗与 CI timeout 数值、关键 testid 存在；`Prompt.md` 第七节同步单元测试数量、覆盖率四项实测、Rust 测试数，新增「桌面端 E2E（Linux）」行（如实写待 Linux CI 实跑）；`docs/06-TESTING.md` 增补故障注入套件与桌面端 E2E 20 项清单；ADR 0010 与 ADR 0064 追加修订指针。

## 桌面端 E2E 20 项清单（6 会话）

- Session 1 冷启动、导入、审核保存：RB-01 冷启动 `workspace-view`/`import-dropzone` 可见；RB-02 拖入 `桌面端验收.md` 后标题与覆盖率结论「通过」；RB-03 进入审核后 `note-row` 与磁盘 `workspace/library/*.md` 含「全量备份」；RB-04 打开笔记后 `publish-panel` 可见。
- Session 2 重启持久化、发布、检索、发布状态：RB-05 重启后 `note-row` 仍在；RB-06 发布成功含「发布成功」「文档命中 /docs」且状态「已发布」；RB-07 知识库搜索「备份」命中；RB-08 返回工作区打开笔记后 `note-publish` 含「RAG 已发布」。
- Session 3 问答、引用回跳、撤回：RB-09 提问「备份怎么做？」后答案含「每周做一次全量备份」；RB-10 点击 `citation-chip` 后 `citation-inspector` 含「桌面端验收」；RB-11 点击 `citation-open` 回到 `publish-panel` 且状态「已发布」；RB-12 撤回成功含「撤回成功」「已确认移出 /docs」且状态「已撤回」。
- Session 4 设置、RAG 状态、诊断、完整性：RB-13 `open-settings` 后模型面板可见、模型状态「已发现」、`llm-key-status` 含「已配置」；RB-14 `rag-test-connection` 后 `rag-message` 含「连接成功」；RB-15 诊断 `workspace-path` 含注入的临时工作区绝对路径、`diagnostics-index` 可见；RB-16 完整性报告可见且 `integrity-clean` 含「未发现不一致」。
- Session 5 旧配置迁移、数据库初始化、Markdown 重建：RB-17 旧版最小 5 键配置冷启动成功且 `workspace-view` 可见；RB-18 审核保存后 `state.db` 存在且 `node:sqlite` 只读查询含 `notes`/`schema_migrations` 表与 `0001_init.sql`；RB-19 重建数据库显示「已重建 1 篇笔记」「跳过 0 个文件」，关闭设置后 `note-row` 仍在。
- Session 6 重启收尾与日志健康：RB-20 重启后 `note-row` 与磁盘正文仍在，两工作区 `logs/touchstone.log` 无 `hasErrorLevelLine` 命中且无 `crash*.log`。
- 状态声明：本机 macOS 不支持 `tauri-driver`，**20 项断言待推送后 Linux CI `e2e-desktop` 实跑验证**；本机只验证 `--list`、语法、单测/门禁与静态选择器。

## 实测结果

- 属性测试：新增 `tests/property/test-pyramid.property.test.ts`（4 个用例 / 6 组 `fc.assert`，固定 `seed: 20261227`，`numRuns` 分别 80/60/100+80+30/60，覆盖 `parseMarkdownDocument`、`chunkDocument`、`locateSnippet`、`parseNote ∘ serializeNote`），未暴露生产缺陷；`pnpm test:unit` 252 文件 / 1750 用例全绿（声明 1740，`each` 展开 5 组）。
- 服务层审计：逐文件审计 `src/services/*.test.ts` 45 个文件（静态声明 374 条 `test(`），无整条用例删除/合并；删减 4 条纯 mock 调用次数断言（`diagnostics-service.test.ts` 3 条、`note-lifecycle.test.ts` 1 条），均有行为/契约断言替代覆盖；其余基于注入端口的用例断言端口入参/返回值或失败分支，保留；`window-service.test.ts` 虽是计数断言但为 9 行透传模块的唯一覆盖来源，删除会破坏整体行 0 容差棘轮，保留。清单见 CL-254。
- 故障注入：`pnpm test:fault-injection` 10 类 / 17 锚点全过（`fault-injection: ok (10 categories, 17 anchors, 17 passed)`）；门禁单测锁定矩阵与锚点。
- 单元测试与覆盖率：`pnpm test:unit` 252 文件 / 1750 用例；`pnpm test:coverage` 行 98.41% / 语句 96.59% / 函数 96.90% / 分支 89.73%；`pnpm gate:coverage-delta` 行 98.41% ≥ 基线 98.41%；`docs/baselines/coverage.json` 保持 98.41% / 89.72% 未改。`pnpm test:gates` 151 pass / 0 fail（新增 `e2e-desktop-harness.test.mjs` 与 `fault-injection.test.mjs` 用例）。
- 旧配置兼容最小修复：为让只含 5 个旧键的 `config.toml` 可冷启动（RB-17），给 `AppConfig.anythingllm_url` / `rag_workspace` 补 `serde(default)`（默认 `http://127.0.0.1:3001` / `rag2`，与既有默认一致），新增 Rust 测试 `minimal_legacy_config_only_five_keys_uses_existing_defaults`；`cargo test --locked` 289 passed；`pnpm gate:rust-coverage` 行 84.8949% ≥ 基线 84.7994%；`pnpm probe:launch:build` 5/5 PASS。
- 浏览器 E2E：因允许新增 3 个 `data-testid`（`open-settings`、`chat-input`、`rag-message`，不改行为/样式/文案），实跑 `env -u CI pnpm test:e2e` → 28 passed（12.1s），视觉快照零差异。
- 桌面端 E2E：`node scripts/e2e-desktop/run.mjs --list` 输出 6 会话 / 20 断言且不启动驱动/mock/应用；`node --check scripts/e2e-desktop/*.mjs` 通过；本机 macOS 不支持 `tauri-driver`，**20 项真实二进制断言待推送后 Linux CI `e2e-desktop` 实跑验证**。
- 全量校验：`pnpm check` 与 `pnpm check:full` 均 `[check] all steps passed`；`pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm install --frozen-lockfile`、`pnpm audit --prod/--dev --audit-level high`（仅既有 1 条 low）、`pnpm gate:file-size/deps/license/docs/adr/changelog/baseline/test-count/ipc/versions/rust-coverage` 均通过。

## 遗留项

- 真实二进制 20 项断言在 Linux CI 的实跑结果待验证（尤其问答流式等待与引用回跳、旧配置迁移、`node:sqlite` 在 CI Node 26 的可用性）；本机已验证 `node:sqlite` 在 Node 26.14 可用。
- 服务层未删除整条用例：45 个服务测试文件逐文件审计后，其余 mock 相关用例均断言注入端口入参/返回值或独特失败分支，整条删除会丢失行为/契约覆盖；审计结论与 4 条冗余调用次数断言清理见 CL-254。
- P1-4b 仍待用户拍板；P1-5 未开始。

# 06 · 测试治理

## 一、测试分层

| 层                            | 位置                                                                                                                                                                        | 工具                                  | 是否进 CI                                                                                                                                                                                                                                             |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| kernel 纯函数                 | `src/kernel/*.test.ts`（含 `src/kernel/rag/*` 切块/BM25/RRF/上下文/校验）                                                                                                   | Vitest                                | 是                                                                                                                                                                                                                                                    |
| 内置 RAG                      | `src/adapters/rag/builtin/*.test.ts`、`src/adapters/{memory,tauri}/rag-index.test.ts`、`src/services/{index,retrieval}-service.test.ts`、`src-tauri/src/rag_index/tests.rs` | Vitest + 假 HTTP/临时目录 + Rust 单测 | 是（嵌入/重排 mock HTTP、内存/临时索引、原子提交与回滚；不依赖 8010/3001 与真实模型端点）                                                                                                                                                             |
| services 用例                 | `src/services/*.test.ts`                                                                                                                                                    | Vitest + 内存适配器                   | 是                                                                                                                                                                                                                                                    |
| adapters                      | `src/adapters/**/*.test.ts`                                                                                                                                                 | Vitest + 临时目录/假 HTTP             | 是                                                                                                                                                                                                                                                    |
| 门禁脚本                      | `scripts/gates/*.test.mjs`                                                                                                                                                  | `node --test`                         | 是                                                                                                                                                                                                                                                    |
| 契约                          | `tests/contract/*.test.mjs`                                                                                                                                                 | `node --test`                         | 是                                                                                                                                                                                                                                                    |
| 导入金样                      | `fixtures/import/` + `tests/import/`                                                                                                                                        | Node                                  | 是（`pnpm test:import`：源夹具与 `expected/*.md` 的完整性、哈希锁定、口径断言；逐字对比由导入器测试调用 `tests/import/golden.mjs`；8 个复杂夹具在导入器测试内做结构不下降断言）                                                                       |
| 写作夹具                      | `fixtures/writing/` + `tests/wiring/writing-fixture.test.ts`                                                                                                                | Vitest + 假模型                       | 是（提示词包 YAML 与固定模型输出；默认测试不连 oMLX，验证提示词哈希与生成记录字段）                                                                                                                                                                   |
| UI                            | `src/ui/**/*.test.tsx`                                                                                                                                                      | Testing Library                       | 是                                                                                                                                                                                                                                                    |
| 装配级契约                    | `tests/wiring/*.test.{ts,tsx}`                                                                                                                                              | Vitest + 假桥/假 LLM                  | 是（发布装配链路与隔离烟雾 `isolated-smoke.test.ts`：对 HTTP 假 RAG 桥与假 LLM，临时文档目录，不碰 8010）                                                                                                                                             |
| 性质测试                      | `tests/property/*.test.ts`                                                                                                                                                  | Vitest + 固定种子随机                 | 是（解析器不抛错、文本不丢不超限、Markdown 结构确定、HTML 表格转换不炸）                                                                                                                                                                              |
| 视觉快照                      | `e2e/visual.spec.ts`（12 张：工作台浅/深色、阅读与大纲、审核态发布面板、液态玻璃浅/深色、设置外观/诊断、对话引用、命令面板、知识库视图、导入覆盖报告）                      | Playwright `toHaveScreenshot`         | 本机是；CI 跳过（平台字体渲染差异，CI 下用例提前 return），基线仅维护 darwin                                                                                                                                                                          |
| E2E                           | `e2e/*.spec.ts`                                                                                                                                                             | Playwright + 假宿主                   | 是（仅浏览器内内存适配器；Tauri IPC 真机 E2E 已按 ADR 0047 明确延期至 2027-03-31，由 `gate:ipc`、装配级契约、Rust 单测与人工烟雾补偿）                                                                                                                |
| 隔离烟雾（手动）              | `scripts/test-smoke-isolated.mjs` + 8011 隔离桥                                                                                                                             | Node                                  | 否（依赖本机 RAG2 工具路径，属人工烟雾；CI 由 `tests/wiring/isolated-smoke.test.ts` 的假桥版本兜底）                                                                                                                                                  |
| 真实二进制探针（手动/发布前） | `scripts/probe-launch.mjs`                                                                                                                                                  | Node 子进程 + `mkdtemp` 隔离目录      | 否（Linux CI 无 macOS 桌面；`pnpm probe:launch:build` 本地跑，S1~S5 验证冷启动（含 `[ERROR]` 级行判定、真实 IPC 与启动对账日志）/坏配置/只读工作区/单实例/工作区被移走；`check --probe` 与 `release:check:final` 接入，见 `scripts/probe/README.md`） |
| Rust                          | `src-tauri/**`                                                                                                                                                              | `cargo test`                          | 是（src-tauri 存在时）                                                                                                                                                                                                                                |
| Rust 覆盖率                   | `src-tauri/**`                                                                                                                                                              | `cargo llvm-cov`                      | 是（`gate:rust-coverage`）                                                                                                                                                                                                                            |

样式源码断言（`tests/config/material-css.test.ts`、`tests/config/tauri-config.test.ts`）经 `tests/config/styles-source.ts` 按 `src/styles/app.css` 的 `@import` 清单读取全部切片，不直接读旧单文件；切片与清单见 ADR 0065。

## 二、缺陷必须回填为回归用例

- 修缺陷前先写一个能复现的失败测试；测试名包含缺陷编号或一句话场景。
- 修复后该测试必须通过，并与修复同一次提交。
- 无法写成自动化的缺陷，必须在 `docs/ChangeLog.md` 说明原因、手工复现步骤与后续自动化计划。
- 没有回归用例的缺陷修复视为未完成。
- 宿主差异类缺陷（Tauri 窗口拖放、pdfjs worker、Rust 命令语义等）单测与 E2E 都看不到，只能靠 `pnpm tauri dev` 真机烟雾暴露；修完必须补一条能锁住契约的用例（适配器用例、Rust 用例或端口契约测试），并在 ChangeLog 记真实烟雾证据（CL-024 为三例）。

## 三、flaky 治理

- 发现不稳定用例，先在本机重复运行：`pnpm vitest run <file> --repeat=10`。
- 确认不稳定后，登记到 `docs/flaky.md`：用例、失败率、根因、负责人、到期日。
- 允许短期 `test.fails` 或隔离，但必须有到期日；到期未修则阻断发布。`pnpm gate:flaky` 自动扫描 `src/`、`tests/`、`e2e/` 中的 `test.skip/only/fixme/todo/fails`/`xtest`/`xit`/`xdescribe`：命中项按 `docs/flaky.md` 登记表里的「文件 > 用例名」匹配，只有未过期且状态不是「已修复」的才放行；未登记、已过期分别报 `SKIPPED_CASE` / `FLAKY_EXPIRED`。
- 禁止用 `test.skip`、删除断言、放宽阈值来"稳定"测试。
- 时间、随机数、网络、文件系统必须经端口注入；测试使用固定时钟与临时目录。
- 用例数守恒：`pnpm gate:test-count` 取 Vitest 的 `numTotalTests` 与 `testResults.length`，与 `src/`、`tests/` 里的 `test(`/`it(` 声明数、磁盘上的用例文件数比对；运行时少于声明、超出声明却没有 `each`/`for` 展开（`TEST_COUNT_DRIFT`），或被某个 project 漏收导致文件数不符（`TEST_FILE_DRIFT`）都退出 1。报告由 `test:unit`/`test:coverage` 顺带写入 `reports/vitest-report.json`，门禁优先复用（要求比所有用例文件都新），缺失或过期才自己重跑一遍，避免同一套单测在 `pnpm check` 里跑两遍。当前文件数与用例数不写进文档——以 `pnpm test:unit` / `pnpm test:coverage` / `pnpm gate:test-count` 的真实输出为准（手抄必然漂移）。

## 四、覆盖率

- kernel、services、adapters、ui 行覆盖率 ≥ 90%，整体 ≥ 80%；各层与整体分支覆盖率 ≥ 80%（`coverage.branchMinPct`，防止分支低位靠均值掩盖）；`src/adapters/importers/pdf.ts`、`src/ui/WorkspaceView.tsx` 单独行下限 85%（均配置在 `vite.config.ts` 的 `coverage.thresholds`）。
- 差量门：阈值唯一真源是 `Prompt.md` 第七节；实现读 `config/quality-gates.json` 的 `coverage.lineMaxDropPoints`（行，0）与 `coverage.maxDropPoints`（语句/函数/分支，0.5），取舍与反绕过见 ADR 0010。三处（本节 / ADR 0010 / config）对"行 0 容差、其余 0.5pp"必须一致。
- 基线在 M1 首次有领域代码后写入；之前基线为 0，仅记录不阻塞。
- 不得通过排除文件、合并文件、`/* v8 ignore */` 凑覆盖率。
- Rust 行覆盖率（独立门禁，2026-12-22 起与 JS 行指标同规则）：`pnpm gate:rust-coverage`（`cargo-llvm-cov` 0.9.4），相对 `docs/baselines/rust-coverage.json` 任何下降即失败（`coverage.rustMaxDropPoints=0`，ADR 0010 修订）；命令层胶水计入分母，不排除文件。
- 当前覆盖率不写进本节：唯一真源是 `docs/baselines/coverage.json` 与 `docs/baselines/rust-coverage.json`，实测口径以 `pnpm test:coverage`（JS）与 `pnpm gate:rust-coverage`（Rust）的输出为准；`pnpm gate:baseline` 会校验 `Prompt.md` 第七节与两份基线文件一致。行覆盖率单向棘轮、其余指标容差与基线抬升纪律以 ADR 0010 为准；任何"只改基线不补测试"的改动都必须在 ChangeLog 说明原因。

## 五、运行时版本

- Node 版本唯一来源 `.nvmrc`（26.14.0）；`package.json` 的 `engines` 与 CI 的 `node-version-file` 均跟随，禁止在 CI 硬编码其他版本。
- `pnpm gate:versions` 自动校验：`engines` 必须包含 `.nvmrc` 的版本、每个用了 `setup-node` 的工作流必须写 `node-version-file: .nvmrc` 且不得出现 `node-version:` 硬编码、当前 Node 必须与 `.nvmrc` 同主版本且不低于它；同时校验应用版本四处一致（`package.json` ↔ `src-tauri/tauri.conf.json` ↔ `src-tauri/Cargo.toml` 的 `[package].version` ↔ `docs/releases/<version>.md`）；不一致分别输出 `VERSION_DRIFT` 的 `NVMRC_*`/`ENGINES_*`/`CI_*`/`TAURI_VERSION_MISMATCH`/`CARGO_VERSION_MISMATCH`/`RELEASE_NOTES_MISSING` 并退出 1。`Cargo.toml` 的版本决定 `CARGO_PKG_VERSION`，也就是 `app_info` 与数据库 `settings.app_version` 对外报的值。`pnpm bootstrap` 用同一模块做前置校验，版本不对直接停。
- Rust 使用 `rust-toolchain.toml` 的 stable；`check:rust` 与 CI 均执行 `cargo clippy --all-targets -- -D warnings`，保证测试目标也被 lint。
- 依赖审计：CI quality job 在安装后跑 `pnpm audit --prod --audit-level high` 与 `pnpm audit --dev --audit-level high`（开发依赖也会进入构建链，同样按 high 阻断）；Rust job 在 `cargo test` 后跑 `cargo audit` 扫描 `Cargo.lock`，漏洞（vulnerability）阻断，unmaintained 警告记录但不阻断（当前仅 `chrono` 一条，暂无可用修复版本）。low/moderate 告警记录在 PR 描述里而不阻断；已知低危（`micromark-extension-math` 传递依赖的 `katex@0.16`）等待上游升级，不用强改 `overrides` 掩盖。依赖与 Actions 版本由 `.github/dependabot.yml` 按周（actions 按月）提 PR，升级 PR 同样要过 `pnpm check`。
- pnpm 版本唯一来源是 `package.json` 的 `packageManager` 字段；CI 的 `pnpm/action-setup@v6` 不写 `version` 输入，与 Node 版本同规矩，避免两处手抄漂移。

## 六、性能与资源门

阈值唯一来源是 `Prompt.md` 第七节；本表只记录测量方式与生效期，不另立数字。

| 指标             | 测量方式                            | 生效时间 | 说明                                                                                                                                                        |
| ---------------- | ----------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 构建时长         | `pnpm build` 输出                   | 现在     | 读取构建末端 `built in` 秒数；超阈值先定位新增模块                                                                                                          |
| 初始 JS / CSS    | `pnpm gate:bundle-size`             | 现在     | 自动门禁，超限 exit 1                                                                                                                                       |
| 导入器异步块     | `pnpm gate:bundle-size`             | M2       | 自动门禁，单个懒加载块上限见 `Prompt.md` 第七节                                                                                                             |
| 应用启动到可交互 | 发布前手工计时 + `performance.mark` | M3       | 无自动门禁，记录在发布说明                                                                                                                                  |
| 空闲内存         | `ps -o rss=` 采样 10 分钟           | M3       | 无自动门禁，人工记录                                                                                                                                        |
| RAG 检索 p95     | `pnpm perf:rag`（需 8010 在线）     | M3       | 人工脚本，超限时 exit 1 但不进 CI，也不做跨机数值棘轮（依赖本机服务与负载，数值记录在 `Prompt.md` 第七节与 `docs/benchmarks/`）；跑不通时发布说明写"未验证" |
| PDF 导入基准     | `pnpm bench:pdf`（需本机真实样本）  | M2       | 人工脚本，不在 CI；两引擎对比结果归档 `docs/benchmarks/results/`，判定口径见 `docs/benchmarks/pdf-engine-ab.md`                                             |

超过阈值先定位来源，再决定优化或立 ADR 调整；不得只改阈值。

## 六之三、Linux 桌面 WebDriver E2E（ADR 0064，已实施）

- 定位：补齐 ADR 0047 的 Linux 真实二进制桌面链路，覆盖命令层（导入原件与审核保存、发布/检索/撤回、重启持久化）；macOS 真机仍用启动探针 `scripts/probe-launch.mjs`（S1–S5）。
- 触发：已并入 `.github/workflows/ci.yml` 的 `e2e-desktop` 必需 job（与 `quality` / `rust` / `e2e` 并列）。PR 由触发矩阵在改动命中 `src-tauri/**`、`src/adapters/tauri/**`、`scripts/e2e-desktop/**` 或未命中规则回退全量时分派；push、定时与手动触发跑全量。原独立 `e2e-desktop.yml` 已删除。
- 运行：`pnpm test:e2e:desktop`（`node scripts/e2e-desktop/run.mjs`，零新增 npm 依赖，Node 22 内置 `fetch` 走 W3C WebDriver HTTP，`tauri-driver --port 4444` 驱动 `src-tauri/target/debug/touchstone`）。CI 步骤：`webkitgtk-webdriver`（26.04 镜像；旧镜像回退 `webkit2gtk-driver`）/`xvfb`/Tauri 依赖 → `cargo install tauri-driver --locked --version 0.1.5` → `pnpm tauri build --debug --no-bundle` → `xvfb-run -a pnpm test:e2e:desktop`，失败时上传 `reports/e2e-desktop/`（截图、`tauri-driver.log`、`run.log`、Touchstone 日志）。
- 隔离：临时目录通过 `TOUCHSTONE_WORKSPACE` / `TOUCHSTONE_CONFIG_DIR` / `TOUCHSTONE_LOG_DIR` 注入，写入独立 `config.toml`（`rag_engine = "builtin"`）与 `secrets.json`（假 key），不碰真实用户目录与生产库。
- Mock 服务：`scripts/e2e-desktop/mock-server.mjs` 在 `127.0.0.1:18765` 固定端口提供 `/v1/models`、`/v1/embeddings`（固定 16 维确定性向量）、`/v1/chat/completions`（JSON/SSE）与 `/health`，不依赖真实模型与外网。
- 三条链路：① 合成拖入临时 Markdown → 待审核 → 进入审核保存 → 工作台出现笔记；② 发布（断言成功含「文档命中 /docs」）→ 知识库检索「备份」命中 → 撤回（断言「已确认移出 /docs」与状态「已撤回」）；③ 结束会话后重启同一工作区，断言笔记与「已撤回」发布记录仍在。
- 超时与收尾（CL-247/CL-248）：单条 WebDriver 命令 30s 超时（`/status` 2s；建会话单次 90s、整体等 120s，覆盖 CI 实测约 30～33 秒的冷启动），mock 服务 `close()` 调 `server.closeAllConnections()` 不等待应用 keep-alive 连接，脚本 8 分钟整体看门狗（`TOUCHSTONE_E2E_TIMEOUT_MS` 可调）与失败后 2s 强制退出，`ci.yml` job `timeout-minutes: 25`；回归测试 `scripts/gates/e2e-desktop-harness.test.mjs`。
- 当前状态：方案 A 独立 workflow 实跑 run 51963416203（`0363dbc`）三条链路全绿；CL-246 已把 job 并回 `ci.yml` 必需检查并同步触发矩阵、删除独立 workflow；并回后最终 `ci` run 51969279279（`f0b388d`）全绿（`dispatch`/`quality`/`rust`/`e2e`/`e2e-desktop`/`rag-regression-schema` 均 success，`e2e-desktop` 三链路通过后正常退出并上传 artifact）。本机 `pnpm test:e2e:desktop` 在 macOS 不可跑（`tauri-driver` 不支持 macOS），以 Linux CI 结果为准；完整记录见 ADR 0064。

## 六之二、`pnpm check` 的边界

- 门禁顺序的单一来源是 `scripts/check.mjs`：`pnpm check` 跑全部 web 步骤 + `check:rust`；`pnpm check:full`（`node scripts/check.mjs --coverage`）在本地补跑 `test:coverage` 与 `gate:coverage-delta`，等价 CI quality 的 Web 部分；CI quality job 跑 `node scripts/check.mjs --ci`（用 `test:coverage` 取代 `test:unit`，另加 `gate:coverage-delta`，不含 Rust，Rust 由独立 job 跑）；`node scripts/check.mjs --rust-only` 只跑 Rust。两条路径都只跑一次单测：`gate:test-count` 复用 `test:unit`/`test:coverage` 写出的 `reports/vitest-report.json`，仅在报告缺失或早于任一用例文件时重跑。本地没带 `--coverage` 时，`check.mjs` 在结尾打印"未跑覆盖率与棘轮"的提示，避免把"本地全绿"当成"CI 会绿"。
- web 步骤：format / lint（typescript-eslint type-aware + react-hooks）/ typecheck / `gate:versions` / `gate:deps` / `gate:file-size` / `gate:docs` / `gate:license` / `gate:adr` / `gate:changelog` / `gate:flaky` / `gate:ipc` / `gate:reg` / `test:gates` /（本地 `test:unit`；`--ci` 时 `test:coverage`、`gate:coverage-delta`）/ `gate:test-count` / `test:import` / `test:contract` / `test:rag-regression` / build / `gate:bundle-size` / `gate:baseline` / `release:check`，最后 `check:rust`。其中 `release:check` 按日常口径跑（版本同源、发布说明存在、覆盖率不低于基线、最近一次 RAG/答案级评测与豁免判定），不再是"发布前另跑"；`gate:baseline` 在 build 之后跑，把 `Prompt.md` 第七节的数字与 `docs/baselines/*.json`、`dist/` 体积、源码用例声明数逐项比对，任一项不符输出 `BASELINE_DRIFT` 并退出 1；体积一项按规格值的 1%（CSS 2%，且不低于 2048 B / 0.06 kB）留容差，用来吸收 macOS 与 Linux 构建产物几 KB 的差异，几十 KB 级的"规格整列过期"仍会被拦住。
- `release:check` 的覆盖率与基线断言不再静默：缺少 `coverage/coverage-summary.json` 时日常口径打印 `release-check: WARN`，`--release` 口径直接阻断；`docs/baselines/*.json` 缺失或损坏一律按失败处理（`gate:baseline`、`gate:coverage-delta` 同口径）。
- **`pnpm check` 不包含**：`test:e2e`、`gate:rust-coverage`、`test:rag-regression --live`、`test:answer-eval --live`。这些属发布级或需真实桥的检查，发布前按 `docs/07-RELEASE.md §二` 单独跑；CI quality job 通过 `--ci` 已覆盖 JS 覆盖率三项，E2E 由独立 job 跑（视觉快照在 CI 跳过）。
- 答案级评测：`pnpm test:answer-eval` 离线校验金标 schema 与判分逻辑；`--live` 需要 RAG 桥 8010，指标 `rag.answerMin=0.8`（答案组满足率）、`citationHitMin=0.85`（引用命中率），阈值在 `config/quality-gates.json`，报告写 `reports/rag-answer-eval.json` 并追加 `docs/baselines/rag-answer-history.jsonl`（每行带 `status` 与阈值）；`release:check` 与检索历史对称判定：最近一次 passed 必须达标，最新一条失败需五字段豁免。
- 触发矩阵：`pnpm trigger:matrix`（`scripts/trigger-matrix.mjs`）按 `docs/08-RAG-REGRESSION.md §七` 把 `git diff --name-only HEAD` 与未跟踪文件映射为必须重跑的命令；支持 `--base <ref>`、`--files a,b` 与 `--dispatch`。本地仅提示；PR 的 CI `dispatch` job 用 `--dispatch` 强制分派 `quality` / `rust` / `e2e` / `e2e-desktop`，未命中规则回退全量；`src-tauri/**`、`src/adapters/tauri/**` 与 `scripts/e2e-desktop/**` 额外分派 `e2e-desktop`（`ciJobs` 仅用于 CI 分派，不进入本地必须重跑清单）。
- 不得用"`pnpm check` 全绿"宣称"可发布"：`release:check:final`（含 ChangeLog 版本串、发布说明占位符/提交号/SHA-256/桌面产物存在性、`builtin` 引擎 live 证据）仍需单独跑。

## 七、测试隔离

- 默认测试不访问 3000/8010/8000；需要真实服务的测试标记为 `live`，只在 `pnpm test:live` 或隔离烟雾中运行。
- 真实发布链路只在 8011 隔离桥 + 临时文档目录中跑。
- 测试前后核对生产 `custom-documents` 的文件数与总字节数不变。

## 八、里程碑验收判定命令

各里程碑验收判定表随里程碑维护，M2 的验收判定表已搬回 `Plan.md` 的 M2 小节（避免测试文档与里程碑文档两处漂移）。其他里程碑的判定命令写在各自 `Plan.md` 小节与当前 `docs/reviews/` 评审记录里；验收结论必须来自真实命令输出，不得写成绿色占位。

# 06 · 测试治理

## 一、测试分层

| 层            | 位置                                 | 工具                      | 是否进 CI                                                                                                                                                                       |
| ------------- | ------------------------------------ | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| kernel 纯函数 | `src/kernel/*.test.ts`               | Vitest                    | 是                                                                                                                                                                              |
| services 用例 | `src/services/*.test.ts`             | Vitest + 内存适配器       | 是                                                                                                                                                                              |
| adapters      | `src/adapters/**/*.test.ts`          | Vitest + 临时目录/假 HTTP | 是                                                                                                                                                                              |
| 门禁脚本      | `scripts/gates/*.test.mjs`           | `node --test`             | 是                                                                                                                                                                              |
| 契约          | `tests/contract/*.test.mjs`          | `node --test`             | 是                                                                                                                                                                              |
| 导入金样      | `fixtures/import/` + `tests/import/` | Node                      | 是（`pnpm test:import`：源夹具与 `expected/*.md` 的完整性、哈希锁定、口径断言；逐字对比由导入器测试调用 `tests/import/golden.mjs`；8 个复杂夹具在导入器测试内做结构不下降断言） |
| UI            | `src/ui/**/*.test.tsx`               | Testing Library           | 是                                                                                                                                                                              |
| E2E           | `e2e/*.spec.ts`                      | Playwright + 假宿主       | 是（M1 起；仅浏览器内内存适配器，Tauri IPC 出口豁免到 M3，见 `Plan.md` M2 手工烟雾口径）                                                                                        |
| 隔离烟雾      | 临时工作区 + 8011 隔离桥             | Node                      | M3 接入；不提供绿色占位                                                                                                                                                         |
| Rust          | `src-tauri/**`                       | `cargo test`              | 是（src-tauri 存在时）                                                                                                                                                          |
| Rust 覆盖率   | `src-tauri/**`                       | `cargo llvm-cov`          | 是（`gate:rust-coverage`）                                                                                                                                                      |

## 二、缺陷必须回填为回归用例

- 修缺陷前先写一个能复现的失败测试；测试名包含缺陷编号或一句话场景。
- 修复后该测试必须通过，并与修复同一次提交。
- 无法写成自动化的缺陷，必须在 `docs/ChangeLog.md` 说明原因、手工复现步骤与后续自动化计划。
- 没有回归用例的缺陷修复视为未完成。
- 宿主差异类缺陷（Tauri 窗口拖放、pdfjs worker、Rust 命令语义等）单测与 E2E 都看不到，只能靠 `pnpm tauri dev` 真机烟雾暴露；修完必须补一条能锁住契约的用例（适配器用例、Rust 用例或端口契约测试），并在 ChangeLog 记真实烟雾证据（CL-024 为三例）。

## 三、flaky 治理

- 发现不稳定用例，先在本机重复运行：`pnpm vitest run <file> --repeat=10`。
- 确认不稳定后，登记到 `docs/flaky.md`：用例、失败率、根因、负责人、到期日。
- 允许短期 `test.fails` 或隔离，但必须有到期日；到期未修则阻断发布。
- 禁止用 `test.skip`、删除断言、放宽阈值来"稳定"测试。
- 时间、随机数、网络、文件系统必须经端口注入；测试使用固定时钟与临时目录。
- 用例数守恒：`pnpm gate:test-count` 跑一遍 Vitest 取 `numTotalTests`，与 `src/`、`tests/` 里的 `test(`/`it(` 声明数比对；运行时少于声明、或超出声明却没有 `each`/`for` 展开，输出 `TEST_COUNT_DRIFT` 并退出 1。当前文件数与用例数不写进文档——以 `pnpm test:unit` / `pnpm test:coverage` / `pnpm gate:test-count` 的真实输出为准（手抄必然漂移）。

## 四、覆盖率

- kernel 与 services 行覆盖率 ≥ 90%，整体 ≥ 80%。
- 差量门：阈值唯一真源是 `Prompt.md` 第七节；实现读 `config/quality-gates.json` 的 `coverage.lineMaxDropPoints`（行，0）与 `coverage.maxDropPoints`（语句/函数/分支，0.5），取舍与反绕过见 ADR 0010。三处（本节 / ADR 0010 / config）对"行 0 容差、其余 0.5pp"必须一致。
- 基线在 M1 首次有领域代码后写入；之前基线为 0，仅记录不阻塞。
- 不得通过排除文件、合并文件、`/* v8 ignore */` 凑覆盖率。
- Rust 行覆盖率（独立门禁，2026-12-22 起与 JS 行指标同规则）：`pnpm gate:rust-coverage`（`cargo-llvm-cov` 0.9.4），相对 `docs/baselines/rust-coverage.json` 任何下降即失败（`coverage.rustMaxDropPoints=0`，ADR 0010 修订）；命令层胶水计入分母，不排除文件。
- 当前覆盖率不写进本节：唯一真源是 `docs/baselines/coverage.json` 与 `docs/baselines/rust-coverage.json`，实测口径以 `pnpm test:coverage`（JS）与 `pnpm gate:rust-coverage`（Rust）的输出为准；`pnpm gate:baseline` 会校验 `Prompt.md` 第七节与两份基线文件一致。行覆盖率单向棘轮、其余指标容差与基线抬升纪律以 ADR 0010 为准；任何"只改基线不补测试"的改动都必须在 ChangeLog 说明原因。

## 五、运行时版本

- Node 版本唯一来源 `.nvmrc`（26.14.0）；`package.json` 的 `engines` 与 CI 的 `node-version-file` 均跟随，禁止在 CI 硬编码其他版本。
- `pnpm gate:versions` 自动校验：`engines` 必须包含 `.nvmrc` 的版本、每个用了 `setup-node` 的工作流必须写 `node-version-file: .nvmrc` 且不得出现 `node-version:` 硬编码、当前 Node 必须与 `.nvmrc` 同主版本且不低于它；同时校验应用版本四处一致（`package.json` ↔ `src-tauri/tauri.conf.json` ↔ `src-tauri/Cargo.toml` 的 `[package].version` ↔ `docs/releases/<version>.md`）；不一致分别输出 `VERSION_DRIFT` 的 `NVMRC_*`/`ENGINES_*`/`CI_*`/`TAURI_VERSION_MISMATCH`/`CARGO_VERSION_MISMATCH`/`RELEASE_NOTES_MISSING` 并退出 1。`Cargo.toml` 的版本决定 `CARGO_PKG_VERSION`，也就是 `app_info` 与数据库 `settings.app_version` 对外报的值。`pnpm bootstrap` 用同一模块做前置校验，版本不对直接停。
- Rust 使用 `rust-toolchain.toml` 的 stable；`check:rust` 与 CI 均执行 `cargo clippy --all-targets -- -D warnings`，保证测试目标也被 lint。
- 依赖审计：CI quality job 在安装后跑 `pnpm audit --prod --audit-level high`，high 及以上告警直接红；依赖与 Actions 版本由 `.github/dependabot.yml` 按周（actions 按月）提 PR，升级 PR 同样要过 `pnpm check`。审计只覆盖生产依赖，low/moderate 记录在 PR 描述里而不阻断。
- pnpm 版本唯一来源是 `package.json` 的 `packageManager` 字段；CI 的 `pnpm/action-setup@v6` 不写 `version` 输入，与 Node 版本同规矩，避免两处手抄漂移。

## 六、性能与资源门

阈值唯一来源是 `Prompt.md` 第七节；本表只记录测量方式与生效期，不另立数字。

| 指标             | 测量方式                            | 生效时间 | 说明                                               |
| ---------------- | ----------------------------------- | -------- | -------------------------------------------------- |
| 构建时长         | `pnpm build` 输出                   | 现在     | 读取构建末端 `built in` 秒数；超阈值先定位新增模块 |
| 初始 JS / CSS    | `pnpm gate:bundle-size`             | 现在     | 自动门禁，超限 exit 1                              |
| 导入器异步块     | `pnpm gate:bundle-size`             | M2       | 自动门禁，单个懒加载块上限见 `Prompt.md` 第七节    |
| 应用启动到可交互 | 发布前手工计时 + `performance.mark` | M3       | 无自动门禁，记录在发布说明                         |
| 空闲内存         | `ps -o rss=` 采样 10 分钟           | M3       | 无自动门禁，人工记录                               |
| RAG 检索 p95     | `pnpm perf:rag`（需 8010 在线）     | M3       | 有人工脚本，不在 CI；跑不通时发布说明写"未验证"    |

超过阈值先定位来源，再决定优化或立 ADR 调整；不得只改阈值。

## 六之二、`pnpm check` 的边界

- `pnpm check` 覆盖 19 步（format / lint / typecheck / 6 个门禁 / 门禁用例 / 单测 / 用例数 / 导入 / 契约 / RAG 离线 / build / bundle / baseline / `release:check` / Rust），其中 `release:check` 按日常口径跑（版本同源、发布说明存在、覆盖率不低于基线、最近一次 RAG 与豁免判定），不再是"发布前另跑"；`gate:baseline` 在 build 之后跑，把 `Prompt.md` 第七节的数字与 `docs/baselines/*.json`、`dist/` 体积、源码用例声明数逐项比对，任一项不符输出 `BASELINE_DRIFT` 并退出 1；体积一项按规格值的 1%（CSS 2%，且不低于 2048 B / 0.06 kB）留容差，用来吸收 macOS 与 Linux 构建产物几 KB 的差异，几十 KB 级的"规格整列过期"仍会被拦住。
- `release:check` 的覆盖率断言不再静默：缺少 `coverage/coverage-summary.json` 时日常口径打印 `release-check: WARN`，`--release` 口径直接阻断。
- **不包含**：`test:coverage`、`gate:coverage-delta`、`test:e2e`、`gate:rust-coverage`。这四条属发布级门禁，发布前必须按 `docs/07-RELEASE.md §二` 单独跑；CI 的 quality 与 rust job 会跑 coverage 三项，E2E 由独立 job 跑。
- 不得用"`pnpm check` 全绿"宣称"可发布"：`release:check:final`（含 ChangeLog 版本串与更严口径）仍需单独跑。

## 七、测试隔离

- 默认测试不访问 3000/8010/8000；需要真实服务的测试标记为 `live`，只在 `pnpm test:live` 或隔离烟雾中运行。
- 真实发布链路只在 8011 隔离桥 + 临时文档目录中跑。
- 测试前后核对生产 `custom-documents` 的文件数与总字节数不变。

## 八、里程碑验收判定命令

M2 的四条准入标准只认命令结论，不认"看起来没问题"。M2 开工前按下表记录真实状态，不允许写成绿色占位：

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

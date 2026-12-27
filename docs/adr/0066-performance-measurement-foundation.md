# ADR 0066 性能实测底盘：release 四指标口径、合成语料与预算门禁

- 状态：已实施
- 日期：2026-12-27
- 关联：《砚-成熟化方案-0.5到1.0》P1-4、ADR 0045、ADR 0065、CL-251

## 背景

P1-4a 之前只有零散手工数字：debug 构建热启动 0.51–0.53 s、10 万块真实嵌入 `loadMs`
3,016 ms（已微超 3,000 ms）、10 万块 Node 桥 p95 175.1 ms、2,741 块默认 RRF p95 48.0 ms。
测量口径、构建类型与语料来源不一致，无法在同一基线上复核，也没有任何门禁阻止口径漂移。
本任务只建立可重复的测量底盘、量出真数、回填规格，不做检索或加载优化，不改任何既有阈值。

## 决策

### 四项指标口径与预算

| 编号 | 指标                | 口径定义                                                                                                      | 命令                    | 预算    |
| ---- | ------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------- | ------- |
| M1   | 冷启动到可交互      | release `.app`、空隔离工作区；外部单调时钟从 `spawn` 到日志出现 `IPC 就绪：config_load`；5 样本取中位数       | `pnpm perf:launch`      | 2000 ms |
| M2   | 首屏渲染（代理）    | `dist/` 经 `vite preview` 在 Chromium 新 context 冷缓存从导航到 `[data-testid="nav-chat"]` 可见；3 轮取中位数 | `pnpm perf:first-paint` | 500 ms  |
| M3   | 索引加载（10 万块） | release 应用真实加载 100,000 块 × 1024 维合成索引，取 `RagIndexStatus.loadMs`；3 个新进程取中位数             | `pnpm perf:index-load`  | 3000 ms |
| M4   | 检索 p95（10 万块） | 内置桥只读加载同一合成索引 + 合成查询嵌入，默认 RRF（`rag_rerank=false`、topK 8 / pool 40），20 轮 p95        | `pnpm perf:retrieval`   | 800 ms  |

预算单一来源是 `config/quality-gates.json` 的 `perf` 段（`coldStartMs`、`firstPaintMs`、
`indexLoad100kMs`、`retrievalP95_100kMs`、`retrievalRounds`、`corpusChunks`、`corpusDim`、`corpusDocs`）。
`scripts/gates/docs.mjs` 的 `checkThresholdText` 从 `config.perf` 动态拼出四个阈值 token，
要求 `Prompt.md` 第七节出现「启动 ≤ 2000 ms」「首屏渲染 ≤ 500 ms」「索引加载 ≤ 3000 ms」
「检索 p95 ≤ 800 ms」，缺任一即 `THRESHOLD_MISSING`。

### 墙钟不做 CI 硬门禁

墙钟受共享 runner 负载、磁盘缓存与平台调度影响，无法作为确定性 CI 阻断条件。因此：

- `pnpm perf:foundation` 只负责出证并落 `docs/benchmarks/results/<date>-perf-foundation.json`；
- `pnpm perf:check` 在本地按预算判定，全部达标退出 0、任一 `over` 退出 1、结构不合法退出 2；
- 进 CI 与 `test:gates` 的只有确定性门禁：`config.perf` 四项预算等于规格、`Prompt.md` 阈值文案齐全、
  最新结果 JSON 的 schema / 正数观测值 / `budgetMs` / `verdict` 一致性且不含 `/Users/` 绝对路径；
- `pnpm check` 不接入任何 `perf:*` 步骤，`scripts/check.mjs` 保持无墙钟步骤。

### 合成 10 万块语料

`scripts/perf-corpus.mjs` 默认写 `.touchstone-bench/perf-100k/`（已 gitignore，不入库），
规模 500 篇 × 200 节 = 100,000 块、`dim=1024`，输出 `.touchstone/index/` 三件套
（`manifest.json`、`chunks.jsonl`、`vectors.bin`），同一目录同时供 release 应用与内置桥复用。
向量由固定种子 LCG 生成 1024 维后 L2 归一化（脚本与桥共用 `scripts/bench/synthetic-embed.mjs`），
不依赖真实嵌入模型；块 ID 按 `docId:序号:文本` 的 FNV-1a 64，`chunkConfig` 指纹与 manifest 校验
对齐 `src/kernel/rag/manifest.ts` 与 `src-tauri/src/rag_index.rs`，生成后复算指纹自检。

边界：

- M4 的 p95 只覆盖内置检索段，不含真实嵌入模型耗时（查询嵌入是确定性哈希向量）；
- Node 桥加载 `chunks.jsonl` / `vectors.bin` 后走 TS 内存向量全扫描，**不等于应用内 Rust 向量扫描**，
  只用于同口径的可重复对比，不冒充应用内端到端延迟；
- M2 是 Chromium 代理而非 macOS WKWebView 实测（WKWebView 无 Playwright CDP 可附着），
  只衡量前端构建产物的首屏到主壳可见；
- M1 从 `spawn` 起算，不包含未签名包首次双击的 Gatekeeper 校验；隔离工作区为空库，无模型调用。

### 超预算记账与后续路径

任一项超预算如实写 `verdict: "over"`，不改预算、不挑样本、不删样本；`perf-check` 仍会失败退出 1，
但 `perf:foundation` 记录证据优先仍退出 0。后续优化候选（另立任务，本任务不做）：ADR 0045 的
HNSW 或更快的索引加载方式（若 M3 超预算）；检索算法/排序改进另在 P1-4b 评估。

## 影响与取舍

- Rust 唯一生产改动是 `TOUCHSTONE_PERF_INDEX_LOAD == "1"` 门控的启动钩子：默认零行为零日志，
  命中时复用 `rag_index_status` 的 `status_in` 加载路径并记 `perf_index_load chunks=… dim=… loadMs=…`。
- 内置桥新增 `--index-dir` 与 `--synthetic-embed`，不带新参数时行为不变，`pnpm rag:bridge` /
  `pnpm perf:rag` 默认输出与默认档位保持原样。
- 墙钟结果不构成发布阻断门禁，发布前由人工跑 `pnpm perf:foundation && pnpm perf:check` 留证。

## 回退

删除新增的 `scripts/perf-*.mjs`、`scripts/bench/` 与 `perf:*` npm 脚本，撤销
`rag-builtin-bridge.mjs` 的 `--index-dir` / `--synthetic-embed` 扩展与 Rust 启动钩子，
移除 `config/quality-gates.json` 的 `perf` 段与 `Prompt.md` 第七节新增行，删除本 ADR 与结果 JSON。

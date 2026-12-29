# 性能实测底盘与基线（ADR 0066，P1-4a）

> 记录时间：2026-12-27（CL-251）。环境：macOS 27.3，Apple M5（32 GB），Node v26.14.0，release 0.5.0，
> 提交 `8060b43`（工作区含本任务未提交改动）。结果 JSON：
> [`results/2026-12-27-perf-foundation.json`](./results/2026-12-27-perf-foundation.json)。预算单一来源：
> `config/quality-gates.json` 的 `perf` 段；阈值的唯一规格仍是 `Prompt.md` 第七节。

## 1. 四项指标与实测数值

| 指标                             | 预算    | 实测（中位数 / p95） | 样本                                                                    | verdict | 口径摘要                                                                                                             |
| -------------------------------- | ------- | -------------------- | ----------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------- |
| M1 启动到可交互                  | 2000 ms | 560.9 ms             | 517.3 / 560.9 / 550.1 / 578.3 / 619.9 ms                                | pass    | release `.app`、空隔离工作区；外部单调时钟从 `spawn` 到日志出现 `IPC 就绪：config_load`；5 次取中位数                |
| M2 首屏渲染（Chromium 代理）     | 500 ms  | 91.6 ms              | 118.3 / 91.6 / 88.7 ms                                                  | pass    | `dist/` 经 `vite preview` 在 Chromium 新 context（冷缓存）从导航到 `[data-testid="nav-chat"]` 可见；3 轮取中位数     |
| M3 索引加载（10 万块）           | 3000 ms | 129 ms               | 129 / 129 / 128 ms                                                      | pass    | release 应用真实加载 100,000 块 × 1024 维合成索引，取 `RagIndexStatus.loadMs`；3 个新进程取中位数                    |
| M4 检索 p95（10 万块，默认 RRF） | 800 ms  | p95 161.1 ms         | min 117.5 / avg 174.6 / max 1021.6 ms（首轮冷启）；20 轮 p95 = 161.1 ms | pass    | 内置桥只读加载预建索引 + 合成查询嵌入，默认 `rag_rerank=false`、topK 8 / pool 40，`scripts/perf-rag.mjs` 20 轮取 p95 |

全部四项均 ≤ 预算（`pnpm perf:check` 输出 `PASS 4/4 项均在预算内`），不需动用 ADR 0045 的 HNSW 备选路径。

## 2. 合成语料参数（不入库、脚本定型）

- 位置：`.touchstone-bench/perf-100k/`（已 gitignore）；输出 `.touchstone/index/{manifest.json,chunks.jsonl,vectors.bin}`。
- 规模：500 篇 × 200 节 = 100,000 块，`dim=1024`；`vectors.bin` 409,600,000 B（390.6 MB），`chunks.jsonl` 38,957,240 B（37.2 MB），`manifest.json` 104,157 B，合计 427.9 MB。
- 向量：固定种子 LCG 生成 1024 维后 L2 归一化（`scripts/bench/synthetic-embed.mjs`），抽样向量模长 1.000000；生成后 manifest 指纹复算一致（`fingerprint=645aed4ff951ab84`）。
- 校验：`manifest.json` 字段对齐 `src/kernel/rag/manifest.ts` 与 `src-tauri/src/rag_index.rs`（version=1、chunkCount/docCount/dim/chunkConfig/docs），写 10 万块到临时索引后由 release 应用真实加载验证。
- 语料可覆盖复现：`pnpm perf:corpus --force`；参数由 `config/quality-gates.json` 的 `perf.corpusChunks/corpusDim/corpusDocs` 对齐。

## 3. 复现命令

```bash
pnpm perf:corpus                 # 生成 .touchstone-bench/perf-100k（默认，已 gitignore）
pnpm tauri build                 # 产出 release 二进制（M1/M3 需要）
pnpm build                       # 产出 dist/（M2 需要）
pnpm perf:foundation             # 串行跑 M1–M4，写 docs/benchmarks/results/<date>-perf-foundation.json
pnpm perf:check                  # 按 config/quality-gates.json 的 perf 预算判定，PASS 退出 0 / OVER 退出 1 / 结构不合法退出 2
```

单项也可单独跑：`pnpm perf:launch`、`pnpm perf:first-paint`、`pnpm perf:index-load`、`pnpm perf:retrieval`；
`pnpm perf:foundation --only=launch,retrieval` 仅跑子集且不写结果文件（避免残缺结果混入最新基线判定）。

## 4. 口径与边界

- **说明口径**：M1–M4 为「本机 Apple M5 + 隔离临时工作区/临时端口」实测；墙钟随机器与负载变化，不做 CI 硬门禁，
  只进入 `pnpm perf:check` 与发布前人工判读；进 `test:gates` 的只有预算配置、`Prompt.md` 阈值 token 与结果 JSON 结构合法性。
- **M2 是 Chromium 代理，不是 macOS WKWebView 实测**：release `.app` 运行在系统 WKWebView，Playwright 无法用 CDP 附着；
  M2 用同一份 `dist/` 在 Chromium 新 context 冷启动量到主壳可见，只衡量前端首屏产物，不代表应用内 WebView 渲染耗时。
- **M4 是 Node 内置桥口径**：只覆盖内置检索段（BM25 + 向量全扫描 + 默认融合），查询嵌入用确定性哈希向量、不调用真实模型；
  Node 桥加载三件套后走 TS 内存向量全扫描，不等同应用内 Rust 向量扫描，不冒充应用内端到端延迟。
- **M1 从 `spawn` 起算**：不含未签名包首次双击的 Gatekeeper 校验；隔离工作区为空库，无模型调用；日志轮询间隔 5ms。
- **M3 只读语料**：通过临时工作区内的 `.touchstone/index` 符号链接读取同一语料，测量前后核对语料文件 size/mtime 与目录项不变。
- **历史数字与新基线**：`docs/benchmarks/rag-builtin.md` §5.2 的 3016 ms 是真实嵌入语料首次加载的历史记录，
  本次 129 ms 是同一 10 万块规模的合成语料平坦加载口径（Apple M5 本机、文件页缓存热）；两套数字口径不同，
  **后续以本文件与 `results/*-perf-foundation.json` 为准**，历史表不改写。检索 p95 同理：历史 175.1 ms 与本次 161.1 ms 均在 800 ms 内，
  差异来自环境与语料分布，不构成口径矛盾。
- **未测项**：空闲内存（按设计保留既有手工记录，未纳入本脚本）；真实 WKWebView 首屏；真实嵌入模型端到端延迟。

### 复测记录（2026-12-29，CL-332；CL-339 按 `c9bce06`、CL-343 按 `8ce34d6`、CL-345 按 `2b1d238` 复测并覆盖结果文件）

- 有效代码提交：`2b1d238`；环境：Apple M5 / macOS 27.3 / Node v26.14.0；语料：`pnpm perf:corpus` 合成 100000 块 / 1024 维 / 500 文档（指纹 `645aed4ff951ab84`，指纹复算一致）。
- 被测二进制：`pnpm tauri build` 产出的 release 二进制（打包末段因本机未配置 `TAURI_SIGNING_PRIVATE_KEY` 报签名错误，不影响二进制与测量）。
- 结果文件：`docs/benchmarks/results/2026-12-29-perf-foundation.json`。

| 指标                      | 实测                | 预算    | 判定 |
| ------------------------- | ------------------- | ------- | ---- |
| launch（冷启动中位）      | 571.9 ms（5 样本）  | 2000 ms | PASS |
| first-paint（中位）       | 85.3 ms（3 样本）   | 500 ms  | PASS |
| index-load（10 万块中位） | 129.0 ms（3 样本）  | 3000 ms | PASS |
| retrieval（10 万块 p95）  | 210.6 ms（20 样本） | 800 ms  | PASS |

`pnpm perf:check` → `PASS 4/4 项均在预算内`（退出码 0）。

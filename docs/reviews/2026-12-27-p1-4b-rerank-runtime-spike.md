# 2026-12-27 · P1-4b 本地重排运行时候选评估（spike，待拍板）

> 定位：**限时 spike 证据，不是实现**。本轮不接产品、不改 `src/**` 默认行为、不改阈值/默认档位/金样/语料、不新增生产依赖。
> 状态：**建议 no-go**（待用户拍板）；默认继续 `rag_engine=builtin`、`rag_rerank=false`、`rankMode=fast`。
> 环境：Apple M5（10 核）/ 32 GB / macOS 27.3；Node v26.14.0；Python 3.12.16（uv venv，`onnxruntime 1.23.2` + `transformers 4.57.1`，无 torch）。
> 语料：120 篇 / 2741 块 / 1024 维（`tests/fixtures/rag2/corpus.lock.json` 已校验），嵌入 `bge-m3-mlx-4bit`（本机 oMLX，`TOUCHSTONE_LLM_API_KEY` 鉴权，key 未写入仓库）。
> 题库：`tests/fixtures/rag2/gold_set_v3.json` 60 题（fact 30 / multi 12 / bait 8 / refuse 10），未删题、未改口径。

## 1. 结论（先行）

**建议 no-go**：两个候选在「质量」与「延迟」两条硬门槛上均未同时达标，且差距是数量级的。

- C1（`bge-reranker-v2-m3` ONNX INT8，CPU）：完整候选池 fact hit@8 **0.9333（28/30）**，距 0.95 差 1 题；端到端 p95 **44.0 s**，是 800 ms 预算的 **55 倍**。剩余 miss 仅 `F04,F08`（均为期望英文原版/金样口径类）。
- C2（`mmarco-mMiniLMv2-L12-H384-v1` ONNX qint8 arm64，CPU）：完整池 fact hit@8 **0.8667（26/30）**；端到端 p95 **5.84 s**（7.3 倍预算）。即使压到 24 篇候选，hit 掉到 **0.7667**、p95 仍 **2.77 s**。
- 结论不依赖 10 万块规模：重排成本随候选文档数（本 spike 最高 80/调用 × 每问约 2 次调用）线性增长；2741 块下最快可行截断档（C2 cap24）已 2.77 s，不具备接入默认档的延迟条件。

| 门槛（不放宽） | 要求                          | C1 完整池（cap80）                                              | C2 完整池（cap80）                    | 判定                                |
| -------------- | ----------------------------- | --------------------------------------------------------------- | ------------------------------------- | ----------------------------------- |
| fact hit@8     | ≥ 0.95（29/30）               | 0.9333（28/30，miss F04,F08）                                   | 0.8667（26/30，miss F02,F04,F08,F17） | 未达                                |
| 检索端到端 p95 | ≤ 800 ms                      | 44014 ms                                                        | 5839 ms                               | 未达                                |
| 许可允许分发   | 可核实、可再分发              | 上游 BAAI Apache-2.0；量化转换仓未单独声明许可，需自查导出/核对 | 官方仓 Apache-2.0                     | C1 有风险 / C2 通过（但其他项未达） |
| 离线可跑       | 模型本地、无网络依赖          | 原型可离线（模型落 `.touchstone-bench/spike/`）；产品打包未做   | 原型可离线；产品打包未做              | 原型通过 / 产品未验证               |
| 包体增量可量化 | 模型 + 运行时增量可给出       | 模型文件 570,727,094 B；运行时/打包未构建（E3 未触发）          | 模型文件 118,620,017 B；同上          | 仅模型体积已量；打包增量未验证      |
| Rust 可行性    | 独立 crate 实测加载/推理/体积 | 未做（E2 已 no-go，按提示词 E3 不触发）                         | 未做（同左）                          | 未验证                              |

## 2. 方法与口径

- **只跑检索，不调生成**：`scripts/rag-gold-retrieval.mjs` 复用真实 `createRetrievalService`（Vite `ssrLoadModule` 加载 `src/` 模块），60 题逐题调用 `search(q,{topK:8})`；fact/multi 的文档级期望命中口径沿用脚本原逻辑。注：60 题全部执行，但 multi 12 题的 `doc` 为 `["跨文档"]`，脚本按设计记 `measured=0`，因此 `overall` 与 `fact` 都是 30 道 fact 口径；不删题、不改金样。
- **重排装配默认关闭**：`scripts/rag-gold-bridge.mjs` 与 `scripts/rag-gold-retrieval.mjs` 新增默认关闭参数 `--rerank-url` / `--rerank-model` / `--rerank-cap` / `--rerank-timeout-ms`；只有传 `--rerank-url` 才装配 `createOpenAiRerank` 并设置 `settings.rerank=true`（走现有 `modelRerank` 路径）。不带参数时默认行为逐字不变：E0 改后复跑与改前报告 `summary + rank/docs/scores` 完全一致（见 §6）。
- **候选截断只在脚本层**：`--rerank-cap N` 是对重排端口的包装（`documents.slice(0,N)`，返回 index 仍指向原前缀），不改 `src/**`，也不改召回通道（`channelLimit` 仍 `pool*1.5/pool*0.75`）。`pool=40` 下主查询候选上限 80、子查询 40、章节补充上限 80。
- **重排服务契约**：`scripts/bench/spike/rerank-server.py` 实现 `POST /v1/rerank` `{model,query,documents,top_n}` → `{results:[{index,relevance_score}]}`；`relevance_score = sigmoid(logit)`（0..1 量纲，对齐检索代码 `expandMinScore=0.9` 与 `SUPPLEMENT_TRIGGER_SCORE=0.6` 的语义）。仅绑 `127.0.0.1`（临时端口 8015/8016）；每次调用在 `.touchstone-bench/spike/logs/*.jsonl` 记录 `n/tokens/elapsed_ms`。
- **延迟口径**：
  - 端到端检索耗时 = `retrieval.search()` 内 `elapsedMs`（含查询嵌入 + 向量/BM25 召回 + 重排 HTTP + 上下文拼装），每配置 60 个样本取 p50/p95（`warm59` 为排除首题后的 59 样本，结果与全量一致；首题单列）。
  - 重排服务内部耗时 = 服务器每次 `/v1/rerank` 的 `elapsed_ms`（不含 Node HTTP 序列化；与端到端差值见下表）。主调用样本数按「实际 `n == 档位`」统计（各档 ≥60，满足 ≥20 样本）；`单对文档` = 每次调用耗时 / `n`。
  - 冷/热：服务器启动加载模型单独记 `loadMs`；检索前各候选已有探针/前序请求，首题与后续样本差异见 `first` 列；每配置没有额外预热轮次（`warmups` 在固定输入探针中为 2 次，见 §4）。
- **单轮质量**：每配置 1 轮 60 题（检索确定性、不涉及生成温度），未做 3 轮稳定性；所有数字均为单轮实测。
- **所有命令退出码 0**（除另行注明），原始报告在 `reports/rag-gold/p1-4b-*-retrieval.json`，日志与脚本产物在 `.touchstone-bench/spike/`（均 gitignore）。

## 3. E0 基线复现（快排，无重排）

命令（`$TOUCHSTONE_GOLD_CORPUS` 指向语料根）：

```bash
TOUCHSTONE_GOLD_CORPUS="<语料根>" pnpm test:rag-gold
TOUCHSTONE_LLM_API_KEY="<本机 oMLX key>" \
  node scripts/rag-gold-retrieval.mjs --corpus "$TOUCHSTONE_GOLD_CORPUS" \
  --rank-mode fast --tag p1-4b-fast-base
```

结果（与文档 `docs/08-RAG-REGRESSION.md` 的 S1 快排一致，未出现基线漂移）：

| 项           | 实测                                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 语料/索引    | 120 篇 / 2741 块 / 1024 维；`rag-gold-check: ok（60 题）`                                                                                                           |
| fact hit@8   | 0.7333（22/30），mrr 0.5656                                                                                                                                         |
| fact miss    | `F02,F04,F08,F09,F13,F17,F29,F30`                                                                                                                                   |
| 检索 p50/p95 | 21 ms / 35 ms（60 样本；首题 115 ms；warm59 p95 32 ms）                                                                                                             |
| 模型/端点    | 嵌入 `bge-m3-mlx-4bit`；本机 oMLX `/v1/models` 需要 Bearer；实际返回 alias 列表（含「语义模型」/「中文主力MoE…」），嵌入响应模型名沿用 12-26 记录 `bge-m3-mlx-4bit` |
| 历史 P0 对照 | 旧 RRF 候选池 + 31 题下 MPS fp16 完整池 retCov 0.9565（22/23），但单次 6.3 s；本轮在 60 题 + fast 候选池下重新测，不复用 P0 数字                                    |

> 说明：本机 oMLX 当前 `config.toml`/设置中对话模型显示 alias（`Qwen3.5-9B-OptiQ-4bit` 为 12-26 S0/S1 记录名）；本轮检索专项不调生成模型，仅嵌入端点参与。

## 4. E1 候选清单（2 个，≤3）

| 候选              | 模型 / 仓库 / revision                                                                                                                                      | 精度与量化                                                                            | 文件与体积（实测）                                                                       | 许可（核实）                                                                                                                           | 磁盘 SHA-256（实测）                                               | 运行后端                                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| C1 大模型量化基线 | `BAAI/bge-reranker-v2-m3`（上游 rev `953dc6f6…`）的 ONNX 转换：`onnx-community/bge-reranker-v2-m3-ONNX` rev `6f5ff65298512715a1e669753bc754d2bc8f367b`      | `onnx/model_int8.onnx`（transformers.js 动态 INT8 量化；`quantize_config.json` 随仓） | `onnx/model_int8.onnx` 570,727,094 B（544.3 MiB）；模型目录 561 MB（含 tokenizer 17 MB） | 上游 BAAI 模型卡 `apache-2.0`；量子转换仓无显式 license 字段（元数据 `base_model` 指向上游）→ **采用前需从上游自行复现导出或核实许可** | `912fc1215c2dbff6499700534bd8d31253af01573861abbfc43afd1fab6cce5d` | `onnxruntime 1.23.2` CPUExecutionProvider，8 intra-op 线程，`max_length=512`，batch 8；加载 428.9–455.0 ms |
| C2 更小多语对照   | `cross-encoder/mmarco-mMiniLMv2-L12-H384-v1` rev `1427fd652930e4ba29e8149678df786c240d8825`（base `nreimers/mMiniLMv2-L12-H384-distilled-from-XLMR-Large`） | `onnx/model_qint8_arm64.onnx`（官方仓 arm64 INT8 导出）                               | 118,620,017 B（113.1 MiB）；模型目录 135 MB（含 tokenizer 17 MB / sentencepiece 5 MB）   | `apache-2.0`（模型卡 tags 与 cardData 双核实）                                                                                         | `1825907d6c1a9001ff78124780bbde20a614a8c3df3b63409cf3c72c6fe5c8b4` | 同上（CPU EP，8 线程，512，batch 8）；加载 340.6–432.3 ms                                                  |
| C3（未测）        | `BAAI/bge-reranker-base`（MIT，278M param 级）仅作为中间档候选记录                                                                                          | ONNX INT8 279 MB 级（已查仓但未下载/未跑）                                            | —                                                                                        | MIT（上游卡核实）；转换仓 `onnx-community/bge-reranker-base-ONNX` 同样无单独 license                                                   | —                                                                  | 未测：两档已同时被质量与延迟否决，按提示词时间盒不追加                                                     |

- 下载复现：`python3 scripts/bench/spike/fetch-models.py`（固定 revision + allow_patterns，默认落 `.touchstone-bench/spike/models/`；需 `huggingface_hub`，不入 `pnpm check`）。模型/venv/日志全部在 `.touchstone-bench/spike/`（已 gitignore），不入库。
- 加速后端探针：在 C2 上另测 CoreML EP（`--provider coreml`）：8 篇 4248/2650 ms、24 篇 9261 ms、80 篇 11579 ms，远慢于 CPU EP（同机 80 篇约 1.31 s）→ 不采用；线程 4/10 对比 8 线程（80 篇 1553/1857 ms vs 1308 ms）→ 选 8 线程。C1 只测 CPU EP INT8（已远超延迟预算，不再发散）。
- 许可证备注：`jinaai/jina-reranker-v2-base-multilingual` 等候选未纳入（未核实中文/许可前不引入新候选）；本表仅记录已核实的两档与未测的 C3 线索。

## 5. E2 检索质量 × 延迟矩阵（全量 60 题/配置）

### 5.1 质量（fact 30 文档级；含 miss 清单）

| 候选 / 候选档          | fact hit@8          | mrr    | miss                            | 判定（质量） |
| ---------------------- | ------------------- | ------ | ------------------------------- | ------------ |
| E0 基线 fast（无重排） | 0.7333（22/30）     | 0.5656 | F02,F04,F08,F09,F13,F17,F29,F30 | 基线         |
| C1 cap24               | 0.8333（25/30）     | 0.7039 | F02,F04,F08,F13,F29             | 未达 0.95    |
| C1 cap80（完整池）     | **0.9333（28/30）** | 0.7439 | **F04,F08**                     | 仍差 1 题    |
| C2 cap24               | 0.7667（23/30）     | 0.6333 | F02,F04,F08,F13,F26,F29,F30     | 未达 0.95    |
| C2 cap40               | 0.8667（26/30）     | 0.6761 | F02,F04,F08,F13                 | 未达 0.95    |
| C2 cap60               | 0.8667（26/30）     | 0.6900 | F02,F04,F08,F17                 | 未达 0.95    |
| C2 cap80（完整池）     | 0.8667（26/30）     | 0.6650 | F02,F04,F08,F17                 | 未达 0.95    |

### 5.2 延迟（重排服务内部 vs 端到端检索）

| 候选 / 档 | 主调用样本数 | 重排主调用 p95（ms） | 重排单对均值 (ms) | 重排单对 p95 (ms) | 端到端 p50 / p95（ms） | 端到端首题（ms） | 全量重排累计（s） | 判定（p95 ≤ 800ms） |
| --------- | ------------ | -------------------- | ----------------- | ----------------- | ---------------------- | ---------------- | ----------------- | ------------------- |
| E0 fast   | —            | —                    | —                 | —                 | 21 / **35**            | 115              | —                 | 通过（基线）        |
| C1 cap24  | 115          | 4699.6               | 161.0             | 195.8             | 4609 / **21254**       | 4319             | 471.5             | 未达（×26）         |
| C1 cap80  | 60           | 13483.0              | 136.4             | 168.5             | 12625 / **44014**      | 13148            | 1061.1            | 未达（×55）         |
| C2 cap24  | 116          | 652.5                | 21.2              | 27.2              | 653 / **2772**         | 657              | 62.6              | 未达（×3.5）        |
| C2 cap40  | 109          | 994.8                | 18.6              | 24.9              | 948 / **4123**         | 902              | 89.1              | 未达（×5.2）        |
| C2 cap60  | 72           | 1378.0               | 18.3              | 23.0              | 1310 / **5298**        | 1536             | 118.2             | 未达（×6.6）        |
| C2 cap80  | 60           | 1756.1               | 17.6              | 22.0              | 1776 / **5839**        | 1776             | 138.6             | 未达（×7.3）        |

口径与说明：

- 每配置 60 题全部执行；`elapsedMs` 是 `search()` 的整次调用耗时（含查询嵌入 + 召回 + 重排 + 上下文拼装）。`warm59`（排除首题）p95 与全量 p95 相同量级（例如 C2-80 为 5839 ms，C1-80 为 44014 ms）；首题如约 13–15 s（C1-80）/ 1.7–1.8 s（C2-80），无额外冷启动惩罚（模型已在启动时加载，加载耗时见 §4）。
- 重排服务吞吐实测：C1 约 1669–1904 tokens/s（8 线程 CPU），C2 约 12661–15047 tokens/s；单对耗时随批次内平均 token 数变化，因此 `单对 p95` 与主调用 p95 不同步放大。
- C1-80 使用 `--rerank-timeout-ms 60000` 仅作保护（单次最大 13762 ms < 适配器默认 15 s，未触发 `modelRerank` 降级）；C1-24 及 C2 各档均为默认 15000 ms，未触发降级。**注意**：C1 的端到端单题最慢达 53.0 s（多子查询 + 章节补充多次调用累加），远超用户可感知交互上限。
- C1 cap40/60 两档未跑：C1-24 已 p95 21.3 s、C1-80 已 p95 44.0 s，按提示词 §2.6「已明确不达标（全候选池 p95 > 2 s 或压到 p95≤800ms 时 retCov < 0.95）」直接给 no-go，不再耗时跑中间档；C2 四档全覆盖。
- **10 万块增量说明**：本 spike 未测 10 万块语料上的重排（按提示词范围与时间盒）。P1-4a 已测 10 万块默认快排检索 p95=161.1 ms（合成嵌入口径，见 `docs/benchmarks/perf-foundation.md`）；重排成本由候选文档数决定、不随语料块数线性增加，但把已测的最小延迟档（C2 cap24 端到端 2.77 s）叠加到 10 万块召回之上只会更慢，仍远超 800 ms；此判断不外推为实测数字。

### 5.3 关键发现

1. **C1 完整池质量已接近门槛但不到**：28/30=0.9333，只差 1 题；且唯二 miss `F04,F08` 都是「期望英文原版、实际检索到中文对照/导读」类（见 §7）。这说明重排在 60 题上能救回 6 道 fast 漏点（F02/F09/F13/F17/F29/F30），但**代价是 80 候选单次 13.5 s、端到端 p95 44 s**。
2. **C2 在 40 篇后质量平台**：cap40/60/80 均 26/30，未再提升；而延迟随候选数线性上升。小模型无法同时兼顾多语精度与延迟。
3. **快排+重排混合未实现且当前证据不支持**：要进入 800 ms，重排候选需压到约 8–12 篇；本轮 C2 cap24 仍 2.77 s 且 hit 仅 0.7667，P0 旧池 cap8–12 retCov 0.6957–0.8261；在 S2 召回未补齐前，轻量重排只会叠加延迟，不构成可行路线（本 spike 未单独实现混合档，作为未验证项保留）。
4. **瓶颈不是“候选数不够”那么简单**：C1 原始 P0 断结论（旧 RRF 池上截断掉覆盖）在本轮 fast 候选池上部分复现：C1-24→C1-80 从 25/30 提升到 28/30；但即便完整池，`F04/F08` 仍是跨语言/金样口径问题，换更强 reranker 也无法在不改金样/不改路由的前提下稳定到 29/30。

## 6. E3 Rust 运行时与打包代价（未做）

- **未做原因**：E2 已明确 no-go（所有候选均不满足「fact hit@8 ≥0.95 且端到端 p95 ≤800ms」），按提示词 E3 仅在 E2 有候选达 go 门槛时执行；因此**没有独立 Rust crate、没有 release 二进制、没有 crate 版本/许可证实测、没有加载/推理延迟或构建体积实测**。
- 已量到的替代证据（供未来重新评估参考，非 Rust 实测）：
  - 模型文件实测：C1 INT8 570,727,094 B（544.3 MiB）；C2 INT8 118,620,017 B（113.1 MiB）；均远超仓库现有安装包基线量级（任务书口径 `.app` 约 25.65 MiB / `.dmg` 约 9.54 MiB），仅模型增量就是数倍到 20 倍以上。
  - 运行内存粗测（`ps rss`）：Python + onnxruntime CPU EP 常驻 C1 服务约 1197 MB、C2 约 566 MB（含 Python/ORT 开销，非 Rust 实测；CoreML EP 的 C2 进程曾达约 3025 MB）。
  - 若未来重新评估 go，需要在独立 crate（如 `ort`/`fastembed` 方案）中复核：crate 名/精确版本/许可证、系统动态库依赖、release 加载与单次推理、`.app`/`.dmg` 体积增量与 RSS。当前不伪造这些数字。

## 7. E4 备选路线与时间线（无论 go/no-go）

### 7.1 剩余漏点复核（以 E0 实跑 miss 为准）

E0 fast miss 8 道：`F02,F04,F08,F09,F13,F17,F29,F30`。对照 C1-80 只余 `F04,F08`、C2-80 余 `F02,F04,F08,F17`：

| 题号 | 期望文档（金样）                                          | 现象 / E0 检索 top 文档（摘）                                                                                                          | 分类与不改金样前提下的可行动作                                                                                                             |
| ---- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| F02  | `02-ProGit/B-在你的应用中嵌入-Git.md`                     | top 为 `02-Git-基础.md`/`03-Git-分支.md`/`09-Git-与其他系统.md`；答案键是代码标识符 `lsRemote()`/`setRemote("origin")`/`setTags(true)` | **真实召回漏点（标识符/文本）**；S2-1（BM25 索引 `chunkIndexText` 含标题）+ S2-3（标识符变体 `setTags↔set_tags`）+ S2-2 可救；C1-80 已救回 |
| F04  | `03-MIT…/2019-英文专题/14-Shell-and-Scripting.md`         | 实得 `2026/01-课程概览-+-Shell-入门.md` 等中文版本；C1-80 仍 miss                                                                      | **双语金样口径/文档路由**；需用户拍板：修文档级路由/双语别名到英文原版，或调整金样口径（不改金样则只能靠路由）                             |
| F08  | `05-Twelve-Factor/更新稿-英文/toc.md`                     | 实得 `中文经典版/11-日志.md`、`更新稿-英文/config.md`；C1-80 仍 miss                                                                   | **双语/目录口径**；同样需用户拍板（期望文档是英文版 toc，而答案证据也分布在英文 logs.md）                                                  |
| F09  | `05-Twelve-Factor/更新稿-英文/logs.md`                    | 实得 `中文经典版/11-日志.md`、`06-进程.md`                                                                                             | 双语金样口径；C1-80/C2-80 已救回（路由/排序可解）                                                                                          |
| F13  | `04-Google代码评审/review/developer/handling-comments.md` | 实得 `00-中文导读.md`、`reviewer/comments.md`、其他英文子文档                                                                          | 真实漏点偏跨语言/文档路由；C1-80 已救回，S2-1/S2-2 + 文档级路由可改善                                                                      |
| F17  | `06-语义化版本/语义化版本2.0.0-英文.md`                   | 实得 `02-ProGit/C-Git-命令.md`、`07-Git-工具.md`、`2026/09-代码质量.md`；C2-80 仍 miss                                                 | 双语金样口径（存在中文版 `语义化版本2.0.0-中文.md`，F26 期望中文版）；C1-80 已救回                                                         |
| F29  | `04-Google代码评审/review/reviewer/speed.md`              | 实得 `00-中文导读.md`、`reviewer/pushback.md`；C1-80 已救回                                                                            | 跨语言/文档路由；S2-1/S2-2 + 路由可改善                                                                                                    |
| F30  | `04-Google代码评审/review/reviewer/comments.md`           | 实得 `00-总索引.md`、`00-中文导读.md`、`reviewer/index.md`；C1-80 已救回                                                               | 跨语言/文档路由；同上                                                                                                                      |
| F26  | `06-语义化版本/语义化版本2.0.0-中文.md`                   | 仅 C2 cap24 新 miss（实得英文版 + `2020/08-元编程.md`）；cap40+ 已救回                                                                 | 双语对照排序在候选不足时的混淆，候选足够即消失                                                                                             |

> 引用未命中的 9 题（S1 的 `F02,F04,F07,F08,F09,F13,F17,F29,F30`）与检索漏点不是同一集合：`F07` 在 E0 检索引擎的 top8 命中（未进本表），它属于引用/生成选择问题；`F27/F28/M03/B01` 是答案错题而非检索 miss。本 spike 不评测生成/引用链路。

### 7.2 备选优先级（不实施，只列优先级与依据）

1. **S2 检索文本与结构（最高优先，不改金样）**：
   - S2-1 BM25 索引文本改为 `chunkIndexText`（标题 + 章节 + 正文）；S2-2 CJK bigram + 停用词 + 标识符归一；S2-3 标识符变体（`setTags`/`set_tags`/`settags`、版本号）；S2-4 受保护块上下文头；S2-5 邻块与同文档多样性。
   - 依据：E0 的 F02（标识符）与 F13/F29/F30（标题/章节/子文档路由）是纯检索文本与结构可改善项；C1-80 已证明这些题在候选池覆盖/排序变好时能进 top8。预计可把 fact hit@8 从 22/30 提升到 25–27/30（+3～5 题，需用 `rag-gold-retrieval --rank-mode fast` 复测确认，不作为承诺）。工作量：1 个实现切片 + 回归/基线复核（约 1–2 个工作日，需同步 `docs/08` 与基线）。
2. **文档级路由 / 双语别名（次优先，需用户先定口径）**：
   - 对中英同源文档（`更新稿-英文/*` ↔ `中文经典版/*`、`2019-英文专题` ↔ 中文课程、`语义化版本2.0.0-英文/中文`、Google `review/**` 与中文导读）做文档级路由或别名；不改金样。
   - 依据：F04/F08/F09/F17（及 F13/F29/F30 的跨语言部分）在 E0 都是中文对照/导读压过英文原版；C1-80 能救回 F09/F17/F13/F29/F30，但 F04/F08 即使完整重排仍 miss。预计单独路由可多救 2–5 题，但要让 `F04/F08` 稳定进 top8 仍可能触及金样口径（是否接受等价中文译本作为命中），**需用户在 2027-01-15 前拍板：修检索路由，还是调整金样口径；本任务不擅自改金样**。工作量：1 个实现切片 + 约定口径后的基线复核。
3. **混合 fast + 轻量重排 top-K（不建议当前投入）**：
   - E2 数据显示 C2 cap24（已是可压低延迟的最优点）端到端 p95 仍 2.77 s、hit 0.7667；再截到 8–12 篇才会进入数百毫秒，但 P0 与本轮都显示覆盖明显不足。故先用 S2 补召回/结构；只有当 S2 把 fast 候选质量推近门槛、且有更快的本机推理路径（例如 Rust 实测或更小/更快模型）时，才值得重开混合档实验。

### 7.3 时间线

- 当前日期 2026-12-27；引用命中豁免 **2027-01-25 23:59 到期**；建议 **2027-01-15 前拍板**。
- **按本报告 no-go 建议**：2027-01-15 前优先落 S2-1/S2-2/S2-3（BM25 文本/分词/标识符变体）并复测 fast 检索；同时请用户就双语金样口径（F04/F08/F09/F17 等）决定「修路由」或「接受等价译本口径」。若 01-25 前 S2 + 路由仍不能让 `fact hit@8 ≥0.95` 且端到端 `citationHit ≥0.85`（当前 S1 引用命中 0.7000，还依赖生成/引用选择），需要用户决定：申请豁免延期，或调整目标/题库口径（不能在实现任务里自行改阈值）。
- **若未来重新评估 go（非当前建议）**：需先满足「有候选同时达到质量 ≥0.95 且端到端 p95 ≤800ms」再开 E3；届时实现切片为：①独立 Rust crate 实测（`ort`/`fastembed` 选型、crate 版本/许可/体积/加载与推理基准）→ ②模型分发策略拍板（随包 vs 首启引导下载，涉及 0.5 GB 级模型与离线约束）→ ③检索接线（`RerankPort` 适配器与新运行时，默认仍关闭）→ ④回归（60 题检索 + 3 轮答案/引用验收 + 10 万块性能回归）→ ⑤3 轮端到端验收；粗估 3–4 个工作日的实现与验证，但前提是延迟与质量的突破先出现，当前数据不支持立项。

## 8. 未验证项与风险

- **仅检索专项，不含答案/引用端到端**：本 spike 未跑生成模型，未测 rerank 后 `answer`/`citationHit`/`citationSupport`；C1-80 的 0.9333 是 fact hit@8，不等于引用命中 ≥0.85。
- **单轮质量、单一机型**：60 题每配置 1 轮，未做 3 轮稳定性；仅在 Apple M5 / macOS 27.3 实测，不外推到旧 Mac/Intel/Linux。
- **Python 原型 ≠ Rust 实测**：`onnxruntime` 1.23.2 CPU、8 线程、`max_length=512`、batch 8 的数字来自 Python 原型；Rust/其他运行时可能更快或更慢，未验证（E3 未做）。
- **转换仓许可风险**：C1 的量化权重来自 `onnx-community` 转换仓，仓卡无显式 license 字段（仅 `base_model` 指向 Apache-2.0 的 `BAAI/bge-reranker-v2-m3`）；若未来采用，必须从上游自行导出/核对许可与哈希，不能直接假设可分发。
- **C1 的中间档（cap40/60）、C3（bge-reranker-base）、fast+rerank 混合档未测**：见 §5/§7 理由，属未验证项；不把插值当实测。
- **10 万块重排未测**：见 §5.2 说明，P1-4a 的 10 万块口径是快排、非重排。
- **金样口径与阈值边界**：F04/F08 等双语问题、`fact hit@8` 只覆盖 fact 30（multi 为跨文档无文档级期望）、`Prompt.md` 门槛未改；是否调整口径/阈值属于用户决策，本任务未触碰。

## 9. 产出与复现

- 可复现脚本：`scripts/bench/spike/fetch-models.py`（固定 revision 下载）、`scripts/bench/spike/rerank-server.py`（OpenAI 兼容 `/v1/rerank` 原型；不接 `pnpm check`/CI）；检索脚本参数见 `scripts/rag-gold-retrieval.mjs --help`。
- 实验物（全部 gitignore，未入库）：`.touchstone-bench/spike/`（`venv/`、`models/`、`logs/*.jsonl` 与 `summary.json`、`chunks-sample.json`、`gold-smoke.json`）、`reports/rag-gold/p1-4b-*-retrieval.json`。
- 重排服务启动示例（模型已下载后）：

```bash
.touchstone-bench/spike/venv/bin/python scripts/bench/spike/rerank-server.py \
  --model-dir .touchstone-bench/spike/models/bge-reranker-v2-m3-int8 \
  --model-file onnx/model_int8.onnx --name c1-bge-reranker-v2-m3-int8 \
  --port 8015 --threads 8 --max-length 512 --batch-size 8 \
  --log .touchstone-bench/spike/logs/c1-rerank.jsonl
# 另一候选：
.touchstone-bench/spike/venv/bin/python scripts/bench/spike/rerank-server.py \
  --model-dir .touchstone-bench/spike/models/mmarco-minilmv2-qint8-arm64 \
  --model-file onnx/model_qint8_arm64.onnx --name c2-mmarco-minilmv2-qint8-arm64 \
  --port 8016 --threads 8 --max-length 512 --batch-size 8 \
  --log .touchstone-bench/spike/logs/c2-rerank.jsonl
```

- 评测命令示例：

```bash
TOUCHSTONE_LLM_API_KEY="<本机 oMLX key>" node scripts/rag-gold-retrieval.mjs \
  --corpus "$TOUCHSTONE_GOLD_CORPUS" --rerank-url http://127.0.0.1:8016 \
  --rerank-model c2-mmarco-minilmv2-qint8-arm64 --rerank-cap 40 --tag p1-4b-c2-40
# 默认行为核验（不传 --rerank-*，输出应与改前一致）：
node scripts/rag-gold-retrieval.mjs --corpus "$TOUCHSTONE_GOLD_CORPUS" \
  --rank-mode fast --tag p1-4b-fast-base-recheck
```

- 结论落点：ADR 0067（提议中，待拍板）、`docs/benchmarks/rag-builtin.md` §8、`docs/ChangeLog.md` CL-252。

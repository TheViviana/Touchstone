# 内置检索引擎基准（ADR 0045）

> 记录时间：2026-12-24（CL-161，方法）／2026-12-25（CL-193，M6 环境实测，见 §5；CL-194，检索链路补齐与 live 达标）。环境：macOS，本机 oMLX（`bge-m3-mlx-4bit`）真实嵌入端点。
> 本文件先记录方法与已测项；数值均为实测回填，不得估算冒充实测。

## 1. 测什么

| 指标     | 口径                                                  |
| -------- | ----------------------------------------------------- |
| 启动加载 | `rag_index_status` 首次加载 `vectors.bin` 的 `loadMs` |
| 检索 p95 | 20 轮 `search` 的 p95（2440 块与 10 万块两档）        |
| 写入耗时 | 单篇发布重建（chunk + embed + commit）与全量重建耗时  |
| 内存占用 | 加载后主进程 RSS 增量                                 |

## 2. 已执行的基线

- `pnpm test:rag-regression`：offline schema ok（31 items）；live 未运行（知识库清空、8010 未启动）。
- `pnpm test:unit` 内的内核基准用例（`src/kernel/rag/*.test.ts`）：切块、BM25、RRF、上下文预算与 abstain 为纯函数用例，不依赖端点。

## 3. 待实测（需真实数据与模型端点）

- 2440 块 × 1024 维：平坦余弦理论约 250 万次点积/次查询；p95 应远低于 800 ms。
- 10 万块 × 1024 维：约 1.02 亿次点积/次查询，需在本机 release 构建下测 p95 与加载时间；若超过 800 ms，按 ADR 0045 通过同一 `VectorIndexPort` 换 HNSW，不改上层契约。

## 4. 采集命令

同一份数据用两条通道各测一次，互相校验块数一致：

```bash
# 通道一（应用内，唯一能拿到 loadMs / 写入耗时的通道）：
# 启动应用 → 发布/重建到目标规模 → 设置页诊断分区读 rag_index_status 的 chunks/dim/loadMs/indexVersion。
# 通道二（Node 只读桥，用于检索 p95 与 31 题回归）：
pnpm rag:bridge --workspace <工作区根目录>        # 启动行会打印 文档数 / 块数 / 模式 / 嵌入模型
TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 pnpm perf:rag
TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 \
  TOUCHSTONE_COMMIT=$(git rev-parse --short HEAD) \
  node scripts/rag-regression.mjs --live --engine builtin
```

- 两档规模都要记录，且必须写清块数来源（`/health.chunks` 与诊断页 `rag_index_status.chunks` 应一致；不一致时以诊断页为准并在下方注明差异原因）。
- 内存占用取加载前后主进程 RSS 差值；写入耗时取单篇发布重建与全量重建各一次。
- 没有真实端点时只能 `--no-embed` 量 BM25 通道，该结果不得填入"向量检索"行，需在表中标注"未验证"。

## 5. 2026-12-25 实测记录（CL-193）

环境：本机 oMLX `bge-m3-mlx-4bit`（8000，真实嵌入）；8010 RAG2 桥与 3001 AnythingLLM 已停；内置引擎 `builtin`。

### 5.1 规模与来源

| 档位     | 来源                                                                  | `/health.chunks` | 诊断页 `chunks` | 说明                                                                                |
| -------- | --------------------------------------------------------------------- | ---------------- | --------------- | ----------------------------------------------------------------------------------- |
| 真实文档 | 120 篇历史文档（AnythingLLM `custom-documents` 只读复制到临时工作区） | 2741             | —               | 内置默认切块（700/150/110）比旧 RAG2 的 2440 块多，差异来自切块实现，按实际块数记录 |
| 10 万块  | 500 篇 × 200 节合成语料，逐块调用真实嵌入端点                         | 100000           | 100000          | 两条通道块数一致；`vectors.bin` 391 MB + `chunks.jsonl` 29 MB                       |

### 5.2 实测数值

| 指标                       | 2741 块 | 100000 块 | 口径                                                                                         |
| -------------------------- | ------- | --------- | -------------------------------------------------------------------------------------------- |
| 检索 p95                   | 21.2 ms | 175.1 ms  | Node 内置桥，`TOUCHSTONE_RAG_URL=… pnpm perf:rag`（20 轮，query「备份策略」），目标 < 800 ms |
| 启动加载 `loadMs`          | —       | 3016 ms   | 应用包 `rag_index_status` 首次加载；`chunks=100000`、`dim=1024`、已加载/磁盘指纹一致、无漂移 |
| 全量重建（切块+嵌入+提交） | —       | 219090 ms | 100000 块真实嵌入（batch 256）等价链路；单篇发布重建在冷启动链路验证通过，未单独计时         |
| 主进程 RSS                 | —       | 581 MB    | 加载后主进程观测值；空工作区对照 166 MB，增量约 415 MB（约等于 100000×1024×4 B 的 409.6 MB） |

### 5.3 31 题检索 live 证据（CL-194 链路补齐后达标）

CL-193 预跑基线（内置引擎仅 BM25 + 向量 + RRF + 可选重排）：默认 RRF 9/23 = 0.3913；开启重排（`bge-reranker-v2-m3`）17/23 = 0.7391，均低于 0.95。

CL-194 补齐检索链路后（索引输入、查询计划、重排合并、章节补充与上下文扩展）：

- 查询计划：`planQueryVariants` 保留标点拆分（各片段独立主查询）；无标点多面问法（“A 和 B 分别/各自 P”“A、B …”）拆成原查询 + 至多 `maxSubQueries` 条简单子查询（保留 `MIT 课程里` 等上下文前缀），分别召回与重排。
- 双路召回：主查询 `channelLimit=ceil(pool*1.5)`、`rerankLimit=pool*2`；子查询 `channelLimit=ceil(pool*0.75)`、`rerankLimit=pool`；BM25（正文）与向量（`title + section + text`）经 `balancedUnion` 交替取并去重。
- 重排：主查询文档用纯 `chunk.text`，按原查询与子查询各取最高分合并；重排失败/空结果回退 RRF 并记 warning。
- 章节补充：查询变体数 > 1 或最高重排分 < 0.6 时，`searchSectionIndex(topK=8)` 检索文档级与二级章节索引；取子块（文档级 top16 / 二级 top4，候选上限 80），用 `chunkIndexText`（标题+章节+正文）重排并以 `score*0.9` 合并进重排分。
- 上下文：`topK=8`、预算 6000；同文档相邻选中块合并；组内最高分 ≥ 0.9 的组按半径 1 扩展相邻块（先后向再前向、每组最多追加 1600 字符）；命中文本用 `\n\n` 连接。
- 索引：嵌入文本改为 `chunkIndexText`，`EMBED_TEXT_FORMAT='title-section-text-v1'` 纳入 `chunkConfigFingerprint` 以触发旧索引全量重建一次；BM25 仍只索引正文。重排默认配置 `rag_rerank=false` 不变，live 证据通过桥 `--rerank-model bge-reranker-v2-m3` 开启（本机 oMLX 8000 无 `/v1/rerank`，由本地 8013 重排服务经 8020 代理提供 `/v1/rerank`；索引为按新嵌入文本重建的 2741 块）。
- 正式 live 回归（`TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 TOUCHSTONE_COMMIT=19fc3f7 node scripts/rag-regression.mjs --live --engine builtin`）→ `rag-regression: engine=builtin retCov=0.9565 (22/23) threshold=0.95`，miss 仅 `F08`（历史允许失败项）；`docs/baselines/rag-regression-history.jsonl` 已追加 `status=passed`、`engine=builtin`、`commit=19fc3f7` 记录。
- 结论：内置引擎 31 题 live 检索覆盖达到 0.95 门槛，与 external 历史基线（0.9565 = 22/23）持平；离线 harness 复核同口径 22/23（miss 仅 F08）。

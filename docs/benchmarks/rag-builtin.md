# 内置检索引擎基准（ADR 0045）

> 记录时间：2026-12-24（CL-161）；环境：macOS，知识库已清空（`custom-documents` 0 篇），本机无嵌入端点可用。
> 本文件先记录方法与已测项；数值在 M6 本机有真实文档与嵌入端点后按同法回填，不得估算冒充实测。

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

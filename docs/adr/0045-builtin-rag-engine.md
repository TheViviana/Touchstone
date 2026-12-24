# ADR 0045 · 内置检索引擎：索引格式、向量存储选型与失败语义

- 状态：已实施
- 日期：2026-12-24
- 关联：用户任务《让砚 Touchstone 完全接管本机 RAG2 + AnythingLLM 链路》；ADR 0003（发布文件契约）、ADR 0014（问答流式）、ADR 0026（run_job 白名单）、ADR 0028（HTTP 出口收口）、ADR 0035（诊断与模块注册表）；CL-161

## 背景

当前检索链路依赖外部 RAG2 桥（`http://127.0.0.1:8010`）与 `index_build.py`，发布前还要探测该桥；AnythingLLM 只保留了 `custom-documents` 文件契约与 `anythingllm_url` 配置残留。目标是把检索、索引、问答、诊断整体收进 Touchstone 自身，停掉 8010 与 3001 后仍可完成导入 → 清洗 → 审核 → 发布 → 提问带引用 → 撤回 → 重建，且离线可用。

约束：不引入新的前端运行时依赖；不新增 Rust 外部 crate（离线环境无法下载）；索引只写工作区 `.touchstone/`；WebView 不出网（HTTP 仍经 Rust 出口）；kernel 零 IO；单文件 ≤ 600 行；覆盖率阈值不降。

## 决策

### 1. 索引格式（`.touchstone/index/`）

固定三个文件，全部由 Rust 侧在原子提交时校验：

| 文件            | 内容                                                                                                                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `manifest.json` | `version`（格式版本，当前 1）、`indexVersion`、`model`、`dim`、`chunkCount`、`docCount`、`builtAt`、`fingerprint`（chunks+vectors 的 sha256 前 16 位）、`docs[]`（每篇 `docId`/`noteId`/`title`/`contentHash`/`chunks`/`tombstone`） |
| `chunks.jsonl`  | 每行一个块：`id`（`docId:序号:文本` 的确定性 FNV-1a 64 十六进制）、`docId`、`noteId`、`title`、`section`、`text`、`start`、`end`、`ordinal`、`hash`                                                                                  |
| `vectors.bin`   | 小端 f32 行优先矩阵，`chunkCount × dim`，写入前做 L2 归一化                                                                                                                                                                          |

- 临时目录 `.touchstone/index.staging/`（不在 `.touchstone/tmp/` 下，避免启动清理误删）。
- 提交：校验三文件一致（jsonl 行数 = chunkCount、vectors 字节数 = chunkCount×dim×4、manifest 指纹可复算）→ `.touchstone/index` 改名为 `.touchstone/index.prev` → staging 改名为 `.touchstone/index` → 重新加载；任一步失败恢复 `.prev`。崩溃后旧索引仍可用。
- 增量：按 `contentHash` 比对 manifest，未变文档复用旧块与旧向量；`tombstone` 文档不参与检索；模型名或向量维度变化触发全量重建。
- `sections` 不再单独落盘：块上带 `section` 字段，检索阶段按 `section` 聚合还原章节级补充（与原 `sections.jsonl` 等价，差异：补充内容来自相同块集合，不额外引入摘要文本）。
- 路径只允许工作区内；Rust 命令不接受任意目录与任意 argv（`rag_index_commit` 无路径参数，固定操作 `.touchstone/index.staging` → `.touchstone/index`）。

### 2. 向量存储选型

候选：sqlite-vec、LanceDB、纯 Rust HNSW、纯 Rust 平坦余弦。

选择 **纯 Rust 内存平坦余弦（f32 向量 + 加载到 `RwLock`）**，理由：

- 不新增依赖即可离线编译（sqlite-vec/LanceDB 需要下载 crate 或扩展，当前环境无法保证）；
- 确定性排序，便于契约测试与回归对比；增量语义由 contentHash 在文档层完成，无需 ANN 的删除/更新维护；
- 规模门槛明确：2440 块 × 1024 维一次查询约 250 万次点积，远低于 800 ms 阈值；10 万块时延迟在 `docs/benchmarks/rag-builtin.md` 实测记录，若超过阈值再以同一 `VectorIndexPort` 换 HNSW（接口不变）。
- 启动加载：`rag_index_status` 首次读取时同步加载 vectors.bin，返回 `loadMs`；索引只在 `spawn_blocking` 中读写。

### 3. 嵌入与重排端点契约

- 嵌入：`POST {llm_url}` + `/v1/embeddings`（`llm_url` 已带 `/v1` 时不重复），请求 `{"model": rag_embed_model, "input": [...]}`，OpenAI 兼容响应 `data[].embedding`；经 Rust `llm_embed` 出口注入 Bearer（WebView 不出网），前端走统一 `FetchLike` 桥。
- 批量默认 16 条；单次超时 30 s；失败重试上限 2 次（指数退避 300/600 ms）；支持 `AbortSignal`。
- 端点不可达、401/403、维度不一致、响应缺 embedding：立即失败，不写 staging、不替换旧索引；发布事务映射 `RAG_PUBLISH_FAILED`，设置页重建映射 `RAG_UNAVAILABLE`。
- 维度写入 `manifest.dim`；换模型/换维度后旧向量不可复用，触发全量重建。
- 重排：可配置开关 `rag_rerank`（默认关），端点 `{llm_url}/v1/rerank`（OpenAI 兼容 `results[].index/relevance_score`）；无重排时使用 RRF 确定性分数；重排失败只记录 warning 并回退到 RRF 结果，不得静默改变结果集。

### 4. 检索与降级

- 关键词：BM25（CJK 逐字、拉丁按空白/标点切分并小写），在 kernel 纯函数中实现；块集合从 chunks.jsonl 加载。
- 融合：向量与 BM25 各取 `pool` 个候选，用 RRF（k=60）融合；保留 topn、相似度阈值（`rag_min_score`，0 表示不启用）、按文档过滤与块去重（同文档相邻块合并扩展 `expand`）。
- 查询路由/多子查询：`query.split` 按中英文问号/分号切分多子问题，各自检索后按 RRF 合并；无子问题时退化为单查询，行为等价。
- 上下文拼装：按 `sectionMaxChars` 预算拼装，按来源分组，引用编号按最终命中顺序稳定编号。
- abstain：无命中、过滤后无命中、最高分低于阈值三种情况显式返回 `no_evidence=true` 与 `abstain_reason`；`ask` 在 abstain 时不调用模型，返回固定拒答文案与空引用。
- 引擎档位 `rag_engine`：`builtin`（默认）/ `external`（过渡期保留 RAG2 桥）/ `off`（诊断显示 off，检索返回空并 abstain）。external 适配器保留但不再默认装配。

### 5. 失败与回滚语义（发布事务）

保持现有顺序与错误码：发布锁 → 预检（内置健康检查 + oMLX 探活）→ 写 `custom-documents` → 内置重建 → 重载 → 校验（drift=false 且 `/docs` 含目标标题）。

- 预检失败：`RAG_PUBLISH_FAILED`（oMLX 不可达 `detail.cause='LLM_UNAVAILABLE'`，401/403 原样 `LLM_AUTH_FAILED`）。
- 嵌入/重建失败：`RAG_PUBLISH_FAILED`；重建失败不得 reload。
- 重载后漂移或 `/docs` 不匹配：`RAG_VERIFY_FAILED`。
- 失败回滚：恢复旧文档与发布记录 → 重建 → 重载 → 按旧状态校验；任一步失败标记 `publish-log.status='failed'` 并抛 `RAG_ROLLBACK_FAILED`，阻断后续发布。

### 6. 任务、诊断与迁移

- 重建复用 `index_job` 语义：进度阶段写 `job` input/output，可取消；失败写 error 不静默。
- 诊断输出：引擎、chunk 数、维度、索引版本、最近构建时间、drift、上次错误、耗时；不包含任何正文。
- 迁移：首次内置重建从 `custom-documents` 全量构建并校验文档数、块数、发布记录一致性；旧 `.touchstone/rag/chunks.jsonl` 存在时默认忽略并重建（不读取、不删除），设置页提供一次性导入选项。

## 后果

- 停掉 8010/3001 后，桌面端发布、撤回、重建、检索、问答、引用回跳、RAG 纪律回归与诊断均走内置链路；`rag_tools_dir`/`rag_python`/`rag_url`/`anythingllm_url` 仅 external 过渡或历史兼容保留。
- 新增 `src/kernel/rag/*`、`src/ports/rag-engine.ts`、`src/adapters/rag/builtin/*`、`src/adapters/tauri/rag-index.ts`、`src/services/index-service.ts`、`src/services/retrieval-service.ts` 与 `src-tauri/src/rag_index.rs`。
- Rust `run_job` 不再被内置链路调用（保留给 external 过渡）；`llm_embed`/`llm_rerank` 进入 HTTP 白名单。
- 平坦余弦的 10 万块延迟若超出基线，切换 HNSW 属于同端口替换，不改上层契约。

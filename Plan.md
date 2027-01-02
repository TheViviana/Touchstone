# 砚 Touchstone · Plan.md —— 里程碑与验收（v1.0）

> **用途**：把 `Prompt.md` 拆成可验证的里程碑，并为每个里程碑写明验收标准与验证命令。
> **谁来读**：执行编码的 AI 代理、验收人。
> **最后更新**：2026-12-28
> **当前状态**：M0、M1、M1.5、M2、M3、M3.1、M4（翻译与 AI 写作，已验收可用）、M5（全景、模块与诊断，已验收可用）、M6（内置 RAG 接管）均已验收；M7 后续优化与 S5–S8 RAG 精度阶段（ADR 0077–0080、CL-285–288；S8 3 轮答案 60/60、引用命中 29/30、块级支撑 29/30，默认档仍 fast/无重排）已实施，剩余项见 M7 小节；当前发布版本 0.6.1。已完成里程碑的详细过程见 git 历史与 `docs/ChangeLog.md`。

**上位约束**：本文件只能拆解 `Prompt.md`，不得新增需求。此处出现的任何需求，都必须能在 `Prompt.md` 第二至九节找到出处；找不到即视为越界，需先改 `Prompt.md`。

**任务级计划**：已完成里程碑的步骤见 git 历史与 `docs/ChangeLog.md`；本文件只定里程碑边界与验收，后续任务按当前里程碑范围拆解并在 ChangeLog 留痕。

---

## 一、状态图例与推进铁律

| 图例 | 含义                                       |
| ---- | ------------------------------------------ |
| ⬜   | 待做：尚未开始，或尚未走完验收             |
| 🔄   | 进行中：本轮正在改，只能有一个             |
| ✅   | 已验收：验收标准全部满足，验证输出已登记   |
| ⛔   | 阻塞：撞上外部依赖或规格矛盾，已上报等决策 |

**推进铁律**

1. **一次只推进一个里程碑**：同一轮不允许出现两个 🔄。
2. **验证失败先修完再往下**：当前里程碑未 ✅ 之前，不得开始下一个里程碑的代码改动。
3. **验收逐条勾选**：每条都要有命令输出或测试断言支撑，不允许"看起来没问题"。
4. **状态只由验证结果改写**：⬜ → ✅ 的前提是当轮真跑过验证命令并通过，并登记完成记录。
5. **开工需要明确指令**：计划完成不等于开工；需求方明确指示之前不写产品代码。

---

## 二、里程碑概览

| ID   | 里程碑                                                                       | 状态 | 依据                                   | 验收摘要                                                                                     |
| ---- | ---------------------------------------------------------------------------- | ---- | -------------------------------------- | -------------------------------------------------------------------------------------------- |
| M0   | 地基与门禁                                                                   | ✅   | `Prompt.md` 三·G8、七、8.1             | 已验收：Tauri 壳、安全文件层、SQLite、门禁与 CI（CL-005～CL-013）                            |
| M1   | Markdown 核心                                                                | ✅   | `Prompt.md` 三·G1/G2、8.2              | 已验收：本地新建/编辑/保存/搜索/冲突处理与 CodeMirror 6（CL-006～CL-012）                    |
| M1.5 | Markdown 阅读与编辑内核                                                      | ✅   | `Prompt.md` 三·G1/G2、8.2.1            | 已验收：micromark/mdast 渲染、阅读、双链与编辑器内核（ADR 0013、CL-052/054）                 |
| M2   | 导入与清洗                                                                   | ✅   | `Prompt.md` 三·G3、五·5.2、六·6.3、8.3 | 已验收：四格式导入、金样、覆盖报告、待审核闸门、任务队列与 clean 清洗器                      |
| M3   | 发布与 RAG 闭环（首个可用版本）                                              | ✅   | `Prompt.md` 三·G4/G5、九·9.2–9.6、8.4  | 已验收：发布/撤回、索引重建、流式问答、引用回跳与隔离烟雾（CL-068～CL-073）                  |
| M3.1 | 界面信息架构与对话视图（P0+P1）                                              | ✅   | `Prompt.md` 9.7、ADR 0015–0018         | 已验收：三视图应用壳、独立对话视图与视觉体系                                                 |
| M4   | 翻译与 AI 写作                                                               | ✅   | `Prompt.md` 三·G6、8.5                 | 已验收可用：逐段对照翻译/缓存、提示词包、AI 写作差异预览与生成记录                           |
| M5   | 全景、模块与诊断                                                             | ✅   | `Prompt.md` 三·G7、8.5                 | 已验收可用：项目全景、内置模块注册表、设置页健康/漂移/诊断与重建数据库（ADR 0035）           |
| M6   | 内置 RAG 接管（ADR 0045）                                                    | ✅   | `Prompt.md` 6.4/7/8.6、ADR 0045        | 已验收：默认 `rag_engine='builtin'`；停服冷启动、10 万块基准与 live 评测见 `docs/benchmarks` |
| M7   | 后续优化（ADR 0050～0055、ADR 0012 修订；后续 RAG 精度阶段见 ADR 0056–0080） | 🔄   | `Prompt.md` 6.2/6.4/9.8、ADR 0050–0080 | 已实施 7 项功能与 S5–S8 RAG 精度阶段；剩余收口项见 M7 小节                                   |

---

## M2 验收判定表

M2 准入只认命令结论，不认"看起来没问题"：

| `Plan.md` M2 验收标准       | 判定命令                                                                                                                                                                                                                                                                                                                                    | 结论                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 四格式金样逐字一致          | `pnpm test:import`（`compareGolden()` 比对 `fixtures/import/expected/*.md`）                                                                                                                                                                                                                                                                | Markdown/PDF/HTML/EPUB 逐字通过                                                     |
| `fidelity`/`clean` 阈值     | `pnpm vitest run src/kernel/coverage.test.ts src/services/staging-service.test.ts`                                                                                                                                                                                                                                                          | `judgeCoverage()` 按 `Prompt.md` 6.3 判定                                           |
| 被删块可查看可逐块恢复      | `pnpm vitest run src/ui/staging/CoverageReport.test.tsx`                                                                                                                                                                                                                                                                                    | `removedBlocks` 带偏移/文本/理由，确认与恢复全链路通过                              |
| 手写笔记保真基线需确认      | `pnpm vitest run src/services/clean-service.test.ts src/ui/staging/BaselinePanel.test.tsx`                                                                                                                                                                                                                                                  | `origin === 'manual'` 且未确认时禁止进入审核                                        |
| 复杂夹具结构不下降          | `pnpm test:import`；`pnpm vitest run src/adapters/importers/html.test.ts src/adapters/importers/pdf.test.ts`                                                                                                                                                                                                                                | 8 个复杂夹具结构指标源与输出不下降                                                  |
| 导入失败可恢复              | `pnpm vitest run src/services/staging-service.test.ts src/ui/staging/StagingPanel.test.tsx`                                                                                                                                                                                                                                                 | `list`/`acknowledge`/`remeasure`/`retransform`/`discard` 可用                       |
| PDF 引擎三档选择            | `pnpm vitest run src/services/pdf-engine-import.test.ts src/services/import-service.test.ts`                                                                                                                                                                                                                                                | `builtin` 不碰外部进程；`auto` 回退记 warning；默认 `builtin`                       |
| MinerU 进程桥               | `pnpm vitest run src/adapters/tauri/mineru.test.ts src/adapters/tauri/pdf-engines.test.ts`；`cd src-tauri && cargo test mineru`                                                                                                                                                                                                             | argv 白名单、目录隔离、超时杀进程组；实测 MinerU 4.4.6                              |
| 块级交叉校验                | `pnpm vitest run src/kernel/coverage-blocks.test.ts`；导入器测试                                                                                                                                                                                                                                                                            | 块统计不一致写 `warnings`/`limitations`，越界路径报 `FILE_ESCAPE`                   |
| 格式入口止血（ADR 0083 B1） | `pnpm vitest run src/kernel/markdown-images.test.ts src/kernel/import-formats.test.ts src/adapters/importers/import-formats.test.ts src/adapters/importers/markdown.test.ts src/adapters/importers/mineru/client.test.ts src/services/import-service.test.ts src/ui/staging/CoverageReport.test.tsx src/ui/staging/ImportDropZone.test.tsx` | TXT 纯文本导入、MinerU 引用归一、断图 `brokenRefs` 门禁与入口分组提示通过（CL-436） |

---

## M6 · 内置 RAG 接管（ADR 0045）✅

**目标**：检索、索引、问答、诊断由砚自身实现，默认 `rag_engine='builtin'`，external 只作过渡；停掉 RAG2 桥（8010）与 AnythingLLM（3001）后仍可完成导入 → 清洗 → 审核 → 发布 → 提问带引用 → 撤回 → 重建。

**范围**：`src/kernel/rag/*`、`src/ports/rag-engine.ts`、`src/adapters/rag/builtin/*`、`src/adapters/{memory,tauri}/rag-index.ts`、`src/services/{index,retrieval,rag-admin}-service.ts`、`src/compose.ts`、`src/ui/settings/RagPanel.tsx`、`src-tauri/src/rag_index.rs` 与 `http_egress/extra.rs`、`docs/`。
**不做**：不内嵌生成/嵌入模型（仍走 OpenAI 兼容本地端点）；不删除 `custom-documents` 文件契约与 docId 规则；不引入新前端运行时依赖与离线不可得 crate。

**验收结果**

- [x] 切块按标题与段落边界、重叠窗口与字符上下限，代码块/表格/脚注不切断；块 id 确定、重建幂等
- [x] 嵌入走 `{llm_url}/v1/embeddings`，批量/超时/重试/取消，维度写 manifest，失败不写半成品
- [x] 向量索引目录 `.touchstone/index/`，staging + 原子换目录 + `.prev` 回滚；纯 Rust 平坦余弦；增量/墓碑/维度变化全量重建/drift
- [x] BM25（CJK 逐字 + 拉丁切分）+ 向量 → RRF/快排 → 可选重排（失败降级记 warning）→ 预算拼装 → 显式 abstain
- [x] 发布/撤回使用内置 `IndexMaintenancePort` 与发布锁；重建失败不 reload、失败回滚旧文档与旧索引
- [x] 常青 Markdown 最小闭环（CL-438）：同步状态派生（草稿/待审核/已同步/已过期/同步中/同步失败）、笔记头部与列表显示、「只看待同步」筛选、已审核/已发布一键「保存并更新知识库」并复用发布事务失败回滚（ADR 0103；`e2e/evergreen.spec.ts`）
- [x] 设置页展示块数/维度/索引版本/最近构建时间/漂移/上次错误；参数与重建摘要可见
- [x] 旧 chunks 不读取，默认从 `custom-documents` 全量重建；测试与门禁通过
- [x] 真机实测：停 8010/3001 后冷启动全链路、真实嵌入端点下 10 万块基准与 live 评测（`docs/benchmarks/rag-builtin.md` §5，CL-193/194/209；默认档 S0–S4 收口见 CL-259～CL-261）

**验证命令**

```bash
pnpm test:unit
pnpm test:coverage
pnpm gate:deps && pnpm gate:file-size && pnpm gate:docs && pnpm gate:adr && pnpm gate:ipc && pnpm gate:baseline && pnpm gate:test-count
cd src-tauri && cargo test --offline && cargo clippy --offline --all-targets -- -D warnings
```

**证据索引**：`docs/benchmarks/rag-builtin.md` §5–§8、`docs/08-RAG-REGRESSION.md`、`docs/baselines/rag-regression-history.jsonl`、`docs/baselines/rag-answer-history.jsonl`。

---

## M7 · 后续优化（ADR 0050～0055、ADR 0012 修订；后续 RAG 精度阶段见 ADR 0056–0080）🔄

**目标**：按已确认方案落地 7 项后续优化：推理模型适配与结构化输出、上下文检索、引用核验与答案自检、本地隐私网关、向量化长期记忆、MinerU 升级跟进、受控工具调用（4a 内置工具；4b MCP 不实现）。

**范围**：`src/kernel/{structured,privacy,assistant-memory,coverage,coverage-blocks,rag/contextual,rag/claim-check,agent/tools}.ts`、`src/ports/{assistant-model,rag-engine,answer-check,assistant-records,agent-tools,citations,config}.ts`、`src/adapters/llm/{omlx,context-model,claim-judge,egress-guard,tool-chat}.ts`、`src/services/{model-chat,index-service,answer-check-service,ask-service,assistant-memory,tool-loop,diagnostics-service,pdf-engine-import}.ts`、`src/ui/{chat,settings,import}/**`、`src-tauri/src/{mineru.rs,mineru/version.rs,config.rs,config/files.rs}`、`Prompt.md`、ADR、`docs/`。
**不做**：4b MCP 客户端（安全评审前置）、流式 `tool_calls` 增量拼接、隐私模型 NER、嵌入/重排脱敏、回环/局域网分流与流式占位符还原；不改对话历史/笔记/发布文档格式。

**落地状态**

- [x] 项 3 推理模型适配与结构化输出（ADR 0050、CL-202）
- [x] 项 1 上下文检索三档、预算降级与缓存（ADR 0051、CL-203/211）
- [x] 项 2 引用核验与答案自检三档、UI 徽标与写入限制（ADR 0052、CL-204）
- [x] 项 6 本地隐私网关（ADR 0053、CL-205）
- [x] 项 5 向量化长期记忆与旧 KV 一次性迁移（ADR 0054、CL-206）
- [x] 项 7 MinerU 1.x–4.x 版本探测与覆盖报告块类型（ADR 0012 修订、CL-207）
- [x] 项 4a 受控内置工具、`propose_note` 仅待确认写入 staging（ADR 0055、CL-208）
- [x] 默认档检索与答案收口：S4 60 题 `fact` 前 8 覆盖 0.9667（29/30），3 轮答案 0.9667 / 引用 0.8667（ADR 0073、CL-261）
- [x] S5–S8 RAG 精度阶段（60 题 v3：fact 30 / multi 12 / bait 8 / refuse 10）：S5 辅助上下文多块扩展（ADR 0077、CL-285）、S6 多面问法辅助预算与措辞稳态（ADR 0078、CL-286）、S7 生成侧稳定性与引用校准（ADR 0079、CL-287）、S8 引用块支撑与方式追问窗口（ADR 0080、CL-288）；S8 3 轮答案 60/60、引用命中 29/30、块级支撑 29/30，默认档仍 `rankMode='fast'` / `rag_rerank=false`
- [x] PDF 内置导入质量收口（右缘容差、跨页段落续接、代码块识别、紧凑文本分类、多栏误判收窄、源文软换行合并、基准段内折行切断率、无规则线表格结构化重建、跨列溢出行拆分、跨页续表合并、横向合并单元格 HTML `colspan`、表内链接保留；ADR 0081/0082、CL-299～CL-304）；限制：列交叠/超宽/超 12 列/多列长句表格不重建
- [x] 建立独立留出集/盲测题（CL-435：冻结 holdout v1 60 题 + 3 个 freshness 场景，分内容类型与导入保真基线已记录；题集本体按样本许可仅存本机，仓库提交冻结锁/评测脚本/基线；CL-437：P0-2 支持 TXT 后激活 H-51/H-52，语料 12 篇、`unavailable` 降至 8 个 OCR 题；CL-441：本机 oMLX 3 轮 live 基线已记录——52 题可测，最差答案 `0.7885`（41/52，均值 `0.7949`）、引用命中 `0.9545`、块级支撑 `0.8409`、拒答 `1.0`、`unstable=[H-33]`，弱项为 table `0.5` 与 figure `0.375`；OCR 8 题仍不可测；CL-439/CL-443：HTML 真实长文与 2 张公开许可实拍书页样本已补并登记冻结锁，`fixtures/import/real` 达 layer A 3 份真实公有领域 PDF 三件套）
- [ ] `ragContextual='model'` 10 万块全量重建耗时/缓存命中率与 60 题 v3（fact 30 / multi 12 / bait 8 / refuse 10）`retCov` 对比（未测，不伪造）
- [ ] 本地重排运行时候选拍板：ADR 0067 建议 no-go，默认保持 `rankMode='fast'` / `rag_rerank=false`，待用户确认

**验证命令**

```bash
pnpm typecheck && pnpm lint
pnpm test:unit && pnpm test:coverage && pnpm gate:coverage-delta && pnpm gate:baseline
pnpm test:contract && pnpm test:import && pnpm test:rag-regression && pnpm test:answer-eval
pnpm check:rust && pnpm gate:rust-coverage
pnpm gate:deps && pnpm gate:file-size && pnpm gate:test-count && pnpm gate:flaky && pnpm gate:docs && pnpm gate:adr && pnpm gate:reg && pnpm gate:changelog && pnpm check
```

---

## 三、里程碑粒度规则与反例

**粒度规则**：一个里程碑内的任务必须能在一轮循环里完成并验证；任务步骤按当前里程碑验收标准拆解并记录验证。出现以下情况立即停：

- 需要改 `Prompt.md` 的目标、非目标、阈值或契约；
- 需要新增运行时依赖但没有 ADR；
- 验收标准无法用命令或断言验证；
- 当前里程碑未 ✅，却想"顺手"完成下一个里程碑的文件。

**反例（出现即视为越界）**

1. "先把发布做了，导入以后补"——跳过 M2 的覆盖闸门。
2. "先接真实 AnythingLLM API，文件契约以后再说"——改变已批准的发布方式。
3. "测试太慢，先跳过隔离烟雾"——降低验收标准。
4. "这个文件 700 行但逻辑集中，先不拆"——违反 600 行门。
5. "历史文档也补个假回跳"——违反 A1 与 G5。
6. "译文直接写回原文，省一个文件"——违反 G6 与"永不覆盖原文"。

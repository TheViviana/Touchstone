# 08 · RAG 60 题回归

## 一、来源

`tests/fixtures/rag2/gold_set_v3.json` 是当前基线，共 60 题：fact 30 / multi 12 / bait 8 / refuse 10。v2 的 31 题保留为历史，不再作为门禁口径。v3 新增题都带 `evidence:[{doc,quote}]`，引文可在语料原文中逐条核对；语料指纹写在 `tests/fixtures/rag2/corpus.lock.json`（120 篇、1340326 字、逐篇 sha256）。

扩题不是为了凑数：31 题在 0.87 附近的 95% 置信区间约 ±0.12，单轮波动 4 题就能翻转结论；60 题把区间压到约 ±0.08，并允许分题型设阈值。

## 二、结构

- `meta.counts`：分题型配额；改配额必须同步本节与 `config/quality-gates.json`。
- `meta.corpus`：语料篇数与锁文件路径；`root_env=TOUCHSTONE_GOLD_CORPUS`。
- `meta.thresholds`：总准确率 0.90、fact 0.85、multi 0.80、bait 0.75、refuse 0.90、`stabilityRuns=3`。
- `items[]`：`id`、`type`、`q`、`doc`、`keys`、`answer_keys`，v3 新题另有 `evidence`。
- `type=fact|multi`：必须给出期望文档与答案键；`multi` 的 `doc` 可为「跨文档」。
- `type=bait`：诱饵题，答案必须纠正错误前提，单纯拒答不算通过。
- `type=refuse`：应拒答；不参与文档覆盖率。

## 三、命令

```bash
# 1. 结构与语料锁（离线，CI 默认）：题量/配额/ID/字段 + 引文原文命中 + 答案键依据
pnpm test:rag-gold
# 指定语料根目录（不设则跳过内容校验，只校结构）
TOUCHSTONE_GOLD_CORPUS="/path/to/markdown" pnpm test:rag-gold

# 2. 端到端取证（内置引擎；温度固定 0；可断点续跑）
TOUCHSTONE_GOLD_CORPUS="/path/to/markdown" \
TOUCHSTONE_LLM_API_KEY="$KEY" \
node scripts/rag-gold-run.mjs --chat-model "<model>" --tag s0 --limit 10
# 也可起 HTTP 桥后由外部打 /ask（默认 8014，避开 8010/8011）
node scripts/rag-gold-bridge.mjs --corpus "/path/to/markdown" --chat-model "<model>"

# 3. 离线计分（不重新生成）：分题型、引用、稳定性，写报告与历史
node scripts/rag-gold-score.mjs --tag s0

# 4. 外部 RAG2 旧桥的答案级评测（历史口径，保留）
pnpm test:answer-eval --live
```

阈值在 `config/quality-gates.json`：`items=60`、`retrievalMin=0.95`、`answerMin=0.90`、`citationHitMin=0.85`、`stabilityRuns=3`。报告写入 `reports/rag-gold/<tag>-report.json`（不入库）；每次计分向 `docs/baselines/rag-answer-history.jsonl` 追加一行，取**最差一轮**，避免用最好一轮背书。

## 四、口径

- **检索覆盖**：`fact|multi` 的期望文档出现在 `/search` 前 8 条；`doc=跨文档` 的 multi 以命中文本含至少一个 `keys` 为准。
- **答案**：`answer_keys` 是语义分组，组内任一写法命中即该组满足；单题组满足率 ≥ 0.6 记对；`refuse` 看拒答标记；`bait` 必须命中纠错要点。
- **引用命中（文档级，入门禁）**：期望文档出现在响应 `citations` 里即命中。它与历史 0.8824 口径可比，避免换口径后曲线断裂。
- **引用支撑（块级，单列诊断）**：引用块正文至少含一个答案组才算支撑；文本截断、跨块拼接都可能造成假阴性，因此只报告、不入阈值。两者一起看，才能区分「引对文档」与「引到能支撑的原句」。
- **稳定性**：同一题跨轮对错翻转记为 `unstable`；门禁取各轮最差值，不足 3 轮报告 `insufficient-runs`，不冒充稳定。
- **温度**：由测量桥固定（默认 0），评测脚本不传，避免调用方漏传导致漂移。
- **语料**：评测前必须通过 `corpus.lock.json` 校验；语料变更要显式 `--update-lock` 并重跑基线，不能拿旧数字比新语料。
- 真实写入只允许隔离桥 8011/8014；生产 8010 只读。

## 五、基线（2026-12-26，S0）

内置引擎、出厂默认（`rag_engine=builtin`、`rag_rerank=false`、`minScore=0`）、温度 0、120 篇 / 2741 块 / 1024 维、`bge-m3-mlx-4bit` + `Qwen3.5-9B-OptiQ-4bit`，单轮 60 题：

| 指标                   | 结果            | 门槛 | 判定           |
| ---------------------- | --------------- | ---- | -------------- |
| 总准确率               | 0.9000（54/60） | 0.90 | 压线（单轮）   |
| fact                   | 0.8667（26/30） | 0.85 | 通过           |
| multi                  | 0.9167（11/12） | 0.80 | 通过           |
| bait                   | 0.8750（7/8）   | 0.75 | 通过           |
| refuse                 | 1.0000（10/10） | 0.90 | 通过           |
| 引用命中（文档级）     | 0.6333（19/30） | 0.85 | 未通过         |
| 引用支撑（块级，诊断） | 0.4667（14/30） | —    | 单列，不入阈值 |
| fact 前 8 检索覆盖     | 0.6333（19/30） | 0.95 | 未通过         |

错题：`F02,F05,F17,F27,M03,B01`。引用未命中的 11 道 fact 里 9 道是期望文档根本没进前 8，瓶颈在召回/排序而非生成；详见 `docs/reviews/2026-12-26-rag-accuracy-review.md` 第十三节。

### 5.1 S1 快排基线（2026-12-26，ADR 0057）

同一语料、同一模型、温度 0、单轮 60 题；排序改为快排特征融合（RRF 骨架 + 向量/BM25/标题/章节/文档先验）、BM25 纳入标题与章节、同文档配额 2、地板 0.18：

| 指标                   | 结果            | 门槛 | 相对 S0 |
| ---------------------- | --------------- | ---- | ------- |
| 总准确率               | 0.9167（55/60） | 0.90 | +0.0167 |
| fact                   | 0.9000（27/30） | 0.85 | +0.0333 |
| multi                  | 0.9167（11/12） | 0.80 | 持平    |
| bait                   | 0.8750（7/8）   | 0.75 | 持平    |
| refuse                 | 1.0000（10/10） | 0.90 | 持平    |
| 引用命中（文档级）     | 0.7000（21/30） | 0.85 | +0.0667 |
| 引用支撑（块级，诊断） | 0.6667（20/30） | —    | +0.2000 |
| fact 前 8 检索覆盖     | 0.7333（22/30） | 0.95 | +0.1000 |

错题：`F02,F27,F28,M03,B01`。引用未命中 9 道：`F02,F04,F07,F08,F09,F13,F17,F29,F30`；其中 `F04/F08/F09/F17` 是双语语料里期望英文原版、实际引用中文对照版（金样口径问题，另案），其余 5 道是真实召回漏点。检索覆盖用 `node scripts/rag-gold-retrieval.mjs --rank-mode fast` 单独测量，不调生成模型。

被否方案与取舍见 ADR 0057：纯特征融合 0.6000 覆盖被否；同文档配额 1 的检索 0.8333、引用 0.7333 更高，但答案掉到 0.8333，不作为默认。

历史 31 题基线（2026-12-20，生产 8010 只读）`retCov=0.9565`（22/23）是**重排开启**口径，不能代表出厂默认；同语料默认 RRF 为 0.4348，已作为失败行保留在 `docs/baselines/rag-regression-history.jsonl`。

## 六、演进

- 新增题目必须同时给出期望文档、答案键与 `evidence`；先跑 `test:rag-gold` 再入基线。
- 修改索引策略、切块、嵌入模型或语料时必须重跑并记录差异；语料变更先更新锁。
- 题目删除或口径变化必须先改本节并说明原因；不得为达标删题或放宽判据。

## 七、产品级回归（M1 起）

| 编号    | 场景                                        | 测试                                      |
| ------- | ------------------------------------------- | ----------------------------------------- |
| REG-001 | 新建笔记后编辑并保存                        | `src/services/workspace-store.test.ts`    |
| REG-002 | 外部修改后保存进入冲突，强制覆盖恢复        | 同上                                      |
| REG-003 | 搜索匹配正文且保持打开笔记                  | 同上                                      |
| REG-004 | 切换笔记前保存未保存修改                    | 同上                                      |
| REG-005 | 重新加载磁盘版本并清除冲突                  | 同上                                      |
| REG-006 | 状态修改可保存                              | 同上                                      |
| REG-007 | 读取失败进入错误态                          | 同上                                      |
| REG-008 | 打开不存在笔记不改变状态                    | 同上                                      |
| REG-009 | 创建/覆盖失败保留错误信息                   | 同上                                      |
| REG-010 | 冲突时另存副本                              | 同上                                      |
| REG-011 | 保存后新建 store 重新加载内容一致           | 同上                                      |
| REG-012 | 外部修改且无本地改动时自动重载              | 同上                                      |
| REG-013 | 外部修改且本地有改动时进入冲突              | 同上                                      |
| REG-014 | 自身保存不触发外部冲突                      | 同上                                      |
| REG-015 | 切换笔记时停止上一个监听                    | 同上                                      |
| REG-016 | 自动保存默认去抖 1200ms                     | `src/ui/editor/useAutosave.test.ts`       |
| REG-017 | 文件监听默认轮询 1500ms                     | `src/adapters/tauri/file-watcher.test.ts` |
| REG-018 | 点阵大纲只收顶层标题，与 mdast 同口径       | `src/kernel/outline.test.ts`              |
| REG-019 | 翻译段落分块、围栏与 URL 不送模型、单块重试 | `src/kernel/translate.test.ts`            |
| REG-020 | 发布阶段结果只属于持锁事务                  | `src/services/publish-pipeline.test.ts`   |
| REG-021 | 短文不可滚动保留点阵点击高亮                | `src/ui/reading/ArticleOutline.test.tsx`  |
| REG-022 | 新建笔记生成手写保真基线并回填              | `src/services/workspace-store.test.ts`    |
| REG-023 | 基线生成失败不新建笔记并给出原因            | `src/services/workspace-store.test.ts`    |
| REG-024 | 对话草稿只进 staging 且需用户确认           | `src/services/tool-loop.test.ts`          |
| REG-025 | 不配 `rankMode` 时默认走快排                | `src/services/retrieval-search.test.ts`   |
| REG-026 | 快排分数 0..1，低于地板弃答                 | 同上                                      |
| REG-027 | 同文档配额 2，不淹没跨文档问题              | 同上                                      |
| REG-028 | 标题/章节进 BM25 倒排                       | `src/kernel/rag/rag-core.test.ts`         |
| REG-029 | 未重排命中不塞进上下文                      | `src/services/retrieval-search.test.ts`   |
| REG-030 | 引用门禁文档级、块级支撑单列                | `tests/contract/rag-answer-eval.test.mjs` |

| 编号      | 场景                                                 | 测试                                |
| --------- | ---------------------------------------------------- | ----------------------------------- |
| UI-E2E-01 | 新建、编辑、保存、表格渲染                           | `e2e/workbench.spec.ts`             |
| UI-E2E-02 | 自动保存与结论统计联动                               | `e2e/workbench.spec.ts`             |
| UI-E2E-03 | 搜索过滤列表                                         | `e2e/workbench.spec.ts`             |
| UI-E2E-04 | 右栏七段文章关联，概念可写解释                       | `e2e/reading.spec.ts`               |
| UI-E2E-05 | 点阵大纲生成与阅读态跳转                             | `e2e/reading.spec.ts`               |
| UI-E2E-06 | 联网翻译外框卡片与关闭恢复原文                       | `e2e/reading.spec.ts`               |
| UI-E2E-07 | KaTeX 公式与缺失图片占位                             | `e2e/reading.spec.ts`               |
| UI-E2E-08 | 双链跳转与原路退回                                   | `e2e/reading.spec.ts`               |
| UI-E2E-09 | 命令面板搜索并执行                                   | `e2e/reading.spec.ts`               |
| UI-E2E-10 | 审核后刷新待审核区不再出现该条                       | `e2e/publish.spec.ts`               |
| UI-E2E-11 | 导入→审核→发布→校验→撤回全链路                       | `e2e/publish.spec.ts`               |
| UI-E2E-12 | 对话视图流式回答与引用回跳                           | `e2e/workspace.spec.ts`             |
| UI-E2E-13 | 对话工具卡片：`propose_note` 待确认→确认仅写 staging | `e2e/tools.spec.ts`                 |
| UI-VIS-01 | 工作台浅色 / 深色视觉快照（本机维护）                | `e2e/visual.spec.ts`                |
| UI-VIS-02 | 阅读与点阵大纲视觉快照                               | `e2e/visual.spec.ts`                |
| UI-VIS-03 | 审核态发布面板视觉快照                               | `e2e/visual.spec.ts`                |
| UI-VIS-04 | 液态玻璃工作台浅色 / 深色视觉快照                    | `e2e/visual.spec.ts`                |
| UI-VIS-05 | 设置外观 / 诊断面板视觉快照                          | `e2e/visual.spec.ts`                |
| UI-VIS-06 | 对话引用检查器视觉快照                               | `e2e/visual.spec.ts`                |
| UI-VIS-07 | 命令面板浮层视觉快照                                 | `e2e/visual.spec.ts`                |
| UI-VIS-08 | 知识库视图视觉快照                                   | `e2e/visual.spec.ts`                |
| UI-VIS-09 | 导入覆盖报告视觉快照                                 | `e2e/visual.spec.ts`                |
| CSP-01    | src 外网字面量全部登记进 CSP                         | `tests/config/tauri-config.test.ts` |

映射表由 `pnpm gate:reg` 校验：编号连续唯一、测试文件存在、每个编号都在对应测试文件里以 `REG-xxx` 标记出现；改测试时同步改表。

## 八、触发矩阵

| 改动                                                                                                           | 必须重跑                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/kernel/**`、`src/services/**`                                                                             | `pnpm test:unit`、`pnpm test:coverage`、`pnpm gate:coverage-delta`                                                                                                                                                                                                                                          |
| `src/ui/**`、样式                                                                                              | `pnpm test:unit`、`pnpm test:e2e`                                                                                                                                                                                                                                                                           |
| `src/adapters/tauri/**`、监听                                                                                  | `pnpm test:unit`、`pnpm test:e2e`、`pnpm gate:rust-coverage`；CI 额外分派 `e2e-desktop`                                                                                                                                                                                                                     |
| `src/adapters/rag/**`、假服务                                                                                  | `pnpm test:unit`、`pnpm test:contract`、`pnpm test:rag-regression`                                                                                                                                                                                                                                          |
| `src/adapters/llm/**`                                                                                          | `pnpm test:unit`、`pnpm test:contract`                                                                                                                                                                                                                                                                      |
| 上下文检索（`src/kernel/rag/contextual.ts`、`index-service`、`ragContextual`）                                 | `pnpm test:unit`、`pnpm test:coverage`、`pnpm gate:coverage-delta`；改嵌入口径需 `pnpm test:rag-regression --live` 并记录差异（CL-203）                                                                                                                                                                     |
| 引用核验与答案自检（`src/kernel/rag/claim-check.ts`、`answer-check-service.ts`、`ragSelfCheck`）               | `pnpm test:unit`、`pnpm test:contract`、`pnpm test:answer-eval`（离线 schema；live 可选，CL-204）                                                                                                                                                                                                           |
| 本地隐私网关（`src/kernel/privacy.ts`、`egress-guard.ts`、`privacyRedact`）                                    | `pnpm test:unit`、`pnpm test:contract`、`pnpm test:e2e`；确认嵌入/重排不在脱敏范围（CL-205）                                                                                                                                                                                                                |
| 长期回忆（`src/kernel/assistant-memory.ts`、`assistant-memory.ts`、`assistantMemory`）                         | `pnpm test:unit`、`pnpm test:e2e`；改存储落点同步 `Prompt.md` 5.1（CL-206）                                                                                                                                                                                                                                 |
| MinerU 版本与覆盖块类型（`mineru.rs`、`pdf-engine.ts`、`coverage-blocks.ts`、`middle-json.ts`）                | `pnpm test:unit`、`pnpm test:import`、`pnpm check:rust`、`pnpm gate:rust-coverage`；真实上游样本更新 `docs/benchmarks/pdf-engine-ab.md`（CL-207）                                                                                                                                                           |
| 受控工具调用（`src/kernel/agent/tools.ts`、`src/services/tool-loop.ts`、`agentTools`、`ToolCallCards`）        | `pnpm test:unit`、`pnpm test:contract`、`pnpm test:e2e`；改工具清单须先改 `Prompt.md` 4.1/6.4.1 与 ADR 0055（CL-208）                                                                                                                                                                                       |
| `src-tauri/**`                                                                                                 | `pnpm check:rust`、`pnpm gate:rust-coverage`；CI 额外分派 `e2e-desktop`（真实二进制 WebDriver 链路）                                                                                                                                                                                                        |
| 索引策略/切块/嵌入模型                                                                                         | `pnpm test:rag-regression --live`，并记录差异                                                                                                                                                                                                                                                               |
| 排序融合（`fusion.ts`、`bm25.ts`、`retrieval-search.ts`、`rankMode`）                                          | `pnpm test:unit`、`pnpm test:contract`；改权重/配额须用 `node scripts/rag-gold-retrieval.mjs` 复测检索覆盖，改默认值须重跑 3 轮 S1 基线（ADR 0057）                                                                                                                                                         |
| `fixtures/import/**`、导入夹具                                                                                 | `pnpm test:import`（材料、哈希与金样口径）                                                                                                                                                                                                                                                                  |
| 发布、撤回、引用回跳（M3）                                                                                     | `tests/wiring/publish-wiring.test.ts`、`tests/wiring/isolated-smoke.test.ts`（假桥 8011 版）、`pnpm test:e2e`（含已发布删除确认自动撤回提示）；撤回失败回滚由 `src/services/publish-verifier.test.ts`、阶段结果隔离由 `src/services/publish-pipeline.test.ts` 覆盖；真机人工烟雾 `pnpm test:smoke:isolated` |
| 翻译（`src/kernel/translate.ts`、`src/services/translate-service.ts`、`src/adapters/translate/**`）            | `pnpm test:unit`、`pnpm test:e2e`（UI-E2E-06 联网翻译卡片）                                                                                                                                                                                                                                                 |
| 阅读与右栏（`src/ui/reading/**`、`src/ui/rail/**`、`src/kernel/article-insights.ts`、`src/kernel/outline.ts`） | `pnpm test:unit`、`pnpm test:e2e`（UI-E2E-04～09）                                                                                                                                                                                                                                                          |
| `src-tauri/tauri.conf.json`、CSP / 权限                                                                        | `pnpm test:unit`（`tests/config/tauri-config.test.ts` 外网源契约）、`pnpm check:rust`                                                                                                                                                                                                                       |
| `src/main.tsx`、`src/compose.ts`                                                                               | `pnpm test:unit`、`pnpm test:e2e`                                                                                                                                                                                                                                                                           |
| `tests/wiring/**`、`tests/property/**`、`tests/config/**`、`src/test/**`                                       | `pnpm test:unit`                                                                                                                                                                                                                                                                                            |
| README / AGENTS / 用户手册 / FAQ / Plan / 里程碑状态                                                           | `pnpm check`（`gate:docs`、`gate:baseline` 数字与链接）                                                                                                                                                                                                                                                     |
| `scripts/gates/**`、门禁脚本、`scripts/trigger-matrix.mjs`                                                     | `pnpm test:gates`、`pnpm check`；改动范围可先跑 `pnpm trigger:matrix` 看应重跑命令                                                                                                                                                                                                                          |
| `scripts/e2e-desktop/**`、Linux 桌面 WebDriver E2E                                                             | `pnpm test:e2e:desktop`（仅 Linux 可跑；CI `e2e-desktop` 必需 job，ADR 0064）                                                                                                                                                                                                                               |
| 视觉快照（`e2e/visual.spec.ts`、`src/styles/**`、`src/theme/**`）                                              | 本机 `pnpm exec playwright test e2e/visual.spec.ts --update-snapshots` 并复核差异（CI 不比对像素）                                                                                                                                                                                                          |

## 九、尚未有的回归

- 答案质量量化基线（live）：离线判分与 schema 已固化在 `pnpm test:answer-eval` 与 `tests/contract/rag-answer-eval.test.mjs`；对真实 8010 的 `--live` 需本机桥在线，CI 尚未跑。历史记入 `docs/baselines/rag-answer-history.jsonl`（带 `status` 与阈值），与检索历史对称接入 `release:check`（最近一次通过 + 最新未通过需五字段豁免）。
- 撤回后不可召回：已由 `tests/wiring/isolated-smoke.test.ts` 对假桥持续断言（撤回后 `/docs`、`/search` 与 `/ask` 引用均空），真机由 `pnpm test:smoke:isolated` 验证；生产桥上的定期 live 回归仍未接 CI。
- 发布失败回滚一致性：已有单测（`publish-verifier.test.ts`、`publish-pipeline.test.ts`）、`publish-wiring.test.ts`（重发重建失败回滚保持旧版并能再次发布）与 `isolated-smoke.test.ts`（重建失败回滚仍可召回）覆盖；真机人工烟雾保留。
- 触发矩阵自动化：`pnpm trigger:matrix` 输出建议命令；CI 已按 PR diff 调用 `scripts/trigger-matrix.mjs --dispatch` 强制分派 `quality` / `rust` / `e2e` / `e2e-desktop`（未命中规则或映射缺失时回退全量，push/定时/手动触发直接全量）。`--live` RAG 回归仍需本机 8010 桥，未由 PR 自动触发。
- 导入器的双模式回归：四个导入器已有金样逐字对比（`src/adapters/importers/*.test.ts`）与源/输出字符比实测（CL-021）；删除块的记账、逐块确认与恢复已实现，但只有 HTML 导入器记账，恢复追加在正文末尾（CL-025）。`clean` 清洗器与 `fidelity`/`clean` 双模式的真实样本回归仍未实现，缺失期间不得用 `fidelity` 单模式绿灯宣称清洗已验证。

## 十、内置引擎（builtin）live 证据清单

默认引擎是 `builtin`（ADR 0045），它跑在应用进程内，没有 HTTP 端点；`pnpm test:rag-regression --live` 与 `pnpm perf:rag` 都靠 `POST /search` 取结果。`scripts/rag-builtin-bridge.mjs`（`pnpm rag:bridge`）就是补这一段：它用 Vite `ssrLoadModule` 加载真实的切块、BM25、嵌入、向量索引与 `createRetrievalService`，把 `<workspace>/custom-documents` 建成内存索引后暴露与旧桥一致的只读接口，不写任何索引文件。

### 前置

- 知识库已有真实发布文档（`custom-documents/*.json` 非空），gold 集里的文档标题能在其中命中。
- 嵌入端点（OpenAI 兼容 `/v1/embeddings`）可用时用默认模式；不可用时只能显式 `--no-embed`，此时**只有 BM25**，结果不能当作向量检索证据写进历史。

### 步骤

```bash
# 1. 起桥（默认 8011，刻意避开生产桥 8010）；输出会打印文档数、块数、模式与嵌入模型
#    0.95 门槛需要 cross-encoder 重排：传入 --rerank-model bge-reranker-v2-m3，且 --llm-url 指向提供 /v1/rerank 的端点；
#    不传时走默认 RRF（2026-12-26 在 120 篇 / 2741 块历史语料上实测仅 0.4348，不能当作达标证据）。
pnpm rag:bridge --workspace <工作区根目录> --rerank-model bge-reranker-v2-m3

# 2. 31 题 live 检索回归：证据按引擎与提交号写入历史
TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 \
  TOUCHSTONE_COMMIT=$(git rev-parse --short HEAD) \
  node scripts/rag-regression.mjs --live --engine builtin

# 3. 检索 p95（默认 20 轮，查询可用 PERF_QUERY 指定）
TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 pnpm perf:rag
```

### 记录与判定

- 证据字段：`engine=builtin`、提交号、嵌入模型名、块数与维度（桥的启动行 + `/health`）、`retCov` 与阈值、p95 与阈值、执行日期与机器。缺任一项视为未验证。
- 通过条件：`rag-regression --live` 的 `retCov` 不低于阈值且历史行 `status=passed`；`perf:rag` 退出码 0。两条都过了才能改 `Plan.md` 的 M6 状态。
- 配置口径：2026-12-26 实测 `retCov=0.9565` 对应**重排开启**（`--rerank-model bge-reranker-v2-m3`），默认 RRF 同语料仅 `0.4348`（失败行已入历史）；`perf:rag` 默认 RRF `p95=48.0ms` 通过，重排开启时单次约 6.3s 会触发脚本 5s 超时。两项指标存在精度/延迟取舍，报告时必须同时注明档位。
- 10 万块基准按 `docs/benchmarks/rag-builtin.md` 的口径在同一个桥上量：块数用 `/health` 的 `chunks` 核对，加载与写入耗时取自应用内诊断页（`rag_index_status`），检索 p95 取自步骤 3。
- 失败处理：嵌入不可达时桥会直接退出并提示，不要用 `--no-embed` 的结果冒充向量证据；`retCov` 不达标先查切块与文档标题是否与 gold 集一致，再查 `custom-documents` 是否有正文为空的文档（桥会在 stderr 列出被跳过的文件）。
- Tauri WebView ↔ IPC 真实磁盘端到端：Linux 已由 `ci.yml` 的 `e2e-desktop` 必需 job（`tauri-driver` + WebKitWebDriver + xvfb，ADR 0064）覆盖真实二进制三条链路（导入→审核保存、发布→检索命中→撤回、重启持久化）；macOS WKWebView 无 WebDriver，交互仍由启动探针 `probe:launch` 承担，**不得把 Linux 结果外推为 macOS 交互已验证**。

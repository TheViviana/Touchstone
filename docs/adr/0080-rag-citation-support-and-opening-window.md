# ADR 0080 · RAG 引用块支撑度校准与方式追问章节开头窗口（S8）

- 状态：已实施
- 日期：2026-12-28
- 关联：ADR 0071（S2 召回权重/词项）、ADR 0072（S3 上下文扩展/零块回退）、ADR 0077（S5 多块辅助上下文）、ADR 0078（S6 多面预算/兜底）、ADR 0079（S7 自检与引用校准）；`Prompt.md` 6.4/第七节；`docs/08-RAG-REGRESSION.md` 5.8

## 1. 背景与诊断

S7 达到 3 轮答案 `60/60`、`unstable=[]`、引用命中 `29/30`、块级支撑 `27/30`。剩余引用层问题为 `F13`、`F29` 块级支撑 weak，以及 `F08` 文档级引用口径残留：

- **F13 同文档选错块**：期望文档 `handling-comments.md` 已被引用，金样原句 “The goal of review is to maintain the quality of our codebase and our products.” 位于辅助块 `5357e17da6283e3d`（ord 1，`Don't Take it Personally`），但引用校准按文档最高检索分选中了主块 `572f4cb9bd24dca3`（ord 8，`Resolving Conflicts`，分数 0.5931 > 0.5865），该块不含答案支撑词，导致 `citationSupport=false`。根因是同文档候选只按检索分选块，没有考虑块对已生成答案的支撑度。
- **F29 章节开头后续关键块未进上下文**：问题“Google 认为大家对代码评审流程的抱怨，大多可以通过什么方式消除？”主命中 `speed.md` 主块 `341614bfa8bb000d`（ord 0，章节 `Why Should Code Reviews Be Fast?` 开头），辅助首块取同章节相邻 `f122b73eeab7ce86`（ord 1）；金样证据块 `fcd610258484d613`（ord 2，含原句 “Most complaints about the code review process are actually resolved by making the process faster.”）因次块按“跨章节最高分”选择且预算被其他文档占用而未进入上下文，答案只能引用 `pushback.md` 近似句，`citationSupport=false`。
- **F08 口径冲突（保留残留）**：期望文档 `05-Twelve-Factor/更新稿-英文/toc.md` 块 `4ceeac64683ade37`（含 `## [XI. Logs] ### Treat logs as event streams`）在本题检索候选分仅 0.3895，远低于 top8 末位主命中 0.4463，未进入 top8/上下文；该文档是英文更新稿目录页，而中文提问对应的原句最完整正文是 `05-Twelve-Factor/中文经典版/11-日志.md`（主命中第 1 且被引用）。金样指向目录页与现有“与提问语言一致的原始正文优先”规则存在口径冲突，且 `toc.md` 属于引用校准显式排除的导读/索引/目录类文档。通用双语同级检索最多命中同目录的 `更新稿-英文/logs.md` 正文，无法自然落到 `toc.md`；若为命中该目录页而引用它，会破坏“原始正文优先”规则并影响其他双语题，需明显特判，因此本次不做硬编码，保留为已知口径残留。

## 2. 候选方向与 A/B

| 方向                 | 方案                                                                                                                                             | 结果/取舍                                                                                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 引用校准同文档选块   | 同文档候选只按检索分（S7 现状）                                                                                                                  | F13 选到同文档高分块 `572f4cb9` 不含支撑句，weak 保持                                                                                                                       |
| 引用校准同文档选块   | 保留文档按最高检索分排序与每篇 1 块/最多 4 块，同文档候选按 `supportText`（答案）词项重叠降序、再按检索分与 `chunk_id` 稳定排序                  | 对 S7 180 份响应离线复算：citationHit 保持 29/30，citationSupport `27/30 → 28/30`（weak 仅剩 F29），F13 引到 `5357e17d`；采用                                               |
| 方式追问章节开头窗口 | 所有章节开头主命中都取后续窗口并优先预算                                                                                                         | 60 题中 17 题上下文变化，影响面大，拒绝                                                                                                                                     |
| 方式追问章节开头窗口 | 方式/方法追问（`方式/方法/办法/途径`）且主命中是某章节首个块、该章节至少三块、第二块延续候选分不低于相邻块时，取同章节开头后续两块并优先分配预算 | 60 题中仅 `F29` 上下文变化（`+fcd61025`，预算挤出 `standard.md` 的次块）；与引用校准合算离线复算 citationSupport `28/30 → 29/30`（weak 为空）、citationHit 保持 29/30；采用 |
| 方式追问章节开头窗口 | 扩大意图到 `怎么/为什么` 且不设强相关约束                                                                                                        | 会改变 `M12`（multi）与 `R03`（refuse）上下文，存在行为回归风险，拒绝                                                                                                       |
| F08 双语/目录口径    | 双语同级伴随检索 / 文档级 provenance                                                                                                             | 同级英文 `logs.md` 非金样期望 `toc.md`；引用 `toc.md` 与原始正文优先、排除导读目录规则冲突，无低风险通用方案，维持残留                                                      |

## 3. 最终设计与实现

1. `src/kernel/rag/citation-calibration.ts`：
   - `CitationCandidate` 增加可选 `text?: string`；新增 `CitationCalibrationOptions { supportText?: string }`。
   - `pickCalibrationHits(hits, existing, limit = 4, options = {})` 保持文档级语义不变（排除已有引用文档/块、导读/索引/概览类文档、非正分命中；文档按最高检索分降序，每篇至多 1 块，最多 `limit` 块）。
   - 同文档候选块在提供 `supportText` 时按与支持文本的 `tokenizeForSearch` 唯一词项交集数量降序择优，重叠相同再按检索分降序、`chunk_id` 升序；未提供 `supportText` 时重叠恒为 0，退化为原有检索分排序。纯函数、零 IO，不引入新依赖。
2. `src/kernel/rag/aux-select.ts`：
   - `AuxiliaryContextInput` 新增可选 `methodIntent?: boolean`。
   - 在未命中原因小节开头分支且 `methodIntent === true` 时，若主命中是同文档其章节按 ordinal 排序的首个块、该章节至少含 3 个块，且该章节 `ord+1` 与 `ord+2` 两块均通过候选过滤、`ord+2` 候选分 ≥ `ord+1` 候选分，则 `opening` 取这两块并标记优先分配预算（与原因小节开头相同的预算优先级）；其余情况完全保持 S5/S6/S7 选择逻辑（相邻优先、跨章节最高分、多面兜底、每篇至多 2 块），输出仍按主命中顺序稳定去重。
3. `src/services/retrieval-aux.ts`：新增 `METHOD_QUERY = /(?:方式|方法|办法|途径)/`，`buildAuxiliaryHits` 按主查询判断并向 `selectAuxiliaryHits` 传 `methodIntent`；预算公式与 `variantCount` 不变。
4. `src/services/retrieval-service.ts`：`toCitationDocuments` 调用 `pickCalibrationHits(hits, merged, CITATION_CALIBRATION_LIMIT, { supportText: answer })`；提示词、显式引用/链接引用合并顺序、去重逻辑不变。
5. `Prompt.md` 6.4、`docs/02-MODULES.md`、`docs/08-RAG-REGRESSION.md` 同步 S8 契约、REG-038 更新与 REG-039 登记；`docs/adr/README.md` 登记 0080。
6. 不变语义：金样、语料、阈值、判分脚本、默认档参数、切块参数、`FAST_*` 权重/floor/配额、主检索 `hits`、提示词与生成参数均未改；无新增依赖、网络调用或模型调用；`F08` 无特判。

## 4. 测试

- `src/kernel/rag/citation-calibration.test.ts`（REG-038，5 用例）：新增“同文档候选有支撑文本时优先选与答案重叠更高的块，文档排序与限量不变”；原有参考类识别、过滤去重限量、同分稳定排序、已有块所在文档不重复补块保持通过。
- `src/kernel/rag/aux-context.test.ts`（REG-036/REG-039，6 用例）：新增“方式追问且主命中是章节开头时取同章节后续两块，延续更弱时保持原选择”（含无意向保持原选择、延续分更低保持原选择、预算紧张时优先保障方式追问文档）；原有 5 个用例保持通过。
- `src/services/retrieval-service-citations.test.ts`（6 用例）：新增“引用校准同文档候选优先选与答案重叠更高的块，不改变文档级补齐”；原有显式引用、链接归并、无标记回退等保持通过。
- 全量 `pnpm test:unit`：274 文件 / 1860 声明用例 / 运行时 1870；`pnpm test:coverage`：行 98.43% / 语句 96.65% / 函数 96.88% / 分支 89.90%。

## 5. 答案/引用复测与门槛

检索复核（`--tag s8-retrieval`）：overall/fact hit@8 `0.9667（29/30）`、MRR `0.6475`、miss 仅 `F08`，与 S4～S7 一致，确认主检索 `hits` 未改。

答案级 3 轮 live（`--tag s8 --run 1/2/3 --limit 60`，`rag-gold-score.mjs --tag s8 --min-runs 3`）：

| 轮次 | 答案  | 答案 miss | 引用命中 | 引用 miss | 块级支撑         |
| ---- | ----- | --------- | -------- | --------- | ---------------- |
| run1 | 60/60 | 无        | 29/30    | F08       | 29/30（weak 无） |
| run2 | 60/60 | 无        | 29/30    | F08       | 29/30（weak 无） |
| run3 | 60/60 | 无        | 29/30    | F08       | 29/30（weak 无） |

汇总：最差/均值答案 `1.0/1.0`；分型最差 `fact 1.0 / multi 1.0 / bait 1.0 / refuse 1.0`；引用命中 `0.9667（29/30，miss F08）`、块级支撑 `0.9667（29/30，weak 无）`；3 轮 `unstable=[]`（`unstableRate=0`）；`docs/baselines/rag-answer-history.jsonl` 已由计分脚本真实追加 `passed` 行（`accuracy:1`、`citationHitRate:0.9667`、`misses:[]`）。门槛（`Prompt.md` 第七节）：答案最差 `1.0 ≥ 0.90`、citation `0.9667 ≥ 0.85`、fact `1.0 ≥ 0.85`、multi `1.0 ≥ 0.80`、bait `1.0 ≥ 0.75`、refuse `1.0 ≥ 0.90`，全部通过。相对 S7：`F13`（引用块 `5357e17da6283e3d`）与 `F29`（上下文补入 `fcd610258484d613` 并在回答/引用中命中原句）块级支撑转 true，块级支撑 `27/30 → 29/30`，citationHit 保持 `29/30`、3 轮答案保持 `60/60`；**S8 通过**。

## 6. 遗留与后果

- `F08` 保留为已知口径残留：期望 `05-Twelve-Factor/更新稿-英文/toc.md`（英文目录页）未进 top8/上下文，且与原始正文优先及参考类文档排除规则冲突；未做题目/文件名/关键词特判。
- 引用校准在同文档内改为按答案支撑择优后，引用块更贴近答案原句，但仍只是来源补齐，不代表逐句支撑全部结论，界面继续保留原文回跳。
- 方式追问章节开头窗口只在结构条件（章节首块、至少三块、延续分不弱）与方式/方法意图同时满足时触发，60 题仅 `F29` 上下文变化；后续新增方式类问法会自然受益，其他问法保持原逻辑。
- 生成耗时与上下文预算未变（单面 ≤5400、多面 ≤7000 字）；评测产物在 `reports/rag-gold/`（gitignore）；未执行 `git add/commit/push`（用户未要求）。

# 砚 Touchstone・英文问句的跨语言检索增强（方案①：中文子查询并跑）

> 评审稿（不改产品代码）・文档状态：待定案（等拍板后再进 P0）・日期：2027-01-01
> 关联：`docs/08-RAG-REGRESSION.md`（「英文跨语言检索缺口诊断（2026-12-31，B05 实证）」与 en-s10 / en-s11 小节）、`docs/06-TESTING.md`、`docs/adr/0094-trilingual-i18n.md`、`docs/proposals/2026-12-30-trilingual-i18n.md`、`docs/02-MODULES.md`（六边形分层与禁令）、CL-398

## 0. 一页纸摘要

| 要素         | 内容                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 要解决的问题 | 英文 `locale` 下问句走的是英文向量，而语料主体是中文；答案只存在于中文文档时，英文问句的向量近邻完全不命中该文档，模型只能诚实拒答。B05 是已被实证的一例，且英文基线 12 次里 11 次都有它                                                                                                                                                                                                                                                 |
| 目标         | 英文界面提问时，让「答案只在中文文档里」的题也能把该文档检索进前 8：B05 由随机项转为稳定得分；同时中文侧读数不下降                                                                                                                                                                                                                                                                                                                       |
| 方案主线     | ① 英文问句触发一次中文子查询（用既有 `TranslateChatPort` 把问句译成简体中文，或退化为抽英文关键词直查），作为**非主查询变体**并入现有融合链路；主查询仍排最高优先级，融合与配额规则不变；默认关闭（`ragCrossLingual=false`），仅英文实验期开启                                                                                                                                                                                           |
| 关键改动点   | `src/kernel/rag/context.ts`（纯函数：语言判定 + 变体合并）、`src/ports/rag-engine.ts`（`RetrievalSettings` 与 `RetrievalServiceDeps` 增可选能力）、`src/services/retrieval-search.ts:393` `search()`（取变体 → 一起 embed → 走既有融合）、`src/services/retrieval-service.ts:232`（把 `locale` 传给 `search`）、`src/compose-rag.ts:132`（装配与开关）、gold 桥诊断字段、单测 + 三语文案（若新增提示文案）                               |
| 验收口径     | 检索层：英文 B05 问句前 8 必须含 `02-ProGit/08-自定义-Git.md`；en gold `hit@8` 保持 1.0、`MRR` 不低于 0.75。回答层：英文 live 3 轮（en-s12）accuracy ≥ 0.9333 且 B05 3/3、citation ≥ 0.95、`unstable=0`；中文 live 3 轮 accuracy ≥ 0.9833（不得低于 59/60）、citation ≥ 0.9333。性能：`pnpm perf:rag` 检索 p95 增幅 ≤ +25% 且绝对值 ≤ +80ms（实测判定，不做预先产品承诺）                                                                |
| 回退方式     | 开关回退（`ragCrossLingual=false`，默认即关）；提交回退（按批次可独立 `git revert`，无数据迁移、不碰语料锁、不改块数与 manifest）；指标回退（任一项未达标即不合并开启，历史照实记 failed）                                                                                                                                                                                                                                               |
| 不做什么     | 不做查询改写模型微调 / 不引入新运行时依赖 / 不改中文金样与英文派生 / 不改 `config/quality-gates.json`、不改产品默认模型 `Qwen3.5-9B-OptiQ-4bit` 与 `locale` 缺省 `zh-Hans` / 本方案不改语料块数（不落「中文文档补英文摘要块」那条路线）/ 不改版本号                                                                                                                                                                                      |
| 分批         | P0 纯函数与单测（无行为变化）→ P1 接线 + 开关（默认关，仅在 gold 桥开启）→ P2 重跑中英基线出读数 → P3 文档与门禁收口（是否做 UI 开关单列决策）                                                                                                                                                                                                                                                                                           |
| 关键风险     | ① 译文质量不稳（对策：主查询永远保留最高权重，中文变体只做补充召回，且翻译失败即降级为无变体，不改变原有行为）；② 多一次 embed + 一次小模型调用带来延迟（对策：只在非中文问句触发、按 `settings.maxSubQueries` 上限封顶、实测 p95 不达标就关）；③ 中文侧回归（对策：语言判定只对非中文问句生效，中文问句变体序列逐字不变，并跑中文 live 对照）；④ 融合被稀释（对策：沿用现有 primary / secondary 通道预算 1.5x / 0.75x，不新增权重参数） |
| 决策请求     | 见第 8 节：①是否按本方案进 P0；②中文子查询用 `TranslateChatPort`（模型译）还是离线关键词/词典规则；③是否给英文界面加可见开关或仅留设置项；④是否同时评估候选②（中文文档补英文摘要块）                                                                                                                                                                                                                                                     |

## 1. 现状证据

| 事实                                                               | 依据                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 英文问句检索不到只在中文文档里的答案，与排序参数无关               | 直接打 gold 桥 `/search`（topK=8）：中文问句「ProGit 里 git archive 只能导出整个仓库，不能把某个目录排除在归档之外，对吗？」第 1 位即 `02-ProGit/08-自定义-Git.md`；英文问句前 8 位为 `02-Git-基础`、`10-Git-内部原理`、`07-Git-工具`、`C-Git-命令`、`05-分布式-Git`、`06-GitHub`、`03-MIT…`、`2019-英文专题`，目标文档缺席；`--rank-mode rrf` 对照桥同一问句前 8 仍无该文档（`docs/08-RAG-REGRESSION.md` 诊断小节） |
| 该文档在全库唯一含 `export-ignore`，且只有中文版                   | `grep -rln "export-ignore"` 仅命中 `02-ProGit/08-自定义-Git.md`；英文版语料不含该内容                                                                                                                                                                                                                                                                                                                                |
| 缺口集中在「答案只在中文文档、问句是英文」这一类，而非整体命中率差 | `node scripts/rag-gold-retrieval.mjs --gold tests/fixtures/rag2/gold_set_v3_en.json` → `hit@8 = 1.0000（30/30）`、`MRR 0.75`：30 道 fact 的期望文档全进前 8，缺口是这一类跨语言题                                                                                                                                                                                                                                    |
| 检索链路目前完全没有语言感知                                       | `src/services/retrieval-service.ts:232` 只调 `deps.retrieval.search(question)`，不带 `locale`；`src/services/retrieval-search.ts:393` 的 `search()` 用 `planQueryVariants(trimmed, settings.maxSubQueries)`（`src/kernel/rag/context.ts:131`）按标点 / 多面问法拆变体，纯中文规则、无语言判定                                                                                                                        |
| 变体已有一套现成的优先级与预算                                     | `src/services/retrieval-search.ts:420-432`：primary 通道 `pool * 1.5`、secondary 通道 `pool * 0.75`，之后统一融合、可选 rerank、`quotaTop(topK, FAST_MAX_PER_DOC)`；新增一个 secondary 变体不需要改融合与配额                                                                                                                                                                                                        |
| 需要的能力已有端口，不必新造                                       | 嵌入端口 `EmbeddingPort.embed({ texts })`（`src/ports/rag-engine.ts:18`）本就支持批量多文本；AI 单段翻译端口 `TranslateChatPort`（`src/ports/translate.ts`）已在 `src/compose-assist.ts:124` 装配为 `translateChat`，RAG 侧装配在 `src/compose-rag.ts:132` 的 `retrievalSettings()`                                                                                                                                  |
| 两套模型都在 B05 失分，说明不是模型能力问题                        | en-s10（Qwen3.5-9B）0.9333、en-s11（gpt-oss-20b）0.9333，miss 集只共享 `F05` / `B05`；gpt-oss 直接答 `Not mentioned in the material.`                                                                                                                                                                                                                                                                                |

## 2. 目标与非目标

**目标**

1. 英文问句在「答案只在中文文档」时，目标文档进入 topK 主命中（先以 B05 为验收样本，再扩到同类题）。
2. 中文问句行为逐字不变：变体序列、通道预算、融合与配额、最终 hits 都不受影响。
3. 可观测、可回退：检索 outcome 与 gold 桥都要能看到「本次用了哪些变体、哪来的」，任何时候一个开关就能回到今天的行为。

**非目标**

- 不做语料改造（不加英文摘要块、不改块数 / 语料锁 / manifest）；
- 不做英文侧的重排模型替换或 `rerank` 默认开启（那是候选③，需 `perf:rag` 支撑，另案）；
- 不承诺「英文准确率追平中文」这类产品级目标；本方案只承诺第 4 节列出的实测口径；
- 不改英文阈值落位（仍记在英文 gold 的 `meta.thresholds`，不并入 `config/quality-gates.json`、不接 `release:check`）。

## 3. 方案设计

### 3.1 数据流（改动后）

```
question + locale
   │
   ├─ planQueryVariants(question)            ← 既有：标点 / 多面拆分，不变
   │
   ├─ needsCrossLingualVariant(question)     ← 新增纯函数：问句非中文 且 开关开启
   │     └─ translateQuery(question, 'zh-Hans')  ← 复用 TranslateChatPort，失败返回 null
   │            └─ 结果作为 secondary 变体追加（受 maxSubQueries 封顶；不再拆更多面）
   │
   ├─ embedding.embed({ texts: variants })   ← 既有：一次批量调用，变体数 +1
   │
   └─ 逐变体召回 → 融合 → 可选 rerank → quotaTop(topK) → assembleContext   ← 全部不变
```

### 3.2 逐文件改动点

| 层 / 文件                                    | 改动                                                                                                                                                                                                                                                                                                                                                            | 说明                                                                                                                         |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| kernel `src/kernel/rag/context.ts`           | 新增 `needsCrossLingualVariant(query: string): boolean`（按 CJK 字符占比判定：中文占比高于阈值即 false）与 `mergeCrossLingualVariant(variants, translated, maxSubQueries)`（把译文作为 `primary: false` 变体追加，超上限时优先保留 primary、丢掉最后一个 secondary；空译文 / 与已有变体重复则原样返回）                                                         | 纯函数、零 IO，符合 kernel 约束；现有 `planQueryVariants` / `splitSubQueries` 签名与行为不动                                 |
| ports `src/ports/rag-engine.ts`              | `RetrievalSettings` 增 `crossLingual?: boolean`；`RetrievalServiceDeps` 增可选 `translateQuery?: (text: string, target: string) => Promise<string \| null>`；`RetrievalOutcome.trace` 条目录变体来源标记（`variant?: 'primary' \| 'sub' \| 'cross-lingual'`）                                                                                                   | 不新增端口文件；能力可选，缺省即今天的行为                                                                                   |
| services `src/services/retrieval-search.ts`  | `search(query, options?)` 的 `options` 增 `locale?: Locale`；`search()` 内：`settings.crossLingual && needsCrossLingualVariant(trimmed) && deps.translateQuery` 时先取译文（`AbortSignal` 透传；异常 / 超时 / 空串 → `warnings.push(...)` 并继续无变体路径），再 `mergeCrossLingualVariant(...)` 交给既有 embed 与融合循环；`runs` / `trace` 记录变体标记与耗时 | 现有 primary/secondary 的通道预算（1.5x / 0.75x）与 `quotaTop` 一行不改；翻译这一步在 embedding 之前，串行一次，便于计时归因 |
| services `src/services/retrieval-service.ts` | `createBuiltinCitationSource.generate()` 第 232 行改为 `deps.retrieval.search(question, { locale })`；拒答文案与提示词逻辑不动                                                                                                                                                                                                                                  | `locale` 已在 `options` 里，只是此前没往下传                                                                                 |
| 装配 `src/compose-rag.ts`                    | `retrievalSettings()` 增 `crossLingual: endpoints.ragCrossLingual ?? false`；`createRetrievalSearch({ ..., translateQuery })`，`translateQuery` 由 `compose-assist.ts` 已构造的 `translateChat` 包一层（`translate(text, '中文')`、8s 超时、失败返回 `null`）                                                                                                   | 默认 off；gold 桥与实验期通过环境变量 / 参数开启，出厂行为不变                                                               |
| 诊断 `scripts/rag-gold-bridge.mjs`           | `/health` 回 `crossLingual` 生效状态；`/search` 响应附 `variants: [...]`（含来源标记）与 `translateMs`                                                                                                                                                                                                                                                          | 只加字段，不改既有字段语义（en-s9…en-s11 的探针口径仍可用）                                                                  |
| i18n                                         | 若新增用户可见文案（如「跨语言检索已降级」提示）走 `src/kernel/i18n/messages/`，三语齐全，`gate:i18n` 通过；纯诊断字段不进界面则不加文案                                                                                                                                                                                                                        | 英文提示词与中文提示词本轮逐字不动                                                                                           |
| tests                                        | `src/kernel/rag/context.test.ts`（判定与合并边界：中英混排、空译文、超上限、重复）；`src/services/retrieval-search.test.ts`（开关关时零调用 `translateQuery`；开关开且英文问句时变体数 +1 且命中包含中文文档路径；翻译抛错时行为等价旧路径并带 warning）；`retrieval-service.locale.test.ts`（`locale` 透传到 `search`）                                        | 断言用假端口，不联网                                                                                                         |

### 3.3 与候选②③的关系

- ②（中文文档补英文摘要块）会改块数与语料锁，历史 12 行英文 / 27 行中文读数将不可比，代价最大，后置。
- ③（英文界面默认开 `rerank`）解决的是「排序偏好」，而本缺口是「根本没召回」，`--rank-mode rrf` 对照已证明排序侧无效，单独开 rerank 不会命中目标文档。
- 因此本方案只在**召回侧**加一条语言通道，最小改动、可单独回退。

## 4. 验收口径

| #   | 指标                     | 命令 / 观测点                                                                                                                                                                                       | 通过线                                                                    | 参照现状                                    |
| --- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------- |
| 1   | 目标文档召回（B05 探针） | gold 桥（开启 `crossLingual`）`POST /search`，英文 B05 问句、topK=8                                                                                                                                 | top8 含 `02-ProGit/08-自定义-Git.md`                                      | 今天不在 top8（fast 与 rrf 皆然）           |
| 2   | 检索整体指标             | `node scripts/rag-gold-retrieval.mjs --gold tests/fixtures/rag2/gold_set_v3_en.json --tag v31-en-xl-retrieval`                                                                                      | `hit@8` 保持 1.0000，`MRR` ≥ 0.75                                         | `hit@8` 1.0000 / `MRR` 0.75                 |
| 3   | 英文回答基线             | 8018 桥（gpt-oss）+ `pnpm test:answer-eval:en --live --runs 3 --tag en-s12`；8017 桥（Qwen）+ `--tag en-s13`                                                                                        | accuracy ≥ 0.9333、B05 3/3、citation ≥ 0.95、`unstable=0`                 | en-s10 0.9333 / en-s11 0.9333，B05 均失分   |
| 4   | 中文不回归               | 8017 桥 + `pnpm test:answer-eval --live --runs 3 --tag zh-xl-p1`                                                                                                                                    | accuracy ≥ 0.9833（不得低于 59/60）、citation ≥ 0.9333                    | 中文 60/60 / citation 0.9667（CL-397 口径） |
| 5   | 性能                     | `pnpm perf:rag`（改动前后各一轮，同机同语料）                                                                                                                                                       | 检索 p95 增幅 ≤ +25% 且绝对值 ≤ +80ms；embed 调用数 +1 / 问（英文问句时） | 以实测现状为基线，未测不写结论              |
| 6   | 门禁                     | `pnpm test:gates`、`pnpm gate:i18n`、`pnpm gate:baseline`、`pnpm gate:test-count`、`pnpm gate:paths`、`pnpm gate:bundle-size`、`TOUCHSTONE_GOLD_CORPUS="<语料根>" pnpm test:rag-gold`、`pnpm check` | 全绿；新增用例数同步进 `Prompt.md` 规格与 `gate:test-count`               | 现状 2229 例 / 335 文件                     |
| 7   | 证据绑定                 | `evidenceCommit()` = `git rev-list -1 HEAD -- <CODE_PATHS>`                                                                                                                                         | 先提交代码再跑 live；历史行 commit 必须等于当轮代码提交                   | en-s8 曾因顺序错误只能作判读依据            |

判定规则：1、3、4、5 任一未达标即**不合并开启**（代码可留在分支或保持默认关闭），结论照实写，不调阈值、不改金样迁就实现。第 4 项若中文出现下降，视为方案不可接受，直接回退。

## 5. 回退方式

| 级别     | 做法                                                                                                                                         | 生效范围 / 残留                                                                         |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 开关回退 | 置 `ragCrossLingual=false`（这是出厂默认值，只有实验期用参数开启）；一次重启即回到今天行为                                                   | 无残留：不写索引、不写历史、不改语料；中文路径本就未受影响                              |
| 提交回退 | 按 P0/P1 两批提交粒度分别 `git revert`：P0 只是新增纯函数 + 单测（无行为变化），P1 是 ports / services / 装配 / 桥字段。回退 P1 即可完全复原 | 无数据迁移、无 manifest / 语料锁变化、无持久化格式变化（设置字段缺省即关闭）            |
| 指标回退 | 若 en-s12 / zh-xl-p1 未达标：不合并开启，文档记 failed 与 miss 归因，保留实测行                                                              | 历史只增不改（历史行由脚本追加，不手改旧行）；阈值 `config/quality-gates.json` 全程不动 |
| 熔断     | P2 若英文提升但中文下降，先关开关再排查；排查期间英文基线回落到 en-s11 口径（0.9333）继续可用                                                | 不产生「半开」状态：开关是单点布尔值                                                    |

## 6. 风险与对策

| 风险                     | 说明                               | 对策                                                                                                                                                          |
| ------------------------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 译文质量不稳 / 幻觉      | 小模型把问句译偏，召回反而引入噪声 | 中文变体只作 secondary（通道预算 0.75x，权重天然低于主查询）；译文为空 / 与已有变体重复直接丢弃；可加「译文必须含数字或专名之一」这类轻量校验，校验不过则丢弃 |
| 延迟                     | 多一次串行翻译 + 一次 embed 变体   | 只在非中文问句触发；`translateQuery` 设 8s 超时，超时即降级；性能以 `perf:rag` 实测判定；不达标即关闭                                                         |
| 中文回归                 | 判定函数误把少量中文问句当英文     | CJK 占比阈值 + 单测覆盖中英混排（如「RAG 的 topK 怎么设」应判为中文）；中文 live 3 轮做硬门禁                                                                 |
| 融合被稀释               | 新增变体拉低主查询命中排序         | 不改融合公式与配额；primary 仍取 `pool*1.5`、secondary 取 `0.75x`；必要时只把跨语言变体排在 secondary 末位                                                    |
| 语料 / 索引兼容          | 可能误动索引结构                   | 本方案不读不写索引结构，块数 2743 与语料锁不变；`gate:rag` 与 `hit@8` 回归兜底                                                                                |
| 证据绑定错位（流程风险） | 与 en-s8 同类的顺序错误            | P1 代码先提交、再跑 live；历史行 commit 必须等于该提交；文档里写明                                                                                            |
| 文案门禁                 | 新增诊断文案漏三语                 | 不新增用户可见文案优先；确需新增则走 `kernel/i18n` 并 `gate:i18n` 通过                                                                                        |

## 7. 分批与每批验收

| 批次 | 内容                                                                                                                           | 验收                                                                                                              |
| ---- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| P0   | kernel 纯函数 `needsCrossLingualVariant` / `mergeCrossLingualVariant` + 边界单测；`Prompt.md` 用例规格同步                     | `pnpm test:gates`、`gate:baseline`、`gate:test-count`、`pnpm vitest run src/kernel/rag`；行为零变化（开关不存在） |
| P1   | ports 字段 + `search()` 接线 + `retrieval-service` 传 `locale` + `compose-rag` 装配与开关（默认 off）+ 桥诊断字段 + 服务层单测 | 单测全绿；开关关时 `translateQuery` 零调用；开关开时英文 B05 探针第 4 节第 1 项达标                               |
| P2   | 提交后再跑：英文 3 轮 ×2 模型、中文 3 轮、`perf:rag` 前后对照                                                                  | 第 4 节第 2–5 项全部达标；不达标即按第 5 节回退                                                                   |
| P3   | 文档收口：`docs/08-RAG-REGRESSION.md`（新小节 + 探针口径）、`docs/06-TESTING.md`、ADR 0094、三语 proposal 计数、ChangeLog      | `gate:docs` / `gate:changelog` / `gate:adr` / `gate:paths` 全绿；CI 全绿                                          |

## 8. 待决策项

| #   | 决策点                                    | 选项                                                                                                                                              | 建议                                                                                       |
| --- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 1   | 是否按本方案推进                          | A. 进 P0（纯函数 + 单测，零行为变化）・B. 先只做 P1 探针脚本验证、不动产品代码・C. 暂缓                                                           | A：P0 不改变任何运行时行为，风险最低，且能把判定与合并逻辑用单测钉住                       |
| 2   | 中文子查询怎么来                          | A. 复用 `TranslateChatPort` 译问句（质量好、多一次模型调用）・B. 离线规则 / 词典把英文关键词映到中文（零延迟、覆盖有限）・C. A 为主、B 作超时兜底 | C，但先量化 A 的超时率再决定是否值得加 C                                                   |
| 3   | 是否给用户可见开关                        | A. 只留设置字段（英文界面默认开、其他默认关）・B. 设置页给一个开关（英文文案三语）・C. 完全不暴露                                                 | 先 A；等英文界面正式上线再把开关做成设置项（与「英文基线暂不接 release:check」的节奏一致） |
| 4   | 是否同时评估候选②（中文文档补英文摘要块） | A. 只做①，②另案・B. ① 稳定后并行评估②                                                                                                             | A：② 改块数会让 12 行英文 / 27 行中文历史不可比，代价远大于收益                            |

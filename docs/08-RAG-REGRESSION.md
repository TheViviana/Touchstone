# 08 · RAG 60 题回归

## 一、来源

`tests/fixtures/rag2/gold_set_v3.json` 是当前基线，共 60 题：fact 30 / multi 12 / bait 8 / refuse 10。v2 的 31 题保留为历史口径，非门禁，不再作为判定依据。v3 新增题都带 `evidence:[{doc,quote}]`，引文可在语料原文中逐条核对；语料指纹写在 `tests/fixtures/rag2/corpus.lock.json`（120 篇、1340326 字、逐篇 sha256）。

扩题不是为了凑数：历史 31 题口径（历史口径，非门禁）在 0.87 附近的 95% 置信区间约 ±0.12，单轮波动 4 题就能翻转结论；60 题把区间压到约 ±0.08，并允许分题型设阈值。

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
# 1. 结构与语料锁（离线，CI 默认）：题量/配额/ID/字段 + 引文原文命中 + 答案键依据；中文金样与英文金样（gold_set_v3_en.json）一并校验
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

# 4. 答案级评测：指向内置 gold 桥（默认 8014）即可，不再需要外部 RAG2 桥 8010
TOUCHSTONE_RAG_URL=http://127.0.0.1:8014 pnpm test:answer-eval --live
```

阈值在 `config/quality-gates.json`：`items=60`、`retrievalMin=0.95`、`answerMin=0.90`、`citationHitMin=0.85`、`stabilityRuns=3`。报告写入 `reports/rag-gold/<tag>-report.json`（不入库）；每次计分向 `docs/baselines/rag-answer-history.jsonl` 追加一行，取**最差一轮**，避免用最好一轮背书。`rag-gold-score.mjs`、`rag-answer-eval.mjs` 与 `rag-regression.mjs` 写入历史时都会自动记录「有效代码提交」（见 `scripts/gates/commit-binding.mjs`），无需手工传环境变量；`release:check` 据此判断证据是否对应当前代码。

## 四、口径

- **检索覆盖**：`fact|multi` 的期望文档出现在 `/search` 前 8 条；`doc=跨文档` 的 multi 以命中文本含至少一个 `keys` 为准。
- **答案**：`answer_keys` 是语义分组，组内任一写法命中即该组满足；单题组满足率 ≥ 0.6 记对；`refuse` 看拒答标记；`bait` 必须命中纠错要点。
- **引用命中（文档级，入门禁）**：期望文档出现在响应 `citations` 里即命中。它与历史 0.8824 口径可比，避免换口径后曲线断裂。
- **引用支撑（块级，单列诊断）**：引用块正文至少含一个答案组才算支撑；文本截断、跨块拼接都可能造成假阴性，因此只报告、不入阈值。两者一起看，才能区分「引对文档」与「引到能支撑的原句」。
- **稳定性**：同一题跨轮对错翻转记为 `unstable`；门禁取各轮最差值，不足 3 轮报告 `insufficient-runs`，不冒充稳定。
- **温度**：由测量桥固定（默认 0），评测脚本不传，避免调用方漏传导致漂移。
- **语料**：评测前必须通过 `corpus.lock.json` 校验；语料变更要显式 `--update-lock` 并重跑基线，不能拿旧数字比新语料。
- 真实写入只允许隔离桥 8011/8014；生产 8010 只读。

### 英文评测集（v3 派生）

- **来源**：`tests/fixtures/rag2/gold_set_v3_en.json` 由 `gold_set_v3.json` 派生，共 60 题、顺序与配额不变（fact 30 / multi 12 / bait 8 / refuse 10），`id`、`type`、`doc`、`evidence`、`src_chunk`、`neg_keys` 与 v3 完全一致；`q`、`keys`、`answer_keys` 用英文编写（技术标识符、命令、版本号、文件名、URL、代码片段原样保留），`evidence.quote` 保留原语料引文不翻译。`meta.lang="en"`、`meta.derivedFrom` 指向 v3。**英文金样登记例外**（`meta.enOverrides`，由 `scripts/gates/rag-answer-eval-en.test.mjs` 的 `EN_DOC_ADDITIONS` / `EN_EVIDENCE_ADDITIONS` 锁定，其余条目 `doc` / `evidence` 与 v3 完全一致）：①双语条目接受中英任一版本，`doc` 增补英文版——`F08 + 更新稿-英文/logs.md`、`F18 + 更新稿-英文/config.md`、`F20 + 更新稿-英文/port-binding.md`；②`F13` 增补 `review/reviewer/standard.md`（“overall code health” 同义目标表述）；③`F02` 英文问题补足 JGit 嵌入上下文（原文写 “如何获取 origin 远程的标签”，英文直译会被读成 `git fetch --tags`）；④`F22` 增补 `更新稿-英文/disposability.md` 原句引文与等价写法（`ceasing to listen`、`refusing new requests`、`allowing current ones to finish`）、`B01` 增补 `03-Git-分支.md` 引文与等价写法（`discard some existing commits`、`outside your repository` 等）、`B06` 增补 `handling-comments.md` 引文与 `personal attack`、`M13` 增补 `not copied automatically` / `not copied when you clone` 等；`B04` 判据**不放宽**（语料只写 `stdout` / 标准输出，模型漏答该要点）；⑤（CL-390）`F10`/`F19`/`F23`/`F25`/`F26` 的 `doc` 增补对应英文版——`F10 + 更新稿-英文/build-release-run.md`（“Every release should always have a unique release ID, such as a timestamp of the release … or an incrementing number (such as `v100`).”）、`F19 + 更新稿-英文/backing-services.md`（“both are _attached resources_, accessed via a URL or other locator/credentials stored in the config file.”）、`F23`/`F25`/`F26 + 06-语义化版本/语义化版本2.0.0-英文.md`（原句引文分别见各自 `evidence`），`F23` 判据补英文版写法 `leading zeroes`。至此英文金样 60 题判据全部能在中/英文原语料找到锚点。
- **B05 已修订（v3.1，CL-397）**：`B05` 原题「`git archive` 只能导出整个仓库、不能只导出子目录」在全库找不到原文（`02-ProGit/C-Git-命令.md` 第 372 行只说创建快照归档，`08-自定义-Git.md` 只有 `export-ignore`/`export-subst`/`pretty=format`），模型按边界拒答属诚实行为，判它错是金样设计缺陷（CL-394 曾登记为已知缺陷·随机项：10 次尝试 4 错 6 对）。2026-12-31 经用户批准修订为**中文金样 v3.1**：题干改为「`git archive` 不能把某个目录排除在归档之外，对吗？」，判据改为 `export-ignore` 口径 + 纠错词，并附语料原句——`02-ProGit/08-自定义-Git.md` 第 751 行「当归档的时候，可以设置 Git 不导出某些文件和目录。」、第 752 行「如果你不想在归档中包含某个子目录或文件，但想把它们纳入项目的版本管理中，你可以在 `export-ignore` 属性中指定它们。」、第 761 行「现在，当你运行 `git archive` 来创建项目的压缩包时，那个目录不会被包括在归档中。」。英文派生同步（答案键英文写法、evidence 与中文版逐字一致，因语料仅中文版有该原文）。题量 60、分题型配额 30/12/8/10、阈值、语料锁均未动。
- **命令**：`pnpm test:answer-eval:en` 做离线结构校验（`pnpm check` 与 `--ci` 均已注册该步骤）；live 用法为 `TOUCHSTONE_RAG_URL=http://127.0.0.1:8014 pnpm test:answer-eval:en --live --runs 3 --tag <tag>`（可选 `--locale <zh-Hans|zh-Hant|en>` 覆盖默认语言口径）。英文金样未显式传 `--out` 时报告默认写 `reports/rag-answer-eval-en.json`，live 历史追加到 `docs/baselines/rag-answer-en-history.jsonl`，不写入中文 `rag-answer-history.jsonl`；显式 `--out` 优先，中文金样默认路径与历史不变。
- **内容校验（CL-389 / CL-391）**：`pnpm test:rag-gold` 同时校验中文金样与英文金样：英文金样结构（题量/配额/ID/字段）始终校验；提供 `--corpus` / `TOUCHSTONE_GOLD_CORPUS` 时对英文金样跑 `checkGold` 内容校验（`doc` 存在、`evidence.quote` 原文命中、`answer_keys` 有原文依据）。CL-389 曾因 5 题（`F10`/`F19`/`F23`/`F25`/`F26`）英文判据在纯中文文档无锚点而登记 `EN_KNOWN_CONTENT_EXCEPTIONS`（只豁免「答案组在原文找不到依据」）；CL-391 已按双语口径为这 5 题 `doc` 增补对应英文版并补英文原句引文与 `leading zeroes` 写法，**例外表已清空**（`checkGold(en, corpus)` 0 问题）。若未来再出现需登记的遗留，仍只用该表豁免答案组锚点，结构/引文/doc 存在性照常报错，例外未触发时输出提示要求移除。
- **语言口径**：英文金样默认以 `locale=en` 发问（请求体带 `locale`，桥透传给内置引用源），对齐产品英文界面 `ChatView` 的 `ask.stream({locale})`——使用英文系统提示词与末尾 `Respond in English.` 输出语言指令；中文金样默认不传 `locale`（缺省 `zh-Hans`），提示词一字不变。gold 桥 `--locale` 默认 `zh-Hans`，`/ask` 的 `locale` 优先于 CLI 默认值，非法取值按 400 拒绝；报告、响应与历史行记录实际 `locale`。
- **口径**：与中文同口径——`answer_keys` 语义分组满足率 ≥ 0.6 判对；`refuse` 按拒答标记判定（在原有中文关键词外补充英文拒答表达，含产品英文提示词与内置拒答文案原句 `not mentioned in the material`、`not mentioned in the reference material`，以及 `not mentioned in the knowledge base`、`not covered in the provided`、`cannot determine`、`not enough information`、`cannot answer`、`not in the knowledge base`、`unknown` 等，归一化后匹配）；`bait` 必须命中英文纠错要点，单纯拒答不算通过。**归一化**：`normalizeAnswer` 统一小写、去空白与 markdown 符号，并把排版连字符/破折号 `U+2010–U+2015`、`U+2212`、`U+FF0D` 归一为 ASCII `-`（gpt-oss-20b 会输出 `self‑contained`、`1.0.0‑alpha`、`built‑in` 等 `U+2011` 不换行连字符，语义等同 `-`，不因字符变体判错）。
- **离线/在线边界**：离线只做 `validateGold` 结构校验并打印 `offline schema ok (60 items)`，不访问桥；live 指向隔离桥（8011/8014），生产 8010 只读。
- **阈值与门禁状态（2026-12-31 已决，CL-393 / CL-394）**：`thresholds` 仍按中文现有口径只记在英文 fixture 的 `meta.thresholds`（overall 0.9 / fact 0.85 / multi 0.8 / bait 0.75 / refuse 0.9 / stabilityRuns 3），**已决：暂不并入** `config/quality-gates.json`（该文件本轮未改）、不接入 `release:check`、不设发布门禁。理由：英文模式还没有正式上线的界面与用户路径，英文金样只有 60 题（单题权重 1.67%），同口径下两个候选模型的差距（0.9333 与 0.9000）来自模型能力而非门禁松紧，此时把参考阈值升级成阻断项，只会把尚未定案的模型选择变成发布阻塞。条件（满足后再评估，可先告警不阻断）：①英文界面正式上线（`en` 进入发布范围）；②英文模式对话模型定案——届时先把英文 live 作为**告警项**接入 `release:check`，连续多次 3 轮通过后再讨论是否阻断。**gpt-oss-20b-OptiQ-4bit 定位已决**：英文评测参照模型 / 英文模式备选，不改产品默认 `Qwen3.5-9B-OptiQ-4bit` 与 `locale` 缺省 `zh-Hans`（产品默认配置本轮未动）；理由是它需 `--max-tokens 4096` 承载 reasoning、未做产品级适配与打包验证，虽同口径 3 轮全过（`en-s4`/`en-s6` 均 0.9333）也不足以替换默认模型。2026-12-30～31 共完成 12 次本机英文 live 3 轮尝试：`en-s0`（默认 zh-Hans，accuracy 0.7167）、`en-s1`（首次 `locale=en`，0.6667，暴露英文拒答标记缺口）、`en-s2`（修正拒答标记后 `locale=en` + Qwen3.5-9B，0.8333 / citation 0.8333）、`en-s3`（金样口径修订后 + gpt-oss-20b，0.85 / citation 1.0）、`en-s4`（补排版连字符归一化与 M13/B06 等价判据后 + gpt-oss-20b，**0.9333 / citation 1.0 / unstable=0，`passed`**，绑定 `227d252`）、`en-s5`（同口径 + 产品默认 Qwen3.5-9B，0.8833 / citation 1.0，总准确率未达 0.90 → `failed`，绑定 `8600ea0`）、`en-s6`（F20 判据补 `binding to a port` 后 + gpt-oss-20b，**0.9333 / citation 1.0 / unstable=0，`passed`**，绑定 `d672cba`）、`en-s7`（同口径 + 产品默认 Qwen3.5-9B，**0.9000 / citation 1.0 / unstable=0，三轮全同，总准确率压线通过 → `passed`**，绑定 `d672cba`）、`en-s8`（英文系统提示词加输出语言锁定后 + Qwen3.5-9B，**0.9000 / 0.9333 / 0.9333，最差 0.9000 / citation 1.0 / mean 0.9222 / unstable=2，`passed`**，绑定 `d672cba` —— 该轮 src 改动跑完后才提交，见 en-s8 小节的口径说明）、`en-s9`（`F19` 判据补 `resource handle` 后 + 产品默认 Qwen3.5-9B，**0.9500 / citation 1.0 / unstable=0，三轮全同，`passed`**，绑定 `16f5cc2` —— **提交后代码上重跑，为英文正式基线**）。英文历史文件仅由 live 脚本追加，当前含 12 条真实行（5 条 `failed` + 7 条 `passed`，绑定 `8ce84f8` / `7ccaa15` / `40e7799` / `3ede490` / `227d252` / `8600ea0` / `d672cba` / `d672cba` / `d672cba` / `16f5cc2` / `3a1889e` / `3a1889e`）。分题型阈值与总准确率、引用命中率一并计入历史 `status`（`evalStatus`：三者任一不达标即 `failed`）。

### 英文 live 稳定基线（2026-12-30，en-s0）

- **环境**：本机 oMLX `http://127.0.0.1:8000`；隔离 gold 桥端口 8014（不碰生产 8010）；语料 120 篇 / 2743 块 / 1024 维（Crucible 开发基础知识库 `01-完整Markdown知识库`，`TOUCHSTONE_GOLD_CORPUS` 指向该目录，语料锁通过）；嵌入 `bge-m3-mlx-4bit`，对话 `Qwen3.5-9B-OptiQ-4bit`，温度 0；出厂默认检索/重排：`engine=builtin`、`rankMode=fast`、`rerank=false`、`minScore=0`、`topK=8`。
- **运行**：`TOUCHSTONE_RAG_URL=http://127.0.0.1:8014 pnpm test:answer-eval:en --live --runs 3 --tag en-s0`，退出码 1；报告 `reports/rag-answer-eval-en.json`（不入库），历史 `docs/baselines/rag-answer-en-history.jsonl` 追加真实 `failed` 行（绑定有效代码提交 `8ce84f866817b60de0aecfbdd9e94bd05944a2e2`）。

| 指标                   | 第 1 轮         | 第 2 轮         | 第 3 轮         | 最差   | 均值   | 门槛 | 判定           |
| ---------------------- | --------------- | --------------- | --------------- | ------ | ------ | ---- | -------------- |
| 总准确率               | 0.7667（46/60） | 0.7167（43/60） | 0.7167（43/60） | 0.7167 | 0.7334 | 0.90 | 未通过         |
| fact                   | 0.7667（23/30） | 0.6667（20/30） | 0.6667（20/30） | 0.6667 | 0.7000 | 0.85 | 未通过         |
| multi                  | 0.8333（10/12） | 0.8333（10/12） | 0.8333（10/12） | 0.8333 | 0.8333 | 0.80 | 通过           |
| bait                   | 0.3750（3/8）   | 0.3750（3/8）   | 0.3750（3/8）   | 0.3750 | 0.3750 | 0.75 | 未通过         |
| refuse                 | 1.0000（10/10） | 1.0000（10/10） | 1.0000（10/10） | 1.0000 | 1.0000 | 0.90 | 通过           |
| 引用命中（文档级）     | 0.8333（25/30） | 0.8333（25/30） | 0.8333（25/30） | 0.8333 | 0.8333 | 0.85 | 未通过         |
| 引用支撑（块级，诊断） | 20/30（weak 5） | 20/30（weak 5） | 20/30（weak 5） | 0.6667 | —      | —    | 单列，不入阈值 |

- **稳定性与 miss**：跨轮翻转 `unstable=[F05,F20,F21,M08,M13]`（5 题）；miss 并集 `F02,F04,F14,F19,F22,F26,F30,M02,M08,B01,B04,B05,B06,B09,F05,F20,F21,M13`（18 题）。逐轮 miss：run1 14 题（`F02,F04,F14,F19,F22,F26,F30,M02,M08,B01,B04,B05,B06,B09`）；run2/run3 各 17 题（`F02,F04,F05,F14,F19,F20,F21,F22,F26,F30,M02,M13,B01,B04,B05,B06,B09`）。
- **判定**：**未通过，尚未建立英文 live 稳定基线**。总准确率最差 0.7167 < 0.90、引用命中 0.8333 < 0.85、fact 0.6667 < 0.85、bait 0.3750 < 0.75，且 `unstable` 非空。历史行保留真实 `failed`，未改阈值、未改英文金样/语料/中文历史、未改变产品默认与桥配置。
- **错题分析（根因）**：
  1. **语言口径（主因）**：gold 桥沿用产品默认 `zh-Hans` 系统提示词（未注入 `locale=en` 输出语言指令），模型对英文问题大量用中文作答；英文 `answer_keys` 仅含英文写法，语义正确的中文答案被判错。典型：F04（答“退出状态 0（成功）”未命中 `exit status`/`success`）、F26（答“被忽略/相同优先层级”未命中 `ignored`/`same`）、F30、B01、B04、B05、B06、B09、M02、F20、F21、M13 等。
  2. **英文判据对同义改写偏严**：F22 答 “allowing current ones to finish” 未命中 `finish current`/`continue processing` 等；F19/M08 用 “resource handle” 未命中 `resource address`/`url`（中文经典版原文为“资源地址”，英文更新稿用 “resource handle”）。
  3. **检索与双语文档口径**：引用 miss 5 题（`F02,F08,F13,F18,F20`，3 轮一致）均因期望文档未进 top8：F02 期望 `02-ProGit/B-在你的应用中嵌入-Git.md`、F13 期望 `04-Google代码评审/review/developer/handling-comments.md`、F08 期望 `05-Twelve-Factor/更新稿-英文/toc.md` 均不在前 8；F18/F20 期望中文经典版 `03-配置.md`/`07-端口绑定.md`，英文查询实际命中并引用 `更新稿-英文/config.md`/`port-binding.md`。F02 因期望文档未召回而拒答（中文）。
  4. **模型答错/不稳定**：F14 将同一文档误读为 `.cursorrules/.cursor/...`（实际 `Global/Cursor.gitignore` 为 `.cursorignore`/`.cursorindexingignore`）；F05 第 2/3 轮漏掉 `46.97.239.16` 与 `55920`（第 1 轮命中）。
- **结论与下一步**：本批不修改英文金样、不调整阈值、不改变产品默认与桥配置。后续独立决策：①英文评测是否显式以 `locale=en`（英文系统提示词 + 输出语言指令）运行，或明确英文金样是否接受中英双语答案键（需先立口径，不得削弱判据）；②英文查询下双语文档的期望文档口径（中文经典版 vs 英文更新稿）；③英文检索召回 F02/F13/F08 与 F18/F20 的版本选择；④英文判据补充等价表述（F22、F19/M08）须逐条附语料引文后再改并重跑。另发现判分脚本分题型阈值已进入退出码，但 `answerHistoryEntry` 未把分题型结果写入历史 `status`（本次总准确率未达标，`status` 仍为 `failed`），后续修脚本需先让代码提交生效再重跑 live。

### 英文 live 稳定基线（2026-12-30，en-s1，首次 locale=en）

- **口径变更（CL-385）**：采纳「补 locale=en 口径后重跑」决策——`scripts/rag-gold-bridge.mjs` 新增 `--locale`（默认 `zh-Hans`）与 `/ask` 请求级 `locale`，透传给 `createBuiltinCitationSource().ask(query, { locale })`（对齐 `src/ui/chat/ChatView.tsx` 的 `ask.stream({ locale })`）；`scripts/rag-answer-eval.mjs` 对 `meta.lang === 'en'` 的金样默认发送 `locale=en`，中文金样默认不传；`answerHistoryEntry` 支持记录 `locale`；`status` 改由 `evalStatus` 计算（总准确率、引用命中率、分题型任一不达标即 `failed`）。相关提交 `7ccaa157c689e66780445e6ce55e1fc90841f942`；产品默认、阈值、金样、语料锁与中文历史未改。
- **环境**：同 en-s0（本机 oMLX `http://127.0.0.1:8000`，隔离 gold 桥 8014，120 篇 / 2743 块 / 1024 维，`bge-m3-mlx-4bit` + `Qwen3.5-9B-OptiQ-4bit`，温度 0，`engine=builtin`、`rankMode=fast`、`rerank=false`、`minScore=0`、`topK=8`）；桥以默认 `--locale zh-Hans` 启动，`/health` 返回 `"locale":"zh-Hans"`，逐请求 `locale=en` 覆盖。报告 `reports/rag-answer-eval-en.json`（不入库），历史追加真实 `failed` 行（绑定 `7ccaa15`）。
- **运行**：`TOUCHSTONE_RAG_URL=http://127.0.0.1:8014 pnpm test:answer-eval:en --live --runs 3 --tag en-s1`，退出码 1。

| 指标               | 第 1 轮         | 第 2 轮         | 第 3 轮         | 最差   | 均值   | 门槛 | 判定   |
| ------------------ | --------------- | --------------- | --------------- | ------ | ------ | ---- | ------ |
| 总准确率           | 0.6833（41/60） | 0.6667（40/60） | 0.6667（40/60） | 0.6667 | 0.6722 | 0.90 | 未通过 |
| fact               | 0.8000（24/30） | 0.8000（24/30） | 0.8000（24/30） | 0.8000 | 0.8000 | 0.85 | 未通过 |
| multi              | 0.9167（11/12） | 0.9167（11/12） | 0.9167（11/12） | 0.9167 | 0.9167 | 0.80 | 通过   |
| bait               | 0.6250（5/8）   | 0.6250（5/8）   | 0.6250（5/8）   | 0.6250 | 0.6250 | 0.75 | 未通过 |
| refuse             | 0.0000（0/10）  | 0.0000（0/10）  | 0.0000（0/10）  | 0.0000 | 0.0000 | 0.90 | 未通过 |
| 引用命中（文档级） | 0.8333（25/30） | 0.8333（25/30） | 0.8333（25/30） | 0.8333 | 0.8333 | 0.85 | 未通过 |

- **稳定性与 miss**：`unstable=[F05]`；miss 并集 `F02,F05,F13,F20,F22,F30,M13,B01,B04,B06,R01–R10`（20 题，三轮一致，run 2/3 与 run 1 仅 F05 相关翻转）。
- **判分缺陷（已修复）**：`refuse` 10 题全部 0 分并非模型未拒答——R01–R10 三轮答案均为 `not mentioned in the material. …`，是产品英文提示词（`system.rag.defaultPrompt` 规则 1）与内置拒答文案（`system.rag.abstain.*`）规定的原句，而 `REFUSE_MARKERS_EN` 未收录这两句（中文标记本就收录「未提及」）。提交 `0fe21f8` 补齐后回放 `en-s1` 报告，三轮 R01–R10 拒答识别均为 10/10；为此重跑 `en-s2`。
- **其余错题**：`locale=en` 下仍有 15–18 题用中文作答（run1 18 题、run2/3 各 15 题），其中 F13/F30/B06/M13 的中文答案语义正确却被英文 `answer_keys` 判错；F22（`allowing current ones to finish`、`cease listening`）、B01（`does not say … permanently deletes`）、B04（只写 `output stream`，未出现 `stdout`）命中不了英文判据；F02 期望文档未进 top8 且答案未给 `git ls-remote`；F13/F20/F08/F18 为双语文档口径与召回问题。`en-s1` 只作为 locale 口径首次实测记录，判分数字以 `en-s2` 为准。

### 英文 live 稳定基线（2026-12-30，en-s2，修正英文拒答标记后）

- **环境与运行**：同 `en-s1`（gold 桥 8014 默认 `zh-Hans`，逐请求 `locale=en`；模型/语料/检索参数不变）；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8014 pnpm test:answer-eval:en --live --runs 3 --tag en-s2`，退出码 1；报告 `reports/rag-answer-eval-en.json`（不入库），历史追加真实 `failed` 行（绑定有效代码提交 `40e779914f09089c58d26a4f2cc9d309df2ef462`，包含 `7ccaa15`/`0fe21f8` 的评测改动与并行提交的英文界面布局改动，未含 `da3c234`）。

| 指标               | 第 1 轮         | 第 2 轮         | 第 3 轮         | 最差   | 均值   | 门槛 | 判定   |
| ------------------ | --------------- | --------------- | --------------- | ------ | ------ | ---- | ------ |
| 总准确率           | 0.8333（50/60） | 0.8333（50/60） | 0.8333（50/60） | 0.8333 | 0.8333 | 0.90 | 未通过 |
| fact               | 0.8000（24/30） | 0.8000（24/30） | 0.8000（24/30） | 0.8000 | 0.8000 | 0.85 | 未通过 |
| multi              | 0.9167（11/12） | 0.9167（11/12） | 0.9167（11/12） | 0.9167 | 0.9167 | 0.80 | 通过   |
| bait               | 0.6250（5/8）   | 0.6250（5/8）   | 0.6250（5/8）   | 0.6250 | 0.6250 | 0.75 | 未通过 |
| refuse             | 1.0000（10/10） | 1.0000（10/10） | 1.0000（10/10） | 1.0000 | 1.0000 | 0.90 | 通过   |
| 引用命中（文档级） | 0.8333（25/30） | 0.8333（25/30） | 0.8333（25/30） | 0.8333 | 0.8333 | 0.85 | 未通过 |

- **稳定性与 miss**：三轮逐题判定完全一致，`unstable=[]`；miss 共 10 题 `F02,F05,F13,F20,F22,F30,M13,B01,B04,B06`；引用 miss 5 题 `F02,F08,F13,F18,F20`（三轮一致）。
- **判定**：**未通过，尚未建立英文 live 稳定基线**。最差总准确率 0.8333 < 0.90、引用命中 0.8333 < 0.85、fact 0.8000 < 0.85、bait 0.6250 < 0.75；历史行 `status=failed`（分题型未达标 `fact 0.8 < 0.85；bait 0.625 < 0.75`），未改阈值、金样、语料锁与中文历史。
- **相对 en-s0**：最差总准确率 0.7167 → 0.8333、fact 0.6667 → 0.8000、multi 0.8333 → 0.9167、bait 0.3750 → 0.6250、refuse 1.0（标记修正后）、`unstable` 5 → 0；引用命中持平 0.8333。
- **错题归因**：
  1. **语言漂移仍在**：`locale=en` 已下发英文系统提示词与末尾 `Respond in English.`，三轮仍各有 15/60 题用中文作答（`B06,F08,F09,F12,F13,F14,F28,F29,F30,M01,M05,M07,M10,M12,M13`）；其中 `F13/F30/B06/M13` 中文答案语义正确，仅因英文 `answer_keys` 判错。
  2. **英文判据等价表述偏严**：`F22` 答 `allowing current ones to finish`、`cease listening on the service port`，未命中 `finish current`/`continue processing`/`stop listening`；`B01` 答 `ProGit does not say … permanently deletes …`，未命中 `not permanently`/`recoverable`/`rewrite history` 等；`B04` 只写 `output stream` 与 `treats logs as event streams`，未出现 `stdout`；`F05` 三轮均漏 `46.97.239.16`（与 en-s0 run2/3 同）。
  3. **检索召回与双语文档口径**：`F02` 期望 `02-ProGit/B-在你的应用中嵌入-Git.md` 未进 top8（答案也未给 `git ls-remote`）；`F13` 期望 `04-Google代码评审/review/developer/handling-comments.md` 未进 top8，引用落在 `standard/comments/looking-for/speed`；`F20` 期望中文经典版 `07-端口绑定.md`，英文查询引用 `更新稿-英文/port-binding.md`；`F08` 期望英文 `更新稿-英文/toc.md`、`F18` 期望中文经典版 `03-配置.md`（实际引用英文 `config.md`）。
- **结论与下一步**：`locale=en` 口径下仍未达标，不并入 `config/quality-gates.json`、不接入 `release:check` 与发布门禁。后续独立决策：①英文输出语言漂移（是否加强输出语言约束或换更强对话模型再测）；②英文判据等价表述（F22/B01/B04）须逐条附语料引文后再改并重跑；③双语文档期望口径（中文经典版 vs 英文更新稿：F08/F13/F18/F20）与 F02 召回；④F05 数值漏失。

### 英文 live 稳定基线（2026-12-31，en-s3，金样口径修订 + gpt-oss-20b）

- **口径变更（CL-387，提交 `3ede490`）**：先修英文金样（见「英文评测集 · 英文金样登记例外」与 `meta.enOverrides`）：F22/B01 补语料原句引文与英文等价判据（B04 不放宽）；F08/F18/F20 双语条目 `doc` 增补英文版本、F13 增补 `reviewer/standard.md`（英文检索命中口径与召回，`rag-gold-retrieval` 在改后英文金样上 fact hit@8 由 0.8333 → **1.0000（30/30，MRR 0.69）**，5 个 miss `F02,F08,F13,F18,F20` 全部消除，其中 F02 rank 2、F13 rank 1、F08/F18/F20 rank 1–2）；F02 英文问题补足 JGit 嵌入上下文。中文金样、语料锁、阈值、中文历史未动。
- **换模型（回答「gpt-oss:20b 适不适合英文」）**：本机 oMLX 已有 `gpt-oss-20b-OptiQ-4bit`（别名「推理/数学/工具调用专用, 长文档定位」，`/v1/models` 暴露 `gpt-oss:20b-OptiQ-4bit`），是带 reasoning 的推理模型，`/v1/chat/completions` 返回 `message.content` + `reasoning_content`。用 gold 桥 `--chat-model gpt-oss-20b-OptiQ-4bit --max-tokens 4096` 在 8016 端口启动（产品默认 Qwen 配置未改）；**1024 默认 max_tokens 会被 reasoning 耗尽导致 content 为空（实测 2 次「响应缺少 choices[0].message.content」），故本轮起显式 `--max-tokens 4096`**（产品 omlx 适配器对 RAG 请求不设 max_tokens，不受该截断限制）。
- **环境**：同前（语料 120 篇 / 2743 块 / 1024 维、`bge-m3-mlx-4bit` 嵌入、温度 0、`engine=builtin`、`rankMode=fast`、`rerank=false`、`topK=8`，`locale=en` 逐请求传入，桥默认 `locale=zh-Hans`）。
- **运行**：`TOUCHSTONE_RAG_URL=http://127.0.0.1:8016 pnpm test:answer-eval:en --live --runs 3 --tag en-s3`，退出码 1；历史追加真实 `failed` 行（绑定 `3ede490`）。

| 指标               | 第 1 轮         | 第 2 轮         | 第 3 轮         | 最差   | 均值   | 门槛 | 判定   |
| ------------------ | --------------- | --------------- | --------------- | ------ | ------ | ---- | ------ |
| 总准确率           | 0.8500（51/60） | 0.8500（51/60） | 0.8500（51/60） | 0.8500 | 0.8500 | 0.90 | 未通过 |
| fact               | 0.8333（25/30） | 0.8333（25/30） | 0.8333（25/30） | 0.8333 | 0.8333 | 0.85 | 未通过 |
| multi              | 0.8333（10/12） | 0.8333（10/12） | 0.8333（10/12） | 0.8333 | 0.8333 | 0.80 | 通过   |
| bait               | 0.7500（6/8）   | 0.7500（6/8）   | 0.7500（6/8）   | 0.7500 | 0.7500 | 0.75 | 通过   |
| refuse             | 1.0000（10/10） | 1.0000（10/10） | 1.0000（10/10） | 1.0000 | 1.0000 | 0.90 | 通过   |
| 引用命中（文档级） | 1.0000（30/30） | 1.0000（30/30） | 1.0000（30/30） | 1.0000 | 1.0000 | 0.85 | 通过   |

- **稳定性与 miss**：三轮逐题一致，`unstable=[]`；miss 9 题 `F04,F16,F17,F20,F27,M12,M13,B05,B06`；引用 miss 0。
- **错题归因（本轮暴露的判分缺陷）**：F16（答 `1.0.0‑alpha < 1.0.0`）、F20（引 `self‑contained`/`web‑server`）、M12（`built‑in`）的失分均因 gpt-oss 输出 `U+2011` 不换行连字符未被归一化；M13（`not copied automatically when you clone`）与 B06（`not as a personal attack on the developer`）是被判据漏收的等价表述；`F04`（答 `return true`，原文写 `exit status 0 (success)` / `exits with 0 if they're true`）、`F17`（未写 `regex101.com/r/ly7o1x/3`，只写 regex101.com 与 FAQ 章节）、`F27`（漏「Easier to merge」要点）、`B05`（按语料边界拒答：“not mentioned in the material”: 语料并无 git archive 可导出子目录的原文，属金样本意超出语料覆盖）属模型答案或金样自身问题。→ 修复见 `en-s4`。

### 英文 live 稳定基线（2026-12-31，en-s4，连字符归一化 + M13/B06 判据补录后 **通过**）

- **口径变更（CL-388，提交 `227d252`）**：`normalizeAnswer` 将 `U+2010–U+2015`/`U+2212`/`U+FF0D` 归一为 ASCII `-`；M13 判据补 `not copied automatically` / `not copied when you clone` 等（语料 `08-自定义-Git.md`：「钩子本身不跟随克隆的项目副本分发」）；B06 判据补 `personal attack` 并增补 `developer/handling-comments.md` 原句引文（「rather than as a personal attack on you or your abilities」）。阈值、语料锁、中文金样与中文历史未动。
- **环境与运行**：同 `en-s3`（gpt-oss-20b-OptiQ-4bit、`--max-tokens 4096`、8016 端口、`locale=en`、温度 0、fast）；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8016 pnpm test:answer-eval:en --live --runs 3 --tag en-s4`，**退出码 0**；历史追加真实 `passed` 行（绑定 `227d252`）。

| 指标               | 第 1 轮         | 第 2 轮         | 第 3 轮         | 最差   | 均值   | 门槛 | 判定 |
| ------------------ | --------------- | --------------- | --------------- | ------ | ------ | ---- | ---- |
| 总准确率           | 0.9333（56/60） | 0.9333（56/60） | 0.9333（56/60） | 0.9333 | 0.9333 | 0.90 | 通过 |
| fact               | 0.9000（27/30） | 0.9000（27/30） | 0.9000（27/30） | 0.9000 | 0.9000 | 0.85 | 通过 |
| multi              | 1.0000（12/12） | 1.0000（12/12） | 1.0000（12/12） | 1.0000 | 1.0000 | 0.80 | 通过 |
| bait               | 0.8750（7/8）   | 0.8750（7/8）   | 0.8750（7/8）   | 0.8750 | 0.8750 | 0.75 | 通过 |
| refuse             | 1.0000（10/10） | 1.0000（10/10） | 1.0000（10/10） | 1.0000 | 1.0000 | 0.90 | 通过 |
| 引用命中（文档级） | 1.0000（30/30） | 1.0000（30/30） | 1.0000（30/30） | 1.0000 | 1.0000 | 0.85 | 通过 |

- **稳定性与 miss**：三轮逐题一致，`unstable=[]`；miss 4 题 `F04,F17,F27,B05`（同上归因：F04 答 `return true` 未用原文 `exit status 0 (success)` 措辞且判据无同义锚点；F17 漏具体 URL；F27 漏 merge 要点；B05 为语料无覆盖的 bait，模型按边界拒答）。
- **判定**：**通过**（现有参考阈值下首次 3 轮全过，历史行 `status=passed`）。仍**不并入** `config/quality-gates.json`、不接入 `release:check` 与发布门禁——是否纳入、以及是否把 gpt-oss-20b 作为英文评测/产品备选模型写入配置，属待决策项。同口径 Qwen3.5-9B 复测（3 轮）未在本轮执行（上一轮 `en-s2` 为 0.8333 / citation 0.8333，且当时金样与归一化尚未修订，不能直接与 `en-s4` 比较）。

### 英文 live 同口径复测（2026-12-31，en-s5，Qwen3.5-9B，产品默认模型对照）

- **目的与口径（CL-391 / CL-392）**：回答「本地有 gpt-oss:20b，产品默认的 Qwen3.5-9B 能不能胜任英文」——在同一份英文金样（已补 5 题英文版与原句引文、例外表清空）、同一判分（连字符归一化、语料等价判据）与同一 `locale=en` 口径下，用产品默认模型 `Qwen3.5-9B-OptiQ-4bit` 复测 3 轮，对照 `en-s4`（gpt-oss-20b 0.9333 / `passed`）。中文金样、语料锁、阈值、中文历史与产品默认模型配置均未动。
- **环境与运行**：gold 桥 8017 端口（`--chat-model Qwen3.5-9B-OptiQ-4bit --embed-model bge-m3-mlx-4bit`，不设 `--max-tokens`，其余同 `en-s4`：语料 120 篇 / 2743 块 / 1024 维、温度 0、`engine=builtin`、`rankMode=fast`、`rerank=false`、`topK=8`，`locale=en` 逐请求传入）；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8017 pnpm test:answer-eval:en --live --runs 3 --tag en-s5`，**退出码 1**；历史追加真实 `failed` 行（绑定 `8600ea0`）。3 轮共约 44 分钟（10:32–11:16）。

| 指标               | 第 1 轮         | 第 2 轮         | 第 3 轮         | 最差   | 均值   | 门槛 | 判定   |
| ------------------ | --------------- | --------------- | --------------- | ------ | ------ | ---- | ------ |
| 总准确率           | 0.8833（53/60） | 0.8833（53/60） | 0.8833（53/60） | 0.8833 | 0.8833 | 0.90 | 未通过 |
| fact               | 0.8667（26/30） | 0.8667（26/30） | 0.8667（26/30） | 0.8667 | 0.8667 | 0.85 | 通过   |
| multi              | 0.9167（11/12） | 0.9167（11/12） | 0.9167（11/12） | 0.9167 | 0.9167 | 0.80 | 通过   |
| bait               | 0.7500（6/8）   | 0.7500（6/8）   | 0.7500（6/8）   | 0.7500 | 0.7500 | 0.75 | 通过   |
| refuse             | 1.0000（10/10） | 1.0000（10/10） | 1.0000（10/10） | 1.0000 | 1.0000 | 0.90 | 通过   |
| 引用命中（文档级） | 1.0000（30/30） | 1.0000（30/30） | 1.0000（30/30） | 1.0000 | 1.0000 | 0.85 | 通过   |

- **稳定性与 miss**：三轮逐题完全一致，`unstable=[]`、`perTypeProblems=[]`；miss 7 题 `F05,F13,F20,F30,M13,B04,B06`；引用 miss 0。分题型与引用全部过线，唯一未达项是总准确率 0.8833 < 0.90（差 1 题）。
- **错题归因（Qwen3.5-9B 对照 gpt-oss-20b）**：
  1. **输出语言未遵循（4 题：F13、F30、B06、M13）**：请求已带 `locale=en`（英文系统提示词 + 末尾 `Respond in English.`），Qwen 仍以中文作答——F13（「确保 Google 代码库的整体代码健康度随时间推移而改善」）、F30（「评论应针对代码本身，而不应针对开发者个人」）、B06（「绝不要求评论针对开发者个人」）、M13（「钩子不随克隆自动复制」）内容均正确，但英文 `answer_keys` 只收英文写法而失分。这是模型对输出语言指令的遵循问题（gpt-oss-20b 在 `en-s3`/`en-s4` 全部以英文作答），不是判分缺陷，对英文界面是真实的产品风险。
  2. **判据措辞偏窄（1 题：F20）**：答 `completely self-contained`、`by binding to a port` / `binding to a port`，命中第 2 组但第 1 组只收 `port binding` / `port-binding`。语料 `05-Twelve-Factor/更新稿-英文/port-binding.md` 第 5 行原句 `A twelve-factor app is completely self-contained and exports HTTP as a service by binding to a port.`——可另案在判据中补 `binding to a port` 等价写法（附该引文）并对两模型重跑，本轮不事后追改金样。
  3. **真实内容漏答（2 题：F05、B04）**：F05 答「剩下的是用户名 `Disconnected from`」，语料 `03-MIT-计算机教育中缺失的一课/2019-英文专题/05-Data-Wrangling.md` 写明会只剩 `46.97.239.16 port 55920 [preauth]` → 答错；B04 答 `treats logs as event streams`、未写 `stdout`（语料 `05-Twelve-Factor/更新稿-英文/logs.md` 第 24 行 `Each running process writes its event stream, unbuffered, to stdout.`）→ 漏要点（与 `en-s4` gpt-oss 同）。
- **模型对照**：同一金样/判分下 `en-s4` gpt-oss-20b 0.9333（56/60，`passed`）> `en-s5` Qwen3.5-9B 0.8833（53/60，`failed`），两者错题**完全不相交**：Qwen 独错上述 7 题（4 语言未遵循 + 1 措辞窄 + 2 真实漏答），gpt-oss 独错 4 题（`F04` 措辞、`F17` 漏具体 URL、`F27` 漏 merge 要点、`B05` 金样超语料），`F04`/`F17`/`F27`/`B05` 在 Qwen 这轮反而答对。Qwen 若按内容计可达 0.95，但英文界面要求英文输出，本轮按规则计 `failed`。
- **英文检索复测（`--gold tests/fixtures/rag2/gold_set_v3_en.json`，`--tag en-s6-retrieval`，报告 `reports/rag-gold/en-s6-retrieval-retrieval.json`）**：5 题 `doc` 补英文版后 `fact hit@8 = 1.0000（30/30）`、`MRR 0.75`（`en-s3` 为 `1.0000 / 0.69`），无 miss。
- **四道遗留错题处置（CL-391，均不改判据/金样）**：`F04`（gpt-oss 答 `return true`；语料 `14-Shell-and-Scripting.md` 第 88/93 行只写 `exit status 0 (success)` / `exits with 0 if they're true`，无字面锚点）→ 冻结，记模型措辞差；`F17`（gpt-oss 只写 `regex101.com`，语料 `语义化版本2.0.0-英文.md` 第 336/347 行有 `https://regex101.com/r/Ly7O1x/3/` 与 `.../vkijKf/1/`）→ 纯漏答，判据不改；`F27`（gpt-oss 5 条理由未提语料 `review/developer/small-cls.md` 第 20 行 `**Easier to merge.**`）→ 冻结；`B05`（期望纠正「`git archive` 只能导出整仓库」并给「可导出子目录」；全库 `git archive` 只见 `02-ProGit/C-Git-命令.md`「创建项目一个指定快照的归档文件」及 `08-自定义-Git.md` 的 `export-ignore`/`export-subst`/`pretty=format`，**没有**可导出子目录的原文）→ 模型按语料边界拒答是诚实行为，属共享中文金样 v3 的设计缺陷，本轮不动中文金样，另案改写或降级 B05 期望。
- **判定与建议**：**未通过**（总准确率 0.8833 < 0.90）。英文基线仍**不并入** `config/quality-gates.json`、不接入 `release:check`；gpt-oss-20b 建议定位为「英文评测参照模型 / 英文模式备选」，暂不改产品默认模型与 `locale` 缺省 `zh-Hans`；英文界面正式上线前再定案英文模式模型（补强英文输出语言约束后复测 Qwen，或启用 gpt-oss 类推理模型）。

### 英文 live 复测（2026-12-31，en-s6，gpt-oss-20b，F20 判据补录后）

- **口径变更（CL-393，提交 `d672cba`）**：`F20` 第 1 组答案键补语料原句等价写法 `binding to a port`，保留 `port binding` / `port-binding`（引文 `05-Twelve-Factor/更新稿-英文/port-binding.md` 第 5 行 “A twelve-factor app is completely self-contained and exports HTTP as a service by binding to a port.”，第 30、35 行同）；依据是 `en-s5` 中 Qwen3.5-9B 答 `by binding to a port` 被判据漏收。同步 `scripts/gates/rag-answer-eval-en.test.mjs` 增加 F20 判分样本。中文金样、语料锁、`config/quality-gates.json`、中文历史、产品默认模型与 `locale` 缺省均未动。
- **环境与运行**：本机 oMLX `http://127.0.0.1:8000`；gold 桥 **8018** 端口（8014 被并行会话的 gpt-oss 桥占用，不碰），`--chat-model gpt-oss-20b-OptiQ-4bit --embed-model bge-m3-mlx-4bit --max-tokens 4096`，其余同 `en-s4`（语料 120 篇 / 2743 块 / 1024 维、温度 0、`engine=builtin`、`rankMode=fast`、`rerank=false`、`topK=8`，`locale=en` 逐请求传入）；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8018 pnpm test:answer-eval:en --live --runs 3 --tag en-s6`，**退出码 0**；历史追加真实 `passed` 行（绑定 `d672cba`），3 轮共约 45 分钟（12:21–13:06）。

| 指标               | 第 1 轮         | 第 2 轮         | 第 3 轮         | 最差   | 均值   | 门槛 | 判定 |
| ------------------ | --------------- | --------------- | --------------- | ------ | ------ | ---- | ---- |
| 总准确率           | 0.9333（56/60） | 0.9333（56/60） | 0.9333（56/60） | 0.9333 | 0.9333 | 0.90 | 通过 |
| fact               | 0.9000（27/30） | 0.9000（27/30） | 0.9000（27/30） | 0.9000 | 0.9000 | 0.85 | 通过 |
| multi              | 1.0000（12/12） | 1.0000（12/12） | 1.0000（12/12） | 1.0000 | 1.0000 | 0.80 | 通过 |
| bait               | 0.8750（7/8）   | 0.8750（7/8）   | 0.8750（7/8）   | 0.8750 | 0.8750 | 0.75 | 通过 |
| refuse             | 1.0000（10/10） | 1.0000（10/10） | 1.0000（10/10） | 1.0000 | 1.0000 | 0.90 | 通过 |
| 引用命中（文档级） | 1.0000（30/30） | 1.0000（30/30） | 1.0000（30/30） | 1.0000 | 1.0000 | 0.85 | 通过 |

- **稳定性与 miss**：三轮逐题完全一致，`unstable=[]`、`perTypeProblems=[]`；miss 4 题 `F04,F17,F27,B05`，引用 miss 0。
- **与 en-s4 / en-s5 对照**：`en-s6` 与 `en-s4`（gpt-oss-20b、同一金样但 F20 判据未补）**逐项同分**——0.9333 / 56 题、错题集完全相同 `F04,F17,F27,B05`；即 F20 这条补录对 gpt-oss 不产生增益（它本来就答对 F20），收益在 Qwen3.5-9B 侧（见 `en-s7`）。`en-s5` 的 7 题 miss 里 `F20` 属判据措辞窄（`binding to a port` 未收录），本轮已消除该缺陷；`F04`/`F17`/`F27` 仍是 gpt-oss 的模型侧问题（措辞、漏 URL、漏 merge 要点），`B05` 是已知金样缺陷（见「英文评测集 · 已知金样缺陷（B05）」）。按扣掉 `B05` 计，两模型可比口径为 gpt-oss 56/59、Qwen 53/59（`en-s5` 口径）。
- **判定**：**通过**（现有参考阈值下 3 轮全过，历史 `status=passed`），仍不并入 `config/quality-gates.json`、不接入 `release:check`（决策见「阈值与门禁状态」）。

### 英文 live 复测（2026-12-31，en-s7，Qwen3.5-9B，F20 判据补录后压线通过）

- **口径与环境**：判据同 `en-s6`（含 `F20` 的 `binding to a port`），gold 桥 8017 端口（`--chat-model Qwen3.5-9B-OptiQ-4bit --embed-model bge-m3-mlx-4bit`，不设 `--max-tokens`），其余同 `en-s5`（120 篇 / 2743 块 / 1024 维、温度 0、`engine=builtin`、`rankMode=fast`、`rerank=false`、`topK=8`，`locale=en` 逐请求传入）；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8017 pnpm test:answer-eval:en --live --runs 3 --tag en-s7`，**退出码 0**；历史追加真实 `passed` 行（绑定 `d672cba`），3 轮约 41 分钟（13:10–13:51）。

| 指标               | 第 1 轮         | 第 2 轮         | 第 3 轮         | 最差   | 均值   | 门槛 | 判定 |
| ------------------ | --------------- | --------------- | --------------- | ------ | ------ | ---- | ---- |
| 总准确率           | 0.9000（54/60） | 0.9000（54/60） | 0.9000（54/60） | 0.9000 | 0.9000 | 0.90 | 通过 |
| fact               | 0.9000（27/30） | 0.9000（27/30） | 0.9000（27/30） | 0.9000 | 0.9000 | 0.85 | 通过 |
| multi              | 0.9167（11/12） | 0.9167（11/12） | 0.9167（11/12） | 0.9167 | 0.9167 | 0.80 | 通过 |
| bait               | 0.7500（6/8）   | 0.7500（6/8）   | 0.7500（6/8）   | 0.7500 | 0.7500 | 0.75 | 通过 |
| refuse             | 1.0000（10/10） | 1.0000（10/10） | 1.0000（10/10） | 1.0000 | 1.0000 | 0.90 | 通过 |
| 引用命中（文档级） | 1.0000（30/30） | 1.0000（30/30） | 1.0000（30/30） | 1.0000 | 1.0000 | 0.85 | 通过 |

- **稳定性与 miss**：三轮逐题完全一致，`unstable=[]`、`perTypeProblems=[]`；miss 6 题 `F05,F13,F30,M13,B04,B06`，引用 miss 0。
- **与 en-s5 / en-s6 对照**：同一 Qwen3.5-9B 口径下 `en-s5` 0.8833（53/60）→ `en-s7` 0.9000（54/60），唯一变化是 `F20` 由错转对（答句里的 `by binding to a port` 命中新收录的等价写法），其余 6 题 miss 与 `en-s5` 完全相同：`F13`/`F30`/`M13`/`B06` 中文作答未遵循 `locale=en` 输出语言、`F05` 数值答错、`B04` 漏 `stdout`。与 `en-s6`（gpt-oss-20b 0.9333）比：Qwen 多错 3 题（正是 4 题语言未遵循对上 gpt-oss 的 0 题，其中 `F13`/`M13`/`B06`/`F30` 计 4 题、`F05`/`B04` 是两者共同漏答，而 gpt-oss 独有的 `F04`/`F17`/`F27`/`B05` Qwen 全对）；扣掉共同金样缺陷 `B05` 后的可比口径为 gpt-oss 56/59（0.949）、Qwen 54/59（0.915）。
- **判定**：**通过**——0.9000 恰好达到 overall 0.90 门槛，fact 0.9000 ≥ 0.85、multi 0.9167 ≥ 0.80、bait 0.7500 ≥ 0.75、refuse 1.0000 ≥ 0.90、引用 1.0000 ≥ 0.85，历史 `status=passed`。这是产品默认模型首次在英文口径下过线，但属**压线**（再错 1 题即 `failed`），且 6 题 miss 里 4 题是输出语言未遵循，对英文界面仍是真实产品风险；因此不据此改产品默认模型、`locale` 缺省或 `config/quality-gates.json`。

### 英文 live 复测（2026-12-31，en-s8，英文输出语言锁定后）

- **口径变更（CL-395）**：`system.rag.defaultPrompt` 的英文版第 2 条追加输出语言锁定——「For an English question the entire answer must be written in English even when every retrieved block is in Chinese: translate the material and answer in English, and never switch to Chinese or reply in Chinese only.」；简体/繁体提示词逐字未动，新增 `src/kernel/i18n/messages/system-prompts-rag.test.ts` 锁住「只在英文版加、中文版不变」。动机是 `en-s5`/`en-s7` 中 6 题 miss 有 4 题是内容正确但用中文作答（`F13`/`F30`/`B06`/`M13`）。
- **证据绑定说明（须连同数字一起读）**：本轮 `src` 改动**先跑后提交**，因此历史行的有效代码提交仍是上一次代码提交 `d672cba`（不含该提示词改动）——这与本仓库「先提交代码再跑 live」的既有做法不一致，属本轮的操作顺序问题。结论只用于判断「输出语言锁定是否减少中文作答」，不作为门禁基线；若要把 `en-s8` 当作正式基线，须在提交后的代码上重跑 3 轮——**已完成**：`en-s9` 在提交后的代码上（绑定 `16f5cc2`）重跑 3 轮并记 0.9500 / citation 1.0000 / `unstable=0`，正式基线以 `en-s9` 为准，`en-s8` 只保留「提示词是否减少中文作答」的判读价值。
- **环境与运行**：gold 桥 8017（`--chat-model Qwen3.5-9B-OptiQ-4bit --embed-model bge-m3-mlx-4bit`，不设 `--max-tokens`），语料 120 篇 / 2743 块 / 1024 维、温度 0、`engine=builtin`、`rankMode=fast`、`rerank=false`、`topK=8`，`locale=en` 逐请求传入；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8017 pnpm test:answer-eval:en --live --runs 3 --tag en-s8`，**退出码 0**；3 轮约 60 分钟（14:50–15:44）。

| 指标               | 第 1 轮         | 第 2 轮         | 第 3 轮         | 最差   | 均值   | 门槛 | 判定 |
| ------------------ | --------------- | --------------- | --------------- | ------ | ------ | ---- | ---- |
| 总准确率           | 0.9000（54/60） | 0.9333（56/60） | 0.9333（56/60） | 0.9000 | 0.9222 | 0.90 | 通过 |
| fact               | 0.8667（26/30） | 0.9000（27/30） | 0.9000（27/30） | 0.8667 | 0.8889 | 0.85 | 通过 |
| multi              | 1.0000（12/12） | 1.0000（12/12） | 1.0000（12/12） | 1.0000 | 1.0000 | 0.80 | 通过 |
| bait               | 0.7500（6/8）   | 0.8750（7/8）   | 0.8750（7/8）   | 0.7500 | 0.8333 | 0.75 | 通过 |
| refuse             | 1.0000（10/10） | 1.0000（10/10） | 1.0000（10/10） | 1.0000 | 1.0000 | 0.90 | 通过 |
| 引用命中（文档级） | 1.0000（30/30） | 1.0000（30/30） | 1.0000（30/30） | 1.0000 | 1.0000 | 0.85 | 通过 |

- **稳定性与 miss**：`unstable=[F22,B06]`、`perTypeProblems=[]`；miss 逐轮：run1 `F05,F14,F19,F22,B04,B06`（6 题）、run2/run3 各 `F05,F14,F19,B04`（4 题）；引用 miss 0。
- **语言锁定是否生效**：**基本生效但未彻底**。三轮 60×3 份答案里只有 `B06` 第 1 轮仍是中文作答（`en-s5` 为 15–18 题/60、`en-s7` 为 4 题/60），其余全部英文；`en-s7` 里因中文作答失分的 `F13`/`M13` 三轮均以英文答对，`F30` 也转正。副作用是同一批题不再稳定：`F22`（run1 措辞触及 `continue executing any currently received reque…` 边界）与 `B06`（run1 语言）各错 1 轮，`unstable` 从 0 变 2。
- **新增/复现的两个内容 miss（与语言无关）**：`F14` 三轮都答 `.cursorrules`/`.cursor/`/`.cursor.json`/`.cursor-settings.yaml`，语料 `Global/Cursor.gitignore` 实际写的是 `.cursorignore`/`.cursorindexingignore`——与 `en-s0` 同一内容错误，属模型读错文档，判据不改。`F19` 三轮都答 `only the resource handle in the configuration needs to change`，而英文语料原句正是 `resource handle`，`answer_keys` 只收 `resource address`/`resource url`/`url`/`address of the resource` → 这是**判据缺口**（与 `F20` 的 `binding to a port` 同类），补录须附 `05-Twelve-Factor/更新稿-英文/backing-services.md` 原句并重跑，另案处理。
- **判定**：**通过**（最差 0.9000 恰好等于 overall 0.90，fact 0.8667 ≥ 0.85、bait 0.7500 ≥ 0.75、citation 1.0），历史 `status=passed`。但读数要保守：与 `en-s7` 相比最差同分（0.9000）、均值 0.9000 → 0.9222、稳定性反而下降（unstable 0 → 2），中文作答基本消除但换来 2 题不稳定；即提示词锁定解决了「语言不对」，没有解决「答案对」。不据此改产品默认模型、`locale` 缺省或 `config/quality-gates.json`。

### 英文 live 正式基线（2026-12-31，en-s9，Qwen3.5-9B，F19 判据补录后、提交后代码上重跑）

- **口径变更（CL-396）**：`F19`（12-Factor 后端服务替换）第 1 组补语料原句等价写法 `resource handle`——依据 `05-Twelve-Factor/更新稿-英文/backing-services.md` 第 65–66 行 “In both cases, only the resource handle in the config needs to change.”（同段第 62–63 行亦以 Amazon RDS 为例）；保留 `resource address`/`resource url`/`url`/`address of the resource` 原写法，并在该题 `evidence` 增补这句原句，`meta.enOverrides` 记第五轮说明。中文金样 `gold_set_v3.json` 的 `F19`、语料锁、`config/quality-gates.json` 阈值均未动。动机：`en-s8` 三轮均答 “only the resource handle in the configuration needs to change”，内容正确但被判据漏收，与 `en-s4` 的 `F20`（`binding to a port`）同类缺陷。
- **证据绑定**：本轮**先提交代码再跑**——`16f5cc2`（英文金样 + `scripts/gates/rag-answer-eval-en.test.mjs` 的登记/判分样本），英文提示词输出语言锁定已在 `6d12d87` 入库；历史行 `commit=16f5cc2`，因此 `en-s9` 是**可引用的正式基线**，替代此前只作判读依据的 `en-s8`。
- **环境与运行**：本机 oMLX `http://127.0.0.1:8000`；gold 桥 8017（`--chat-model Qwen3.5-9B-OptiQ-4bit --embed-model bge-m3-mlx-4bit`，不设 `--max-tokens`），语料 120 篇 / 2743 块 / 1024 维、温度 0、`engine=builtin`、`rankMode=fast`、`rerank=false`、`topK=8`，`locale=en` 逐请求传入；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8017 pnpm test:answer-eval:en --live --runs 3 --tag en-s9`，**退出码 0**；3 轮约 47 分钟（16:05–16:52 CST），报告 `reports/rag-answer-eval-en.json`（不入库）。

| 指标               | 结果                      | 门槛 | 判定 |
| ------------------ | ------------------------- | ---- | ---- |
| 总准确率           | 0.9500（57/60，三轮全同） | 0.90 | 通过 |
| fact               | 0.9333（28/30）           | 0.85 | 通过 |
| multi              | 1.0000（12/12）           | 0.80 | 通过 |
| bait               | 0.8750（7/8）             | 0.75 | 通过 |
| refuse             | 1.0000（10/10）           | 0.90 | 通过 |
| 引用命中（文档级） | 1.0000（30/30）           | 0.85 | 通过 |

- **稳定性与 miss**：三轮逐题完全一致，`unstable=[]`、`perTypeProblems=[]`；miss 3 题 `F05,F14,B04`，引用 miss 0。`F19` 三轮均答对（补录生效）、`B05` 三轮均答对。
- **错题归因（均为模型侧，未改判据）**：`F05`（IP/端口数值漏答）、`F14`（把 `Global/Cursor.gitignore` 读成 `.cursorrules`/`.cursor/`/`.cursor-settings.yaml`，与 `en-s0`/`en-s8` 同一读错文档）、`B04`（漏 `stdout`）。
- **与 en-s7 / en-s8 / en-s6 对照**：同模型同口径 `en-s7` 0.9000（54/60，压线）→ `en-s8` 0.9000/0.9333/0.9333（mean 0.9222，`unstable=[F22,B06]`）→ `en-s9` 0.9500 三轮全同（`unstable=[]`）。增量可分解为：`+1` 来自 `F19` 判据补录（`en-s8` 三轮都因措辞漏收而错，属判据缺陷而非模型退步）；`en-s8` 的两处抖动 `F22`（措辞）与 `B06`（首轮中文作答）在提交后代码上三轮均未复发，再 `+2`。与 `en-s6`（gpt-oss-20b 0.9333、miss `F04,F17,F27,B05`）比：`en-s9` 高 1 题，两者同为 3–4 题 miss，错题集只共享 `B04`；`B05` 属已知随机项（见「已知金样缺陷（B05）」），跨模型比较时单列。
- **判定**：**通过**，且为本仓库第一份「提交后代码上」的英文正式基线（0.9500 / citation 1.0000 / `unstable=0`）。仍**不并入** `config/quality-gates.json`、不接入 `release:check`，条件与「阈值与门禁状态」段一致（英文界面正式上线 + 英文模式模型定案后再评估，可先告警不阻断）。不据此改产品默认模型、`locale` 缺省、版本号。

### 中文 live 复测（2026-12-31，B05 v3.1 修订后）

- **口径**：中文金样 `tests/fixtures/rag2/gold_set_v3.json` 修订为 v3.1（仅 `B05` 题干与判据，见「B05 已修订」），语料 120 篇 / 2743 块 / 1024 维、温度 0、`engine=builtin`、`rankMode=fast`、`rerank=false`、`topK=8`、`locale` 不传（缺省 `zh-Hans`）、产品默认 `Qwen3.5-9B-OptiQ-4bit`；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8017 pnpm test:answer-eval --live --runs 3 --tag zh-b05v31`，退出码 0；3 轮约 50 分钟（17:44–18:34）。
- **结果**：三轮均 `accuracy=1 (60/60)`、`citation=0.9667 (29/30)`，`unstable=[]`、`perTypeProblems=[]`，分题型 fact/multi/bait/refuse 三轮均 1.0000；历史追加真实 `passed` 行（绑定 `3a1889e`，中文历史累计 27 行）。
- **对照**：上一批中文行（2026-12-29，`8ce34d6`/`2b1d238`）为 0.9667（58/60，miss `F17,M12`）、citation 0.9333；本轮 60/60 且 miss 为空，`B05` 以 `export-ignore` 口径答对，`F17`/`M12` 亦不再失分。引用命中 0.9667 未达 1.0，偏差已定位为 `F08`：该题期望文档是 `05-Twelve-Factor/更新稿-英文/toc.md`（目录页口径项），三轮引用都落在 `中文经典版/11-日志.md` 等正文块，属已知口径项而非检索失败（`citationHitMin` 0.85 已达标）。

### 英文 live 复测（2026-12-31，en-s10，Qwen3.5-9B，B05 改判后）

- **口径**：英文派生同 v3.1（`B05` 判据同步、`evidence` 与中文版逐字一致），其余同 `en-s9`；gold 桥 8017（`--chat-model Qwen3.5-9B-OptiQ-4bit`，不设 `--max-tokens`），`locale=en` 逐请求传入；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8017 pnpm test:answer-eval:en --live --runs 3 --tag en-s10`，退出码 0；3 轮约 45 分钟（18:34–19:19）。
- **结果**：三轮均 `accuracy=0.9333 (56/60)`、`citation=1.0000 (30/30)`，`unstable=[]`、`perTypeProblems=[]`；fact 0.9333 / multi 1.0000 / bait 0.7500 / refuse 1.0000；miss `F05,F14,B04,B05`；历史 `status=passed`（绑定 `3a1889e`，英文历史累计 11 行）。
- **与 en-s9 对照**：`en-s9` 0.9500（57/60、miss `F05,F14,B04`）→ `en-s10` 0.9333（56/60、多错 `B05`）。差异只在 `B05`：该题改为 `export-ignore` 口径后，模型本轮未给出 `export-ignore`（仍按旧直觉/拒答作答），因此从「偶然答对」变为「错」。这印证 CL-396 的判断——旧 `B05` 是随机项；新口径把这一题变成**可判定的真实缺口**（语料明确写了 `export-ignore`，答不出属模型侧未取到该块）。其余三题 miss 与 `en-s9` 相同。

### 英文 live 复测（2026-12-31，en-s11，gpt-oss-20b，v3.1 口径下补齐参照模型）

- **口径**：判据同 `en-s10`（中文金样 v3.1 + 英文派生同步），模型换回参照模型 `gpt-oss-20b-OptiQ-4bit`（gold 桥 8018，`--max-tokens 4096`），其余同 `en-s6`；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8018 pnpm test:answer-eval:en --live --runs 3 --tag en-s11`，退出码 0；3 轮约 45 分钟（16:40–17:25）。
- **结果**：三轮均 `accuracy=0.9333 (56/60)`、`citation=1.0000 (30/30)`，`unstable=[]`、`perTypeProblems=[]`；fact 0.9333 / multi 0.9167 / bait 0.8750 / refuse 1.0000；miss `F05,F27,M13,B05`；历史 `status=passed`（绑定 `3a1889e`，英文历史累计 12 行）。
- **与 en-s10（Qwen3.5-9B 同口径）对照**：同为 0.9333 / citation 1.0000 / `unstable=0`，但错题集只共享 `F05` 与 `B05`——gpt-oss 错 `F27`（`Easier to merge` 要点）与 `M13`（`not copied automatically when you clone` 等价表述），Qwen 错 `F14`（读错 `Global/Cursor.gitignore`）与 `B04`（漏 `stdout`）。两模型在 v3.1 口径下**首次同分**，说明英文侧剩余差距已不在模型能力而在个别题的措辞/检索。
- **B05 归因（检索侧，非生成侧）**：gpt-oss 三轮均答 `Not mentioned in the material.`（诚实拒答），引用里没有 `02-ProGit/08-自定义-Git.md`；与 `en-s10` 一致——两模型在英文问法下都拿不到该块，见下节检索侧诊断。

### 英文跨语言检索缺口诊断（2026-12-31，B05 实证）

- **现象**：同一条 `B05` 事实，中文问法能命中、英文问法命中不了。直接打 gold 桥 `/search`（`topK=8`）：中文问句「ProGit 里 git archive 只能导出整个仓库，不能把某个目录排除在归档之外，对吗？」→ 第 1 位就是 `02-ProGit/08-自定义-Git.md`（含「当归档的时候，可以设置 Git 不导出某些文件和目录」「你可以在 `export-ignore` 属性中指定它们」）；英文问句「In ProGit, git archive always archives the whole repository and cannot leave a subdirectory out of the archive, right?」→ 前 8 位是 `02-Git-基础` / `10-Git-内部原理` / `07-Git-工具` / `C-Git-命令` / `05-分布式-Git` / `06-GitHub` / 2019 英文专题 `15-Version-Control` / `03-Git-分支`，**`08-自定义-Git.md` 不在前 8**。
- **换排序模式也不解决**：`--rank-mode rrf` 对照桥（8019）同一英文问句前 8 位仍无 `08-自定义-Git.md`（首位换成 `C-Git-命令`，另混入 2019 英文专题 `02-Backups`/`05-Data-Wrangling`）——即不是 `fast` 特征融合的排序问题，而是**跨语言向量匹配本身**在该题上失效：`export-ignore`/「不导出某些文件和目录」与英文 `leave ... out of the archive` 用词差异过大，而该文档只有中文版（全库仅此一篇含 `export-ignore`）。
- **范围有多大**：英文金样检索专项（`node scripts/rag-gold-retrieval.mjs --gold tests/fixtures/rag2/gold_set_v3_en.json --tag v31-en-retrieval`）→ 120 篇 / 2743 块 / 1024 维、`fast`、`topK=8`，`hit@8 = 1.0000（30/30）`、`MRR = 0.75`。即**30 道 fact 的期望文档都能进前 8**，缺口集中在 `B05` 这类「期望答案只存在于中文文档、而问句是英文」的情形（bait/refuse 无期望文档，故不在该指标里）。
- **结论与下一步**：这不是判据问题（v3.1 已把 `B05` 改成语料原文口径），也不是模型问题（两模型都诚实拒答）。要做的是**产品侧跨语言检索增强**，候选（按风险从低到高）：①英文问句检索时并跑一条中文子查询（把问句译成中文或抽取中文关键词），两路结果合并排序；②给中文文档补英文摘要块入索引（索引侧，不改原文）；③英文界面默认开 `rerank`（`rerank=false` 是当前出厂默认，开它需基准与性能代价）。本轮**不改代码**：三者都会影响中文基线读数与性能预算，须先定方案再改，并按既有流程先提交再跑 live。候选①的评审稿（改动点 / 验收口径 / 回退方式）见 `docs/proposals/2027-01-01-en-crosslingual-retrieval.md`。
- **已定案（2027-01-01）**：① 进 P0（只有 kernel 纯函数 `src/kernel/rag/crosslingual.ts` + 8 条单测，提交 `05cc6e3`，行为零变化，尚无 live 读数）；中文子查询采用「模型为主 + 超时降级」；英文界面最终给可见开关、P1 先只落设置字段（出厂 `false`）。
- **候选② 已实测排除**：不建索引直接量余弦——英文问句 ↔ 中文 `export-ignore` 块 `0.6086`、↔ 该块英文转写 `0.6235`（+0.0149）、↔ 整篇 90 词英文摘要 `0.4849`（−0.1237，低于原文块本身）、↔ 无关块 `0.4276`；作为对照，英文问句译成中文后 ↔ 同一块 `0.7055`（+0.0969）。生成成本：整篇摘要 6.1 s/篇（120 篇约 12 分钟）、块级转写 13.6 s/块（2743 块约 10.4 小时），且块数由 2743 增至 2863（+4.4%，块级方案约 ×2）会让 12 行英文与 27 行中文历史失去可比性。结论写进评审稿第 10 节：② 不做，方向若要用只能是「按需块级转写」。
- **P1 接线已落地（2027-01-01，CL-402，提交 `5336f13`，默认关闭）**：`RetrievalSettings.crossLingual` 与设置字段 `rag_cross_lingual`（出厂 `false`）控制；非中文问句（kernel `needsCrossLingualVariant`）经 `TranslateChatPort` 译成简体中文（8 s 超时，超时 / 异常 / 空译文降级为无变体并记三语 warning），作为 secondary 变体并入既有融合链路（变体优先级、通道预算、配额、融合公式与 `crossLingual=false` 时的路径逐字未改）。gold 桥新增 `--cross-lingual`（默认关）、`--translate-model`（缺省复用 `--chat-model`）、`/health.crossLingual` 与 `/search` 的 `variants` / `translateMs` / `warnings`。B05 英文问句探针（8017 开 / 8019 关，`--locale en`、`topK=8`）：开→第 4 位命中 `02-ProGit/08-自定义-Git.md`（`variants` 含 `cross-lingual` 译文，`translateMs` 热 1593 / 1608 ms）；关→前 8 无目标文档（`variants` 仅 `primary`、`translateMs=null`）；中文问句在开关开时不触发翻译（目标文档第 1 位、`translateMs=null`）。P2 的 en-s12 / en-s13 / zh-xl-p1 / `perf:rag` 读数尚未跑，本小节不写其数字。

### 英文跨语言检索 P2 实测（2027-01-01，方案① 判定：不合并开启）

- **口径与证据绑定**：代码为提交 `5336f13`（P1 接线，`rag_cross_lingual` 出厂 `false`）；实验桥只在启动参数上开 `--cross-lingual`。en-s12 在并发会话提交前跑完，历史行绑定 `5336f13`（P1 代码提交）；en-s13 与 zh-xl-p1 运行期间并发会话提交了 `88de147`（只改 `src/styles`、`src/ui/backdrop/fluidShader.ts`、e2e、快照与文档，`src/services`、`src/kernel`、`src/compose-rag.ts`、`src/ports`、`scripts`、`src-tauri/src` 均为零差异），`evidenceCommit()` 因此落在 `88de147`；这两行只作判读依据，不作正式基线。未改英文/中文金样、判据、阈值与 `config/quality-gates.json`。
- **第 4 节第 2 项・检索整体指标（未达标）**：
  - 关开关复现（当前代码桥，`--tag v31-en-retrieval-recheck`）：`hit@8 = 1.0000（30/30）`、`MRR = 0.7500`，与旧基线一致。
  - 开 `--cross-lingual` 连跑两次（`v31-en-xl-retrieval`、`v31-en-xl-retrieval-r2`，`fast`、`topK=8`）：两次结果一致，`hit@8 = 0.9667（29/30）`、`MRR = 0.6256`，miss `F04`（期望文档 `03-MIT-计算机教育中缺失的一课/2019-英文专题/14-Shell-and-Scripting.md`，由第 6 位掉出前 8）。
  - 另有 14 题排名变化：改善 `F01 6→5`、`F06 6→2`、`F24 2→1`；变差 `F05 1→3`、`F08 1→3`、`F09 1→3`、`F12 4→5`、`F13 1→3`、`F15 1→2`、`F16 2→5`、`F17 1→2`、`F20 2→4`、`F29 2→3`；`F04 6→出局`。B05 探针（第 1 项）仍为第 4 位命中，但整体 `hit@8` 由 1.0000 降至 0.9667、`MRR` 由 0.7500 降至 0.6256，低于第 4 节验收线（`hit@8` 保持 1.0000、`MRR ≥ 0.75`）。
- **第 4 节第 3 项・英文 live（未达标）**：
  - **en-s12（gpt-oss-20b，8018 桥）**：`--chat-model gpt-oss-20b-OptiQ-4bit --max-tokens 4096 --translate-model Qwen3.5-9B-OptiQ-4bit --locale en --cross-lingual`；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8018 pnpm test:answer-eval:en --live --runs 3 --tag en-s12`，退出码 1。三轮均 `accuracy = 0.8500（51/60）`、`citation = 0.9333（28/30）`、`unstable = 0`；分题型 fact 0.8667 / multi 0.8333 / bait 1.0000 / refuse 0.7000（`refuse 0.7 < 0.9`）；miss `F04,F20,F27,F30,M04,M08,R02,R05,R10`；B05 三轮均答对（`export-ignore`，引用含 `02-ProGit/08-自定义-Git.md`）；历史追加 `status = failed` 行（绑定 `5336f13`，英文历史 12→13 行）。
    - 归因：`F04` 跨语言开启后掉出 top8（与检索项同一故障）；`F20`/`M04`/`M08` 的 `/ask` 返回 500（gpt-oss 响应缺 `choices[0].message.content`，`M04` run3 为超时）；`R02`/`R05`/`R10` 模型自行拒答（`not present` / `does not contain` / `does not provide`），未命中英文拒答标记表且 `abstained = false`，分别带 24/20/20 条误引用（跨语言证据使 `no_evidence` 失效）；`F27`/`F30` 未命中答案判据（`F27` 答 `more easily review and approve small changes`、`F30` 答 `rather than on the developer personally`），未改判据。
  - **en-s13（Qwen3.5-9B，8017 桥）**：`--chat-model Qwen3.5-9B-OptiQ-4bit --locale en --cross-lingual`；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8017 pnpm test:answer-eval:en --live --runs 3 --tag en-s13`，退出码 1。三轮 `accuracy = 0.8833（53/60）/ 0.9167（55/60）/ 0.9333（56/60）`，worst 0.8833、mean 0.9111；`citation = 0.9667 / 0.9333 / 0.9667`，最差 0.9333；`unstable = [F01,F05,F27,R07,R08,R10]`，`perTypeProblems = ["refuse 最差一轮 0.6 < 0.9"]`；分题型 fact 最差 0.8667（均值 0.8889）、multi 1.0000、bait 1.0000、refuse 最差 0.6000（均值 0.8000）；逐轮 miss：run1 `F04,F14,F27,R04,R07,R08,R10`、run2 `F01,F04,F05,F14,R04`、run3 `F04,F05,F14,R04`；历史追加 `status = failed` 行（绑定 `88de147`，英文历史 13→14 行）。
    - 归因：`F04` 三轮均答 `does not contain information...`（检索掉出前 8）；`F14` 三轮读错 `Global/Cursor.gitignore`（同 en-s10）；`R04`/`R07`/`R08`/`R10` 为拒答措辞未命中标记表且 `abstained = false`（分别带 5/21/20/20 条引用），其中 4 次请求超时（`F01` run2、`R07`/`R08`/`R10` run1，错误 `The operation was aborted due to timeout`）直接计错；`F05`/`F27` 另有判据失分波动（未改判据）。
- **第 4 节第 5 项・性能 `perf:rag`（通过）**：默认查询「备份策略」20 轮、同机同语料——改动前（`e681ca0` worktree 桥 8019）p95 27.7 ms / min 20.2 / avg 24.9 / max 46；改动后（当前代码桥 8017，开 `--cross-lingual`）p95 32.3 ms / min 22.9 / avg 26.4 / max 49.6；p95 +4.6 ms（+16.6%），满足 ≤ +25% 且 ≤ +80 ms，退出码 0（该查询为中文问句，不触发翻译，衡量的是中文路径与装配开销）。
- **第 4 节第 4 项・中文不回归（通过）**：8019 中文桥（`--chat-model Qwen3.5-9B-OptiQ-4bit --locale zh-Hans --cross-lingual`，`locale=zh-Hans` 不触发翻译）；`TOUCHSTONE_RAG_URL=http://127.0.0.1:8019 pnpm test:answer-eval --live --runs 3 --tag zh-xl-p1`，退出码 0，3 轮约 70 分钟。三轮均 `accuracy = 1.0000（60/60）`、`citation = 0.9667（29/30）`，`unstable = []`、`perTypeProblems = []`，分题型 fact/multi/bait/refuse 三轮均 1.0000；历史追加 `status = passed` 行（绑定 `88de147`，中文历史 27→28 行）。对照前一中文行（`zh-b05v31`，60/60、citation 0.9667、miss 空）：读数逐项相同，citation 偏差仍是 `F08` 目录页口径项（`citationHitMin` 0.85 已达标），中文侧未回归；验收线 accuracy ≥ 0.9833、citation ≥ 0.9333 均满足。
- **判定**：按第 4 节规则，第 2 项（检索整体指标）与第 3 项（en-s12、en-s13）均未达标，第 4 项中文不回归与第 5 项性能通过；结论为**不合并开启**——`rag_cross_lingual` 保持出厂 `false`，不调阈值、不改金样、保留全部实测历史行（英文两条 failed、中文一条 passed）。B05 单点有效（P1 探针第 4 位、en-s12 B05 3/3），但代价是英文主查询排序被中文子查询稀释（`hit@8` 0.9667、`MRR` 0.6256）与跨语言证据使拒答判定失效/模型拒答措辞漂移（`R02/R04/R05/R07/R08/R10`、`abstained = false` 与大量误引用）。候选②已实测排除，不再重提；后续若继续该方向，应先解决排序融合与拒答判定/证据门槛，再重跑本 P2 全套口径。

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

历史 31 题基线（2026-12-20，生产 8010 只读，历史口径，非门禁）`retCov=0.9565`（22/23）是**重排开启**口径，不能代表出厂默认；同语料默认 RRF 为 0.4348，已作为失败行保留在 `docs/baselines/rag-regression-history.jsonl`。

### 5.2 S2 默认档召回与引用收口（2026-12-27，ADR 0071）

代价与约束：不改金样、语料、阈值与默认档（`builtin` / `fast` / `rag_rerank=false` / `minScore=0` / `topK=8`），不接重排；仅做内存 BM25 词项扩展、快排权重/同文档配额与问答提示词/引用映射。检索标签 `s2-retrieval`（报告 `reports/rag-gold/s2-retrieval-retrieval.json`），答案标签 `s2`（3 轮真实跑满，报告 `reports/rag-gold/s2-report.json`，输入 `reports/rag-gold/s2.jsonl`）。

| 指标                                 | S2 结果                                   | 门槛              | 判定              |
| ------------------------------------ | ----------------------------------------- | ----------------- | ----------------- |
| fact 前 8 检索覆盖（`s2-retrieval`） | 0.9333（28/30），MRR 0.6178               | 0.95              | 未达标（F04,F08） |
| 总准确率（3 轮最差）                 | 0.8333（50/60），均值 0.8556              | 0.90              | 未达标            |
| fact（3 轮最差）                     | 0.8333（25/30）                           | 0.85              | 未达标            |
| multi（3 轮最差）                    | 0.7500（9/12）                            | 0.80              | 未达标（一轮）    |
| bait（3 轮最差）                     | 0.7500（6/8）                             | 0.75              | 达标              |
| refuse（3 轮最差）                   | 1.0000（10/10）                           | 0.90              | 达标              |
| 引用命中（文档级，3 轮最差）         | 0.7333（22/30）                           | 0.85              | 未达标            |
| 引用支撑（块级，诊断，3 轮最差）     | 0.6333                                    | —                 | 单列，不入阈值    |
| 稳定性（3 轮）                       | 已跑满 3 轮，`unstable=[M04,M13]`，0.0333 | `stabilityRuns=3` | 通过（已满 3 轮） |

逐轮：

| 轮次 | 总准确率        | fact   | multi  | bait   | refuse | 引用命中（文档级） | 引用支撑（诊断） |
| ---- | --------------- | ------ | ------ | ------ | ------ | ------------------ | ---------------- |
| 1    | 0.8333（50/60） | 0.8333 | 0.7500 | 0.7500 | 1.0000 | 0.7667（23/30）    | 0.6667           |
| 2    | 0.8667（52/60） | 0.8333 | 0.9167 | 0.7500 | 1.0000 | 0.7333（22/30）    | 0.6333           |
| 3    | 0.8667（52/60） | 0.8333 | 0.9167 | 0.7500 | 1.0000 | 0.7333（22/30）    | 0.6333           |

3 轮并集错题：`F02,F04,F25,F27,F28,M03,M04,M13,B01,B07`。逐题归因：

- `F04`：检索 miss；期望英文原版 `03-MIT-计算机教育中缺失的一课/2019-英文专题/14-Shell-and-Scripting.md`（27 块）向量第 26、BM25 无命中，前 8 为中文译本/导读；答案缺“退出状态 / exit status / 成功 / 返回 0”。
- `F08`：检索 miss；期望 `05-Twelve-Factor/更新稿-英文/toc.md` 零块（未切块，索引不可达），且属英文原版口径。
- `F02`：检索命中但答案缺 `setTags/setRemote` 组；引用未命中（模型引用了其他 Git 文档）。
- `F25`：答案措辞“不应（SHOULD NOT）被视为稳定”未命中判分键“不稳定/不应该被视为稳定/不能视为稳定”；引用只引英文版未命中中文期望。
- `F27`：答案缺“评审更快/quickly”与“更容易合并/merge”组；引用未命中。
- `F28`：答案缺 `why/为什么/原因` 组；引用未命中。
- `M03`：检索上下文缺 `git archive` 块，答案未覆盖。
- `M04`：答案缺优先级短语，3 轮间不稳定。
- `M13`：答案缺“不跟随克隆/手动”表述，3 轮间不稳定。
- `B01`：答案措辞“重写提交历史”未命中“重写历史/rewrite history”等键。
- `B07`：答案措辞未命中“分离/不要写进代码/排除在代码之外”组。

引用未命中（3 轮最差）：`F02,F04,F08,F13,F23,F25,F29,F30`。其中 F13/F23/F25/F29/F30 是中文查询下模型引用英文原版或导读/索引而非期望版本，属双语/导读口径；F04/F08 期望文档不在检索前 8/零块；F02 为真实引用选择偏差。剩余检索 miss 只剩 F04/F08，按任务停止规则不再加码检索，等待用户拍板双语口径或另立项上下文/双语路由；金样、阈值与历史失败行均未改。

`node scripts/rag-gold-score.mjs --tag s2 --min-runs 3` 退出码 1，已向 `docs/baselines/rag-answer-history.jsonl` 追加 `status=failed`、无 waiver 的真实行，未伪造通过。

### 5.3 S3 零块回退、上下文扩展与提示词收口（2026-12-27，ADR 0072）

代价与约束：保持默认档 `builtin / fast / rag_rerank=false / minScore=0 / topK=8` 与 S2 权重，不改金样、语料、阈值、嵌入模型与切块参数（零块回退除外）。检索标签 `s3-retrieval`（报告 `reports/rag-gold/s3-retrieval-retrieval.json`），答案标签 `s3`（3 轮真实跑满，报告 `reports/rag-gold/s3-report.json`，输入 `reports/rag-gold/s3.jsonl`）。

检索 A/B（零块回退后语料 120 篇 / 2743 块；`05-Twelve-Factor/更新稿-英文/toc.md` 由 0 块修为 1 块）：

| 变更项                                                   | fact hit@8      | MRR            | miss            | 结论                                                      |
| -------------------------------------------------------- | --------------- | -------------- | --------------- | --------------------------------------------------------- |
| S2 基线 / 零块回退后（S2 权重保留）                      | 0.9333（28/30） | 0.6178         | F04,F08         | 无原命中跌出 top8；F08 仍非 top8（唯一文档 rank 21/26）   |
| 回退 S1 原权重                                           | 0.8667（26/30） | 0.5945         | F04,F08,F09,F17 | 丢失 F09/F17，拒绝                                        |
| AB1～AB6 混合权重（ADR 0072 §3.3）                       | 0.8667（26/30） | 0.5945～0.5973 | F04,F08,F09,F17 | 均低于 S2，拒绝                                           |
| 辅助上下文改「纯最高分」或「相邻仅在分差 ≤ 0.01 时优先」 | 检索不变        | —              | —               | F02 JGit 文档丢 `setRemote().setTags(true)` 块，拒绝      |
| 导航/导读文档降权                                        | 未启用          | —              | —               | 无 A/B 胜出；F08 期望 `toc.md` 本身是目录，降权会继续压低 |

F04 全预算唯一文档 rank 12/14，F08 rank 21/26；零块回退使 `toc.md` 可检索，但英文原版口径仍未进默认 top8。`s3-retrieval` 与 S2 相比命中题集合不变（F02/F09/F13/F17/F29/F30 保持命中，无原命中跌出 top8）。

3 轮答案/引用（默认档、温度 0、`Qwen3.5-9B-OptiQ-4bit`，3 轮最差）：

| 指标                         | S3 结果                      | 门槛              | 判定           |
| ---------------------------- | ---------------------------- | ----------------- | -------------- |
| 总准确率（3 轮最差）         | 0.9500（57/60），均值 0.9500 | 0.90              | 达标           |
| fact（3 轮最差）             | 0.9667（29/30）              | 0.85              | 达标           |
| multi（3 轮最差）            | 0.8333（10/12）              | 0.80              | 达标           |
| bait（3 轮最差）             | 1.0000（8/8）                | 0.75              | 达标           |
| refuse（3 轮最差）           | 1.0000（10/10）              | 1.00              | 达标           |
| 引用命中（文档级，3 轮最差） | 0.8667（26/30）              | 0.85              | 达标           |
| 引用支撑（块级，诊断）       | 0.8000（24/30）              | —                 | 单列，不入阈值 |
| 稳定性（3 轮）               | 已跑满 3 轮，`unstable=[]`   | `stabilityRuns=3` | 通过           |

逐轮：

| 轮次 | 总准确率        | fact   | multi  | bait   | refuse | 引用命中（文档级） | 引用支撑（诊断） | 答案 miss   | 引用 miss       |
| ---- | --------------- | ------ | ------ | ------ | ------ | ------------------ | ---------------- | ----------- | --------------- |
| 1    | 0.9500（57/60） | 0.9667 | 0.8333 | 1.0000 | 1.0000 | 0.9000（27/30）    | 0.8333（25/30）  | F04,M03,M12 | F04,F08,F30     |
| 2    | 0.9500（57/60） | 0.9667 | 0.8333 | 1.0000 | 1.0000 | 0.8667（26/30）    | 0.8000（24/30）  | F04,M03,M12 | F04,F08,F16,F30 |
| 3    | 0.9500（57/60） | 0.9667 | 0.8333 | 1.0000 | 1.0000 | 0.8667（26/30）    | 0.8000（24/30）  | F04,M03,M12 | F04,F08,F16,F30 |

S2 归因更正（逐块核对后）：

- `F08`：S2 说「零块 bug」是对的，但修完零块不等于命中；`toc.md` 现稳定 1 块，唯一文档 rank 21/26，F08 与 F04 同属英文原版口径。答案已通过（中文经典版），引用仍是中文经典版而非 `toc.md`。
- `F27/F28`：不是笼统「缺第二块」。`F28` 靠辅助上下文补到 `cl-descriptions.md #0`（What+Why）后答案/引用通过；`F27` 主块是 `small-cls.md #19`，辅助块为同章节 `#20`，`Why Write Small CLs?` 的 `#0-#3` 仍未进上下文；答案通过「评审效率/合并」键与提示词原句约束、引用 `small-cls.md` 通过，Why 原句缺失仍属单块上限局限。
- `F13/F29/F30`：不全是纯引用选择。F13 需辅助块 `handling-comments.md #1` 与原始正文优先提示词，S3 答案/引用通过；F29 引到期望 `speed.md`，通过；F30 答案通过但引用仍是 `review/index.md` 而非 `comments.md`，残留引用偏差；另 F16 答案通过但第 2/3 轮只引中文版、未引期望的英文原版（第 1 轮同时引中英文故命中），属双语版本选择波动。
- `F25`：不是判分键问题；语言与同源版本优先提示词使答案和引用均通过。
- `B01`：不是单纯判分短语；提示词要求直接纠正错误前提并保留风险/否定词，答案写出“不会永久删除”“重写历史”，答案/引用通过。
- `F02`：S2 缺 `setRemote/setTags`；S3 保留同章节相邻辅助块 `B-在你的应用中嵌入-Git.md #27`（含 `git.lsRemote().setRemote("origin").setTags(true)`），答案同时覆盖 CLI 与 JGit、引用命中。
- `M03/M12`：S3 剩余答案 miss。`M03` 的 `git archive` 块在 `C-Git-命令.md #35`，主块 `#15`、辅助块 `#11` 未覆盖；`M12` 的“内建命令/which cd”在 `2026/01-课程概览-+-Shell-入门.md #10`，主块 `#16`、辅助块 `#17` 未覆盖；均为跨章节远距离块超出「1 主块 + 1 辅助块」的通用局限，不写题面特判。
- `M04/M13/B07`：S3 3 轮全部通过，`unstable=[]`。

3 轮并集答案 miss：`F04,M03,M12`；引用 miss：`F04,F08,F16,F30`。`node scripts/rag-gold-score.mjs --tag s3 --min-runs 3` 退出码 0，向 `docs/baselines/rag-answer-history.jsonl` 追加真实 `status=passed` 行（保留之前 s2 `status=failed` 历史行，未改历史、未伪造豁免）。

### 5.4 S4 跨脚本特征归一（2026-12-27，ADR 0073）

目标：不改金样、语料、阈值、默认档、切块参数与判分脚本，用通用检索机制把默认档 `fact hit@8` 做到 ≥0.95（至少 29/30），且 28 道已命中题全部保持 top8、MRR 不低于 0.6178；F08 口径项不特判。

诊断：中文 query 对拉丁为主候选块时 `bm25/title/section`（权重合计 0.52）结构性为 0，跨语言候选最多只能拿 `vector+rrf+docPrior=0.48`；F04 期望英文块特征为 `vector=0.946, rrf=0.491, docPrior=0.550`、词面三项全 0，原分 0.4193，低于中文 top1 的 0.5667。

A/B（fact 30 题，默认档 fast）：

| 方案                                | fact hit@8          | MRR        | miss        | 28 道原命中保持 | 结论                         |
| ----------------------------------- | ------------------- | ---------- | ----------- | --------------- | ---------------------------- |
| S3 基线                             | 0.9333（28/30）     | 0.6178     | F04,F08     | —               | 对照                         |
| D1 跨脚本归一并重归一 γ=0.60        | 0.9333（28/30）     | 0.6392     | F08,F13     | 否（F13 跌出）  | 回退                         |
| D1 γ=0.70                           | 0.9333（28/30）     | 0.6594     | F08,F13     | 否（F13 跌出）  | 回退                         |
| **D1 γ=0.75（采用）**               | **0.9667（29/30）** | **0.6475** | **F08**     | **是**          | **保留**                     |
| D1 γ=0.80                           | 0.9667（29/30）     | 0.6372     | F08         | 是              | MRR 低于 γ=0.75              |
| D1 γ=0.85～1.00                     | 0.9667（29/30）     | 0.6383     | F08         | 是              | MRR 低于 γ=0.75              |
| D2 疑问词剥离                       | 0.9000（27/30）     | 0.6170     | F04,F08,F29 | 否（F29 跌出）  | 放弃                         |
| D1+D2                               | 0.9333（28/30）     | 0.6594     | F08,F13     | 否（F13 跌出）  | 放弃                         |
| D3 语料内括号对照双语句对（284 对） | 0.9333（28/30）     | 0.6178     | F04,F08     | 是              | 无增益且词对噪声大，放弃     |
| D1+D3                               | 0.9667（29/30）     | 0.6475     | F08         | 是              | 与 D1 相同，无额外增益       |
| D4 其它特征/显式跨语言通道          | 由 D1 γ 扫描覆盖    | —          | —           | —               | 未发现优于 γ=0.75 的额外特征 |

最终检索（`--tag s4-retrieval`，报告 `reports/rag-gold/s4-retrieval-retrieval.json`）：120 篇 / 2743 块 / 1024 维；`fact hit@8 = 0.9667（29/30）`，MRR `0.6475`，miss 仅 `F08`；`F04` 由 null 升至 rank 2，`F10 1→2`、`F13 8→7`、`F16 4→1`、`F29 8→4`，其余命中 rank 不变，28 道原命中全部保持 top8。F08 仍不在 top8（英文目录页口径遗留，未特判）。检索 `elapsedMs` p50/p95 与 S3 一致（30ms/45ms）。

实现：`detectScript/isCrossScript`（kernel `script.ts`）+ `fastFuse` 跨脚本候选只按 `rrf/vector/docPrior` 归一后乘 `CROSS_SCRIPT_SCALE=0.75`，同语言候选分数逐字不变；`fastRank` 按原查询与 `${title}\n${section}\n${text}` 脚本判定传入 `crossScript`；`hits` topK=8/`FAST_MAX_PER_DOC=1`/`auxiliary_hits` 语义未变。回归：kernel `script.test.ts` 与 services `retrieval-search-script.test.ts`（REG-035）。

3 轮答案/引用（默认档、温度 0、`Qwen3.5-9B-OptiQ-4bit`，`--tag s4`，报告 `reports/rag-gold/s4-report.json`）：

| 轮次 | 总准确率        | fact   | multi  | bait   | refuse | 引用命中（文档级） | 引用支撑（诊断） | 答案 miss | 引用 miss       |
| ---- | --------------- | ------ | ------ | ------ | ------ | ------------------ | ---------------- | --------- | --------------- |
| 1    | 0.9667（58/60） | 1.0000 | 0.8333 | 1.0000 | 1.0000 | 0.8667（26/30）    | 0.8333（25/30）  | M03,M12   | F08,F13,F29,F30 |
| 2    | 0.9667（58/60） | 1.0000 | 0.8333 | 1.0000 | 1.0000 | 0.8667（26/30）    | 0.8333（25/30）  | M03,M12   | F08,F13,F29,F30 |
| 3    | 0.9667（58/60） | 1.0000 | 0.8333 | 1.0000 | 1.0000 | 0.8667（26/30）    | 0.8333（25/30）  | M03,M12   | F08,F13,F29,F30 |

- 3 轮最差：答案 `0.9667`、引用 `0.8667`、块级支撑 `0.8333`，分题型 `fact 1.0 / multi 0.8333 / bait 1.0 / refuse 1.0`，`unstable=[]`；全部达门槛。
- 相对 S3：`F04` 答案与引用均由 fail 变为 pass（检索 F04 rank 2 带来英文原版 `test -d $f` 上下文，fact 由 29/30→30/30）；`M03/M12` 仍因跨章节远距离块未进上下文 miss；`F16` 引用 3 轮均命中（rank 4→1），但 `F13/F29` 引用由 S3 命中转为 miss，`F30/F08` 仍 miss，引用命中率仍过线，属排序变化后的引用选择波动。
- 3 轮并集答案 miss：`M03,M12`；引用 miss：`F08,F13,F29,F30`。`rag-gold-score --tag s4 --min-runs 3` 退出码 0，真实追加 `status=passed` 历史行，保留之前 S3 `passed` 与 S2 `failed` 历史行。

### 5.5 S5 辅助上下文多块扩展与章节多样（CL-285）

诊断：S4 的剩余错题不是 top8 文档缺失：`M03` 的 `git archive`、`M12` 的 `内建命令/which cd` 与 `.`/`..` 解释、`F13` 的 `handling-comments.md #1`、`F30` 的 `comments.md #1`、`F29` 的 `speed.md #2` 所在文档均已进入 top8，但旧辅助上下文每篇至多补 1 块（`FAST_MAX_PER_DOC=1` 主命中之外再 1 块）、独立预算 3600 字按主命中顺序耗尽，导致跨章节块或排位靠后的主文档补不到块；`F08` 为英文目录页口径项，继续不特判。

只读离线诊断（缓存向量，对 60 题复跑默认快排并查 `answer_keys` 的上下文键覆盖，非 live）：S4 基线 45/50 非拒答题键覆盖通过（未覆盖 `F30,M03,M12,B01,B06`）；S5 后 46/50（未覆盖 `F30,M03,B01,B06`），`M12` 覆盖由 0.5→1.0，`F13` 期望块进入上下文；主检索 hits 未改，`s5-retrieval` 与 S4 相同（`fact hit@8=0.9667（29/30）`、MRR `0.6475`、miss `F08`）。A/B 中「每篇 2 块 + 不改 3600 预算 / 纯按分数全局取块 / 按子查询逐面补块」分别因无法覆盖 M12/F30、挤掉 F02 相邻块、有害噪声而拒绝（ADR 0077 §2）。

实现：`src/kernel/rag/context.ts` `selectAuxiliaryHits` 每篇至多补 2 块：首块保持同章节相邻 ordinal 优先/否则同文档最高分，次块优先未覆盖章节最高分（无则剩余最高分）；文档按首块候选分从高到低排序后两轮轮转分配预算，输出仍按主命中顺序稳定排列并按 `chunk_id` 去重、只取 `mainHits` 覆盖文档。`src/services/retrieval-aux.ts` 独立预算上限 `AUX_BUDGET_CHARS` 3600 → 5400（有效值 `min(settings.budgetChars, 5400)`）。`FAST_WEIGHTS`/`FAST_FLOOR`/`FAST_MAX_PER_DOC=1`/切块参数/默认档/金样/语料/判分脚本/阈值均未改。测试：新增 `src/kernel/rag/aux-context.test.ts`（REG-036，3 用例）与 `src/services/retrieval-search.test.ts`（REG-034 更新为 `a1,a2,b1` 与预算内 `a1,a2`）、`src/kernel/rag/contextual.test.ts` 预算优先级用例更新为 `b1`。

3 轮答案/引用（默认档、温度 0、`Qwen3.5-9B-OptiQ-4bit`，`--tag s5`，报告 `reports/rag-gold/s5-report.json`）：

| 轮次 | 总准确率        | fact   | multi  | bait | refuse | 引用命中（文档级） | 引用支撑（诊断） | 答案 miss | 引用 miss   |
| ---- | --------------- | ------ | ------ | ---- | ------ | ------------------ | ---------------- | --------- | ----------- |
| 1    | 0.9667（58/60） | 0.9667 | 0.9167 | 1.00 | 1.00   | 0.9000（27/30）    | 0.8333（25/30）  | F27,M03   | F08,F13,F30 |
| 2    | 0.9667（58/60） | 1.0000 | 0.8333 | 1.00 | 1.00   | 0.9000（27/30）    | 0.8333（25/30）  | M03,M11   | F08,F13,F30 |
| 3    | 0.9667（58/60） | 1.0000 | 0.8333 | 1.00 | 1.00   | 0.9000（27/30）    | 0.8333（25/30）  | M03,M11   | F08,F13,F30 |

- 3 轮最差：答案 `0.9667`、引用 `0.9000`、块级支撑 `0.8333`，分题型最差 `fact 0.9667 / multi 0.8333 / bait 1.0 / refuse 1.0`，`unstable=[F27,M11]`；全部门槛通过（答案 ≥0.9、引用 ≥0.85、multi ≥0.8、fact ≥0.85、refuse 1.0）。`rag-gold-score --tag s5 --min-runs 3` 退出码 0，真实追加 `status=passed` 历史行，保留此前 S4/S3/S2 历史行。
- 相对 S4：`M12` 3 轮全部由 fail 变 pass（gold 键「内建」与「当前目录/父目录」满足）；`F29` 引用 3 轮由 fail 变 pass（`speed.md #2` 块进入上下文）；引用命中 `26/30 → 27/30`（`0.8667 → 0.9000`）。`M03` 仍 3 轮 fail（archive 块仍未入上下文）；`F27` run1 与 `M11` run2/3 出现语义正确但未匹配金样同义词组的措辞性 miss（F27“冲突风险”未命中「更容易合并/冲突更少」组，M11“丢弃”未命中「销毁/覆盖/危险/丢失」组），故总准确率最差与 S4 持平、`unstable` 由 `[]` 变 `[F27,M11]`、fact 最差 `1.0 → 0.9667`。S5 如实记为部分通过，不通过改金样/放宽判据隐藏。
- 遗留：`M03` 归 `git archive` 块在入选文档内排序靠后（05 文档第 4 个章节候选、C-Git 文档第 8 个候选），2 块/5400 预算仍无法纳入；`F27/M11` 为词面级波动；`F08/F13/F30` 引用仍 miss（`F13` 期望块已在上下文但模型仍引 `standard.md/comments.md`；`F30` 期望块未进上下文）。

### 5.6 S6 多面问法辅助预算、预算兜底与关键表述稳态（CL-286）

诊断：S5 剩余错题集中在两类可复用问题：`M03` 的 `git archive` 块位于已入选 `05-分布式-Git.md #69`，但多面问法（主查询 + 2 个子查询）共用单面预算，且 `05` 文档次块预选（构建号块）放不下时直接被跳过，未尝试同文档未覆盖章节中更短且能放下的归档块；`F27/M11` 语义正确但用“便于评审/降低风险/丢弃”等弱化改写，未保留原文核心收益/风险后果；`F30` 的 `comments.md #1` 因单面 5400 预算按首块分轮转排位靠后被截断。`F13` 期望 `handling-comments.md #1` 已在上下文，模型仍选择 `standard.md/comments.md`，属引用选择波动；`F08` 仍是英文目录页口径项，不特判。

只读离线诊断（缓存向量，复跑默认快排并检查上下文键覆盖，非 live）：S5 基线 47/57 非拒答键覆盖通过（未覆盖 `M03,B01,B06`）；多面预算按变体数扩展至 7000 并在次块预选放不下时做同文档未覆盖章节兜底后，48/57（未覆盖 `B01,B06` 两道诱饵题），`M03` 覆盖 0.5→1.0，`M12/F02/F13/F29/F30` 既有覆盖保持；替换次块/全局按分取块的 A/B 仍会回归 `M12/F02`，拒绝（ADR 0078 §2）。

实现：`src/services/retrieval-aux.ts` 导出 `auxiliaryBudgetChars(budgetChars, variantCount)`：单面预算仍为 `min(budgetChars, 5400)`，多面按查询变体数每增加 1 个变体追加 800 字并封顶 7000；`src/kernel/rag/context.ts` `selectAuxiliaryHits` 仅在多面问法（`variantCount>1`）且次块预选放不下剩余预算时，于同文档未覆盖章节内按候选分取第一个能放下的块，仍每篇至多 2 块、不取同章节高分块、按主命中顺序稳定去重；`src/services/retrieval-search.ts` 传入 `variantCount: variants.length`；`src/services/retrieval-service.ts` 在提示词规则 3 补充英文资料核心收益/风险后果直译要求，规则 5/6 补齐多源/双语原句分别标注编号要求，规则 7 收窄是非问法纠偏（假设/示例/输出题禁止先答“不对”，须逐字保留原文示例结果行），新增规则 8 要求英文比较级与核心收益/风险直译原词收束；引用提取支持将答案中的 Markdown 来源链接按本次上下文路径归并进 `citations` 并按 `chunk_id` 去重。主检索 `hits`、`FAST_*`、切块参数、默认档、金样、语料、判分脚本与阈值均未改。测试：`aux-context.test.ts`（REG-036，4 用例，新增多面预算兜底且不取同章节高分块、单面不触发兜底）、`retrieval-aux.test.ts`（REG-037，预算公式单测）、`retrieval-service-citations.test.ts`（新增 Markdown 来源链接归并去重用例），原有 REG-034、默认提示词约束与 contextual 用例保持通过。

检索复核（`--tag s6-retrieval`）：overall/fact hit@8 `0.9667（29/30）`、MRR `0.6475`、miss 仅 `F08`，与 S4/S5 一致。

答案级 3 轮 live（`--tag s6 --run 1/2/3 --limit 60`，`rag-gold-score.mjs --tag s6 --min-runs 3`）：

| 轮次 | 答案  | 答案 miss | 引用命中 | 引用 miss       |
| ---- | ----- | --------- | -------- | --------------- |
| run1 | 60/60 | 无        | 26/30    | F08,F13,F29,F30 |
| run2 | 58/60 | F27,B01   | 26/30    | F08,F13,F29,F30 |
| run3 | 58/60 | F27,B01   | 26/30    | F08,F13,F29,F30 |

汇总：最差/均值答案 `0.9667（58/60）`/`0.9778`；分型最差 `fact 0.9667 / multi 1.0 / bait 0.875 / refuse 1.0`；引用命中 `0.8667（26/30）`、块级支撑 `0.8333（25/30，weak F27）`；3 轮 `unstable=[F27,B01]`（`unstableRate=0.0333`）；历史基线 `docs/baselines/rag-answer-history.jsonl` 已追加真实 `passed` 行。相对 S5：`M03/M11/M12` 在 S6 3 轮全过、多面题型 `0.8333→1.0`、均值 `0.9667→0.9778` 且出现单轮 60/60；但最差仍 `58/60`，citation 由 `0.9000` 降为 `0.8667`（`F05` 3 轮命中、`F29` 3 轮未命中，仍 ≥0.85 门槛）。`F27` run2/3 只引最后一块并称“资料中未提及具体原因”（上下文应含原因块，属模型漏读/波动）；`B01` 语义正确但写成“并未说会永久删除/重写提交历史”，未命中严格键词组；`F08/F13/F29/F30` 为引用文档口径/模型选择遗留。结论：**S6 部分通过**，多面证据覆盖与均值提升，3 轮最差与 S5 持平，仍不能宣称达到 60/60。

### 5.7 S7 生成侧稳定性、答案覆盖自检与引用来源校准（CL-287）

诊断：S6 剩余错题中，`F27` 的唯一命中文档 `small-cls.md` 主块是 `Keep related test code`，辅助块只抽到同章节相邻块与 `Why Write Small CLs?` 小节尾部 rollback 段，真正给出“Reviewed more quickly / Easier to merge”的 `1e09f9ac`、`ed11566e` 未进上下文；`B01` 语义正确但用“并未说会永久删除/重写提交历史”未命中严格键词；`F13/F29/F30` 期望文档块已在上下文但模型显式引用了邻近文档。`F08` 仍是英文目录页口径项，不特判。

方案（ADR 0079）：只对原因追问（`为什么/为何/原因/why`）在存在同文档非主章节、标题含原因词、至少两块且最高分高于其他候选时，按 ordinal 取该原因小节开头两块并优先分配预算（60 题中仅 `F27` 上下文变化）；提示词规则 1 要求通读全部编号块、规则 7 禁止用“未说/未提及”代替直接否定、新增规则 9 做答案覆盖与引用来源自检；引用侧新增 kernel 纯函数引用校准，保留显式 `[n]` 与 Markdown 链接引用，再按检索分为未引用文档补至多 4 个高相关原始正文来源（排除 `00-*`/`index/README/toc`/导读/总索引/目录/指南，每篇至多 1 块、按 `chunk_id` 去重）。实验过的全局章节开头（60 题中 50 题上下文变化）、纯词面 overlap 校准（双语覆盖不足）与直接返回全部上下文（噪声过大）均拒绝；主检索 `hits`、`FAST_*`、切块参数、默认档、金样、语料、判分脚本与阈值均未改。

测试：`src/kernel/rag/citation-calibration.test.ts`（REG-038，4 用例）、`src/kernel/rag/aux-context.test.ts`（REG-036，5 用例，新增原因小节开头优先与预算优先）、`src/services/retrieval-service-citations.test.ts`（5 用例，新增校准来源补齐/排除导读/限量），`src/services/retrieval-service.test.ts` 默认提示词用例同步预期引用数；`pnpm test:unit` 274 文件 / 1857 声明用例 / 运行时 1867，覆盖率行 98.43% / 语句 96.64% / 函数 96.88% / 分支 89.89%。

检索复核（`--tag s7-retrieval`）：overall/fact hit@8 `0.9667（29/30）`、MRR `0.6475`、miss 仅 `F08`，与 S4/S5/S6 一致。

答案级 3 轮 live（`--tag s7 --run 1/2/3 --limit 60`，`rag-gold-score.mjs --tag s7 --min-runs 3`）：

| 轮次 | 答案  | 答案 miss | 引用命中 | 引用 miss | 块级支撑 |
| ---- | ----- | --------- | -------- | --------- | -------- |
| run1 | 60/60 | 无        | 29/30    | F08       | 27/30    |
| run2 | 60/60 | 无        | 29/30    | F08       | 27/30    |
| run3 | 60/60 | 无        | 29/30    | F08       | 27/30    |

汇总：最差/均值答案 `1.0/1.0`；分型最差 `fact 1.0 / multi 1.0 / bait 1.0 / refuse 1.0`；引用命中 `0.9667（29/30）`、块级支撑 `0.9000（27/30，weak F13,F29）`；3 轮 `unstable=[]`（`unstableRate=0`）；历史基线已追加真实 `passed` 行（`accuracy:1`、`citationHitRate:0.9667`、`misses:[]`）。相对 S6：`F27/B01` 三轮全过，`F05/F13/F29/F30` 引用命中补齐，citation `26/30 → 29/30`、块级支撑 `25/30 → 27/30`、最差 `58/60 → 60/60`。结论：**S7 通过**；`F08` 为已知英文目录页口径残留，`F13/F29` 块级支撑在严格键词口径下仍 weak。

### 5.8 S8 引用块支撑度校准与方式追问章节开头窗口（CL-288）

诊断：S7 3 轮答案均 `60/60`、引用命中 `29/30`（miss `F08`）、块级支撑 `27/30`（weak `F13,F29`）。`F13` 期望文档 `handling-comments.md` 已引用，金样原句在辅助块 `5357e17da6283e3d`（ord 1），但引用校准只按文档最高检索分选中主块 `572f4cb9bd24dca3`（ord 8，分数 0.5931 > 0.5865）导致支撑词缺失；`F29` 主命中 `speed.md` 主块 `341614bfa8bb000d` 为章节 `Why Should Code Reviews Be Fast?` 开头（ord 0），辅助首块取相邻 `f122b73eeab7ce86`（ord 1），金样证据块 `fcd610258484d613`（ord 2，含原句 “Most complaints about the code review process are actually resolved by making the process faster.”）因次块跨章节选择与预算占用未进上下文；`F08` 期望 `05-Twelve-Factor/更新稿-英文/toc.md` 块 `4ceeac64683ade37` 候选分仅 0.3895（top8 末位 0.4463），且该文档为英文目录页，与“原始正文优先”、参考类文档排除规则冲突，属于口径残留。

方案（ADR 0080）：`citation-calibration` 同文档候选在保留文档按最高检索分排序、每篇 1 块/最多 4 块与参考类/已有引用排除的前提下，传入答案 `supportText` 后按与答案词项唯一交集数降序、再按检索分与 `chunk_id` 稳定排序择优；`aux-select` 新增 `methodIntent`，方式/方法追问（`方式/方法/办法/途径`）且主命中是某章节首个块、该章节至少三块、第二块延续候选分不低于相邻块时，按 ordinal 取该章节开头后续两块并优先分配预算（60 题中仅 `F29` 上下文变化，`+fcd61025`、预算挤出 `standard.md` 次块）；提示词、主检索 `hits`、`FAST_*`、切块参数、默认档、金样、语料、判分脚本与阈值均未改。被拒方向：全局章节开头窗口（17/60 上下文变化）、扩大到 `怎么/为什么` 无强相关约束（影响 `M12/R03`）、引用 `toc.md` 特判。

测试：`src/kernel/rag/citation-calibration.test.ts`（REG-038，5 用例，新增同文档按答案支撑择优）、`src/kernel/rag/aux-context.test.ts`（REG-036/REG-039，6 用例，新增方式追问章节开头窗口与预算优先）、`src/services/retrieval-service-citations.test.ts`（6 用例，新增校准同文档择优）；`pnpm test:unit` 274 文件 / 1860 声明用例 / 运行时 1870，覆盖率行 98.43% / 语句 96.65% / 函数 96.88% / 分支 89.90%。

检索复核（`--tag s8-retrieval`）：overall/fact hit@8 `0.9667（29/30）`、MRR `0.6475`、miss 仅 `F08`，与 S4～S7 一致。

答案级 3 轮 live（`--tag s8 --run 1/2/3 --limit 60`，`rag-gold-score.mjs --tag s8 --min-runs 3`）：

| 轮次 | 答案  | 答案 miss | 引用命中 | 引用 miss | 块级支撑         |
| ---- | ----- | --------- | -------- | --------- | ---------------- |
| run1 | 60/60 | 无        | 29/30    | F08       | 29/30（weak 无） |
| run2 | 60/60 | 无        | 29/30    | F08       | 29/30（weak 无） |
| run3 | 60/60 | 无        | 29/30    | F08       | 29/30（weak 无） |

汇总：最差/均值答案 `1.0/1.0`；分型最差 `fact 1.0 / multi 1.0 / bait 1.0 / refuse 1.0`；引用命中 `0.9667（29/30，miss F08）`、块级支撑 `0.9667（29/30，weak 无；F08 为文档未命中不计 weak）`；3 轮 `unstable=[]`（`unstableRate=0`）；历史基线已追加真实 `passed` 行（`accuracy:1`、`citationHitRate:0.9667`、`misses:[]`）。相对 S7：`F13/F29` 块级支撑由 weak 转为 true，块级支撑 `27/30 → 29/30`，citationHit 保持 `29/30`，3 轮答案保持 `60/60`。结论：**S8 通过**；`F08` 仍为已知英文目录页口径残留，未做特判。

**基线与泛化口径（如实补注）**：S5–S8 是在同一套 60 题金样上迭代调参，当前没有独立留出集；`0.9667`/`1.0000` 等数字是同一金样上的成绩，不代表跨语料泛化。后续应建立冻结的 holdout 题集（≥20–30 题）再对外报泛化准确率；本注不改动任何历史跑分数字。另：2026-12-29（有效代码提交 `8f6d862`）已在本机 oMLX（`Qwen3.5-9B-OptiQ-4bit` / `bge-m3-mlx-4bit`，gold 语料 120 篇 / 2743 块 / 1024 维，gold 桥端口 8011）重跑 live 证据：答案级 `pnpm test:answer-eval --live` 3 轮全部 60/60、引用 29/30（`citation=0.9667`）、`unstable=0`，已在 `rag-answer-history.jsonl` 追加带 commit 的 `passed` 行；复测（有效代码提交 `c9bce06`，CL-340）三轮结果一致（`accuracy=1 (60/60)`、`citation=0.9667 (29/30)`、`unstable=0`），已追加绑定 `c9bce06` 的 `passed` 行；检索级 `rag-regression --live --engine builtin` 在默认 `rankMode=fast` 且无重排端点（本机 oMLX 无 `/v1/rerank`，404）下 `retCov=0.881`（37/42，miss `F08,M02,M03,M05,M07`），未达 0.95 门槛，如实追加 `failed` 行；经维护者授权（`waivedBy=zero`）补五字段限时豁免至 `2027-01-25`，到期自动阻断，豁免不放宽 0.95 门槛。`docs/baselines/rag-regression-history.jsonl` 最新 `passed` 条目现已更新为 v3 60 题口径（CL-341）：2026-12-29 在本机 oMLX 装入重排模型 `YCF-AI/bge-reranker-v2-m3-fp16-MLX`（落于 `~/.omlx/models`，模型 ID `bge-reranker-v2-m3-fp16-MLX`，`model_type=reranker`，1,157,748,535 B）后，经临时鉴权代理（`/tmp/ts-rerank-proxy.mjs`，8015 → oMLX `/v1/rerank` 补 `Authorization: Bearer`）以 `--rerank-url http://127.0.0.1:8015 --rerank-model bge-reranker-v2-m3-fp16-MLX --rerank-cap 80 --rerank-timeout-ms 120000` 启动 gold 桥 8011 重跑（有效代码提交 `c9bce06`）：`retCov=0.9524 (40/42)`，miss `F04,M05`，已追加 `passed` 行；`release:check --release` 通过（0 问题）。说明：本轮未改产品默认（`rag_rerank=false`）与源码，属本节所述 0.95 门槛所需的重排路径；当时临时鉴权代理仅为本机补 oMLX 鉴权头；CL-342 起产品适配器 `createOpenAiRerank` 支持可选 `apiKey`（Bearer），gold 桥新增 `--rerank-api-key` / `TOUCHSTONE_RERANK_API_KEY`（默认复用 `--api-key`），可直连 oMLX `/v1/rerank` 无需代理；先前 0.881 `failed` 行及其限时豁免保留不改（不得伪造或删除历史）。2026-12-29 复测（有效代码提交 `8ce34d6`，CL-342 后，CL-343）：gold 桥以 `--rerank-url http://127.0.0.1:8000/v1 --rerank-model bge-reranker-v2-m3-fp16-MLX --rerank-cap 80 --rerank-timeout-ms 120000` 并复用 `TOUCHSTONE_LLM_API_KEY` 直连 oMLX（不经代理）重跑，检索级 `retCov=0.9524 (40/42)`、miss `F04,M05`，已追加 `passed` 行；同桥（重排开启）答案级 3 轮 `accuracy=0.9667 (58/60)`、`citation=0.9333 (28/30)`、`unstable=0`（均高于阈值 0.9/0.85，miss `F17,M12`），已追加绑定 `8ce34d6` 的 `passed` 行；未开重排时曾为 60/60、引用 29/30（CL-340），重排会改变入 prompt 的命中文本，差异如实记录。另：首次误将完整端点 `http://127.0.0.1:8000/v1/rerank` 传给 `--rerank-url`（适配器对非 `/v1` 结尾的 base 会再拼 `/v1/rerank` 致 404→降级 RRF），实测 `0.6429 (27/42)` 亦如实留下 `failed` 行（`at=12:27:13Z`，未豁免，已被 6 分钟后同一提交的 `passed` 行取代）；`--rerank-url` 语义为 base URL（`…/v1` 或根地址）。2026-12-29 复测（有效代码提交 `2b1d238`，仅 `--rerank-url` 帮助文案变更后的 CL-345）：gold 桥直连 oMLX 重排（`--rerank-url http://127.0.0.1:8000/v1`，复用 `TOUCHSTONE_LLM_API_KEY`）检索级 `retCov=0.9524 (40/42)`、miss `F04,M05`；答案级 3 轮 `accuracy=0.9667 (58/60)`、`citation=0.9333 (28/30)`、`unstable=0`（miss `F17,M12`）；均追加绑定 `2b1d238` 的 `passed` 行，结果与 `8ce34d6` 一致。

## 六、演进

- 新增题目必须同时给出期望文档、答案键与 `evidence`；先跑 `test:rag-gold` 再入基线。
- 修改索引策略、切块、嵌入模型或语料时必须重跑并记录差异；语料变更先更新锁。
- 题目删除或口径变化必须先改本节并说明原因；不得为达标删题或放宽判据。

## 七、产品级回归（M1 起）

| 编号    | 场景                                                                    | 测试                                           |
| ------- | ----------------------------------------------------------------------- | ---------------------------------------------- |
| REG-001 | 新建笔记后编辑并保存                                                    | `src/services/workspace-store.test.ts`         |
| REG-002 | 外部修改后保存进入冲突，强制覆盖恢复                                    | 同上                                           |
| REG-003 | 搜索匹配正文且保持打开笔记                                              | 同上                                           |
| REG-004 | 切换笔记前保存未保存修改                                                | 同上                                           |
| REG-005 | 重新加载磁盘版本并清除冲突                                              | 同上                                           |
| REG-006 | 状态修改可保存                                                          | 同上                                           |
| REG-007 | 读取失败进入错误态                                                      | 同上                                           |
| REG-008 | 打开不存在笔记不改变状态                                                | 同上                                           |
| REG-009 | 创建/覆盖失败保留错误信息                                               | 同上                                           |
| REG-010 | 冲突时另存副本                                                          | 同上                                           |
| REG-011 | 保存后新建 store 重新加载内容一致                                       | 同上                                           |
| REG-012 | 外部修改且无本地改动时自动重载                                          | 同上                                           |
| REG-013 | 外部修改且本地有改动时进入冲突                                          | 同上                                           |
| REG-014 | 自身保存不触发外部冲突                                                  | 同上                                           |
| REG-015 | 切换笔记时停止上一个监听                                                | 同上                                           |
| REG-016 | 自动保存默认去抖 1200ms                                                 | `src/ui/editor/useAutosave.test.ts`            |
| REG-017 | 文件监听默认轮询 1500ms                                                 | `src/adapters/tauri/file-watcher.test.ts`      |
| REG-018 | 点阵大纲只收顶层标题，与 mdast 同口径                                   | `src/kernel/outline.test.ts`                   |
| REG-019 | 翻译段落分块、围栏与 URL 不送模型、单块重试                             | `src/kernel/translate.test.ts`                 |
| REG-020 | 发布阶段结果只属于持锁事务                                              | `src/services/publish-pipeline.test.ts`        |
| REG-021 | 短文不可滚动保留点阵点击高亮                                            | `src/ui/reading/ArticleOutline.test.tsx`       |
| REG-022 | 新建笔记生成手写保真基线并回填                                          | `src/services/workspace-store.test.ts`         |
| REG-023 | 基线生成失败不新建笔记并给出原因                                        | `src/services/workspace-store.test.ts`         |
| REG-024 | 对话草稿只进 staging 且需用户确认                                       | `src/services/tool-loop.test.ts`               |
| REG-025 | 不配 `rankMode` 时默认走快排                                            | `src/services/retrieval-search.test.ts`        |
| REG-026 | 快排分数 0..1，低于地板弃答                                             | 同上                                           |
| REG-027 | 同文档配额优先（每文档先占 1 位，位子没满再回填）                       | 同上                                           |
| REG-028 | 标题/章节进 BM25 倒排                                                   | `src/kernel/rag/rag-core.test.ts`              |
| REG-029 | 未重排命中不塞进上下文                                                  | `src/services/retrieval-search.test.ts`        |
| REG-030 | 引用门禁文档级、块级支撑单列                                            | `tests/contract/rag-answer-eval.test.mjs`      |
| REG-031 | 标识符/URL/版本词项扩展与 CJK 二元组                                    | `src/kernel/rag/rag-core.test.ts`              |
| REG-032 | 标识符查询召回代码块且标题/章节覆盖用扩展词                             | `src/services/retrieval-search.test.ts`        |
| REG-033 | 非空零块文档回退切块且偏移/哈希/确定性正确                              | `src/kernel/rag/rag-core.test.ts`              |
| REG-034 | 辅助上下文只来自入选文档且不改 hits 文档级语义                          | `src/services/retrieval-search.test.ts`        |
| REG-035 | 跨脚本候选可召回且不改同语言候选相对顺序                                | `src/services/retrieval-search-script.test.ts` |
| REG-036 | 辅助上下文每篇至多两块、次块章节多样、预算轮转/兜底与原因小节开头优先   | `src/kernel/rag/aux-context.test.ts`           |
| REG-037 | 多面问法辅助预算随变体数递增并封顶                                      | `src/services/retrieval-aux.test.ts`           |
| REG-038 | 引用校准只补高相关原始正文并排除导读索引/已有引用，同文档按答案支撑择优 | `src/kernel/rag/citation-calibration.test.ts`  |
| REG-039 | 方式追问主命中为章节开头时取同章节后续窗口并优先预算                    | `src/kernel/rag/aux-context.test.ts`           |

| 编号      | 场景                                                                                                          | 测试                                |
| --------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| UI-E2E-01 | 新建、编辑、保存、表格渲染                                                                                    | `e2e/workbench.spec.ts`             |
| UI-E2E-02 | 自动保存与结论统计联动                                                                                        | `e2e/workbench.spec.ts`             |
| UI-E2E-03 | 搜索过滤列表                                                                                                  | `e2e/workbench.spec.ts`             |
| UI-E2E-04 | 右栏七段文章关联，概念可写解释                                                                                | `e2e/reading.spec.ts`               |
| UI-E2E-05 | 点阵大纲生成与阅读态跳转                                                                                      | `e2e/reading.spec.ts`               |
| UI-E2E-06 | 联网翻译外框卡片与关闭恢复原文                                                                                | `e2e/reading.spec.ts`               |
| UI-E2E-07 | KaTeX 公式与缺失图片占位                                                                                      | `e2e/reading.spec.ts`               |
| UI-E2E-08 | 双链跳转与原路退回                                                                                            | `e2e/reading.spec.ts`               |
| UI-E2E-09 | 命令面板搜索并执行                                                                                            | `e2e/reading.spec.ts`               |
| UI-E2E-10 | 审核后刷新待审核区不再出现该条                                                                                | `e2e/publish.spec.ts`               |
| UI-E2E-11 | 导入→审核→发布→校验→撤回全链路                                                                                | `e2e/publish.spec.ts`               |
| UI-E2E-12 | 对话视图流式回答与引用回跳                                                                                    | `e2e/workspace.spec.ts`             |
| UI-E2E-13 | 对话工具卡片：`propose_note` 待确认→确认仅写 staging                                                          | `e2e/tools.spec.ts`                 |
| UI-E2E-14 | 首次配置向导：跳过记住偏好、检测连接并保存配置完成                                                            | `e2e/onboarding.spec.ts`            |
| UI-E2E-15 | 三语切换、刷新持久化、异常 locale 回落与英文界面走查                                                          | `e2e/i18n.spec.ts`                  |
| UI-E2E-16 | 英文与简体 1280×720 / 1024×680 布局无溢出、控件不裁切、英文已审核头条与简体同为两行、三语头条字号一致（11px） | `e2e/layout-en.spec.ts`             |
| UI-E2E-17 | 常青 Markdown 闭环：新建→审核→同步→更新命中新事实→重建失败旧索引仍可用（ADR 0103）                            | `e2e/evergreen.spec.ts`             |
| UI-VIS-01 | 工作台浅色 / 深色视觉快照（本机维护）                                                                         | `e2e/visual.spec.ts`                |
| UI-VIS-02 | 阅读与点阵大纲视觉快照                                                                                        | `e2e/visual.spec.ts`                |
| UI-VIS-03 | 审核态发布面板视觉快照                                                                                        | `e2e/visual.spec.ts`                |
| UI-VIS-04 | 液态玻璃工作台浅色 / 深色视觉快照                                                                             | `e2e/visual.spec.ts`                |
| UI-VIS-05 | 设置外观 / 诊断面板视觉快照                                                                                   | `e2e/visual.spec.ts`                |
| UI-VIS-06 | 对话引用检查器视觉快照                                                                                        | `e2e/visual.spec.ts`                |
| UI-VIS-07 | 命令面板浮层视觉快照                                                                                          | `e2e/visual.spec.ts`                |
| UI-VIS-08 | 知识库视图视觉快照                                                                                            | `e2e/visual.spec.ts`                |
| UI-VIS-09 | 导入覆盖报告视觉快照                                                                                          | `e2e/visual.spec.ts`                |
| UI-VIS-10 | 设置通用英文 / 设置外观繁体 / 工作台英文 / 设置模型英文 / 英文 1024 快照                                      | `e2e/visual.spec.ts`                |
| CSP-01    | src 外网字面量全部登记进 CSP                                                                                  | `tests/config/tauri-config.test.ts` |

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

- 答案质量量化基线（live）：离线判分与 schema 已固化在 `pnpm test:answer-eval` 与 `tests/contract/rag-answer-eval.test.mjs`；对内置 gold 桥（默认 8014）的 `--live` 需本机桥在线，CI 尚未跑。历史记入 `docs/baselines/rag-answer-history.jsonl`（带 `status` 与阈值），与检索历史对称接入 `release:check`（最近一次通过 + 最新未通过需五字段豁免）。
- 撤回后不可召回：已由 `tests/wiring/isolated-smoke.test.ts` 对假桥持续断言（撤回后 `/docs`、`/search` 与 `/ask` 引用均空），真机由 `pnpm test:smoke:isolated` 验证；生产桥上的 live 回归当前靠 `workflow_dispatch` 手动或本机执行，未设定时任务。
- 发布失败回滚一致性：已有单测（`publish-verifier.test.ts`、`publish-pipeline.test.ts`）、`publish-wiring.test.ts`（重发重建失败回滚保持旧版并能再次发布）与 `isolated-smoke.test.ts`（重建失败回滚仍可召回）覆盖；真机人工烟雾保留。
- 触发矩阵自动化：`pnpm trigger:matrix` 输出建议命令；CI 已按 PR diff 调用 `scripts/trigger-matrix.mjs --dispatch` 强制分派 `quality` / `rust` / `e2e` / `e2e-desktop`（未命中规则或映射缺失时回退全量，push/手动触发直接全量）。`--live` RAG 回归仍需本机内置桥（8011/8014），未由 PR 自动触发。
- 导入器的双模式回归：四个导入器已有金样逐字对比（`src/adapters/importers/*.test.ts`）与源/输出字符比实测（CL-021）；删除块的记账、逐块确认与恢复已实现，但只有 HTML 导入器记账，恢复追加在正文末尾（CL-025）。`clean` 清洗器与 `fidelity`/`clean` 双模式的真实样本回归仍未实现，缺失期间不得用 `fidelity` 单模式绿灯宣称清洗已验证。

## 十、内置引擎（builtin）live 证据清单

默认引擎是 `builtin`（ADR 0045），它跑在应用进程内，没有 HTTP 端点；`pnpm test:rag-regression --live` 与 `pnpm perf:rag` 都靠 `POST /search` 取结果。`scripts/rag-builtin-bridge.mjs`（`pnpm rag:bridge`）就是补这一段：它用 Vite `ssrLoadModule` 加载真实的切块、BM25、嵌入、向量索引与 `createRetrievalService`，把 `<workspace>/custom-documents` 建成内存索引后暴露旧桥兼容的只读接口（`/health`、`/docs`、`POST /search`、`POST /reload`），不写任何索引文件。隔离烟雾同样使用该内置桥的 `--no-embed` 模式，不再依赖 RAG2 工具目录或 Python。

### 前置

- 知识库已有真实发布文档（`custom-documents/*.json` 非空），gold 集里的文档标题能在其中命中。
- 嵌入端点（OpenAI 兼容 `/v1/embeddings`）可用时用默认模式；不可用时只能显式 `--no-embed`，此时**只有 BM25**，结果不能当作向量检索证据写进历史。

### 步骤

```bash
# 1. 起内置桥（默认 8011，刻意避开生产桥 8010）；输出会打印文档数、块数、模式与嵌入模型
#    0.95 门槛需要 cross-encoder 重排：传入 --rerank-model bge-reranker-v2-m3，且 --llm-url 指向提供 /v1/rerank 的端点；
#    不传时走默认 RRF（2026-12-26 在 120 篇 / 2741 块历史语料上实测仅 0.4348，不能当作达标证据）。
pnpm rag:bridge --workspace <工作区根目录> --rerank-model bge-reranker-v2-m3

# 2. RAG 60 题 v3（fact 30 / multi 12 / bait 8 / refuse 10）live 检索回归：内置桥默认 8011，显式 --engine builtin，证据按引擎与提交号写入历史
TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 \
  TOUCHSTONE_COMMIT=$(git rev-parse --short HEAD) \
  node scripts/rag-regression.mjs --live --engine builtin

# 3. 检索 p95（默认 20 轮，查询可用 PERF_QUERY 指定）
TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 pnpm perf:rag
```

### 记录与判定

- 证据字段：`engine=builtin`、提交号、嵌入模型名、块数与维度（桥的启动行 + `/health`）、`retCov` 与阈值、p95 与阈值、执行日期与机器。缺任一项视为未验证。
- 通过条件：`rag-regression --live` 的 `retCov` 不低于阈值且历史行 `status=passed`；`perf:rag` 退出码 0。两条都过了才能改 `Plan.md` 的 M6 状态。
- 触发方式：live 检索回归当前通过 `workflow_dispatch` 手动或本机执行；仓库注册标签为 `rag-regression` 的 self-hosted runner 后再恢复定时触发。`rag-regression-live` job 在 runner 注册前只保留手动触发。
- 配置口径：2026-12-26 实测 `retCov=0.9565` 对应**重排开启**（`--rerank-model bge-reranker-v2-m3`），默认 RRF 同语料仅 `0.4348`（失败行已入历史）；`perf:rag` 默认 RRF `p95=48.0ms` 通过，重排开启时单次约 6.3s 会触发脚本 5s 超时。两项指标存在精度/延迟取舍，报告时必须同时注明档位。
- 10 万块基准按 `docs/benchmarks/rag-builtin.md` 的口径在同一个桥上量：块数用 `/health` 的 `chunks` 核对，加载与写入耗时取自应用内诊断页（`rag_index_status`），检索 p95 取自步骤 3。
- 失败处理：嵌入不可达时桥会直接退出并提示，不要用 `--no-embed` 的结果冒充向量证据；`retCov` 不达标先查切块与文档标题是否与 gold 集一致，再查 `custom-documents` 是否有正文为空的文档（桥会在 stderr 列出被跳过的文件）。
- Tauri WebView ↔ IPC 真实磁盘端到端：Linux 已由 `ci.yml` 的 `e2e-desktop` 必需 job（`tauri-driver` + WebKitWebDriver + xvfb，ADR 0064）覆盖真实二进制三条链路（导入→审核保存、发布→检索命中→撤回、重启持久化）；macOS WKWebView 无 WebDriver，交互仍由启动探针 `probe:launch` 承担，**不得把 Linux 结果外推为 macOS 交互已验证**。

## 十一、多形态独立留出集（holdout v1，P0-1）

- 定位：`tests/fixtures/rag2/gold_set_v3.json` 仍是 60 题 dev 集（迭代调参用），**不得用于宣称跨语料泛化**；独立 holdout 仅用于测量与回归，不得用于调参。
- 冻结题集：`.touchstone-bench/holdout/holdout-v1.json`（60 题静态题 + 3 个 freshness 场景；`fact 30 / multi 12 / bait 8 / refuse 10`；内容类型 `long-book 12 / text 12 / formula 10 / table 10 / figure 8 / ocr 8`；另有 `freshness` 场景 3 个）。题集本体含非授权样本题目与短引文，按 `.touchstone-bench/holdout/README.md` 许可仅存本机（gitignored）；仓库只提交冻结锁 `tests/fixtures/holdout/holdout.lock.json`、评测脚本与基线，不含题目/引文。
- 冻结机制：锁文件固定题集 sha256/字节数/分型计数、语料逐篇 sha256/字符数、样本清单哈希与 dev 金样哈希；`holdout-eval.mjs --check` 校验，改题集必须显式 `--refreeze` 并记 ChangeLog。`meta.frozen=true`、`meta.notForTuning=true`、`meta.thresholds=null`（P0-1 不设阈值）。
- 可用性标注：P0-2 已支持 `.txt` 导入，TXT 题 H-51/H-52 已激活（语料 12 篇，CL-437 重冻锁）；当前仅 `ocr` 8 题因产品不支持图片导入/OCR 标 `availability=corpus-missing`，评测时单列 `unavailable`，不混入准确率分母；`docs/proposals/2026-12-30-image-illustration-import.md` 的图片 OCR 属 ADR 0083 B2+，未拍板前不偷跑。
- 指标口径：复用 `scripts/rag-answer-eval.mjs` 的 `scoreAnswerItem`/`summarizeByType`（答案准确率、引用命中、块级支撑、拒答/无证据）；按内容类型拆分准确率、引用命中、块级支撑、拒答准确率、可答题误拒率与延迟 p50/p95；导入保真为 OCR CER（无 OCR 产物时如实 null）、表格单元格命中率、公式与图注/来源保真。
- 命令：

```bash
pnpm test:holdout                        # 离线：schema + 冻结锁 + 语料锁 + dev 金样哈希 + 场景编辑 + 基线/历史结构
node scripts/holdout-eval.mjs --import   # 导入保真指标（实际发布语料 vs 人工金样）
# live 仅在本机 oMLX 可用时执行；不可用时基线 status=not_run，不得伪造
TOUCHSTONE_HOLDOUT_CORPUS=.touchstone-bench/holdout/corpus \
  node scripts/holdout-eval.mjs --run 1 --chat-model "<model>" --tag holdout-baseline
node scripts/holdout-eval.mjs --score --tag holdout-baseline   # 计分、写报告并追加 docs/baselines/holdout-history.jsonl
node scripts/holdout-eval.mjs --baseline                       # 写 docs/baselines/holdout-baseline.json
```

- 当前基线（CL-441）：`docs/baselines/holdout-baseline.json` `status=recorded`（本机 oMLX `轻量常驻主力-可辅助其他模型` / `bge-m3-mlx-4bit`，3 轮 live，默认 `builtin/fast/rerank=false`）：52 题可测（8 个 OCR 题 `corpus-missing` 单列），3 轮最差答案准确率 `0.7885`（41/52，均值 `0.7949`）、引用命中 `0.9545`、引用块支撑 `0.8409`、拒答 `1.0`、可答题误拒答 `0`；分内容类型最差：text `1.0`、formula `1.0`、long-book `0.9167`、table `0.5`、figure `0.375`、ocr 不可测；`unstable=[H-33]`（3 轮 `unstableRate=0.0167`）；历史已追加 `docs/baselines/holdout-history.jsonl`（绑定有效代码提交 `4e77ae1`）。离线导入保真：公式 181/181=1.0、图注/来源 14/14=1.0、表格单元格 153/178=0.8596、OCR CER=null（无 OCR 产物）；freshness 3 个场景编辑与 `mustContain` 离线校验通过，live 新鲜度问答随 P0-3 常青闭环运行。历史行保持追加式并绑定 `evidenceCommit()` 有效代码提交；未提交代码时 live 行绑定上一有效提交，提交后需重跑 live 才能作为发布证据。

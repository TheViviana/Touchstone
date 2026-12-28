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

# 4. 答案级评测：指向内置 gold 桥（默认 8014）即可，不再需要外部 RAG2 桥 8010
TOUCHSTONE_RAG_URL=http://127.0.0.1:8014 pnpm test:answer-eval --live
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

## 六、演进

- 新增题目必须同时给出期望文档、答案键与 `evidence`；先跑 `test:rag-gold` 再入基线。
- 修改索引策略、切块、嵌入模型或语料时必须重跑并记录差异；语料变更先更新锁。
- 题目删除或口径变化必须先改本节并说明原因；不得为达标删题或放宽判据。

## 七、产品级回归（M1 起）

| 编号    | 场景                                              | 测试                                           |
| ------- | ------------------------------------------------- | ---------------------------------------------- |
| REG-001 | 新建笔记后编辑并保存                              | `src/services/workspace-store.test.ts`         |
| REG-002 | 外部修改后保存进入冲突，强制覆盖恢复              | 同上                                           |
| REG-003 | 搜索匹配正文且保持打开笔记                        | 同上                                           |
| REG-004 | 切换笔记前保存未保存修改                          | 同上                                           |
| REG-005 | 重新加载磁盘版本并清除冲突                        | 同上                                           |
| REG-006 | 状态修改可保存                                    | 同上                                           |
| REG-007 | 读取失败进入错误态                                | 同上                                           |
| REG-008 | 打开不存在笔记不改变状态                          | 同上                                           |
| REG-009 | 创建/覆盖失败保留错误信息                         | 同上                                           |
| REG-010 | 冲突时另存副本                                    | 同上                                           |
| REG-011 | 保存后新建 store 重新加载内容一致                 | 同上                                           |
| REG-012 | 外部修改且无本地改动时自动重载                    | 同上                                           |
| REG-013 | 外部修改且本地有改动时进入冲突                    | 同上                                           |
| REG-014 | 自身保存不触发外部冲突                            | 同上                                           |
| REG-015 | 切换笔记时停止上一个监听                          | 同上                                           |
| REG-016 | 自动保存默认去抖 1200ms                           | `src/ui/editor/useAutosave.test.ts`            |
| REG-017 | 文件监听默认轮询 1500ms                           | `src/adapters/tauri/file-watcher.test.ts`      |
| REG-018 | 点阵大纲只收顶层标题，与 mdast 同口径             | `src/kernel/outline.test.ts`                   |
| REG-019 | 翻译段落分块、围栏与 URL 不送模型、单块重试       | `src/kernel/translate.test.ts`                 |
| REG-020 | 发布阶段结果只属于持锁事务                        | `src/services/publish-pipeline.test.ts`        |
| REG-021 | 短文不可滚动保留点阵点击高亮                      | `src/ui/reading/ArticleOutline.test.tsx`       |
| REG-022 | 新建笔记生成手写保真基线并回填                    | `src/services/workspace-store.test.ts`         |
| REG-023 | 基线生成失败不新建笔记并给出原因                  | `src/services/workspace-store.test.ts`         |
| REG-024 | 对话草稿只进 staging 且需用户确认                 | `src/services/tool-loop.test.ts`               |
| REG-025 | 不配 `rankMode` 时默认走快排                      | `src/services/retrieval-search.test.ts`        |
| REG-026 | 快排分数 0..1，低于地板弃答                       | 同上                                           |
| REG-027 | 同文档配额优先（每文档先占 1 位，位子没满再回填） | 同上                                           |
| REG-028 | 标题/章节进 BM25 倒排                             | `src/kernel/rag/rag-core.test.ts`              |
| REG-029 | 未重排命中不塞进上下文                            | `src/services/retrieval-search.test.ts`        |
| REG-030 | 引用门禁文档级、块级支撑单列                      | `tests/contract/rag-answer-eval.test.mjs`      |
| REG-031 | 标识符/URL/版本词项扩展与 CJK 二元组              | `src/kernel/rag/rag-core.test.ts`              |
| REG-032 | 标识符查询召回代码块且标题/章节覆盖用扩展词       | `src/services/retrieval-search.test.ts`        |
| REG-033 | 非空零块文档回退切块且偏移/哈希/确定性正确        | `src/kernel/rag/rag-core.test.ts`              |
| REG-034 | 辅助上下文只来自入选文档且不改 hits 文档级语义    | `src/services/retrieval-search.test.ts`        |
| REG-035 | 跨脚本候选可召回且不改同语言候选相对顺序          | `src/services/retrieval-search-script.test.ts` |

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
| UI-E2E-14 | 首次配置向导：跳过记住偏好、检测连接并保存配置完成   | `e2e/onboarding.spec.ts`            |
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

默认引擎是 `builtin`（ADR 0045），它跑在应用进程内，没有 HTTP 端点；`pnpm test:rag-regression --live` 与 `pnpm perf:rag` 都靠 `POST /search` 取结果。`scripts/rag-builtin-bridge.mjs`（`pnpm rag:bridge`）就是补这一段：它用 Vite `ssrLoadModule` 加载真实的切块、BM25、嵌入、向量索引与 `createRetrievalService`，把 `<workspace>/custom-documents` 建成内存索引后暴露旧桥兼容的只读接口（`/health`、`/docs`、`POST /search`、`POST /reload`），不写任何索引文件。隔离烟雾同样使用该内置桥的 `--no-embed` 模式，不再依赖 RAG2 工具目录或 Python。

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

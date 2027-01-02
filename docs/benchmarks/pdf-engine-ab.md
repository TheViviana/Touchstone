# PDF 解析引擎 A/B 基准协议

> 用途：为 `docs/adr/0012-external-pdf-engine.md` 提供可执行的评测口径。没有这份结果，不允许把默认引擎从 `builtin` 切到 `auto`/`mineru`。
> 原则：只比较事实（同一样本、同一闸门、同一指标），不用"看起来更整齐"代替判定；不达标就不切换，不回退阈值。

## 一、样本分层

每层至少 3 份可分发样本；真实样本优先于合成样本。首版以现有 `fixtures/import/` 为种子，逐步替换为真实文档。

| 层  | 类型                         | 考察点                                        | 种子样本                                               |
| --- | ---------------------------- | --------------------------------------------- | ------------------------------------------------------ |
| A   | 单栏纯文本/学术 PDF          | 标题层级、段落顺序、字符守恒                  | `pdf/text-layer.pdf`                                   |
| B   | 双栏/多栏 PDF                | 阅读顺序、跨栏段落、脚注归位                  | `pdf/two-column.pdf`                                   |
| C   | 复杂表格（合并/嵌套/无表头） | `tables`/`tableRows`/`tableCells`、单元格文本 | `html/colspan-table.html`、`html/nested-table.html` 等 |
| D   | 扫描件/图片型 PDF            | OCR 可用性、页号与 `limitations`              | `pdf/scanned.pdf`（现为 `IMPORT_NO_TEXT` 反例）        |
| E   | 公式与图表                   | 公式是否进入正文、图注与图片资产              | 待补                                                   |
| F   | 长表/跨页表                  | 跨页合并、行边界切分、行数守恒                | `html/long-table.html`                                 |
| G   | 网页打印/剪藏 PDF            | 页眉页脚、导航残留、链接                      | 待补                                                   |
| H   | 中文报告/公文                | 中文字符、标点、页眉页脚、编号标题            | 待补                                                   |

## 二、样本采集与脱敏

1. 优先收真实"审核不通过"的样本：原始 PDF 保留在本机 `.touchstone-bench/raw/`，不提交仓库。
2. 可提交样本放 `fixtures/import/real/`，必须满足其一：公开文档、作者授权、或已彻底脱敏（删除姓名/账号/金额/联系方式，保留版面与结构）。
3. 每份样本在 `fixtures/import/real/manifest.json` 登记：`sha256`、`bytes`、`kind`、`pages`、`layer`、`source`（公开链接或"脱敏自真实样本"）、`expected`（金样文件名）。
4. 不得为了"更容易通过"裁剪页面或删表格；样本改动即视为新样本，旧金样作废并记录原因。

## 三、金样格式

每份样本三件套：

- `expected-real/<name>.md`：人工核对过的目标 Markdown（允许与引擎输出排版不同，但结构必须一致）。
- `expected-real/<name>.json`：结构真值，字段固定为 `tables`、`tableRows`、`tableCells`、`headings`（含层级序列）、`images`、`paragraphOrder`（按阅读顺序的段落首句指纹数组）。
- `manifest.json`：与源样本一一对应，`expected` 指向上面两份。

`paragraphOrder` 用每段前 12 个非空白字符作为指纹，避免逐字维护整篇；顺序不一致即视为顺序错误。

## 四、运行方式

命令（`scripts/bench-pdf.mjs`，2026-12-22 落地）：

```bash
pnpm bench:pdf --set real --engine builtin --out docs/benchmarks/results/2026-12-22-builtin.json
pnpm bench:pdf --set real --engine mineru --out docs/benchmarks/results/2026-12-22-mineru.json
```

历史手工步骤（2026-12-21 CL-051 使用，已由命令替代，保留以便复核）：

1. 用同一份原件分别跑内置解析与 `mineru-kit parse --format zip`。
2. 两边产物都过 `countMarkdown` + `judgeCoverage`（不绕过闸门）。
3. 按第五节的字段手工记入结果 JSON，注明引擎版本与模型档位。

## 五、结果字段

```json
{
  "generatedAt": "2026-12-22T10:00:00+08:00",
  "set": "real",
  "engine": { "id": "mineru", "version": "x.y.z", "mode": "pipeline" },
  "files": [
    {
      "name": "report-01",
      "pages": 12,
      "sha256": "…",
      "metrics": {
        "chars": { "source": 12000, "output": 11998, "ratio": 0.9998 },
        "tables": { "source": 3, "output": 3 },
        "tableRows": { "source": 18, "output": 18 },
        "tableCells": { "source": 54, "output": 54 },
        "headings": { "source": 9, "output": 9 },
        "images": { "source": 4, "output": 4, "unmeasured": false },
        "orderMatch": true,
        "paragraphReflow": { "intraPairs": 1076, "brokenPairs": 31, "rate": 0.0288 }
      },
      "verdict": "pass",
      "warnings": [],
      "limitations": [],
      "durationMs": 42000,
      "peakMemoryMb": 1800
    }
  ],
  "failures": []
}
```

失败样本必须留在 `failures` 并写原因，不允许从结果里删除。

`paragraphReflow`（段内折行切断率，记录值、不作门槛，不参与 `judge`）：`scripts/bench-pdf.mjs` 独立按 `pdf.ts` 的 `textItem` 映射与 `pdf-layout.ts` 的 `groupLines` 复刻分行（不改写业务口径），基线字号取非空白字符数最多的字号；逐页按 y 降序取相邻行对，排除标题行（字号 ≥ 基线 × 1.15 且长度 ≤ 80 字符），段内行对要求 `|dx| ≤ max(0.3 × size, 3)` 且 `dy / size ≤ 2.05`；上一行不以 `[。！？；：.!?;:,，、）)」』”’"\]】》→…]` 结尾、且输出任意一行没有同时包含上一行去空白末 10 字与下一行去空白首 10 字时记为 `brokenPairs`，`intraPairs` 为段内行对总数，`rate = brokenPairs / intraPairs`（4 位小数，无行对时为 0）。

## 六、判定

硬门槛（任一不满足 → 不切换默认）：

1. 每个样本 `tables`/`tableRows`/`tableCells` 不低于内置结果。
2. `headings` 数量与层级序列与金样一致。
3. `chars` 比例不低于内置结果。
4. `paragraphOrder` 与金样逐段一致。
5. `images` 若引擎抽出了图片，必须落地资产并计入可测；不得继续记 `unreachable`。

记录值（不作门槛，但必须写进结果）：

- 单文件耗时、峰值内存、模型档位（pipeline/VLM/flash）、OCR 页数。
- 单文件超过 10 分钟或崩溃 → 视为该引擎不可用该样本，`auto` 回退内置并写 warning。
- 段内折行切断率 `paragraphReflow`（`intraPairs` / `brokenPairs` / `rate`）：只记录，不加阈值、不改变 `Prompt.md` 第七节或本文件第六节门槛。

`paragraphOrder` 的实现口径（`scripts/bench-pdf.mjs`，2026-12-23 起）：两个引擎的分行宽度不同（内置按视觉行断段、MinerU 合并整块），逐段指纹无法对齐，因此改为在 NFKC 归一化、去空白标点的全文上按 24 字切片（步长 8）计算两项——`coverage` 是基线切片在候选文本中的命中率（内容是否丢失），`inOrder` 是命中切片的候选位置做最长不减子序列后的有序率（顺序是否被打乱）；`coverage ≥ 0.95` 且 `inOrder ≥ 0.98` 才算 `orderMatch=true`，没有任何命中时记 `null` 判 `needs-confirmation`，不允许用少量样本点抬成 `pass`。

## 七、结果归档与反作弊

- 结果写 `docs/benchmarks/results/<日期>-<引擎>.json`，并在 `docs/ChangeLog.md` 记一条（样本数、通过率、失败样本）。
- 不允许：改阈值、删失败样本、挑页跑、只报通过样本、用"人工确认"把 `fail` 抬成 `pass`。
- 允许：修正金样错误，但必须写明"金样修正原因"并保留修正前结果。

## 八、当前状态与实测记录

- 真实样本：4 份，只在本机 `.touchstone-bench/raw/`（`physics-philosophy.pdf` 6 页、`deepseek-harness.pdf` 120 页、`ai-agent-concepts-17p.pdf` 17 页、`ai-principles-whitepaper-15p.pdf` 15 页），未脱敏、不入库；可分发子集仍为 0 份。后两份于 2026-12-26 从本机公开报告复制补充（CL-210）。
- 引擎：MinerU 4.4.6（`uv tool install --python 3.12 "mineru[core]"`，basic 档模型经 ModelScope 下载到本机 `~/.mineru/models`）。
- 复现方式：`pnpm bench:pdf --engine both --set real`（`scripts/bench-pdf.mjs`）。脚本经 Vite SSR 复用适配层（`createPdfImporter` + `createBuiltinPdfEngine` + `createMineruPdfEngine`）与 `countMarkdown`，不在脚本里重写计数口径；MinerU 侧命令仍是 `mineru-kit parse <原件> --output <临时目录> --format zip`，要求本机 `mineru-kit`（`TOUCHSTONE_MINERU_BIN` 或 PATH），缺失时记入 `failures` 而不是静默跳过。
- 归档：结果按第五节字段写 `docs/benchmarks/results/<日期>-<引擎>.json`。2026-12-23 用 `--engine both` 复跑同一批本机样本（内置 6 页 101ms、120 页 1559ms；MinerU 6 页 7.6s、120 页 118.0s），`paragraphOrder` 已是可测值而非 `null`：`physics-philosophy` 覆盖 0.7802 / 有序 0.8318，`deepseek-harness` 覆盖 0.7773 / 有序 0.8812，均未达 §六 硬门槛，两份结果 `verdict=fail`。
- 判定：MinerU 在两个真实样本上都存在内容丢失与阅读顺序错乱——6 页样本里「想象中的虚构故事」整句缺失、「共同的想象」被提前，标题块 15 高于内置 12 但位置错位；`deepseek-harness` 另有块统计与 Markdown 不一致（表格 34/31、行 252/253、单元格 857/850）且标题 168 < 内置 184。因此**默认继续走内置引擎**，`import.pdfEngine` 保持 `builtin`。
- 外部进程桥：已接入（`mineru_probe`/`mineru_run`/`mineru_extract`/`mineru_cleanup` + 配置 `pdf_engine`/`mineru_bin`），`auto`/`mineru` 可在应用内使用。
- 默认引擎：仍是 `builtin`，原因见下表判决。

| 文件               | 引擎         | 耗时   | chars | headings | tables | rows | cells | images | 资产 | 说明                                         |
| ------------------ | ------------ | ------ | ----- | -------- | ------ | ---- | ----- | ------ | ---- | -------------------------------------------- |
| physics-philosophy | MinerU 4.4.6 | 7.6s   | 6144  | 15       | 0      | 0    | 0     | 0      | 0    | 覆盖 0.7802 / 有序 0.8318 → orderMatch=false |
| physics-philosophy | 内置         | —      | 6159  | 12       | 不可测 | —    | —     | 0      | 0    | 4 条"多列文本无法判定表格结构"               |
| deepseek-harness   | MinerU 4.4.6 | 118.0s | 89790 | 168      | 34     | 252  | 857   | 25     | 59   | 覆盖 0.7773 / 有序 0.8812 → orderMatch=false |
| deepseek-harness   | 内置         | —      | 89084 | 184      | 不可测 | —    | —     | 24     | —    | 121 条 warning；链接 7 条可测                |

判决（2026-12-23 复跑，含 `paragraphOrder`）：**不切换默认**。结构三项与图片资产从"不可测"变成可测、字符不低，但两个样本的 `paragraphOrder` 均不达标（覆盖 0.78 < 0.95、有序 0.83/0.88 < 0.98），`deepseek-harness` 的标题 168 < 内置 184，且 MinerU 不提供链接目标（内置可测到 7 条）。因此 `builtin` 继续作为默认，`auto` 只在用户显式配置时启用。

## 九、2026-12-24 参数排查（CL-131）

- `physics-philosophy.pdf`（6 页）：默认 `standard/auto` 与 `standard/txt` 均输出 6536 字，漏掉「想象中的虚构故事」整句；`--ocr-mode ocr` 输出 6388 字并找回该句，耗时约 34 s；`--tier advanced` 与 `standard` 输出一致。
- 适配器已显式传 `--tier standard --ocr-mode ocr`，超时 30 分钟；A/B 门槛与默认 `builtin` 不变，基准数据待用 OCR 档重新采样后再评估是否切换默认。
- 2026-12-24（CL-134）：`auto` 档加入正文缩水护栏（MinerU 正文字数 < 内置 80% 即回退内置并写 warning）；基准门槛与默认 `builtin` 仍未改变。

- 2026-12-24（CL-135）：用默认 `standard/ocr` 重采样 `physics-philosophy.pdf`（引擎 MinerU 4.4.6，`pnpm bench:pdf --engine mineru --set real --sample physics-philosophy.pdf`）：耗时 59.3 s，chars 6121（内置 6159 的 99.38%），headings 15，表格/图片 0，`paragraphOrder` coverage 0.7861 / inOrder 0.8330 → `orderMatch=false`、`verdict=fail`，warning 为字符覆盖率 99.64%。OCR 档能找回此前漏掉的句子，但阅读顺序仍不达 §六 硬门槛，默认 `builtin` 不变；120 页 `deepseek-harness.pdf` 本轮未重跑，切换评估仍不成立。

- 2026-12-24（CL-136）：用默认 `standard/ocr` 重采样 `deepseek-harness.pdf`（`pnpm bench:pdf --engine mineru --set real --sample deepseek-harness.pdf`）：耗时 979.1 s（16.3 min，已超过 §六 的 10 分钟可用性门槛），chars 90972（内置 89084 的 102.1%），headings 169，表格 34/187/648（正文 31/188/641 不一致），图片 25/25，`paragraphOrder` coverage 0.7899 / inOrder 0.8812 → `orderMatch=false`、`verdict=fail`。结果归档 `docs/benchmarks/results/2026-12-24-mineru-deepseek-ocr.json` 与 `2026-12-24-mineru-physics-ocr.json`；默认 `builtin` 继续不变。

## 十、2026-12-26 MinerU 版本与块类型跟进（CL-207）

- 适配层新增 MinerU 版本探测与支持窗口 1.x–4.x：`mineru_probe` 返回解析版本，设置页与诊断显示 `v版本` 并提示手动升级；`auto` 探测不可用回退内置并写 warning，`mineru` 强制档不静默降级。
- 覆盖报告新增 `blockTypes` 计数与 `unknown` 归类，未知块类型写入 `warnings` 不静默丢；既有 A/B 门槛（第 6 节）与默认 `builtin` 不变。
- 待真实上游样本：上游发布新块类型/新主版本后，按本文件口径补充样本与 `pnpm bench:pdf` 实测记录；在获得新样本前不以旧样本或推测数字替代。
- 2026-12-26（CL-210）补充两份本机真实样本（公开报告，复制到 `.touchstone-bench/raw/`，不入库），按既有口径逐份运行 `pnpm bench:pdf --engine both --set real --sample <文件名>`：
  - `ai-principles-whitepaper-15p.pdf`（15 页）：内置 0.565s / 7801 字符 / 1 表（12 行、26 格）/ 55 标题 / 1 图；MinerU 4.4.6 101.5s / 7709 字符（内置输出的 98.8%）/ 0 表 / 76 标题 / 0 图；`paragraphOrder` coverage 0.9264、inOrder 0.9752 → `verdict=fail`（顺序两项均未达 §六 门槛，且表格数 0 < 内置 1）。
  - `ai-agent-concepts-17p.pdf`（17 页，内置报告 2 页无文本层）：内置 1.006s / 8053 字符 / 表格不可测 / 2 标题 / 2 图；MinerU 4.4.6 193.4s / 8593 字符（内置输出的 106.7%）/ 4 表 / 8 标题 / 0 图；`paragraphOrder` coverage 0.7522、inOrder 0.9785 → `verdict=fail`（覆盖未达 §六 门槛）。
  - 归档：`docs/benchmarks/results/2026-12-26-mineru-ai-principles.json`、`docs/benchmarks/results/2026-12-26-mineru-ai-agent-concepts.json`。判定：两份新样本 MinerU 均 `fail`，耗时未超 10 分钟可用性门槛；MinerU 4.4.6 在更广真实样本上仍有阅读顺序/内容覆盖缺口与表格抽取差异，**默认 `builtin` 继续不变**。本轮补充的是真实样本覆盖，不等于上游已发布“新块类型”样本；后续上游变更仍按本节口径单独补样。

- 2026-12-29（CL-301，轮次三）：`scripts/bench-pdf.mjs` 增加 `metrics.paragraphReflow`（段内折行切断率，记录值、不加阈值、不改第六节硬门槛与 `Prompt.md` 第七节）。在 120 页真实样本 `deepseek-harness` 上以 `pnpm bench:pdf --engine builtin --samples <仓库外临时目录> --sample sample.pdf` 实测：`intraPairs=1076`、`brokenPairs=31`、`rate=0.0288`（2.88%）；同一几何口径对照轮次一修改前输出为 `brokenPairs=131`、`rate=0.1217`（12.17%）。MinerU 侧本轮未重跑，下次执行 `--engine both` 时按同一字段写入结果。

- 2026-12-29（CL-302，遗留收口）：多栏判定补 75% 栏宽上界并排除标题/代码列证据，样本 p26→27 恢复行内续接（T3 已续接 5/8，剩余 3 页为目录/表格非正文），p26 表格恢复按行输出；`paragraphReflow` 保持 `intraPairs=1076, brokenPairs=31, rate=0.0288`（该指标统计段内几何行对，不变）。本机 MinerU 4.4.6 本地 `standard/ocr` 解析 120 页样本约 10 分钟无进展（CPU 归零、Metal 等待）后终止，未产出对照结果，不记录数值。

- 2026-12-29（CL-303，表格结构化重建）：`pdf-table.ts` 接入 `pdf-layout.ts` 后，同一 120 页真实样本 `pnpm bench:pdf --engine builtin` 实测：`verdict=reference`、`chars source/output=89084/89059`（ratio 0.9997）、`tables 32/32`、`tableRows 186/186`、`tableCells 642/642`、`headings 184/184`、`paragraphReflow {intraPairs:1076, brokenPairs:30, rate:0.0279}`；归一化内容字符比对相对表格化前 `missing=0, added=14`（转义符）；样本验收输出 99236 字符、页标记 120、T1 0、T2 54、T4 0、T3 5/8。

- 2026-12-29（CL-304，表格遗留收口）：跨列溢出行按物理片段拆回两列、跨页续表去重表头并并回页首部分行、横向合并单元格输出 HTML `colspan`、表内链接还原为行内链接、表后紧邻正文按字号与列起点偏差移出表格。同一 120 页真实样本 `pnpm bench:pdf --engine builtin` 实测：`verdict=reference`、`chars source/output=89084/89036`（ratio 0.9995，较上一波少的 23 字符为两处重复表头去重）、`tables 31/31`、`tableRows 185/185`、`tableCells 626/626`、`headings 184/184`、`paragraphReflow {intraPairs:1076, brokenPairs:30, rate:0.0279}`；样本验收输出 99213 字符、页标记 120、T1 0、T2 54、T4 0、T3 5/8。

## 十一、2027-01-02 解析预检与整书路由（P1-1，CL-451，ADR 0104）

- 口径：`pnpm bench:pdf --engine preflight --samples <临时样本目录> --out docs/benchmarks/results/2027-01-02-preflight.json`。样本为本机 `.touchstone-bench/holdout/src/` 的 4 份真实 PDF（长书 465/294 页、图表报告 63 页、表格报告 184 页）、`fixtures/import/real/` 的 3 份 AJP 事实表与 `fixtures/import/pdf/` 的 3 份夹具（文本层/两栏/空白扫描件），共 10 份；结果 JSON 已归档，样本本体不入库。
- 路由判定见 ADR 0104：文本层页 ≥20 字、平均 <40 字/页判过稀、扫描页占比 ≥10% 或复杂版面（多栏/规则线表格）占文本页 >50% 整本交给 MinerU；选项 A 不拆页、不改 MinerU argv。

| 样本                            | 页数 | 文本页 | 扫描/空页 | 平均字/页 | 多栏页 | 复杂占比 | 预检耗时 | 路由                     |
| ------------------------------- | ---- | ------ | --------- | --------- | ------ | -------- | -------- | ------------------------ |
| ajp-delaware-fact-sheet.pdf     | 2    | 2      | 0 / 0     | 1963.5    | 0      | 0%       | 132 ms   | builtin（text-layer）    |
| ajp-ga-fact-sheet.pdf           | 2    | 2      | 0 / 0     | 1897.5    | 0      | 0%       | 19 ms    | builtin（text-layer）    |
| ajp-pa-fact-sheet.pdf           | 2    | 2      | 0 / 0     | 2033.0    | 0      | 0%       | 16 ms    | builtin（text-layer）    |
| figure-caict-computing-2026.pdf | 63   | 62     | 1 / 0     | 534.3     | 0      | 0%       | 374 ms   | builtin（text-layer）    |
| longbook-shushuo-2026.pdf       | 294  | 292    | 0 / 2     | 686.0     | 49     | 16.8%    | 1093 ms  | builtin（text-layer）    |
| longbook-wstg-v42.pdf           | 465  | 462    | 3 / 0     | 1728.0    | 14     | 3.0%     | 1989 ms  | builtin（text-layer）    |
| table-cda-talent-2026.pdf       | 184  | 184    | 0 / 0     | 652.2     | 96     | 52.2%    | 2253 ms  | mineru（complex-layout） |
| two-column.pdf                  | 1    | 1      | 0 / 0     | 385.0     | 1      | 100%     | 1 ms     | mineru（complex-layout） |
| text-layer.pdf                  | 2    | 2      | 0 / 0     | 58.0      | 0      | 0%       | 3 ms     | builtin（text-layer）    |
| scanned.pdf（2 页空白夹具）     | 2    | 0      | 0 / 2     | 0         | 0      | 0%       | 3 ms     | mineru（empty-document） |

- 结论：294/465 页真实长书预检 1.1s/2.0s 且走内置，避免整本送 MinerU 的 118s–979s 级耗时；184 页表格报告与两栏夹具走 MinerU；空白扫描夹具走 MinerU 并报 `empty-document`。`figure` 与 `longbook-wstg` 的少量扫描页低于 10% 阈值，`auto` 走内置并写“内置将跳过 N 页”warning，用户可切 `mineru` 覆盖。
- 未运行：本机 MinerU 整书重跑（本机 `mineru-kit` 4.4.6 在 120 页 OCR 档已耗时 979s，本轮只验证路由决策与预检耗时，不重跑大书 MinerU）；历史 A/B 硬门槛与默认 `builtin` 不变。

# ADR 0011 · 导入闸门：识别与转换优先，确认只做兜底

- 状态：已实施（v2，2026-12-22；实现与验证记录见 `docs/ChangeLog.md` CL-045）
- 日期：2026-12-22
- 关联：`Prompt.md` 6.3 / 6.3.1 / 6.3.2 / 6.3.3 / 6.3.4、第七节「导入金样 + 结构回归」、9.3、CL-044

## 背景

2026-12-22 的全量审查发现：导入闸门的问题不是"太严"，而是**识别与转换能力不够**，于是把解析缺陷转嫁成了用户阻塞。用真实导入器、真实计数与真实判定跑出的证据：

| 样本（真实文档里常见）             | 判定   | 关键计数                         |
| ---------------------------------- | ------ | -------------------------------- |
| 表格首行是 `<td>`（无 thead）      | `fail` | tables 源 1 / 输出 0             |
| 正文含 `snake_case`、`MAX_SIZE`    | `fail` | chars 源 63 / 输出 57（90.5%）   |
| 懒加载图片（`srcset`、`data-src`） | `fail` | images 源 2 / 输出 0             |
| `<a href="">` 空链接               | `fail` | links 源 1 / 输出 0              |
| 嵌套表格                           | `pass` | tables 2 / 2，但 Markdown 被拼坏 |
| `colspan` 表格                     | `pass` | tables 1 / 1，但表头被压成单列   |
| 标准 thead 表格                    | `pass` | 与金样同类，唯一被覆盖的形态     |

四层成因：

1. **表格转换只认一种形态**：`turndown` + GFM 仅把"首行是 `<th>`"的表格转成 Markdown，其余原样输出 `<table>` HTML；而计数器只把 `|` 开头的行算表格，表格数于是变 0。
2. **字符计数单边扣减**：输出侧把所有 `*`/`_`/`~~` 从字符数里删掉，源侧按 `textContent` 原样计数，正文里任何强调符都表现为"内容丢失"。
3. **`fidelity` 没有放行通道**：删除块确认在 `fidelity` 不参与判定，判定直接 `fail`。
4. **失败即死局**：待审核面板只读、不能编辑、没有重转/丢弃，重启后列表消失。

反向问题：

- **漏放**：嵌套表格 / `colspan` 这类"结构坏了但计数没少"照常 `pass`，命中 `Prompt.md` 4.2 的 A2 反目标。
- **假测量**：PDF 源侧 `tables` 恒为 0，`ratioOf(0, 0)` 返回 1——PDF 表格被拍平成段落，闸门照样 `pass`，"最高风险项"处于零检测状态。
- **PDF 标题是伪造的**：当前把每页字号最大的一行强行当页标题输出 `#`，正文里的强调句会被抬成标题，层级信息整体失真。

## 方向修订（v1 → v2）

v1 草案把"结构指标 0.5 以上可确认"当成主要出口，等于用人工点击掩盖解析缺陷。v2 改为三层，顺序不可颠倒：

1. **识别**：先让计数器看得见真实结构（表格的任意形态、PDF 的规则线与列对齐、懒加载图片、空链接、字号层级）。
2. **转换**：再让转换器把结构正确落成 Markdown（合成表头、展开 `colspan`、抽出嵌套表、按列重建 PDF 表格、按字号输出 ATX）。
3. **兜底确认**：只有转换器确实做不到、且报告能写清"哪条能力缺失"时，才允许人工确认；确认失败项一律 `< 0.5` 直接拒绝。

## 决策

1. **计数口径两侧对称**：强调标记只在成对出现时按标记移除（`_强调_` → `强调`），不成对的 `*`/`_` 按字面计入，转义符先还原；输出侧只去掉链接 URL、图片语法、表格分隔行、HTML 注释与页锚点。
2. **表格升级为三项指标**：`tables` / `tableRows` / `tableCells`；GFM 表格块与 HTML `<table>` 都算表格；`tableRows` 只计数据行（不含表头，无 `thead` 时以首行为表头）；`tableCells` 按 `colspan` 展开后的宽度计。这一项实现"转换前后表格数量对比"，并抓到"表数没变、行列丢了"。
3. **HTML/EPUB 转换补齐**：表格不再依赖 GFM 默认规则，改为自有规则——缺表头时合成空表头、`colspan` 展开补空、`rowspan` 留空格位、嵌套表抽出为紧随其后的独立表格、空单元格保留、确实转换失败时原样保留 HTML 并计入表格数。图片按 `src` → `data-src` → `data-original` → `srcset` 首项 → `<picture><source>` 顺序取真实地址。`href` 为空的 `a` 按纯文本处理，不产生空链接。
4. **PDF 识别补齐**：标题用全局字号聚类（正文中位字号为基线，`≥ 1.15×` 且行长受限的行判为标题，按字号降序映射 `h1`–`h3`），取消"每页一行标题"；表格用规则线优先、列对齐次之的两级证据；链接取自 `Link` 注释；图片按 `paintImageXObject` / `paintJpegXObject` 计数。
5. **PDF 转换补齐**：按 x 聚类定列、y 聚类定行重建 GFM 表格，单元格文本按 x 排序拼接；合并单元格只写首列并记 `limitations`；内嵌图片本轮不抽取，计入 `unreachable` 并给出页号。
6. **来源不可测必须登记**：`unmeasured: { metric, reason: 'absent' | 'unreachable' }[]`。HTML/EPUB 的脚注记 `absent`；PDF 的内嵌图片与"无法判定是否有表格"的区域记 `unreachable`。禁止用 0 冒充"测得没丢"。
7. **阈值只放宽一处**：结构指标仍以 100% 为目标；`fidelity` 字符 HTML/EPUB/Markdown ≥ 0.999，**PDF ≥ 0.995**（文本层连字符、字距、上下标的固有误差）。这一处是"适当放宽"的全部内容，其余指标不放宽。
8. **确认是兜底而非出口**：只有 `0.5 ≤ 比例 < 1` 且报告对该指标给出 `limitations` 或 `warnings` 时才允许确认；`< 0.5` 判 `fail`，不可确认。确认记录 `{ metric, reason, confirmedAt }`，理由为空抛 `STATE_INVALID`；确认只能把 `needs-confirmation` 抬到 `pass`，不能绕过 `fail`。
9. **缺口要可见**：新增 `limitations: { metric, detail }[]`，由导入器如实填写；确认界面必须先展示缺口，用户看不到缺口就不允许确认。
10. **失败可恢复是闸门本体**：`listStaging()`（重启可见）、编辑正文后 `remeasure`、重转（去重只复用原件与记录，不跳过转换）、`discard(noteId)`（移入 `.touchstone/trash/<timestamp>/`，原件保留）、`acknowledge(noteId, metric, reason)`。
11. **复杂夹具进回归**：至少 8 个真实形态夹具，并逐项断言表格/表格行/单元格数不下降。
12. **阈值仍只有一个数字源**：新数字写进 `config/quality-gates.json`（`cleaning.fidelityMinCharsPdf`、`cleaning.structureConfirmMinRatio`），与 `Prompt.md` 交叉校验；本 ADR 不复制数字。

## 技术方案（可实现的判据，不用"看起来像"）

### HTML / EPUB

- 表格：自定义 turndown 规则替换 GFM 默认规则。表头判定顺序为 `thead` → 首行全 `th` → 首行全 `strong/b` → 合成空表头。`colspan` 按列宽补空单元格，`rowspan` 在后续行留空占位；单元格内含 `<table>` 时把内层表抽出为独立表格，外层单元格留占位文本。转换抛错时保留原 HTML 片段并照常计入表格数。
- 图片：`src` 为 `data:` 时落资产；否则依次取 `data-src`、`data-original`、`srcset` 首个候选、最近 `<picture><source srcset>` 首个候选；仍取不到则保留引用并写 `warnings`。
- 链接：`href` 为空或缺失按纯文本；链接文字为空不计入源侧链接数。
- 标题：`h1`–`h6` 原样映射 ATX。
- 脚注：HTML 无脚注语义，记 `absent`。

### PDF

- 文本项：`getTextContent()` 的 `str`、`transform`（x/y）、`width`、`height`、`fontName`。
- 标题：全文字号取中位数作正文基线；行字号 `≥ 1.15×` 基线且行长 `≤ 80` 字符判为标题；不同字号档位按降序映射到 `h1`–`h3`；同一页可出现 0 个或多个标题。
- 规则线：`getOperatorList()` 里 `constructPath` 的细长矩形/线段，按方向聚类成水平线与垂直线。
- 表格判定：区域满足"水平线 ≥ 2 且垂直线 ≥ 2 且交点 ≥ 4"为高置信；否则退到列对齐（x 起点聚成 ≥ 2 列、列内 x 方差低于阈值、跨 ≥ 2 行）为中等置信，写 `warnings` 与 `limitations`；两种证据都没有但页面存在多列文本时，该页表格指标记 `unreachable`。
- 行列重建：y 聚类成行，x 聚类成列；单元格文本 = 落在格内的文本项按 x 排序拼接；跨列文本只写首列。
- 链接：`getAnnotations()` 中 `Subtype === 'Link'` 且带 `url`，与文本项坐标相交的计入。
- 图片：`paintImageXObject` / `paintJpegXObject` 计数；不抽取位图，记 `unreachable` 并在 `warnings` 给页号。
- 扫描件：仍按现有规则返回 `IMPORT_NO_TEXT`，不做 OCR。

### Markdown

- 原样规范化，不改结构；脚注按 `[^id]` 双侧计数。

## 否决的方案

- **只把阈值调低**（例如 `fidelity` 0.999 → 0.95）：放过真正的解析缺陷，尺子改短不等于能力提高。
- **把"0.5 以上可确认"当主要出口**（v1 草案）：用户会形成"每次点确认"的习惯，闸门退化成弹窗。
- **继续用删除块确认冒充缺失确认**：`fidelity` 根本不产生删除块，"确认删了什么"与"确认丢了多少"是两件事。
- **保留"每页一行标题"**：把正文强调句抬成标题，RAG 切块与引用会被带偏。
- **引入第三方 PDF 表格库或 OCR**：许可、体积与懒加载块上限都不允许，且 M2 已明确不做 OCR。
- **加"强制导入"开关**：等于回到 A2 反目标，失败原因不留痕。

## 后果

- **金样会变**：`fixtures/import/expected/pdf.md`（标题层级、表格化）与 `html.md`（表格规则）必然变化，必须同步 `manifest.json` 的哈希与字节数，并在 `docs/ChangeLog.md` 写清原因。
- **PDF 导入块会变大**：检测与重建逻辑进入 `pdf` 懒加载块，需用 `gate:bundle-size` 逐块验收（单块 gzip ≤ 500 KB）。
- **契约破坏性变更**：`CoverageCounts` +3 字段、`CoverageReport` +3 字段（`unmeasured`/`acknowledged`/`limitations`）。旧 `.touchstone/coverage/*.json` 按"缺字段即视为 `unmeasured` 全覆盖 + `needs-confirmation`"读取，并允许用「重测」覆盖重写，不得静默补 0。
- **PDF 仍有摩擦**：内嵌图片不抽取，带图 PDF 至少一次聚合确认。要消除摩擦只能等 M4 做位图抽取。
- **测试成本上升**：kernel 判定与两项计数器、四种导入器、PDF 布局重建、staging 服务、两个 store、两个 UI 组件都要补正反例；ADR 0010 的行覆盖率 0 容差要求这些用例随实现提交。
- **`clean` 模式仍未实现**：本 ADR 只修 `fidelity` 的识别与转换能力，`clean`（去页眉页脚、合并断行、变化率告警、双版本留档）仍按 CL-028 留在 M4。

## 验证

实现完成后必须给出下列真实输出（禁止绿色占位）：

- 结构正向：无 thead 表格 → `tables` 1/1、`tableRows` n/n、`tableCells` m/m，`pass`；`colspan` 表格 → 展开后单元格数相等；嵌套表格 → `tables` 2/2 且内层表独立存在；空单元格表格 → 单元格数相等。
- 结构正向：懒加载图片 → `images` 2/2；`<a href="">` → 源侧 `links` 0，不产生空链接。
- 字符正向：`snake_case`、`MAX_SIZE`、`_成对强调_` 混排正文 → `chars` 100%。
- PDF 正向：两栏文本页 → 表格被重建或显式 `unreachable`；标题层级 → `headings` 与检测结果一致（不再是"每页一行"）；带链接 PDF → `links` 与 `Link` 注释数一致。
- 结构反向：从夹具里删掉一张表 → `tables` 比例 `< 0.5` → `fail`，`ensureReviewable` 抛 `COVERAGE_FAILED`。
- 兜底反向：构造只有一条 `limitations` 的转换缺口 → `needs-confirmation`，未确认时按钮禁用；理由为空 → `STATE_INVALID`；确认后 `pass`。
- 恢复链路：重启后 `listStaging()` 非空；编辑正文 + `remeasure` 后判定变化；`discard` 后条目进入 `.touchstone/trash/` 且原件仍在 `inbox/originals/`。
- 门禁：`pnpm check` 全绿；`pnpm test:import` 覆盖新夹具；`gate:test-count` 数字守恒；`gate:bundle-size` 的 pdf 块仍 ≤ 500 KB gzip。

## 已知限制

- PDF 合并单元格只写首列，不还原跨行跨列结构。
- PDF 内嵌图片只计数不抽取（M4）。
- PDF 扫描件仍 `IMPORT_NO_TEXT`，不做 OCR；表格启发式对无规则线的纯文本表格可能漏检，漏检时记 `unreachable` 而不是静默通过。
- PDF 同一页出现多个独立表格时按一个区域重建（规则线 bbox 合并）；曲线路径按点对近似，非轴对齐的段落会被规则线过滤掉。
- HTML 里用 `div` + CSS 拼出的"伪表格"不识别，按普通段落计字符。
- 图注（`figcaption`）按普通段落保留，没有独立指标。
- 合并单元格在 Markdown 中没有标准语法，GFM 展开后语义必然丢失，只能保证文本不丢。

## 实施记录（2026-12-22）

实现与决策一致，四处落地细节按"两侧同口径、不静默丢失"补齐：

1. 嵌套表抽出后外层单元格留**空**而不是占位文字：占位文字会增加输出字符数，虽然比例 >1 不会失败，但会让"字符数守恒"失真；结构数仍守恒。
2. `unmeasured: absent` 的指标跳过比例检查（源侧 0 会让比例恒为 0），改为"输出侧出现该结构才要求确认"；`unreachable` 一条理由覆盖本笔记全部未测项。
3. 结构指标 0.5–1 之间若报告没有该指标的 `limitations`（或含该指标名称的 `warnings`），直接 `fail`——不允许"没写缺口就点确认"。
4. PDF 规则线解析按 `OPS.rectangle` 展开矩形边，其余路径算子按相邻点连线近似；两张表同页会合并成一个区域，已记入已知限制。

## 落地清单（实现时按此顺序，文件级）

- kernel：`src/kernel/markdown-count.ts`（表格三项、同口径字符）、`src/kernel/coverage.ts`（`unmeasured`/`acknowledged`/`limitations`、新判定），含同名测试。
- adapters（新增）：`src/adapters/importers/html-table.ts`（turndown 表格规则）、`src/adapters/importers/pdf-layout.ts`（字号聚类、规则线、行列重建）。
- adapters（改）：`src/adapters/importers/dom-count.ts`、`html.ts`、`epub.ts`、`pdf.ts`、`markdown.ts`。
- ports/services：`src/ports/importer.ts`（`listStaging`、`discard`）、`src/services/import-service.ts`、`src/services/staging-service.ts`（`acknowledge`/`remeasure`/`retransform`/`discard`）。
- adapters：`src/adapters/tauri/import-store.ts`、`src/adapters/memory/import-store.ts`。
- ui：`src/ui/staging/CoverageReport.tsx`（缺口展示、确认理由）、`src/ui/staging/StagingPanel.tsx`（重测/重转/丢弃/重启加载）。
- 配置：`config/quality-gates.json` 增 `cleaning.fidelityMinCharsPdf`、`cleaning.structureConfirmMinRatio`。
- 夹具：`fixtures/import/` 增 8 个复杂样本（无 thead 表格、嵌套表、跨列合并、懒加载图、含下划线正文、空 href、长表、两栏 PDF），`manifest.json` 与 `expected/*.md` 同步，包含既有 `pdf.md`/`html.md` 的更新。
- 文档：`Prompt.md` 8.3 交付项（新增模块落地后登记，`gate:docs` 要求文件存在且有同名测试）、`docs/06-TESTING.md` 分层表、`docs/ChangeLog.md` 实现条目；`Plan.md` 只拆任务，不新增需求。

# 砚 Touchstone · 图片文件与插图类文档导入

> 立项与可执行改造方案（评审稿，不改产品代码）
> 文档状态：待评审 · 日期：2026-12-30
> 关联 ADR：ADR 0083（提议中）、ADR 0008（解析栈）、ADR 0011（导入闸门）、ADR 0012 / 0038（MinerU 外部引擎）、ADR 0081 / 0082（PDF 重排与表格）

## 0. 一页纸摘要

| 要素         | 内容                                                                                                                                                                                                                                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 要解决的问题 | 纯图片文件当前无法导入（`IMPORT_UNSUPPORTED`）；插图/图文混排文档转成 Markdown 后图片断链、图与图注分离、插图位置丢失；断图与 OCR 缺失在覆盖报告里测不出来                                                                                                                                                                                       |
| 目标用户     | 用砚整理扫描件、手机拍的讲义/书页、带插图的书与论文的用户；后续以这些材料做检索与问答                                                                                                                                                                                                                                                            |
| 核心价值     | 拖入图片或插图文档，得到一篇**图文顺序正确、图注成对、原页可对照、能检索能引用回跳**的 Markdown 笔记；不能保证的部分在审核台如实标出，而不是静默丢失                                                                                                                                                                                             |
| 方案主线     | ① 图片文档双层引擎：macOS 系统原生 OCR（Vision，`builtin`，零安装、设备端、不分发权重）+ 可选 MinerU（`auto`/`mineru`，表格/公式/版面质量优先）；② 同批图片按文件名自然序合并为一篇；③ 插图三件事：图注配对、资产引用 100% 可解析、引用口径进覆盖闸门；④ HTML/EPUB 补 `<figure>/<figcaption>` 与 EPUB `<svg><image>`、本地相对图片随原件留存读取 |
| 关键指标     | 图片引用可解析率 100%（断图进 `brokenRefs` 必须逐个确认才可进审核）；清晰印刷中文页 OCR 字符准确率（CER）先测后定阈值；图注配对在金样上的准确率/召回率；5 张手机照片一次拖入 → 一篇 5 页笔记 → 审核 → 发布 → 问答引用回跳全链路通过                                                                                                              |
| 资源需求     | 8 个顺序批次（每批一份可直接执行的提示词、做完验收再做下一批）；新增 Rust 依赖仅 macOS 目标门控的 `objc2` 系列；估算合计 6～9 个工作日（含测试与档案同步）                                                                                                                                                                                       |
| 关键风险     | Vision 对表格/公式/手写/复杂版式能力有限（用引擎分层 + 明确推荐 MinerU + `limitations` 兜底）；`source.kind` 新增 `image` 为前向不兼容（旧版本读不了含图片来源的新笔记）；`mineru-kit` 是否直接接受图片输入需先做探针验证                                                                                                                        |
| 决策请求     | 见第 8 节共 7 项：引擎选型、Prompt 非目标修订、`kind: image` 前向兼容、多图合篇默认行为、新增 Rust 依赖、OCR 人工确认口径、整页原图是否默认嵌入正文                                                                                                                                                                                              |

## 1. 问题定义与现状证据

| 现状问题                        | 代码依据                                                                                                  | 用户可见后果                                                              |
| ------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 纯图片文件无导入器              | `src/compose-import.ts` 注册表只有 markdown/html/epub/pdf；`Importer['kind']` 无 `image`                  | 拖入 jpg/png 报 `IMPORT_UNSUPPORTED`；文件选择框也不列图片                |
| MinerU 图片引用与资产名可能错位 | `mineru/client.ts` 以 `basename` 作 `asset.name`；`import-service.ts` 只按“右括号 + 资产名”前缀做文本替换 | 若引擎 Markdown 写 `images/x.png`，附件已落盘但正文仍指向不存在的相对路径 |
| 断图不触发闸门                  | `judgeCoverage` 只比结构数量；HTML 相对路径图片源/输出各计 1                                              | 报告 `pass`，笔记里图片裂开                                               |
| 插图无图注语义、位置丢失        | HTML/EPUB 走 turndown 无 `figure/figcaption` 规则；EPUB 不处理 `<svg><image>`；内置 PDF 只计图片不抽取    | 图注变孤立正文行、封面/矢量插图丢失、阅读顺序不可控                       |
| 本地相对图片读不到              | `html.ts` 只处理 `data:` URI 与绝对 URL，相对路径仅告警保留原引用                                         | 原件挪入 `inbox/originals/` 后与源文件同目录的图片引用全部失效            |
| `.txt` 可选但无导入器           | `ImportDropZone.tsx` 的 `IMPORT_EXTENSIONS` 含 `txt`，注册表无对应导入器                                  | 选择 txt 直接失败                                                         |

## 2. 目标与非目标

### 2.1 使用效果目标（验收从用户视角描述）

1. **多图一本书页**：一次拖入 5 张手机拍的页照片（含 EXIF 旋转、透视、阴影），得到**一篇**笔记；按文件名自然序分成 5 页；每页先见原图再读识别文本；页码锚点 `<!-- page: N -->` 沿用 PDF 口径。
2. **插图风格文档**：插图与图注成对相邻输出（图片行使用图注作为 alt、路径指向 `attachments/<sha>.png`，下一段为图注文字）；表格标题与表格相邻；图内文字可被检索。
3. **可核对**：审核台明确显示 OCR 引擎、页数、平均置信度、低置信片段；未识别出的表格/公式/链接按 `unmeasured`/`limitations` 原样展示；断图在报告里逐个列出，未确认不能进入审核。
4. **能问答能回跳**：发布后对图片/插图文档提问，回答能引用到含图注/OCR 文本的段落并跳回对应页锚点与原图。
5. **失败可恢复**：纯色图/空白图 `IMPORT_NO_TEXT` 且保留原件；OCR 引擎不可用给出可操作提示；任何一批失败不产生空笔记，可修源文件或换引擎重转。

### 2.2 可量化验收指标

| 指标                  | 口径                                                            | 目标                                                   |
| --------------------- | --------------------------------------------------------------- | ------------------------------------------------------ |
| 图片引用可解析率      | 输出 Markdown 中非外链/非 data URI 的图片引用能在本次资产中解析 | 100%（否则进 `brokenRefs`，逐个确认才可进审核）        |
| OCR→Markdown 字符守恒 | `countMarkdown` 输出字符 / OCR 块源字符（`fidelity`）           | ≥ 0.999（与 HTML/EPUB/Markdown 同档）                  |
| OCR 识别准确率（CER） | 金样清晰印刷中文页，字符错误率（先测基线，再回填阈值）          | 首轮金样实测后写入 `docs/baselines/`，不预设拍脑袋数字 |
| 图注配对              | 金样插图页：配对准确率 / 召回率 / 误配数                        | 准确率 ≥ 0.95、误配 0；未配对必须留 warning            |
| 性能                  | Vision 单页识别耗时 p50 / p95；MinerU 单页沿用 PDF 基准         | 实测入基线；本机 Apple Silicon 目标 p95 ≤ 3 s/页       |
| 端到端                | `pnpm check`、`pnpm test:coverage`、新增金样、桌面 E2E 场景全过 | 0 error / 0 warning；新模块行 ≥ 90%、分支 ≥ 80%        |

### 2.3 非目标（本轮明确不做）

- 不内嵌/不分发第三方 OCR 模型与语言包（tesseract、PaddleOCR、onnx 权重等）。
- 不做 VLM 图像描述/自动写图注（只保留原始图注与 OCR 文本，不生成内容）。
- 不做跨模态向量检索（沿用 `docs/11-FOLLOWUP-OPTIMIZATION.md` 的暂缓口径）。
- 不做手写体识别质量承诺、不做漫画分镜翻译、不做版面重绘。
- 不重写既有 PDF 重排/表格算法，只在其上增补插图与来源抽象。

## 3. 方案选型与最佳实现判断

### 3.1 原生 OCR 引擎选型对比

| 方案                                     | 质量（中文印刷/扫描）           | 安装与分发                      | 表格/公式/插图             | 合规与隐私               | 结论                       |
| ---------------------------------------- | ------------------------------- | ------------------------------- | -------------------------- | ------------------------ | -------------------------- |
| macOS Vision（`VNRecognizeTextRequest`） | 高（印刷体与多数扫描页）        | 零安装、系统框架、无权重分发    | 仅文本，不拆表格/公式/插图 | 设备端处理、不联网       | **选为 `builtin` 默认**    |
| MinerU（已接入的外部引擎）               | 最高（版面/表格/公式/插图全给） | 需用户自装 `mineru-kit`，已可选 | 完整                       | 本地默认；云端需显式授权 | **保留为 `auto`/`mineru`** |
| 打包 tesseract.js / ocrs / Paddle        | 中～高                          | 新增模型/权重与包体             | 弱                         | 本地                     | 拒绝：违反不分发权重约束   |
| VLM 转写                                 | 不确定                          | 需模型服务                      | 会编造内容                 | 依赖外部模型             | 拒绝：违反不编造反目标     |

**结论**：项目当前只发布 macOS（用户既定决策），Vision 是质量/安装成本/隐私的最佳平衡；同时把 MinerU 从“PDF 引擎”泛化为“外部版面解析引擎”，图片与 PDF 共用同一套三档选择机制（`builtin` / `auto` / `mineru`），保持“可关闭、可探测、可回退、不分发权重”。

### 3.2 插图质量的三条主线

1. **图注成对**：图与图注是一个语义单元；输出规范为“图片行 + 空行 + 图注段落”，图注同时写入图片 `alt`（利于检索与可访问性）；表格标题紧邻表格上方。
2. **引用可解析**：导入器写进正文的每个本地图片引用，必须能在本次落盘资产中解析；解析不了的进 `CoverageReport.brokenRefs` 并在审核前逐条确认，不得静默 `pass`。
3. **位置与来源透明**：MinerU 给块级顺序与 bbox，能精确放图；内置 PDF 抽取只保证按页与出现顺序，复杂绕排明确写 `limitations` 并建议切 MinerU；原生 Vision 不拆插图，整页图作为原图嵌入并如实登记。

## 4. 目标架构与契约变更

### 4.1 数据流

```text
图片文件（单张/同批多张）
  → ImportService 分组（同批图片 = 一篇笔记，按文件名自然序）
  → ImportStore.retain 每页留原件（inbox/originals/<sha>.<ext>）
  → ImageImporter.importMany
      → 引擎选择（image_engine：builtin=Vision / auto / mineru）
      → 引擎产出统一 ImportResult：markdown + assets + source + ocr 摘要 + warnings/limitations/unmeasured
  → persistAttachments（图片页原图与插图落 attachments/<sha>.<ext>，替换引用名）
  → validateBrokenRefs（解析不了的引用进 brokenRefs）
  → measure（CoverageReport 增加可选 ocr；judgeCoverage 增加 OCR 确认与 brokenRefs 规则）
  → staging 笔记（source.kind = 'image'）→ 审核台 → library → 发布检索
```

### 4.2 层级与文件落点（遵守 `docs/02-MODULES.md` 六层矩阵）

| 层       | 落点（新增/改动）                                                                                                                                                                                                                                                                                    | 说明                                          |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| kernel   | `coverage.ts`（`OcrSummary`、`brokenRefs`、`CoverageSourceKind` 加 `image`、判定规则）、`note-meta.ts`（`SOURCE_KINDS` 加 `image`）、`markdown-count.ts` 必要时导出图片引用提取纯函数                                                                                                                | 零 IO 纯规则                                  |
| ports    | `importer.ts`（`kind` 加 `image`、可选 `importMany`、`ImportResult.ocr/unresolvedRefs`、`ImportRecord.pages/sourcePaths`、`ImportStore.hashInputs/readRelated`）、`config.ts`（`imageEngine`）                                                                                                       | 契约单一来源                                  |
| adapters | `importers/image.ts`、`importers/image-layout.ts`、`importers/ocr/vision.ts`（IPC 适配 + 注入点）、`importers/figure-caption.ts`、`importers/markdown-images.ts`；改 `mineru/client.ts`、`html.ts`、`epub.ts`、`markdown-convert.ts`、`pdf.ts`、`pdf-images.ts`、`import-store.ts`、`pdf-engines.ts` | IO 与格式实现                                 |
| services | `import-service.ts`（分组、`hashInputs`、`brokenRefs`、`ocr` 透传）、`pdf-engine-import.ts` 泛化为文档引擎选择（PDF/图片共用护栏）、`staging-service.ts`（OCR 摘要展示数据）                                                                                                                         | 编排与状态唯一写入口                          |
| ui       | `ui/staging/ImportDropZone.tsx`（扩展名与多图文案）、`ui/settings/ImportPanel.tsx`（图片引擎一行）、审核台覆盖报告（OCR 摘要卡 + 断图列表 + 原件预览）、阅读区图片点击放大（如无则补）                                                                                                               | 不直连 IO                                     |
| Rust     | `src-tauri/src/ocr.rs`（或 `ocr/`，macOS Vision 封装）、`src-tauri/src/commands/ocr.rs`（`ocr_image`）、`commands/imports.rs`（`import_store_read_related`）、`lib.rs` 注册；`Cargo.toml` 增加 `[target.'cfg(target_os = "macos")'.dependencies]` 的 `objc2` / `objc2-foundation` / `objc2-vision`   | 新命令注册后跑 `pnpm gate:ipc` 核对前端调用名 |

### 4.3 契约变更清单（一次说清，避免后续返工）

1. **`Importer` 扩展**（`src/ports/importer.ts`）
   - `kind: 'pdf' | 'html' | 'epub' | 'markdown' | 'image'`；
   - 新增可选 `importMany?(inputs: readonly ImportInput[]): Promise<ImportResult>`；仅 `image` 导入器实现，`ImportService` 对同批同 kind 且实现 `importMany` 的路径走整批转换，其余保持逐文件。
2. **`ImportResult` 新增可选字段**
   - `ocr?: OcrSummary`（`{ engine, pages, meanConfidence, lowConfidenceCount, lowConfidenceSamples?: string[] }`，样本最多 5 条）；
   - `unresolvedRefs?: string[]`（导入器自知无法落盘的本地引用；服务在附件落盘后复核并写入报告 `brokenRefs`）。
3. **`CoverageReport` 新增可选字段**（旧报告缺省仍可解析）
   - `ocr?: OcrSummary`；
   - `brokenRefs?: Array<{ kind: 'image' | 'link'; ref: string; reason: string }>`。
4. **`judgeCoverage` 新规则**（`src/kernel/coverage.ts`）
   - `ocr` 存在且尚未 `acknowledged('chars', 理由)` → `needs-confirmation`（复用现有“逐指标确认”机制，理由必须非空，UI 写明“已对照原图核对识别文本”）；
   - `brokenRefs` 非空且尚未 `acknowledged('images', 理由)` → `needs-confirmation`；不扭曲字符/图片比例；
   - `CoverageSourceKind` 增加 `'image'`：`fidelity` 字符阈值沿用 0.999（OCR→Markdown 守恒；OCR 本身准确率由基准与人工确认负责，不冒充 100%）。
5. **`NoteMeta.source.kind` 增加 `'image'`**（`src/kernel/note-meta.ts`）
   - 前向不兼容：旧版本读到 `kind: image` 的新笔记会 frontmatter 校验失败（逐篇失败，不影响其他笔记）；需在发布说明“兼容性说明”写明。
6. **批次身份与去重**
   - `ImportRecord` 新增可选 `pages?: Array<{ path: string; sha256: string }>`（工作区原件路径与哈希）与 `sourcePaths?: string[]`（用户原始路径，供“重转”重建整批）；
   - `ImportStore` 新增 `hashInputs(shas: readonly string[]): Promise<string>`（按阅读顺序拼接后取 SHA-256）与可选 `readRelated(sourcePath, relative): Promise<Uint8Array | null>`；
   - 去重键 = `hashInputs(pages.sha256)`；`purgeNote` 清理 `record.pages` 的全部原件；`findRecordByNoteId` 返回整批记录，重转重跑整批。
7. **配置新增 `image_engine`**（默认 `"builtin"`，取值 `builtin | auto | mineru`，环境变量 `TOUCHSTONE_IMAGE_ENGINE` 可覆盖）
   - 五处同步：`src/ports/config.ts`、`src-tauri/src/config.rs`、`src-tauri/src/config/render.rs`、设置页 `ImportPanel.tsx`、配置契约测试；`docs/11-FOLLOWUP-OPTIMIZATION.md` 的“五处同步”纪律沿用。
8. **Rust 新命令**
   - `ocr_image(request: { path }): Promise<OcrResponse>`：只读 `inbox/originals/` 下原件（复用 `validate_input` 同规则），返回宽高与逐行观测 `{ text, confidence, bbox: [x1,y1,x2,y2] }`（像素坐标或 0–1 归一化坐标二选一，建议归一化后由 TS 映射 600pt 虚拟版面复用 `pdf-reflow` 几何阈值）；线程内 `spawn_blocking`，单页超时 60 s，单文件 ≤ 50 MB、≤ 40MP；
   - `import_store_read_related(request: { sourcePath, relative }): Promise<Uint8Array>`：仅允许原始文档同目录及子目录内的常规文件、符号链接逃逸拒绝、扩展名白名单（图片）、单文件 ≤ 20 MB；
   - macOS 专属实现用 `#[cfg(target_os = "macos")]`，非 macOS 返回 `IMPORT_PARSE_FAILED` 可操作文案（“图片内置识别仅 macOS 可用，请使用 MinerU 或外部 PDF 引擎”）；Cargo 依赖放 target 门控块，跑 `pnpm gate:license` 与 `cargo audit`。
9. **Prompt.md 修订草案**：见附录 A（需用户确认后随首代码批次一起生效，并跑 `pnpm gate:docs`、`pnpm gate:baseline`）。

### 4.4 Markdown 输出契约

**纯图片文档（每页）**：

> 示例里图片行用全角括号，只为避免本文档门禁把图片语法误判为相对链接；实现输出为半角 Markdown 图片语法，路径指向 `attachments/<sha256>.<ext>`。

```markdown
<!-- page: 1 -->

![第 1 页原图]（attachments/<sha256>.jpg）

# 第三章 惯性定律

<按 pdf-reflow 规则重排后的正文段落、列表、标题……>
```

- 整页原图默认嵌入正文（可在决策项 7 改为仅附件链接）；图注/页内文字由 OCR 文本进入正文。
- 中间空白页/纯照片页：`IMPORT_NO_TEXT` 不建空笔记（保留原件），多页批次中单页无文字则保留该页原图并写 warning，不失败整批。

**插图风格文档（图 + 图注）**：

```markdown
![图 3-2 系统架构]（attachments/<sha256>.png）

图 3-2 系统架构
```

- 图注判定：短段落（≤ 120 字符）、匹配 `^(图|圖|表|Figure|Fig\.?|Table)\s*[0-9A-Za-z一二三四五六七八九十]+([-.–][0-9]+)?[\s:：.、]`，且与图相邻（MinerU 取阅读序相邻 + bbox 垂直距离 ≤ 2 倍行高；内置 PDF 取同页文本行几何最近；HTML/EPUB 取 `<figcaption>`；MinerU Markdown 后处理取图行后 1～3 个非空行内）；
- 未配对：输出 alt 为“插图”的图片行（路径指向 `attachments/…`），写 warning `N 张插图未找到图注`，不伪造图注；
- 表格标题同理紧邻表格上方；MinerU 的 `table_caption`/`table_footnote` 按同规则配对。

### 4.5 覆盖与审核口径（核心表）

| 场景                                       | 源侧计数                                  | 输出侧                                | 判定                                                                                                                                     |
| ------------------------------------------ | ----------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 图片页（Vision 原生）                      | OCR 行重排后的块：字符/标题（保守启发式） | Markdown 字符/标题；整页原图计图片    | 字符 ≥ 0.999、标题 100%；`links/footnotes/tables` 记 `unreachable`；`images` 注明“整页图，未拆插图”；`ocr` 未确认 → `needs-confirmation` |
| 图片页（MinerU）                           | Middle JSON 块（与 PDF MinerU 同）        | 同 PDF MinerU 口径（图片块 ↔ 嵌入图） | 现有规则 + `ocr` 确认 + 页眉页脚确认                                                                                                     |
| 内嵌图/图注（MinerU 或内置抽取）           | 引擎图片块数 / 源规则线图片 op 数         | 成功落盘且引用可解析的嵌入图数        | 比例 < 0.5 fail；0.5～1 需 limitations 且确认；未配对写 warning                                                                          |
| 断图（HTML 相对路径缺失、MinerU 缺资产等） | 不改变比例                                | 不改变比例，写 `brokenRefs` 列表      | `brokenRefs` 非空且未确认 → `needs-confirmation`                                                                                         |
| HTML/Markdown 本地相对图片存在             | `img` 计 1                                | 经 `readRelated` 读入并落盘 → 计 1    | 正常通过                                                                                                                                 |
| 外链 `http(s)` 图片                        | 计 1                                      | 保留原 URL 计 1                       | 通过 + warning“需联网加载”；不下载                                                                                                       |

## 5. 分批次可执行计划（每批一份提示词，做完验收再下一批）

| 批次 | 优先级 | 内容                                                                                           | 规模 | 完成定义（DoD）                                                           |
| ---- | ------ | ---------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------- |
| B0   | —      | 立项：ADR 0083（提议中）+ 本方案 + 索引 + ChangeLog                                            | S    | 文档门禁通过；等待第 8 节 7 项拍板                                        |
| B1   | P0     | 基线缺陷修复：MinerU 图片引用归一、断图 `brokenRefs` 门禁、`.txt` 入口修复、拖放不支持格式提示 | M    | 三条原缺陷各有回归用例；`pnpm check` 全绿                                 |
| B2   | P0     | 规格与契约：Prompt 修订 + 配置 `image_engine` + ports/kernel 契约（不含新导入器）              | M    | `gate:docs`、`gate:baseline`、`gate:ipc`、契约测试全绿                    |
| B3   | P0     | 原生 Vision OCR + 单张图片导入器 + 审核台 OCR 摘要                                             | L    | 单张扫描页导入 → 需确认 → 确认后进入审核；金样与单测通过                  |
| B4   | P0     | 多图合批为一篇（排序、批次记录、去重、重转、清理、404 边界）                                   | M    | 5 张照片一拖成一篇 5 页；丢弃/删除清理全部原件与附件                      |
| B5   | P1     | MinerU 图片通道 + 图注配对后处理 + 引擎护栏                                                    | M    | 真实 mineru-kit 图片探针通过；插图文档金样图注相邻且引用 0 断图           |
| B6   | P1     | HTML/EPUB 插图与本地资源：`readRelated`、EPUB `<svg><image>`、`figure/figcaption`              | M    | 本地 HTML 旁图片落盘可读；EPUB 封面/矢量图不再缺失；断图走确认            |
| B7   | P1     | 内置 PDF 栅格图抽取 + 图注配对 + 阅读/审核体验（原件预览、图片放大）                           | L    | 含栅格插图的 PDF 无 MinerU 时也能抽图；报告列出位置限制；审核台可对照原件 |
| B8   | P2     | 质量基准、E2E、文档与发布档案                                                                  | M    | `scripts/bench/import-image.mjs` 出数并入基线；E2E 场景过；04/05/10 更新  |

### B1 · 基线缺陷修复（先止血，风险最低）

1. **MinerU 图片引用归一**（`mineru/client.ts`、新纯函数 `importers/markdown-images.ts`）
   - `readOutputs` 解压后建立 `relativePath → asset 名` 映射（`images/a.jpg` 与裸 `a.jpg` 同时映射到同一去重后的 asset 名）；在返回 Markdown 前把括号内的引用路径 `<rel>` 改写为 canonical 资产名，`url` 编码解码后匹配；
   - 映射不到的本地引用进 `unresolvedRefs`（不是静默保留）；
   - 测试：zip 内 `markdown.md` 的图片引用写 `images/figure-1.png`、且 `images/figure-1.png` 存在 → 输出引用归一为 `figure-1.png` 且 `assets[0].name === 'figure-1.png'`；引用存在但文件缺失 → `unresolvedRefs` 含该引用。
2. **断图门禁**（`kernel/coverage.ts`、`services/import-service.ts`、HTML/EPUB/MinerU/Markdown 导入器）
   - `persistAttachments` 后调用纯函数校验每个图片行的引用目标：`attachments/` 路径需在本次 `written` 集合中；`http(s)://`、`data:` 视为可解析；其余记为 `brokenRefs`；
   - `judgeCoverage`：`brokenRefs` 非空且未 `acknowledged('images')` → `needs-confirmation`；报告与审核台展示逐条引用与理由；
   - 测试：`coverage.test.ts` 判例；`import-service.test.ts` 端到端（HTML 相对图片缺失 → 报告 `brokenRefs` + `needs-confirmation`；确认理由为空抛 `STATE_INVALID`）。
3. **`.txt` 入口**：二选一并测试——推荐在 `markdown.ts` 的 `supports` 中接受 `txt`（`readText` → `mergeSoftWraps`，不套 Setext/围栏规范化或按纯文本段落转义），或从 `IMPORT_EXTENSIONS` 移除并更新拖放区文案；不允许“能选不能导”。
4. **拖放/选择不支持格式的提示**：`import-service` 抛 `IMPORT_UNSUPPORTED` 时消息带文件名后缀；`ImportDropZone` 在投喂前对扩展名做分组提示（图片在 B3 以后放行）。

### B2 · 规格与契约（先立契约，后写实现）

1. 修订 `Prompt.md`：附录 A 全部条目；同步 `config/quality-gates.json` 与 `docs/baselines/*.json`（仅当新增数值字段；本轮 B2 不新增数值阈值，仅新增来源分档与规则说明）；`pnpm gate:baseline`、`pnpm gate:docs` 必须通过。
2. `ports`：`Importer.kind` 加 `image`、`importMany?`；`ImportResult` 加 `ocr?`、`unresolvedRefs?`；`ImportRecord` 加 `pages?`、`sourcePaths?`；`ImportStore` 加 `hashInputs`、`readRelated?`；`config.ts` 加 `imageEngine`。
3. `kernel`：`coverage.ts`（`OcrSummary`、`brokenRefs`、`CoverageSourceKind` 加 `image`、判定规则）；`note-meta.ts`（`SOURCE_KINDS` 加 `image`，测试旧 frontmatter 仍可解析、`kind: image` 新值可解析）。
4. 配置五处同步（第 4.3 节第 7 条）；`import-store.ts` 实现 `hashInputs`（复用 `sha256Hex`），memory 版同步；契约与单测。
5. 更新 `docs/02-MODULES.md` 导入器行（图片/OCR/插图模块）、`docs/11-FOLLOWUP-OPTIMIZATION.md` 开关注册表若新增开关（本方案不新增布尔开关，只加一个枚举配置，不需登记开关表）。

### B3 · 原生 Vision OCR 与单张图片导入

1. **Rust**：`src-tauri/src/ocr.rs`
   - `recognize(path, options) -> OcrPageResult { width, height, lines: [{ text, confidence, bbox: [f64;4] }] }`；
   - Vision：`VNRecognizeTextRequest`，`recognitionLevel = accurate`，`recognitionLanguages = ["zh-Hans", "en-US"]`（按系统可用语言过滤），`usesLanguageCorrection = true`；用 `CGImageSource` 读图（自动处理 EXIF 方向与 HEIC/TIFF/BMP/JPEG/PNG；GIF 取首帧）；限制：≤ 50 MB、≤ 40MP、单页超时 60 s；
   - 单测：请求参数校验、路径校验（只许 `inbox/originals/`）、错误映射、非 macOS 分支；macOS 真机测试用 `#[cfg(target_os = "macos")]` 加一张极小合成文字图（或忽略型集成用例并在 ChangeLog 写明真实执行结果）。
2. **命令与 IPC**：`commands/ocr.rs::ocr_image`，`lib.rs` 注册；TS `adapters/ocr/vision.ts` 调 `invoke('ocr_image', ...)`，依赖注入 `invoke` 便于单测；跑 `pnpm gate:ipc`。
3. **TS 版面与导入器**
   - `importers/image-layout.ts`（纯函数）：归一化坐标 → 600pt 虚拟版面（保持宽高比）；行聚类（复用 `groupLines` 同口径）→ 保守标题判定（行高 ≥ 1.25× 众数、≤ 40 字、无句末标点；误判可在正文改，不影响门禁）→ 转 `ReflowLine[]` 交给 `reflowPages`；输出 `<!-- page: 1 -->` 锚点与 Markdown；
   - `importers/image.ts`：`kind: 'image'`，`supports` 覆盖 `png|jpe?g|webp|heic|heif|tiff?|bmp|gif`；`importMany` 逐页读原图字节 → `assets.push({name:'page-1.jpg', bytes})` → OCR → 版面 → 拼接；无任何文本 → `IMPORT_NO_TEXT`（保留原件）；`ocr` 摘要透传；`unmeasured: links/footnotes/tables unreachable`（原生引擎）；`limitations` 写明整页图/表格公式按文本/标题为启发式；
   - 引擎选择：`image_engine` 三档镜像 `pdf-engine-import.ts`；`auto` 护栏为“MinerU 字符 < Vision 80% 回退 Vision 并写 warning”；
   - 注册表：`compose-import.ts` 注入图片导入器与 `imageEngines`；`import-service.ts` 对 `image` 走 `importMany`。
4. **UI 最小改动**：`IMPORT_EXTENSIONS` 加图片扩展名；拖放区文案“PDF / HTML / EPUB / Markdown / 图片”；设置页“图片文档引擎”一行（复用三档 select 与说明）；暂存列表正常出现图片来源。
5. **测试**：`image-layout.test.ts`（纯函数：单栏/双栏/标题/低置信度/空结果）、`image.test.ts`（假 OCR 引擎注入：多引擎回退、无文字、资产落盘、limitations）、`coverage`（ocr 未确认 → needs-confirmation；确认后 pass）；金样 `fixtures/import/image/` 至少 2 张（清晰中文印刷页、手机透视页）。

### B4 · 多图合批为一篇

1. `ImportService.start(paths)`：按 `registry.find(path).kind` 分组；同批所有 `image` 路径合成一组，按文件名自然序（`localeCompare(..., { numeric: true, sensitivity: 'base' })`，再按路径稳定排序）；单张图片同样走 `importMany([input])`；
2. 每页 `retain` 后计算 `batchSha = store.hashInputs(pages.map(p => p.sha256))`；去重按 `batchSha`；`ImportRecord` 写 `pages`、`sourcePaths`、`sha256=batchSha`；标题 = 首行标题（OCR 识别出的首个标题）否则首张文件名（去扩展名）；
3. 暂存笔记 `source = { kind: 'image', path: 第一页原件路径, sha256: batchSha, importedAt }`；
4. 重转：`imports.start(record.sourcePaths, { force: true })` 重跑整批并覆盖同一篇暂存稿；丢弃沿用现有；`purgeNote` 清理 `record.pages` 全部原件（`import-store.ts` 与 memory 版同步）；`findRecordByHash` 支持按 `batchSha` 命中；
5. 护栏：一批最多 200 张/篇（超限给出可操作错误）；单页 OCR 失败不静默跳过该页：整批失败并列出页号与原因（原件保留可重试）；
6. 测试：顺序、失败回滚、去重、强制重转、删除清理、单张=1 页批次；UI 拖放提示“多张图片将按文件名顺序合成一篇”。

### B5 · MinerU 图片通道与图注配对

1. **探针（先做，不通过就停）**：验证本机 `mineru-kit parse <图片> --format zip --tier … --ocr-mode …` 是否直接接受 png/jpg 并产出 `markdown.md` + `middle_json.json` + `images/`；不接受的结论写回 ADR，`image_engine=mineru` 在设置页显示不可用原因，不回退造数；
2. **引擎泛化**：`createMineruPdfEngine` 的输入校验（`assertOriginalsPath`）已只认前缀不认扩展名；把“页数 OCR 上限检查”（`countPdfPages`）与“远程 200MB 上限”按文件类型分支；`pdf-engine-import.ts` 泛化为 `document-engine-import.ts`（保留旧导出名兼容测试），图片与 PDF 共用 `auto` 护栏逻辑；
3. **图注配对**：新纯函数 `importers/figure-caption.ts`
   - `CAPTION_RE` 与判定规则见 4.4；
   - `pairFigureCaptionsInMarkdown(markdown)`：对 MinerU 产出的 Markdown 做后处理，把图行后 1～3 个非空行内的图注段落移到图片正下方并写入 `alt`；已有配对的不重复处理；
   - `hasUnpairedFigure(markdown)` → warning 计数；
4. **审计补充**：`middle-json.ts` 的 `image/figure/image_body/chart/flowchart` 与 `figure_caption/table_caption/table_footnote` 已有映射，补齐 `image` 块与图注块的 bbox 距离配对测试；`collectGaps` 保留“图片块有、资产 0 → images unreachable”；图片引用不可解析 → `unresolvedRefs`（B1 已建）；
5. 测试：真实产出形状的 zip 夹具（`images/` 子目录、图注紧邻、公式块、无 HTML 表格）；`auto` 护栏回退用例。

### B6 · HTML / EPUB 的插图与本地资源

1. **本地相对资源**：`ImportStore.readRelated`（Tauri：`import_store_read_related` 命令 + Rust 单测：`..`/绝对路径/符号链接逃逸拒绝、非白名单扩展名拒绝、>20 MB 拒绝）；`html.ts` 的 `extractImages` 改为 async，对相对路径→`readRelated(originalPath, resolved)`→落资产；`markdown.ts` 同样处理本地相对图片引用；读取失败 → `unresolvedRefs`（走 `brokenRefs` 确认，import 不直接崩）；
2. **`figure/figcaption` 语义**：`markdown-convert.ts` 前置 DOM 规范化：`<figure>` 内 `<img>` + `<figcaption>` → 图片段落 + 图注段落，`img[alt]` 为空时用图注填充 alt；`figcaption` 单独出现按普通段落；
3. **EPUB**：`epub.ts` 增加 `<svg>` 内 `<image>` 抽取（`href`/`xlink:href` 两种写法，走 `resolveResource` + `readBinary` 落资产，替换为 `<img>` 再进 `countDom` 与 HTML→MD）；封面 XHTML 同样生效；
4. 测试：HTML 夹具（本地图片存在/缺失、`<figure>` 无 alt、嵌套 table 内 img）；EPUB 夹具（svg 封面、figure+figcaption、多章图片序号不冲突）；门禁用例（`brokenRefs` 确认后 pass）。

### B7 · 内置 PDF 栅格图抽取与阅读/审核体验

1. **内置 PDF 抽图**（`importers/pdf.ts` + 新 `importers/pdf-images.ts`）
   - `pageLayout` 收集 `paintImageXObject`/`paintInlineImageXObject` 的可解码图像（`page.objs.get(name)` 回调包装为 Promise + 超时），记录页内出现顺序；RGBA/Gray 数据 → PNG（优先 WebView Canvas `toBlob('image/png')`，测试注入编码器；若 WebView 不可用则告警并记 `images unreachable`，不阻断）；
   - 每页图片以 `assets` 名 `figure-<page>-<n>.png` 产出；`buildPdfMarkdown` 增加 `figuresByPage` 入参：每页锚点后先出图，再出正文；图注用同页文本行按 `CAPTION_RE` + 竖直距离最近配对（配对成功的图注行从正文移出，避免重复）；
   - 限制如实写 `limitations`：位置为“页级顺序”，非精确绕排位置；矢量绘制图形不抽取（建议 MinerU）；抽取失败数量进 warning；
2. **审核台与阅读体验**
   - 覆盖报告新增展示块：`ocr` 摘要（引擎/页数/平均置信度/低置信片段前 5 条）+“已对照原图核对识别文本”确认按钮（走 `acknowledgeMetric('chars', 理由)`）；`brokenRefs` 列表 + “确认断图可接受”按钮（走 `acknowledgeMetric('images', 理由)`）；
   - 原件预览：`source.kind === 'image'` 时用现有 AssetResolver 读 `inbox/originals/...` 显示原图缩略/大图；PDF 原件提供“打开原件”；
   - 阅读区图片点击放大（检查现有预览是否已支持，缺则补 lightbox，遵守浮层在最上层规则与液态玻璃变量）；
3. 测试：pdf-images 纯函数（灰度/RGB/RGBA → 编码器调用、解码超时降级）、`pdf-layout.test.ts` 插图页顺序与图注配对、UI 组件测试（OCR 摘要/断图确认按钮禁用/启用条件）。

### B8 · 质量基准、E2E 与文档

1. `scripts/bench/import-image.mjs`（仿 `bench-pdf.mjs`）：对 `fixtures/import/image/` 跑 Vision 与 MinerU（若可用），输出 markdown 指标（CER、图注 P/R、可解析率、每页耗时 p50/p95、文件大小）；首轮数字写入 `docs/baselines/image-import-baseline.json` 并经 `pnpm gate:baseline`；如设阈值，同步 `config/quality-gates.json` + `Prompt.md` 第七节；
2. E2E（Playwright，浏览器预览用内存 OCR 假引擎或预置 fixture）：拖入 2 张图片 → 一篇笔记出现 → 覆盖报告显示 OCR 待确认 → 确认 → 进入审核 → 发布（沿用现有 e2e 假 RAG）→ 对话引用回跳；桌面 E2E 如纳入需按既有 6 会话/20 断言预算先登记；
3. 文档：`docs/04-USER-GUIDE.md`（图片导入、多图合篇、图片引擎、OCR 确认、断图确认、插图推荐 MinerU）、`docs/05-FAQ.md`（Vision 慢/不准怎么办、如何切 MinerU、为何必须确认 OCR）、`docs/10-TROUBLESHOOTING.md`（错误码表补充文案）、`docs/adr/0083` 状态从“提议中→已接受→已实施”更新、`docs/ChangeLog.md` 每批一条、`docs/00-INDEX.md` 登记新增基准文件（如有）。

## 6. 质量金样与验收场景

**金样集合（`fixtures/import/image/`，全部可入库的小图或脱敏样张）**

| 编号   | 形态                                        | 验什么                                           |
| ------ | ------------------------------------------- | ------------------------------------------------ |
| IMG-1  | 清晰中文印刷页 PNG                          | CER 基线、标题启发式、段落重排                   |
| IMG-2  | 手机拍摄页 JPEG（EXIF 旋转 + 透视 + 阴影）  | 方向、低置信提示、CER 下降容忍度                 |
| IMG-3  | 插图页（图 + 图注 + 正文 + 页眉页码）       | 图注配对、整页图与正文顺序、页眉页脚             |
| IMG-4  | 表格页扫描件                                | 原生引擎 `tables unreachable` 与建议 MinerU 文案 |
| IMG-5  | 公式页扫描件                                | 公式按文本 limitation；MinerU 模式 LaTeX 对照    |
| IMG-6  | 空白/纯色图                                 | `IMPORT_NO_TEXT` 且保留原件                      |
| EPUB-1 | 含 `<svg><image>` 封面与 `<figure>` 的 EPUB | SVG 抽图、图注配对、计数                         |
| HTML-1 | 同目录 `<img src="fig/a.png">` + `<figure>` | `readRelated` 落盘、缺图 `brokenRefs`            |
| PDF-1  | 含栅格插图与图注的 PDF                      | 内置抽图与页级位置、MinerU 模式块级顺序          |
| ZIP-1  | MinerU zip（`images/x.png` 引用）           | B1 引用归一与 `unresolvedRefs`                   |

**验收脚本（每批发布前必跑）**：`pnpm check`（含 lint/typecheck/unit/契约/导入金样/门禁）、`pnpm test:coverage`、`pnpm test:import`、`pnpm test:e2e`、涉及 Rust 跑 `pnpm check:rust`、`pnpm gate:file-size`、`pnpm gate:docs`、`pnpm gate:adr`、`pnpm gate:changelog`、`pnpm gate:ipc`（B2/B3/B6）、`pnpm gate:license`（B3 新依赖）、`pnpm gate:baseline`（B8）。

## 7. 风险与缓解

| 风险                                                    | 概率 | 影响 | 缓解                                                                                                |
| ------------------------------------------------------- | ---- | ---- | --------------------------------------------------------------------------------------------------- |
| Vision 对表格/公式/手写/复杂排版质量不够                | 中高 | 中   | 默认 `builtin` 只承诺正文文本；报告写 `tables/formula` 限制；UI 与告警推荐切 MinerU；手写列入非目标 |
| 多栏/图绕排的阅读顺序错乱                               | 中   | 中   | 复用的 x 聚类与重排规则加图片金样回归；露出 limitations；MinerU 模式按引擎块顺序                    |
| `mineru-kit` 不支持图片输入                             | 中   | 中   | B5 先探针；不支持时仅 `image_engine=builtin` 可用，设置页给出原因；不伪造能力                       |
| `kind: image` 旧版本无法解析新笔记                      | 确定 | 低   | 仅影响新导入的图片笔记，逐篇失败不损库；发布说明“兼容性说明”写明；改动只追加枚举                    |
| 新增 macOS 系统框架绑定（objc2 系列）构建/许可/审计问题 | 低   | 中   | target 门控 + 非 macOS stub；`cargo audit`、`gate:license` 验证；CI Linux 只跑 stub 与 TS 假引擎    |
| 断图门禁让“源文件本身就缺图”的导入变啰嗦                | 中   | 低   | 采用 `needs-confirmation` + 逐条列出而非直接 `fail`；理由必填，按钮在报告列全后可用                 |
| 多图整批失败（一页 OCR 失败全批失败）影响体验           | 低   | 中   | 错误信息列出页号与原因；原件留存可重试；空白页不失败整批；批次上限 200 页                           |
| 新模块拖累覆盖率与文件行数门限                          | 中   | 低   | 按现有拆分纪律：版面/配对/编码/校验各自纯函数 ≤ 600 行；先写单测再接入服务                          |

## 8. 决策请求（需拍板后进入 B1）

> 决策结果（2027-01-02）：用户全部按推荐意见批准，7 项均同意；B1 已在 CL-436 完成，B2–B7 在 P1-6 按批准口径推进（记录见 ADR 0083 第 5 节）。

1. **原生引擎**：认可“macOS Vision 为 `builtin` 默认 + MinerU 为可选 `auto/mineru`”的双层方案（不内置第三方 OCR 权重）？
2. **规格修订**：同意修订 `Prompt.md` §4.1 第 5 条“默认模式不做 OCR”（改为：不做第三方 OCR 模型；图片/扫描页默认系统原生 OCR，外部引擎可选可回退）？
3. **数据兼容**：同意 `Note.source.kind` 新增 `image`（旧版本读不了这类新笔记，属前向不兼容，写入发布说明）？
4. **多图默认行为**：同批拖入的多张图片默认按文件名自然序合成一篇笔记（非每图一篇），可接受？
5. **新依赖**：同意新增仅 macOS 目标门控的 `objc2` / `objc2-foundation` / `objc2-vision` Rust 依赖？
6. **OCR 审核口径**：图片文档与任何带 OCR 结果的导入，必须人工填写理由确认“已对照原图核对识别文本”后才能进入审核；断图同样逐个确认——是否同意？
7. **整页原图位置**：图片文档每页默认在正文中嵌入整页原图（图片行 alt 为“第 N 页原图”、路径指向 `attachments/…`），还是仅在附件保留并给链接？建议默认嵌入。

## 9. 明确不做 / 后续候选

- 不做 VLM 自动图注、拼图/长图切分、照片去阴影/超分等图像预处理（可后续作为独立能力评估）。
- 不把 OCR 结果标成原文：OCR 文本永远带 `ocr` 摘要与人工确认，不混入保真基线。
- 图片文档的跨模态向量检索、图内文字按区域检索另行立项。
- Windows/Linux 的图片内置引擎留待平台推进时按同一 `ImageOcrEngine` 端口补实现。

---

## 附录 A · `Prompt.md` 修订草案（B2 执行，先确认后生效）

1. **§4.1 第 5 条**：
   > 5. 不内嵌或分发第三方 OCR 模型与权重；纯图片与扫描页默认使用系统原生 OCR（macOS Vision，设备端、不联网），用户可选外部解析引擎 MinerU 提升表格/公式/版面质量；无可识别文字时给出可操作错误并保留原件；OCR 文本必须在覆盖报告登记引擎、页数与置信度摘要，经人工确认后才可进入审核。
2. **§6.3.1 计数口径**新增来源分档 `image`：
   - 字符：源侧 = OCR 行重排后的可见非空白字符；输出侧同口径。标题：源侧 = 与输出同一套保守启发式或引擎标题块；链接/脚注/表格在原生引擎下记 `unreachable`；图片按“整页原图”计（1 页 = 1 张，原生引擎不拆页内插图并在 `limitations` 说明）。
   - 断图：输出 Markdown 中非 `attachments/`、非 `http(s)`、非 `data:` 的图片引用登记 `brokenRefs`，不以 0 比例冒充"测得没丢"。
   - OCR 摘要：`CoverageReport.ocr` 记录 `{ engine, pages, meanConfidence, lowConfidenceCount, lowConfidenceSamples }`；`ocr` 存在时，未对 `chars` 填写确认理由前判定最高为 `needs-confirmation`。
3. **§6.3.2 能力表**新增两行并修订两行：
   - 新增“图片（png/jpg/jpeg/webp/heic/heif/tiff/bmp/gif 首帧）”：必须识别 OCR 文本行与保守标题；必须转换：每页 `<!-- page: N -->` 锚点 + 整页原图嵌入 + 重排正文（原生 Vision）或引擎块顺序（MinerU）；同批多图按文件名自然序合并为单篇。
   - HTML/EPUB 行补充：`<figure>/<figcaption>` 成对输出（图 + 图注段落，alt 缺省用图注）；EPUB 的 `<svg><image>` 抽取为资产；HTML/Markdown 的本地相对图片经 `readRelated` 读入落盘；读取失败进 `brokenRefs`。
   - PDF（内置）行修订：内嵌栅格图抽为资产（页级顺序），图注配对；矢量图形不抽取并登记 limitation；位置不精确须写 `limitations`。
   - PDF（MinerU）行补充：图注/表注与图/表按块邻接配对输出，图片引用必须与资产名对齐。
4. **§6.3.3 判定阈值**：`fidelity` 字符门槛对 `image` 来源沿用 0.999；新增两条判定说明：① `ocr` 未确认 → `needs-confirmation`；② `brokenRefs` 非空且未对 `images` 确认 → `needs-confirmation`。阈值表数值不变。
5. **§7**：若不新增数值阈值则只登记口径；若 B8 为图片基准新增质量阈值，须同步 `config/quality-gates.json`、`docs/baselines/`、本节文字与 `docs/08-RAG-REGRESSION.md` 口径。

## 附录 B · 新增/改动测试清单（按批次）

| 批次 | 测试文件（新增/改动）                                                                                                                                                                                                                                                                 |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1   | `src/adapters/importers/mineru/client.test.ts`、`src/adapters/importers/markdown-images.test.ts`、`src/kernel/coverage.test.ts`、`src/services/import-service.test.ts`、`src/adapters/importers/markdown.test.ts`、`src/ui/staging/ImportDropZone.test.tsx`                           |
| B2   | `src/kernel/note-meta.test.ts`、`src/kernel/coverage.test.ts`、`src/ports/*.test.ts`（如有）、`tests/contract/*`、`src-tauri/src/config.rs` 内联测试、`src/adapters/tauri/import-store.test.ts`、`src/adapters/memory/import-store.test.ts`                                           |
| B3   | `src-tauri/src/ocr.rs`（内联）、`src-tauri/src/commands/ocr.rs`（内联）、`src/adapters/ocr/vision.test.ts`、`src/adapters/importers/image-layout.test.ts`、`src/adapters/importers/image.test.ts`、`src/services/image-engine-import.test.ts`、`src/ui/settings/ImportPanel.test.tsx` |
| B4   | `src/services/import-service.test.ts`（分组/排序/失败/重转/去重）、`src/adapters/tauri/import-store.test.ts`（pages 清理）、`src/services/staging-service.test.ts`                                                                                                                    |
| B5   | `src/adapters/importers/figure-caption.test.ts`、`src/adapters/importers/mineru/client.test.ts`、`src/adapters/importers/mineru/middle-json.test.ts`、`src/services/document-engine-import.test.ts`                                                                                   |
| B6   | `src/adapters/importers/html.test.ts`、`src/adapters/importers/epub.test.ts`、`src/adapters/importers/markdown-convert.test.ts`、`src-tauri/src/fs_ops.rs` 或 `commands/imports.rs` 相关内联测试                                                                                      |
| B7   | `src/adapters/importers/pdf-images.test.ts`、`src/adapters/importers/pdf.test.ts`、`src/adapters/importers/pdf-layout.test.ts`、审核台/阅读区组件测试                                                                                                                                 |
| B8   | `scripts/bench/import-image.test.mjs`（如加)、`e2e/import-image.spec.ts`、`tests/import/*.test.mjs` 金样                                                                                                                                                                              |

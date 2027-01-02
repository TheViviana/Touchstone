# ADR 0083 · 图片文件与插图类文档导入：原生 OCR 引擎、插图结构与保真口径

- 状态：已接受（B1–B2 已落地；B3–B7 实施并通过全量门禁后转「已实施」）
- 日期：2026-12-30
- 关联：ADR 0008（解析栈）、ADR 0011（导入闸门）、ADR 0012 / 0038（MinerU 外部引擎）、ADR 0081 / 0082（PDF 重排与表格）；方案全文见 `docs/proposals/2026-12-30-image-illustration-import.md`

## 1. 背景

导入注册表只有 Markdown / HTML / EPUB / PDF 四个导入器，纯图片文件直接 `IMPORT_UNSUPPORTED`；扫描页在 `builtin` 引擎下按 `IMPORT_NO_TEXT` 拒绝。插图风格文档质量存在三类确定缺陷：MinerU 产出的 `images/<name>` 引用与 `basename` 资产名对不上导致断图；HTML/EPUB 的 `<figure>/<figcaption>` 与 EPUB `<svg><image>` 无结构处理；HTML/Markdown 的本地相对图片不读取且断图不触发覆盖闸门（`judgeCoverage` 只比数量）。

## 2. 决策

1. **双层引擎，不内置 OCR 权重**：图片文档新增 `image_engine` 三档配置（`builtin` 默认 / `auto` / `mineru`），语义镜像 `pdf_engine`。`builtin` 用 macOS 系统 Vision（`VNRecognizeTextRequest`，设备端、零安装、不分发权重，`objc2-vision` target 门控）；`mineru` 复用现有外部引擎；`auto` 仅在 MinerU 可用时优先并在正文缩水 < 80% 时回退 `builtin` 并写 warning。
2. **纯图片原生导入**：新增 `image` 导入器（`kind: 'image'`），支持 `png/jpg/jpeg/webp/heic/heif/tiff/bmp/gif` 首帧。同批拖入的多张图片按文件名自然序合并为一篇（`Importer.importMany` + 批次 `ImportRecord.pages` + `ImportStore.hashInputs`）；每页输出 `<!-- page: N -->` 锚点、整页原图（落 `attachments/<sha256>.<ext>`）与重排正文；版面复用 `pdf-reflow` 规则，OCR 坐标归一到 600pt 虚拟版面。
3. **OCR 口径不冒充原文**：`CoverageReport` 新增可选 `ocr`（引擎、页数、平均置信度、低置信块数与样本）；`judgeCoverage` 规定 `ocr` 存在且未对 `chars` 填写确认理由时为 `needs-confirmation`。字符保真阈值沿用 0.999（OCR 文本 → Markdown 无损），OCR 识别准确率由金样基准衡量，不进入覆盖比例。
4. **断图不静默**：`CoverageReport` 新增可选 `brokenRefs`；服务在附件落盘后校验所有图片引用的可解析性（`attachments/` 必须在本次资产中，外链与 `data:` 放行），不可解析进 `brokenRefs` 并令判定停在 `needs-confirmation`，不扭曲字符/图片数量比例。导入器无法落盘的引用通过 `ImportResult.unresolvedRefs` 上报。
5. **插图成对**：新增 `figure-caption` 纯函数模块统一图注判定与配对；MinerU 的 Markdown 做图行邻接配对后处理并修复 `images/` 引用名；内置 PDF 抽取可解码栅格图（页级顺序）并按同页文本配对图注（矢量图不抽取，记 limitation）；HTML/EPUB 把 `<figure>/<figcaption>` 规范为“图片段落 + 图注段落”，EPUB 的 `<svg><image>` 抽为资产；HTML/Markdown 的本地相对图片经 `ImportStore.readRelated`（Rust 侧同目录白名单、大小与逃逸校验）读入。
6. **数据兼容**：`Note.source.kind` 追加 `image`，旧版本读取这类新笔记会 frontmatter 校验失败（逐篇失败、不损库），属于前向不兼容，需写入发布说明。

## 3. 备选与放弃原因

- **打包 tesseract.js / ocrs / Paddle**：引入模型权重与包体，违反“不内置 OCR 依赖、不分发权重”。
- **VLM 转写/自动图注**：可能编造内容，违反反目标 A2，且依赖外部模型。
- **用外部 MinerU 作为唯一路径**：需用户安装数百 MB 依赖，默认不可用，违背“默认可用、外部可选”。
- **新增数值阈值作为图片硬门禁**：无首轮实测基线，先测后定；B2 只新增口径不变数值。

## 4. 后果与代价

- 新增 macOS 专属 Rust 依赖与 `ocr_image` / `import_store_read_related` 两个命令，需过 `gate:ipc`、`gate:license` 与 `cargo audit`；非 macOS CI 只跑 stub 与 TS 注入假引擎。
- Vision 不拆表格/公式/插图，复杂版面质量上限低于 MinerU；由 `unmeasured`/`limitations`、审核台确认与设置页推荐兜底。
- 多图合批引入批次记录、重转、去重与清理的新边界，需要独立回归（B4）。
- 状态推进条件：第 8 节决策项获批 → B1～B2 落地并复审后转“已接受”；B3～B7 实现并通过全量门禁后转“已实施”。

## 5. 第 8 节决策记录

2027-01-02 用户确认：方案第 8 节 7 项全部按推荐意见批准——macOS Vision 为 `builtin` 默认、MinerU 可选 `auto/mineru`；修订 `Prompt.md` §4.1 第 5 条为不做第三方 OCR 模型、图片/扫描页默认系统原生 OCR；`Note.source.kind` 新增 `image` 并写入发布说明；同批多图按文件名自然序合为一篇；新增仅 macOS 目标门控的 `objc2`/`objc2-foundation`/`objc2-vision` 依赖；带 OCR 结果或断图的导入必须人工填写理由确认后才能进入审核；图片文档每页默认在正文嵌入整页原图（alt 为“第 N 页原图”、路径指向 `attachments/…`）。B1 已在 CL-436 完成；B2 契约与配置同步在 CL-444 完成并通过全量门禁，状态转「已接受」；B3–B7 在 P1-6 按批准口径推进。

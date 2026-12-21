# 导入金样夹具

M2 的固定输入样本。`manifest.json` 锁定每个文件的 SHA-256 与字节数，`pnpm test:import` 会校验，防止夹具被静默替换。

## 目录

| 格式     | 文件                     | 用途                                            |
| -------- | ------------------------ | ----------------------------------------------- |
| PDF      | `pdf/text-layer.pdf`     | 两页文本层，验收页锚点、标题与正文提取          |
| PDF      | `pdf/scanned.pdf`        | 两页无文本层，验收 `IMPORT_NO_TEXT`，不得产空笔记 |
| HTML     | `html/article.html`      | 含脚本/导航/表格/代码块/绝对链接，验收清洗规则  |
| EPUB     | `epub/book.epub`         | 两章 spine 顺序，验收章节标题与顺序             |
| Markdown | `markdown/note.md`       | Setext 标题、`*` 列表、`~~~` 围栏，验收规范化   |

## 约定

- 全部为项目自造样本，不含第三方版权内容。
- PDF 与 EPUB 正文使用 ASCII，避免字体嵌入影响文本层提取；v1 不做 OCR。
- 源夹具只增不改：确需变更时同时更新 `manifest.json`、在 `docs/ChangeLog.md` 说明原因，并重跑 `pnpm test:import`。
- `expected/*.md` 逐字金样随 Task 8–10 的导入器实现落地；在实现前不创建空期望文件，也不提供“必然通过”的导入测试。

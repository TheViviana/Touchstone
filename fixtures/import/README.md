# 导入金样夹具

M2 的固定输入样本与逐字金样。`manifest.json` 锁定每个源文件的 SHA-256 与字节数，`expected/manifest.json` 锁定四个金样的 SHA-256 与字节数；`pnpm test:import` 会校验，防止夹具与金样被静默替换。

## 目录

| 格式     | 源文件                   | 金样                  | 用途                                              |
| -------- | ------------------------ | --------------------- | ------------------------------------------------- |
| PDF      | `pdf/text-layer.pdf`     | `expected/pdf.md`     | 两页文本层，验收页锚点与字号层级标题              |
| PDF      | `pdf/scanned.pdf`        | 无（应报错）          | 两页无文本层，验收 `IMPORT_NO_TEXT`，不得产空笔记 |
| PDF      | `pdf/two-column.pdf`     | 无（结构回归）        | 两栏长文本 + Link 注释，验收表格 `unreachable`    |
| HTML     | `html/article.html`      | `expected/html.md`    | 含脚本/导航/表格/代码块/绝对链接，验收清洗规则    |
| HTML     | `html/no-thead-table.html` | 无（结构回归）      | 首行是 `td` 的表格，验收合成表头                  |
| HTML     | `html/nested-table.html` | 无（结构回归）        | 嵌套表格，验收抽出独立表格与结构数守恒            |
| HTML     | `html/colspan-table.html` | 无（结构回归）       | `colspan`/`rowspan`，验收展开与空格位             |
| HTML     | `html/lazy-image.html`   | 无（结构回归）        | `data-src`/`srcset`/`picture`，验收图片识别       |
| HTML     | `html/underscore-text.html` | 无（结构回归）     | `snake_case`/`MAX_SIZE`，验收强调只按对拆         |
| HTML     | `html/empty-href.html`   | 无（结构回归）        | 空 `href` 链接，验收按纯文本                      |
| HTML     | `html/long-table.html`   | 无（结构回归）        | 14 行数据表，验收行/单元格逐项不下降              |
| EPUB     | `epub/book.epub`         | `expected/epub.md`    | 两章 spine 顺序，验收章节标题与顺序               |
| Markdown | `markdown/note.md`       | `expected/markdown.md` | Setext 标题、`*` 列表、`~~~` 围栏，验收规范化     |

## 金样口径

金样是导入器的**验收目标**，`expected/*.md` 与导入器输出逐字一致才算通过；口径与 `Prompt.md` 6.3、设计 7.1 一致，冲突时以 `Prompt.md` 为准：

- 标题用 ATX（`#`）；HTML/EPUB 保留原始层级，EPUB 章节标题提升为 `##`。
- 列表符号统一为 `- `（单空格）；代码块用围栏（不带语言标记，除非原文声明）。
- PDF 每页先输出 `<!-- page: N -->`；标题按全文字号聚类（正文基线 ×1.15 以上、行长受限）映射 `h1`–`h3`，不再"每页一行标题"；表格按规则线/列对齐重建，内嵌图片只计数不抽取；无文本层的页不产生任何内容。
- HTML 优先取 `article`/`main`/`[role=main]`，回退 `body`；删除 `script`/`style`/`nav`/`footer`；保留表格（GFM）、代码块与链接，相对链接转绝对。
- Markdown 只做换行、列表符号、围栏与 Setext→ATX 规范化，正文逐字保留。
- 金样是导入器的输出（`ImportResult.markdown`），不含 frontmatter。

## 约定

- 全部为项目自造样本，不含第三方版权内容。
- PDF 与 EPUB 正文使用 ASCII，避免字体嵌入影响文本层提取；v1 不做 OCR。
- 源夹具只增不改：确需变更时同时更新 `manifest.json`、在 `docs/ChangeLog.md` 说明原因，并重跑 `pnpm test:import`。
- 金样变更属于有意变更：必须同时更新 `expected/manifest.json` 并在 `docs/ChangeLog.md` 说明"为什么旧快照不对"，不得直接覆盖期望文件。
- 逐字对比由 `tests/import/golden.mjs` 的 `compareGolden()` 判定；导入器测试（Task 8–10）对四个金样逐一调用它，`pnpm test:import` 负责材料完整性、哈希锁定与金样口径断言。

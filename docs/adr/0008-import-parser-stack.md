# ADR 0008 · 导入解析栈与导入夹具

- 状态：已接受
- 日期：2026-12-21

## 背景

M2 需要把 PDF / HTML / EPUB / Markdown 转换为可审核 Markdown。`Prompt.md` 要求新增运行时依赖必须先立 ADR；`docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md` 已给出选型方向，但没有记录许可、懒加载与夹具策略。

## 决策

- 采用以下解析栈（版本为当前安装值，精确版本由 `pnpm-lock.yaml` 固定）：
  - `pdfjs-dist@6.5.438`（Apache-2.0）：PDF 文本层提取，按页保留 `<!-- page: N -->` 锚点；不引入 OCR。
  - `linkedom@0.18.15`（ISC）+ `turndown@7.2.5`（MIT）+ `turndown-plugin-gfm@1.0.2`（MIT）：HTML 清洗与 Markdown 转换，保留表格、代码块、链接。
  - `@likecoin/epub-ts@0.7.4`（MIT）：按 spine 顺序读取 EPUB 章节。
  - Markdown 直接规范化，不引入解析依赖。
- 许可白名单扩展 `Zlib`：`@likecoin/epub-ts` 传递依赖 `pako` 为 `MIT AND Zlib`，两者均为宽松许可；白名单只增不减，仍需 `gate:license` 通过。
- 懒加载约束：每个导入器必须通过动态 `import()` 单独成块，单个导入器块 gzip ≤ 500 KB；解析库不得进入首屏。当前依赖尚未被引用，构建产物不变（首屏 80.43 kB + 编辑器块 176.52 kB gzip），接入 Task 9/10 后用 `gate:bundle-size` 逐块验收。
- 夹具策略：固定输入放 `fixtures/import/`，由 `manifest.json` 锁定 SHA-256；`expected/*.md` 逐字金样随 Task 8–10 落地。夹具变更必须同步 manifest 与 `docs/ChangeLog.md`，禁止静默替换。
- 不在运行时访问 CDN；`pdfjs-dist` 的标准字体资源随应用本地提供，`standardFontDataUrl` 在 Task 9 接线时指向本地资源。

## 否决的方案

- 自写 PDF/EPUB 解析器：文本层、编码、压缩容器与边界情况成本远高于成熟库，且无法在 M2 内保证金样稳定。
- 使用 `epub` 等其他解析库：会引入不同的传递许可链，需再次评估；当前选型与设计文档一致。
- 用 OCR 兜底扫描件：v1 明确不做 OCR，扫描件返回 `IMPORT_NO_TEXT` 并保留原件。

## 后果

- 运行体积增加，但被隔离在导入器懒加载块；首屏体积不变。
- PDF 字体资源需要本地路径，Task 9 必须补测试，避免依赖默认 CDN。
- 夹具与 manifest 成为回归基线，任意替换都会让 `pnpm test:import` 失败。

## 验证

- `pnpm gate:license` 通过（含新增 `MIT AND Zlib`）。
- `pdfjs-dist` 实测：`fixtures/import/pdf/text-layer.pdf` 两页提取 136 字符；`scanned.pdf` 两页 0 字符，符合 `IMPORT_NO_TEXT` 夹具预期。
- `pnpm build` 首屏与编辑器块体积与接入前一致，说明解析库未进入现有构建产物。

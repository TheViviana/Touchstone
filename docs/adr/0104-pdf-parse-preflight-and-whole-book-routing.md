# ADR 0104 · PDF 解析预检与整书路由（auto 档）

- 状态：已实施
- 日期：2027-01-02
- 关联：`Prompt.md` 6.7、第七节；ADR 0012（外部 PDF 引擎）、ADR 0038（官方远程 API）、ADR 0083（图片与插图导入）；CL-451

## 背景

`auto` 档当前只要探测到可用 MinerU 就把整本 PDF 交给外部引擎。实测 120 页样本自动档 118s、强制 OCR 979s，而文本层充足的 PDF 用内置解析通常只需数秒；几百页的书如果一律送 MinerU，既慢又可能触发 30 分钟超时。另一方面，内置解析对扫描页只能跳过（超过一半无文本层时直接 `IMPORT_NO_TEXT`），没有预检就无法在导入前判断该走哪条路。

按页把 PDF 拆给 MinerU 需要给 `mineru_run` 增加 `--pages` 类 argv 与分页/合并逻辑，会改动 Rust 固定 argv 白名单与跨页续接、页码重编号、临时产物清理等契约。用户已确认采用**选项 A：整书路由**，即预检整本 PDF 后整本交给内置解析或 MinerU，不拆页、不改 MinerU argv。

## 决策

1. **纯函数预检**：新增 `src/kernel/pdf-preflight.ts`，导出 `analyzePdfPreflight(input)` 与阈值常量：
   - `PDF_TEXT_PAGE_MIN_CHARS = 20`：一页非空白字符数达到该值才算有文本层；
   - `PDF_TEXT_LAYER_MIN_CHARS_PER_PAGE = 40`：有文本层页的平均字符数低于该值视为文本层过稀；
   - `PDF_SCANNED_ROUTE_RATIO = 0.1`：无文本层但有图片的扫描页占全文档比例达到 10% 时整本交给 MinerU；
   - `PDF_COMPLEX_LAYOUT_RATIO = 0.5`：多栏/规则线表格页占文本页比例**超过** 50% 时整本交给 MinerU。
   - 输出指标：`pages`、`textPages`、`scannedPages`、`emptyPages`、`scannedRatio`、`textChars`、`charsPerPage`、`imagePages`、`multiColumnPages`、`tablePages`、`complexPages`、`complexRatio`、`encrypted`、`unreadablePages`、`recommended`（`builtin`/`mineru`）、`reason`、逐页 `pageRoutes`。
   - 判定顺序：加密 → 空文档 → 存在不可读页 → 无文本层（扫描/空白）→ 扫描页达到比例 → 文本层过稀 → 复杂版面过半 → 文本层充足走内置。加密 PDF 不进入路由，由服务层报可操作错误。
2. **内置导入器提供只读预检**：`createPdfImporter` 返回 `PdfImporter`（扩展 `Importer`），新增 `preflight(input)`：用 pdfjs 逐页读取文本项、算子列表与规则线，统计字符数、图片数（含图片组/重复/蒙版算子）、规则线表格与多栏版面；单页读取失败记入 `unreadablePages` 而不是中断整本；`PasswordException` 在预检返回 `encrypted: true` 的标记，导入时映射为带“先解除密码”提示的 `IMPORT_PARSE_FAILED`。预检用 `multiColumnLayout` 判定多栏，避免复用 `multiColumnText` 把普通缩进/列表误判为多栏。
3. **端口可选预检**：`PdfParseEngine` 新增可选 `preflight?(input: { path, sha256 })`；`createBuiltinPdfEngine` 在导入器提供 `preflight` 时透出。注入的假引擎没有预检时，`auto` 保持旧策略（探测通过即用 MinerU），保证测试与外部实现兼容。
4. **三档语义**：
   - `builtin`：强制内置解析，不跑预检、永不碰外部进程；
   - `mineru`：强制 MinerU，不跑预检，不可用/未配置/失败直接报 `IMPORT_PARSE_FAILED`；
   - `auto`：先预检，`recommended='builtin'` 时只走内置解析（若存在未达阈值的扫描页，写“内置将跳过 N 页”warning）；`recommended='mineru'` 时整本交给 MinerU，并写预检原因 warning；MinerU 未配置、不可用、解析失败或正文缩水 < 80% 时回退内置并写原因 warning；预检失败时写 warning 并按旧策略继续；预检发现加密 PDF 直接报本地化 `IMPORT_PARSE_FAILED`。
   - 用户覆盖仍走既有 `pdf_engine` 配置（`builtin`/`mineru` 覆盖预检结果）；不新增配置键或 UI 控件。
5. **范围边界**：本 ADR 只做 PDF 整书路由；Vision 原生 OCR 继续用于独立图片文档（ADR 0083 B3），PDF 扫描页不在此方案内栅格化后送 Vision。按页拆分（含 `--pages` 白名单）与 PDF 页渲染留待后续单独评审。
6. **可观测与基准**：`scripts/bench-pdf.mjs` 新增 `--engine preflight`，输出逐样本的预检指标、路由建议与耗时，结果仍按既有 schema 写入；P1-1 实测见 `docs/benchmarks/pdf-engine-ab.md` 新增章节。

## 备选与放弃原因

- **按页路由到 MinerU（选项 B）**：需要改 `mineru_run` argv 白名单、按页段多次调用并合并 Markdown/块/页码，还会引入多进程超时与临时目录清理复杂度；本阶段收益不足以抵消安全契约风险。
- **PDF 扫描页渲染后走 Vision**：需要新增 PDF 栅格化命令与逐页 OCR 合并逻辑，超出选项 A 范围；ADR 0012 仍维持 builtin 不做 OCR 的口径。
- **不改 `auto`、只加预检展示**：无法解决几百页文本书被送 MinerU 的耗时问题；预检必须参与路由才达到 P1-1 目标。
- **用 `multiColumnText` 直接当多栏比例**：实测普通书籍 80%–97% 页面会被误判为多栏，导致所有 PDF 都被路由到 MinerU；改为基于同一水平行分离文本块的 `multiColumnLayout`。

## 后果

- 文本层充足的长书（含 294/465 页样本）`auto` 走内置，耗时约 1.1s/2.0s（仅预检）；扫描/空白、两栏、复杂表格报告整本交给 MinerU。
- 少量扫描页（低于 10%）的混合 PDF 仍走内置并写“将跳过 N 页”warning；需要识别这些页时用户可显式切到 `mineru`。
- 预检会额外读取一遍 PDF（`auto` 档），换来避免整本 MinerU 的耗时；强制 `builtin`/`mineru` 不增加预检开销。
- 不新增 IPC 命令、错误码、配置键或数据格式；`ImportRecord.parser` 与覆盖报告口径不变。
- 已知限制：`auto` 预检推荐内置但内置解析失败时不自动改投 MinerU，错误原样上抛，用户可切到 `mineru` 重试；复杂版面判定只覆盖多栏与规则线表格，未做公式/图表分类。

## 复核

- 复核日期：路由阈值、PDF 解析栈或 MinerU argv 契约变化时
- 复核输入：`pnpm test:unit`、`pnpm test:coverage`、`pnpm bench:pdf --engine preflight`、`docs/benchmarks/pdf-engine-ab.md` 预检章节

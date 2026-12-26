# ADR 0012 · PDF 解析引擎：内置兜底 + 可选外部 MinerU（进程隔离）

- 状态：实施中（2026-12-22；落地清单第 1–5 步基本完成、真实引擎已跑通；默认仍为 `builtin`，`pnpm bench:pdf` 与可分发样本待补）
- 日期：2026-12-22
- 关联：`Prompt.md` 4.1、6.3、6.7、第七节；`Plan.md` M2 验收；`docs/adr/0011-import-gate-recoverable.md`；`docs/benchmarks/pdf-engine-ab.md`

## 背景

CL-045 之后，导入闸门已经做到"识别与转换优先、确认只做兜底"，但 PDF 仍有三类硬缺口，靠继续放宽阈值解决不了：

| 缺口           | 当前实现（`pdf-layout.ts`）                                        | 后果                                                |
| -------------- | ------------------------------------------------------------------ | --------------------------------------------------- |
| 阅读顺序与多栏 | 按 y 排序、多栏时按 x 分栏猜测                                     | 双栏学术 PDF 的段落顺序可能交错；脚注与边注无法归位 |
| 表格结构       | 规则线优先、列对齐次之；同页多表合并成一个区域；合并单元格只写首列 | 复杂表格只能"不丢字"，无法"结构正确"                |
| 扫描件与公式   | 扫描件 `IMPORT_NO_TEXT`；公式按普通文本                            | 扫描 PDF 完全不可用；公式失去语义                   |
| 图片           | 只计数，记 `unreachable`                                           | 图注与图片都无法进入知识库                          |

MinerU（opendatalab）正好覆盖这些能力：版面分析、阅读顺序、表格结构、OCR、公式与图片抽取，并输出带 `page_idx` 与 `bbox` 的 Middle JSON、`structured_content`（含 `header`/`footer` 块）以及 Markdown/HTML 多目标渲染。它支持离线模型与本地 CLI/服务，适合"本机、可选、可回退"的接入方式。但它同时带来 Python 运行时、数百 MB–GB 模型、许可证与遥测问题，不能做默认依赖。

## 决策

1. **外部进程，不内置**：只调用用户自装的 `mineru`/`mineru-kit` 或本机 HTTP 服务；不随应用分发其代码、模型与权重。应用内不复制 MinerU 源码。
2. **两个引擎、三档配置**：`import.pdfEngine: 'builtin' | 'mineru' | 'auto'`。`auto`（v1.1 默认）在探测可用时用 MinerU，否则回退内置；`builtin` 永不调用外部进程；`mineru` 为强制模式，不可用时报错而不是偷偷换引擎。
3. **CLI 优先于服务**：只调用 `mineru-kit parse <原件> --output <临时目录> --format zip`（离线、无端口、无守护进程），解包后读 `markdown.md` 与 `middle_json.json`。`mineru parse` 依赖本地常驻服务，不纳入探测；两种形态共用同一适配层与同一结果映射。
4. **不采信引擎自报的成功**：MinerU 的 Markdown 仍过我们自己的 `countMarkdown`，结构指标另由 Middle JSON 的块/表格统计；两侧不一致时记 `limitations` 与 `warnings`，按现有阈值判 `fail`/`needs-confirmation`，不放宽。
5. **指标只升不降**：MinerU 落地的图片与表格资产必须计入可测指标，`images` 不得再记 `unreachable`；表格行/单元格按引擎表格结构统计，并与其 Markdown 输出交叉校验。引擎测不到的项（例如未识别的表格区域）仍按 6.3.1 记 `unreachable`，不得记 0。
6. **标题与顺序用引擎结果**：标题层级取引擎标题块，不再用字号聚类；段落顺序取引擎阅读顺序。`headings` 源侧=引擎标题块数，输出侧=我们的 ATX 数，两者必须一致才 `pass`。
7. **OCR 只在 MinerU 模式开启**：扫描件在 `mineru`/`auto` 命中时不再直接 `IMPORT_NO_TEXT`；报告必须写页号、`limitations`（OCR 可能误识别）与引擎版本。`builtin` 模式维持原行为。
8. **页眉页脚与删除块用坐标记账**：`removedBlocks.sourceOffset` 在内置模式仍是字符偏移；MinerU 模式改为可选的 `page` + `bbox`（新增字段，见契约），`restoreBlock` 按页插回。反向恢复与逐块确认语义不变。
9. **失败不静默**：`auto` 回退必须写 warning（含原因）；`mineru` 强制模式失败、超时、版本不兼容都报 `IMPORT_PARSE_FAILED`；任何情况下不得用内置结果冒充 MinerU 结果。
10. **可追溯**：`ImportRecord.parser` 记录 `{ id: 'mineru' | 'pdf', version, mode? }`；覆盖报告仍记录来源与 `limitations`；不新增 `NoteMeta` 字段，避免 frontmatter 迁移。
11. **安全与隐私**：子进程固定 argv、不经 shell、只读 `inbox/originals/<sha256>.<ext>`、输出只写 `.touchstone/tmp/mineru/<job-id>/`；单文件超时默认 10 分钟、并发 1；失败清理临时目录；设置 `MINERU_TELEMETRY_DISABLED=1` 并只使用预置离线模型，禁止联网下载。
12. **版本窗口显式**：适配层声明支持的 MinerU 主版本区间（1–4，实测 4.4.6 的 `--format zip` 产物与我们的解析口径一致）；超出区间视为不可用并在设置页给出可操作提示，不尝试"尽力解析"。
13. **切换默认必须过基准**：以 `docs/benchmarks/pdf-engine-ab.md` 的 A/B 结果为准，结构三项与标题不下降、字符不低于内置、阅读顺序逐段一致，才允许把 `auto` 作为默认；否则保留 `builtin` 并继续补样本。
14. **许可隔离**：只做进程调用与结果消费，不链接、不打包、不再分发其权重；用户自行安装并遵守 MinerU 当前许可。若将来要内化其算法，必须另立 ADR 评估许可证传染性与归属。

## 契约（目标签名）

```ts
export type PdfEngineId = 'builtin' | 'mineru';

export interface PdfEngineBlock {
  page: number; // 1 起，与页锚点一致
  bbox: [number, number, number, number];
  type: 'text' | 'heading' | 'table' | 'image' | 'formula' | 'header' | 'footer';
  level?: number; // heading 专用
  text?: string;
}

export interface PdfEngineResult {
  markdown: string;
  blocks: PdfEngineBlock[];
  assets: ImportAsset[];
  source: CoverageCounts;
  warnings: string[];
  limitations: CoverageLimitation[];
  unmeasured: UnmeasuredMetric[];
  engine: { id: PdfEngineId; version: string; mode?: string };
}

export interface PdfParseEngine {
  readonly id: PdfEngineId;
  isAvailable(): Promise<{ available: boolean; version?: string; reason?: string }>;
  parse(input: { path: string; sha256: string; timeoutMs?: number }): Promise<PdfEngineResult>;
}
```

`ImportRecord.parser` 取 `engine` 的 `{ id, version, mode }`；`PdfEngineResult` 不进入 `NoteMeta`，避免 frontmatter 变更。

## 调用与安全细则

| 项目 | 规则                                                                                                   |
| ---- | ------------------------------------------------------------------------------------------------------ |
| 探测 | 依次检查 `TOUCHSTONE_MINERU_BIN`、`PATH` 上的 `mineru-kit`、用户配置的本地服务；记录版本与探测结果     |
| 调用 | 固定 argv，不经 shell；工作目录为临时目录；stdin 不使用；stdout/stderr 只入日志（脱敏，不含正文）      |
| 输入 | 只允许 `inbox/originals/` 下的原件路径；拒绝符号链接、`..`、绝对路径穿越                               |
| 输出 | 只写 `.touchstone/tmp/mineru/<job-id>/`；解析成功后再按现有 `persistAttachments` 规则落 `attachments/` |
| 超时 | 默认 10 分钟/文件；超时杀掉子进程树并清理临时目录；`auto` 记 warning 后回退                            |
| 并发 | 导入仍逐文件串行；不并发拉起多个外部进程                                                               |
| 离线 | 只使用预置模型目录；`MINERU_TELEMETRY_DISABLED=1`；禁止隐式下载模型                                    |
| 取消 | 用户取消导入时杀进程并清理；任务队列记 `failed`/`cancelled`，不留半成品                                |

## 覆盖报告与交叉校验

1. `source.chars`：内置模式沿用现有口径；MinerU 模式取 Middle JSON 文本块与表格单元格文本的可见字符数（公式按 LaTeX 文本计，两侧同口径）。
2. `source.headings`：标题块数；`output.headings`：Markdown ATX 数；不相等即结构缺口，按 6.3.3 判 `fail` 或待确认（有 `limitations` 时）。
3. `source.tables/tableRows/tableCells`：由表格块结构统计（HTML 表格解析 colspan/rowspan；无结构时按 `unreachable`）。
4. `source.images`：图片块数；资产必须落地，否则该指标记 `unreachable` 并说明原因。
5. 交叉校验：用 `countMarkdown(markdown)` 再算一遍；与块统计偏差超过容差（例如表格数不一致）时写 `warnings` + `limitations`，不允许只信一侧。
6. 删除块：`header`/`footer`/页号码块进入 `removedBlocks`，`sourceOffset` 用 `page + bbox` 表达；确认/恢复仍走 `staging-service`。

## 评测与切换门槛

完整协议见 `docs/benchmarks/pdf-engine-ab.md`，这里只定判决：

- 硬门槛（任一不满足即不切换默认）：`tables`/`tableRows`/`tableCells`/`headings` 逐文件不下降；`chars` 不低于内置；金样阅读顺序逐段一致；失败样本必须保留并标注，不许静默剔除。
- 记录值（不作门槛但必须写进结果）：单文件耗时、峰值内存、模型版本、解析模式（pipeline/VLM/flash）、OCR 页数。
- 失败处理：单文件超过 10 分钟或崩溃，`auto` 回退内置并写 warning；基准结果里必须保留该失败记录。

## 否决方案

| 方案                           | 否决原因                                                                |
| ------------------------------ | ----------------------------------------------------------------------- |
| 内置 Python sidecar + 随包模型 | 包体增数 GB；与 G8"一条命令拉起"、bundle 门禁冲突；许可证与升级责任变重 |
| fork MinerU 改源码             | 维护分叉违反"不 fork 外部大件"的既有取向，且许可证传染性最高            |
| 调用云端 MinerU API            | 违反"数据不出本机、首屏不联网"；文档含敏感信息时不可接受                |
| 只放宽阈值/继续加确认按钮      | 已被 CL-045 否证：结构缺失不是用户该背的锅                              |
| 只把 MinerU 当 OCR 用          | 浪费其版面/表格/顺序能力，且扫描件仍无法与结构指标对齐                  |

## 后果

- 正面：PDF 的标题、阅读顺序、表格、图片、扫描件都有可测提升；覆盖报告从"数量守恒"升级到"结构可核对"；引用回跳获得页/坐标锚点。
- 负面：多一个外部依赖与人装步骤；首次安装与模型下载不在应用控制内；不同 MinerU 版本的输出差异需要适配层兜住。
- 风险：许可证理解偏差；外部进程卡死或占满内存；用户机器无 Python/模型导致 `auto` 实际总是回退。以上均通过"可选 + 可探测 + 可回退 + 基准门槛"收敛。

## 已知限制

- 首版只接 PDF；DOCX/PPTX 等 MinerU 支持的格式不在本轮范围（另行评估，需改 4.1 边界）。
- MinerU 的合并单元格还原程度取决于其表格模型，必须用我们的样本实测，ADR 不预设"一定正确"。
- 公式以 LaTeX 文本进入正文；渲染质量与下游 RAG 分词效果需要单独评估。
- 本机 Python 3.15 与 MinerU 要求的 3.10–3.13 不兼容，PoC 需用 `uv` 装 3.12；这属于用户环境前置条件，不写进应用安装器。

## 落地清单（批准后按此顺序）

1. 规格：`Prompt.md` 4.1（非目标改写）、6.3.1/6.3.2（引擎口径）、6.7（本契约）、第七节（A/B 行）；本 ADR 与基准协议定稿。
2. 基准集：`fixtures/import/real/`（可分发/脱敏样本 + 金样）与本机 `.touchstone-bench/`（敏感样本，gitignore）；采集脚本与结果记录。
3. 端口与适配器：`src/ports/pdf-engine.ts`、`src/adapters/importers/mineru/{probe,client,middle-json}.ts`、`src/services/import-service.ts` 引擎选择与记录；本地进程桥（`mineru_probe`/`mineru_run`/`mineru_cleanup` 命令与 `pdf_engine`/`mineru_bin` 配置）已接入（CL-049）。
4. 覆盖报告：`src/kernel/coverage.ts` 支持块级交叉校验；`removedBlocks` 可选 `page/bbox`；UI 展示引擎与缺口。
5. 门禁：`config/quality-gates.json` 增引擎相关开关（默认 `builtin` 直到 A/B 达标）；`docs/06-TESTING.md` 增 A/B 行；ChangeLog 记录每次切换。
6. 达标后：`auto` 成为默认，内置 `pdf-layout.ts` 保留为 fallback；随后再评估 DOCX/PPTX 与公式渲染。

## 待确认

- 首版默认值：`auto` 还是 `builtin`（建议 `auto`，但基准未达标前保持 `builtin`）。
- 模型/引擎安装是否纳入设置页的诊断与引导（建议纳入"诊断"，不替用户安装）。
- 敏感样本是否允许以脱敏形式进入仓库（建议只进可分发子集，其余留在本机目录）。

## 修订（2026-12-24，CL-131）

- MinerU 适配器显式传 `--tier` 与 `--ocr-mode`，配置新增 `mineru_tier`（默认 `standard`）与 `mineru_ocr_mode`（默认 `ocr`），均支持 `TOUCHSTONE_MINERU_TIER` / `TOUCHSTONE_MINERU_OCR_MODE` 覆盖；引擎记录 mode 为实际 `tier/ocrMode`（如 `standard/ocr`），不再固定写 `pipeline`。
- 依据：4.4.6 实测 `physics-philosophy.pdf`（6 页）：默认 `auto` 与 `txt` 均漏掉「想象中的虚构故事」整句（Markdown 6536 字），`--ocr-mode ocr` 找回该句（6388 字，约 34 s）；`--tier advanced` 与 `standard` 输出相同。质量优先下默认 `ocr`，超时相应由 10 分钟放宽到 30 分钟（6 页 OCR 34 s，120 页预计超过 10 分钟）。
- 仍保持默认引擎 `builtin`：A/B 基准未达标前不切默认；本机 `config.toml` 可设 `pdf_engine = "auto"` 启用外部 MinerU，配置错误仍回落 `builtin`。

## 修订（2026-12-24，CL-134）

- `auto` 档新增正文质量护栏：MinerU 成功返回后，用内置引擎读取同一份原件做对照（内置解析只在毫秒到秒级）；若内置正文 ≥ 80 字且 MinerU 正文少于内置的 80%，判为识别缩水并回退内置，warning 写明两边字数与比例。内置解析失败或内置正文过短时保留 MinerU 结果，不把对照失败放大成导入失败。
- 该护栏只拦灾难性缩水，不改变 A/B 基准的 `paragraphOrder` 门槛；默认引擎仍为 `builtin`，`mineru` 强制档不做字数比较。

## 修订（2026-12-24，CL-148）

- 允许显式授权的官方远程解析：新增 `mineru_mode = "official"` 与 `mineru_upload_consent`，经已装 `mineru-kit parse ... --remote` 调用官方 API；未授权不探测、不上传、不静默回退本地，本地失败也不会自动回退云端。详见 ADR 0038。
- 修复 Rust 参数白名单，允许追加 `--tier` / `--ocr-mode` / `--remote` 并真实透传；超时上限由 10 分钟放宽到 30 分钟；默认 OCR 仍为 `ocr`（质量优先），可在「设置 → 导入与解析」改 `auto`/`txt` 或档位。

## 修订（2026-12-26，CL-207）

- 版本探测：Rust `mineru_probe` 返回解析到的版本号（`ProbeOutcome.version` 与纯函数 `parse_version_output`），TS 适配层探测结果带版本，诊断 detail 带 `v版本`，设置页展示版本提示与手动升级提示（不自动下载或联网检查）。
- 支持窗口：MinerU 主版本 1.x–4.x（`MINERU_VERSION_MIN_MAJOR=1`、`MINERU_VERSION_MAX_MAJOR=4`）；低于、高于或无法识别版本号视为不可用并给可操作提示，`auto` 仍按护栏回退内置并写 warning，`mineru` 强制档报错不静默降级。白名单 argv 不变，不新增 IPC 命令。
- 块类型覆盖：`CoverageBlockType` 移入 `src/kernel/coverage.ts` 并新增 `unknown`；覆盖报告新增可选 `blockTypes` 计数，MinerU Middle JSON 映射新块类型，未映射类型归入 `unknown` 并在 `warnings` 写明原始类型与数量（不静默丢）；覆盖报告组件新增「块类型」小节。该字段为追加字段，不破坏旧报告与 6.3.3 阈值。

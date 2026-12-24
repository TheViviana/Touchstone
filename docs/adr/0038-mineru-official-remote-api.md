# ADR 0038 · MinerU 官方远程 API：经 `mineru-kit --remote` 显式授权上传

- 状态：已实施
- 日期：2026-12-24
- 关联：用户要求（了解 MinerU 官方为何快，并为大文件接入官方 API；确认先走 `mineru-kit --remote`）；ADR 0012（外部 PDF 引擎，云端 API 原被否决）、ADR 0036（本地凭据文件）、CL-148

## 背景

用户反馈应用内大文档识别明显慢于 MinerU 官方演示，并提出直接接官方 API。排查发现：

1. 我们默认 `mineru_ocr_mode = ocr`，对文本层 PDF 也强制逐页 OCR；120 页样本实测自动模式约 118 秒，强制 OCR 约 979 秒，且触发旧 10 分钟超时。
2. 应用内 `mineru_run` 的 Rust argv 白名单只接受 6 个固定参数，前端已传 `--tier`/`--ocr-mode` 会被拒绝，Rust 执行器也未透传这两个参数。
3. 本机 `mineru-kit 4.4.6` 已自带官方远程模式：`parse ... --remote [--remote-url]`，API Key 可由环境变量 `MINERU_API_KEY` 读取，上传/轮询/下载 zip 由 CLI 完成，产物格式与本地一致。
4. 官方精准解析 API 单文件上限 200MB、600 页，约 2000 页/日高优先级额度；超出会在云端排队或拒绝。

## 决策

### 1. 修复本地调用的 argv 白名单与超时

- Rust 白名单允许在固定 `parse <input> --output <dir> --format zip` 之后追加 `--tier <flash|basic|standard|advanced>`、`--ocr-mode <auto|txt|ocr>`、以及零参数 `--remote`；仍拒绝 `--api-key`、`--remote-url` 与任意其他参数，不经 shell。
- Rust 执行器 `run_spec` 透传 `tier` 与 `ocr_mode`；超时上限从 10 分钟放宽到 30 分钟，前后端默认值一致（`MINERU_TIMEOUT_MS = 1_800_000`），覆盖强制 OCR 的 120 页文档。

### 2. 本地与官方两种运行方式，官方上传必须显式授权

- 配置新增 `mineru_mode = "local" | "official"` 与 `mineru_upload_consent = true|false`（默认 `local` / `false`）。设置页「导入与解析」提供单选项与授权复选框。
- `config_save` 校验：`mineru_mode = "official"` 且未授权时拒绝保存；手工改配置绕过时，启动装配也不探测外部引擎、不解析，并给出「官方 MinerU API 需要显式确认将文档上传到 mineru.net」，**绝不自动上传，也不静默改走本地解析**。
- 不实现「本地失败自动回退云端」：是否上传文档必须由用户在导入前明确选择，避免敏感文档在失败重试时被意外传出。

### 3. 复用已安装的 `mineru-kit --remote`，Token 走本地凭据文件

- 官方 API 模式追加 `--remote`，使用 CLI 默认官方端点；上传、轮询、下载与解压全部由 mineru-kit 完成，返回的 zip 走现有 `readOutputs`、块统计、覆盖报告与临时目录清理链路，不再单独实现 v4 HTTP 客户端。
- MinerU Token 存应用配置目录 `secrets.json` 的 `mineru_api_key` 字段（与 oMLX Key 同一白名单文件，Unix 权限 0600）；经 `mineru_key_status` / `mineru_key_set` / `mineru_key_clear` 管理，界面只显示状态，不读取明文。
- Rust 在启动远程子进程时清空继承的 `MINERU_API_KEY` 并只注入本地凭据读取到的值；Token 不进入 argv、日志与错误文案。
- 远程解析前检查文件大小：超过 200MB 直接返回可操作错误（不启动子进程、不建临时目录）；600 页与每日额度由官方服务校验，界面提示限制。引擎 mode 记为 `<tier>/<ocr>/remote`，导入记录可追溯。

### 4. 本地默认仍质量优先，不偷偷改 OCR 默认值

- 保留默认 `ocr`（CL-131 实测文本层 PDF 的 `auto`/`txt` 会漏句），但在设置页明确说明文本层 PDF 选 `auto/txt` 更快，并允许选择 `flash/basic/standard/advanced` 档位；是否把默认改为 `auto` 需以 120 页样本的 A/B 质量复测为准，不在本次顺手更改。
- 官方 API 是处理大文档/本机算力不足的显式路径；本地解析仍是默认且离线优先。

## 否决的方案

- **Rust 直连官方 v4 HTTP API**：需要自行实现批量上传、轮询、限流、下载、重试与异步任务恢复，且当前机器已安装 `mineru-kit` 提供 `--remote`；本轮复用 CLI 风险更低、产物一致。若未来要求不依赖本地安装，再评估独立适配器。
- **自动从本地回退到官方 API**：违反数据不出本机的默认前提，可能在失败重试中上传整份文档；必须显式选择并授权。
- **把 Token 传给 `--api-key`**：会出现在进程 argv 中，其他本机进程可读；改用环境变量注入且清除继承值。
- **强制把默认 OCR 改为 `auto` 提速**：已知会丢句；先保留质量口径，通过设置项与大文件官方 API 解决慢的问题。
- **在应用内放宽 10 分钟超时但不修参数白名单**：参数错误会让 MinerU 根本无法在应用内运行，单纯加超时无效。

## 后果与验证

- `src/adapters/importers/mineru/client.ts`：`mineruParseArgs` 支持 `tier/ocrMode/remote`，远程模式前检查 200MB，`mode` 追加 `/remote`；新增单测覆盖远程参数、超限拒绝与模式标识。
- `src-tauri/src/mineru.rs`：白名单接受并传递 `--tier`/`--ocr-mode`/`--remote`，远程时从本地凭据注入 `MINERU_API_KEY`；新增 Rust 测试覆盖参数白名单、拒绝 `--api-key`/`--remote-url`、远程密钥注入与缺 Key 错误、30 分钟超时与上限。
- `src/adapters/tauri/pdf-engines.ts` 与应用设置页：读取 `mineru_mode` / `mineru_upload_consent` / `mineru_bin` / 档位 / OCR 模式；未授权的 official 不探测不解析；设置页展示官方 API 限制与 Key 状态。
- 已知限制：真实官方远程调用未在自动化测试中执行（需要用户 Token 与网络，且会上传文档）；上线前需用户用自己的 Token 做一次小文件手动验证，并确认 200MB 大小探测在 Tauri 侧可用。MinerU 升级到不支持 `--remote` 的版本时会在探测/执行阶段报错并在界面提示。

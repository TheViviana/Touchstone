# ADR 0026 · run_job 命令白名单与最小 CSP

- 状态：已接受
- 日期：2026-12-23
- 关联：`Prompt.md` §六 6.6 / 6.7、ADR 0009（任务队列）、ADR 0012（外部引擎）、`docs/02-MODULES.md` 三、8
- 备注：编号 0018 已被 ADR 0018（右栏全高审核台）占用，本条顺延为 0026

## 背景

`run_job` 是 WebView 唯一能把外部进程拉起来的 IPC 入口。它把前端给的 `command` 与 `args` 直接交给 `jobs::run_program`，没有任何白名单；同一个文件里已经有 `mineru_run` 的固定 argv 校验，两条路径的安全水位不一致。`tauri.conf.json` 的 `security.csp` 为 `null`，WebView 对注入内容没有任何资源加载约束。

现实攻击面：Markdown 渲染层的 HTML 白名单与 KaTeX `trust: false` 仍是第一道防线，但只要出现一次 XSS（渲染层疏漏、恶意附件、注入的面板），脚本就能通过 `invoke('run_job', { command: '/bin/sh', args: ['-c', ...] })` 拿到本机任意命令执行，一条路径直接抵掉六层分层的全部约束。

## 决策

### 1. `run_job` 只接受索引重建这一种固定形态

新增 `src-tauri/src/job_guard.rs`（`jobs.rs` 已 519 行，不再往里塞逻辑），`commands::jobs::run_job` 在 `spawn_blocking` 内先调用 `validate_run_job(root, command, args, config)`，通过后才交给 `run_program`。

允许的唯一 argv：

```
<python> <rag_tools_dir>/index_build.py \
  --docs-dir <workspace>/custom-documents \
  --out <workspace>/.touchstone/rag/chunks.jsonl \
  --manifest <workspace>/.touchstone/rag/chunks.jsonl.manifest.json
```

- 解释器：`config.rag_python`（默认 `python3`）或字面量 `python3`；其余（`/bin/sh`、`/usr/bin/python3`、`python`）一律拒。
- 脚本：规范化后必须等于 `rag_tools_dir/index_build.py`；`rag_tools_dir` 必须由配置显式提供（2026-12-24 修订：不再回落到个人路径旧默认值）。
- 三处工作区路径：规范化后必须**等于**工作区内的固定位置（不是「以…开头」）；`--out` 指向工作区外、`..` 穿越、绝对路径逃逸都拒。
- 参数段数必须恰为 7，顺序必须恰为 `--docs-dir` / `--out` / `--manifest`。
- 任何不匹配返回 `STATE_INVALID`，不降级、不猜测、不「只警告」。

### 2. 规范化比对，而不是字符串比对

`custom-documents`、`.touchstone/rag/` 首次重建时可能还不存在，macOS 上工作区路径还可能经 `/var` → `/private/var` 重定向。守卫用「最长已存在祖先 `canonicalize` + 拼回缺失段」的纯函数 `normalize` 做比对，两侧同样处理，既不受符号链接影响，也不因为文件尚未创建而误拒；守卫是只读的，不创建任何目录。

### 3. 最小 CSP

`tauri.conf.json` 的 `security.csp` 从 `null` 改为：

```
default-src 'self'; script-src 'self';
style-src 'self' 'unsafe-inline';
img-src 'self' asset: http://asset.localhost blob: data: https: http:;
font-src 'self' data:;
connect-src 'self' ipc: http://ipc.localhost http://127.0.0.1:8010 http://127.0.0.1:8000 https://translate.googleapis.com https://api.mymemory.translated.net;
object-src 'none'; base-uri 'self'; frame-ancestors 'none'
```

- `style-src 'unsafe-inline'`：KaTeX 与代码高亮输出内联 `style`，React 亦用 style 属性；去掉会直接打散公式。
- `img-src` 放开 `https:` / `http:`：笔记正文允许引用网络图片，这是产品行为而非漏洞；`asset:` 与 `http://asset.localhost` 是 Tauri 资源协议的 macOS / Windows 两种形态，`blob:` 给阅读区图片缓存，`data:` 给内联小图。
- `connect-src` 只开 `ipc:` 与 `http://ipc.localhost`（Tauri 2 IPC 的两种形态）、两个本机服务端口，以及联网翻译的两个公开端点（`translate.googleapis.com`、`api.mymemory.translated.net`，见文末修订）；不开 `*`、不开 `ws:`。
- `script-src 'self'`：不引入 `unsafe-eval`/`unsafe-inline`。

## 关键约束：地址可配置时 CSP 必须同步

`rag_url` / `llm_url` 可经 `config.toml` 与 `TOUCHSTONE_RAG_URL` / `TOUCHSTONE_LLM_URL` 改动（F2），但 CSP 是编译期写进 `tauri.conf.json` 的静态字符串。当前把两个本机端口固定写进 `connect-src`，含义是：

- 改端口/改远端地址的用户，必须同时改 `src-tauri/tauri.conf.json` 并重新构建；只改配置不改 CSP，请求会被 WebView 直接拦掉（表现为问答与发布预检全部失败，且控制台报 CSP 违规）。
- 不采用「运行时按配置生成 CSP」：Tauri 2 的 CSP 在构建期注入，运行时改写需要自定义协议处理器，收益不抵复杂度；也不采用 `connect-src *`，那等于放弃这一层。

## 关键约束：解释器/脚本目录只有两条来源

守卫只读**运行时**配置：`config.toml` 与 `TOUCHSTONE_RAG_TOOLS` / `TOUCHSTONE_PYTHON` 环境变量。构建期注入的 `VITE_TOUCHSTONE_RAG_TOOLS` / `VITE_TOUCHSTONE_PYTHON` 只影响前端，Rust 读取不到——用它们覆盖重建命令会让前端送出的 argv 与守卫预期不一致，`run_job` 直接 `STATE_INVALID`。需要换脚本目录或解释器时，请改 `config.toml` 或运行时环境变量，不要只用 `VITE_*`。

## 否决的方案

- **在 `jobs.rs` 里加判断**：该文件已 519 行，且队列写入逻辑与进程启动逻辑混在一起后更难单测；独立模块才能用 tempdir 直接单测 argv。
- **用正则/前缀匹配脚本路径**：前缀匹配放过 `.../tools-evil/index_build.py`；规范化后等值比对更严格也更好解释。
- **保留 `csp: null`，只做命令白名单**：命令白名单挡的是「已经拿到 IPC」的攻击者，CSP 挡的是「还没拿到 IPC」的注入面，两者互补。
- **CSP 加 `'unsafe-eval'` 让 Vite 开发模式更省事**：生产构建不需要 eval；开发期的 CSP 由 Vite devServer 自己的响应头决定，不靠这条配置。

## 后果

- `run_job` 的调用方只剩「索引重建」；将来若要跑第二种外部进程（如翻译批处理），必须新增一条显式白名单分支并补反例测试，不能复用这条。
- 前端若改动重建 argv（例如新增 `--live` 参数），守卫会直接拒；改动必须同时改 `src/adapters/rag/maintenance.ts`、`job_guard.rs` 与本 ADR。
- `docs/02-MODULES.md` 三、8 补一句「`run_job` 只接受白名单固定形态」。
- 新增 7 条 Rust 单测（合法形态、配置解释器、其它可执行文件、`-c` 与外部脚本、工作区外路径与穿越、段数/顺序、空工具目录回落），全部留在 `job_guard.rs` 内，不新增测试依赖。
- 不新增运行时依赖；`tauri.conf.json` 只改 `security.csp` 一项。

## 验证

### 自动化

- `pnpm check:rust`：`cargo fmt --check`、`cargo clippy --all-targets -D warnings`、`cargo test` 全通过；Rust 用例 63 → 70（新增 7 条守卫用例）。
- `pnpm check`：19 步全绿。

### `pnpm tauri dev` 真机冒烟（2026-12-23 22:00–22:08）

工作区用 `TOUCHSTONE_WORKSPACE=/tmp/ts-f4-smoke`，不触碰真实库。CSP 生效后逐项结果：

| 项目                                               | 结果                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 启动与整窗渲染                                     | 通过：窗口正常出三栏（知识库 / 编辑区 / 审核台），无白屏、无 CSP 报错                                                                                                                                                                                                                                                                                          |
| IPC（`fs_list` / `fs_read_text` / `write_atomic`） | 通过：重启后磁盘上手工放入的 `library/smoke-math.md` 被正确列出与打开                                                                                                                                                                                                                                                                                          |
| 公式与代码高亮                                     | 通过：行内 `$E = mc^2$` 与块级积分式由 KaTeX 正常排版（`style-src 'unsafe-inline'` 生效），`ts` 代码块语法高亮正常                                                                                                                                                                                                                                             |
| `data:` 图片                                       | 通过：正文内联 data URI 图片正常显示                                                                                                                                                                                                                                                                                                                           |
| 导入 Markdown                                      | 通过：系统选择框导入一页 Markdown，覆盖报告 8 项均 100%，无警告                                                                                                                                                                                                                                                                                                |
| 进入审核                                           | 通过：`staging/` 清空、笔记落到 `library/`、状态变「已审核」                                                                                                                                                                                                                                                                                                   |
| 发布（→ `run_job`）                                | **重建成功**：`custom-documents/kb-*.json` 写出、`run_job` 被守卫放行、`index_build.py` 真实执行并产出 `.touchstone/rag/chunks.jsonl`（11228 B）与 manifest（1 chunk，`bge-m3-mlx-4bit`）。随后的「校验 /docs」失败，因为本机 RAG2 桥读的是它自己的生产索引、而不是临时工作区的索引，于是走到 F5 的 `RAG_ROLLBACK_FAILED` 分支——这是环境拼接导致，不是守卫问题 |
| 问答（`/ask`）                                     | 未完成：oMLX 8000 要求 API Key（`LLM_AUTH_FAILED`），Keychain 属 M4；手工步骤：在 Keychain 配好 oMLX Key 后重跑发布与问答                                                                                                                                                                                                                                      |

另：第一轮发布用默认 `llm_url` 时在预检就被 `LLM_AUTH_FAILED` 拦下，未写入任何文件——这次也顺带验证了「预检失败不落盘」。

## 修订 · 2026-12-23 · 联网翻译的两个外部端点补进 `connect-src`（CL-107）

- 背景：CL-098 的联网翻译在 `src/adapters/translate/online.ts` 里写死 `https://translate.googleapis.com` 与 `https://api.mymemory.translated.net`，CSP 生效后桌面端两次 `fetch` 都被 WebView 拦截；E2E 跑在无 CSP 的 `vite preview` 上、并用 `page.route` 截请求，所以没有暴露。
- 决定：`connect-src` 增加上述两个 origin（只到 origin，不放开 `https:` 通配）；不改「静态 CSP」这一前提，也不加 `unsafe-eval`。
- 防再犯：`tests/config/tauri-config.test.ts` 新增契约测试——扫描 `src/**` 非测试文件里的 `http(s)://` 字面量（跳过注释行与 RFC 2606 `.invalid` 占位域），要求每个 origin 都出现在 `connect-src`；联网翻译两个端点单独断言在列。
- 影响：以后新增任何外网地址（新的翻译源、更新检查等）若没登记进 CSP，`pnpm test:unit` 直接红；`rag_url` / `llm_url` 改端口的约束不变。

## 修订 · 2026-12-24 · 「地址可配置时 CSP 必须同步」约束由 ADR 0028 取代（方案已定，尚未实施）

- 问题：本 ADR「关键约束」承认「改端口必须同时改 `tauri.conf.json` 并重建」，但实际使用中改 `rag_url` / `llm_url` 后请求被 WebView 按 CSP 拦掉，前端只报「无法连接 RAG / oMLX 不可用」，用户难以定位（`docs/reviews/2026-12-24-audit.md` #2）。
- 决定：采纳 ADR 0028——外部 HTTP 请求整体下沉 Rust 受约束命令，`connect-src` 收敛为 `'self' ipc: http://ipc.localhost`，本 ADR 关于「CSP 必须与可配置地址同步」的约束随之失效；`run_job` 白名单、其余 CSP 项（`script-src 'self'`、`style-src 'unsafe-inline'`、`img-src`、`object-src 'none'` 等）继续有效。
- 实施状态：已实施（CL-120，ADR 0028）——`tauri.conf.json` 的 `connect-src` 已收敛为 `'self' ipc: http://ipc.localhost`，上面 CL-107 列出的外部端点仅作历史记录；`run_job` 白名单与其余 CSP 项不变。

## 修订 · 2026-12-24 · 移除个人路径 legacy 默认（CL-122，F9）

- 原决策中 `rag_tools_dir` 留空回落到个人路径旧默认值的条款作废：`config.rs` 仍以空串表示未配置，`job_guard::validate_run_job` 直接返回 `STATE_INVALID` 并提示在 `config.toml` 设置 `rag_tools_dir` 或环境变量 `TOUCHSTONE_RAG_TOOLS`。
- `src/adapters/tauri/app-config.ts` 的 `LEGACY_ENDPOINTS.ragToolsDir` 改为空串，不再内置个人机器路径；`scripts/test-smoke-isolated.mjs` 同样要求显式设置 `TOUCHSTONE_RAG_TOOLS`。
- 白名单校验顺序与固定 argv 契约不变；仅默认值来源改变。

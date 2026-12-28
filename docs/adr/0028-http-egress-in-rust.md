# ADR 0028 · 外部 HTTP 请求下沉 Rust：网络出口收口与 CSP 收敛

- 状态：已实施
- 日期：2026-12-24
- 关联：`docs/reviews/2026-12-24-audit.md` #2、ADR 0026（最小 CSP，修订其「地址可配置时 CSP 必须同步」约束）、ADR 0023 / ADR 0025（翻译）、`docs/02-MODULES.md` 三

## 背景

桌面端当前所有出网请求都在 WebView 里走 `globalThis.fetch`：

- RAG2 桥：`src/adapters/rag/rag2.ts`（`/health`、`/docs`、`/search`、`/ask` 非流式与 SSE 流式、`/reload`、`/feedback`），由 `src/adapters/rag/maintenance.ts` 的 bridge 转接给发布链路。
- oMLX：`src/adapters/llm/omlx.ts`（`probe` / `chat` / `stream`），`src/adapters/llm/translate-chat.ts` 复用它做 AI 翻译。
- 联网翻译：`src/adapters/translate/online.ts` 直连 `https://translate.googleapis.com` 与 `https://api.mymemory.translated.net`。

服务地址是可配置的：`config.toml`、`TOUCHSTONE_RAG_URL` / `TOUCHSTONE_LLM_URL` 与构建期 `VITE_TOUCHSTONE_*` 都能改 `rag_url` / `llm_url`（`src-tauri/src/config.rs`、`src/adapters/tauri/app-config.ts`）。但 `src-tauri/tauri.conf.json` 的 `security.csp.connect-src` 是构建期写死的静态字符串，只列了 `http://127.0.0.1:8010`、`http://127.0.0.1:8000` 与联网翻译两个 origin（ADR 0026 及其 2026-12-23 修订）。

结果是：用户把 `rag_url` 改成别的端口或主机后，WebView 直接按 CSP 拦掉 `fetch`，前端只能看到「无法连接 RAG / oMLX 不可用」这类网络错误，控制台才是 CSP 违规；浏览器预览与 E2E 没有 CSP，`tests/config/tauri-config.test.ts` 只核对源码字面量是否在 CSP 里，测不出这条断层（见 `docs/reviews/2026-12-24-audit.md` #2）。

附带问题：M4 要把 oMLX API Key 放进 Keychain。只要请求仍在 WebView 发起，Key 就必须进入页面上下文。

## 决策

把「外部 HTTP 出口」整体移到 Rust 侧：WebView 只保留 Tauri IPC，不再直接 `fetch` 任何外部地址；`connect-src` 收敛为 `'self' ipc: http://ipc.localhost`。

### 1. 领域命令，而不是通用 HTTP 代理

新增 `src-tauri/src/http_egress.rs`（独立模块，不塞进 `jobs.rs`）与 `src-tauri/src/commands/http.rs`，按域暴露窄命令，**禁止**通用 `http_request(url, ...)`：

| 命令              | 方法 / 路径                                                                                                 | 来源约束                                              |
| ----------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `rag_http`        | `GET /health`、`GET /docs`、`POST /search`、`POST /ask`（`stream:false`）、`POST /reload`、`POST /feedback` | base 只取 `config.rag_url`；路径必须命中固定枚举      |
| `rag_ask_stream`  | `POST /ask`（SSE）                                                                                          | 同上；事件经 Tauri `Channel` 回推                     |
| `llm_http`        | `POST /v1/chat/completions`（`stream:false`）                                                               | base 只取 `config.llm_url`                            |
| `llm_chat_stream` | `POST /v1/chat/completions`（`stream:true`）                                                                | 同上；delta 经 `Channel` 回推                         |
| `translate_http`  | Google / MyMemory 两个固定 HTTPS 端点                                                                       | URL 由 Rust 枚举构造，前端只传文本、语言码与 provider |
| `http_cancel`     | —                                                                                                           | 按 `request_id` 取消在途请求                          |

- 所有命令在 Rust 内 `config::load_or_create()` 重新读取地址，**不接受前端传入的 base URL**（与 `job_guard.rs` 同一原则：不信任 WebView 送来的地址与路径）。
- 用 `reqwest::Url` 拼接后校验 scheme ∈ {http, https}、path 等于枚举值、无意外查询串；`/search` 等只收白名单参数。
- 不引入通用 SSRF 代理面：即便发生 XSS，攻击者也只能打到配置里已有的 RAG / oMLX / 翻译端点，不能扫描本机其它端口或外网。
- 翻译 endpoint host 白名单写进 Rust 常量；将来新增第三家翻译源必须改 `http_egress.rs` 并补反例测试。

### 2. 传输、流式、取消与错误映射

- 新增依赖 `reqwest`（`rustls-tls` 不依赖系统 OpenSSL、`json`、`stream`）与 `futures-util`；不引 `tauri-plugin-http`（见否决方案）。
- 超时：普通请求 RAG 5s、oMLX / 翻译 30s；流式 RAG 120s、oMLX 30s，与前端现有 `timeoutMs` / `streamTimeoutMs` 常量一致。实施时把这组常量收口到 Rust 单一来源，前端不再各写一份。
- 错误语义沿用前端既有映射，不新增错误码：Rust 返回 `{ status, content_type, body | channel }` 原始结果与传输层错误；连接失败 / 超时 / 非 2xx → `RAG_UNAVAILABLE` / `LLM_UNAVAILABLE`、401/403 → `LLM_AUTH_FAILED`、非法 JSON → `RAG_VERIFY_FAILED`、取消保持现有 `ABORTED` / `LLM_STREAM_ABORTED` / `CANCELLED` 语义。映射留在现有 TS 适配器里（单测不动）。
- 流式：用 Tauri v2 `tauri::ipc::Channel` 按 chunk 转发原始字节或已切好的 SSE 帧；**SSE 帧解析、`\r\n` 归一化、`delta` 累积与 `done` 兜底仍留在 TypeScript**（`readFrames` / `readStream` 已有多条单测），Rust 只做转发与背压，避免两份协议实现。
- 取消：每个请求一个 `request_id`（`uuid`），Rust 侧 `Mutex<HashMap<String, CancellationToken>>` 持有取消句柄；`http_cancel(request_id)` 触发取消并在命令结束时清理表项；前端 `AbortSignal` 转发到 `http_cancel`。
- 响应上限：普通 JSON 16 MiB；流式整段 8 MiB（防误配端点吐无穷流把内存打满）。

### 3. 分层与端口不动，只换适配器装配

- 端口（`src/ports`）形状不变，services 层零改动：`OnlineTranslatePort`、`TranslateChatPort`、`Rag2Adapter` 与 `maintenance.ts` 的 bridge 全部沿用。
- 新增 Tauri 适配器 `src/adapters/tauri/http-bridge.ts`：实现 `FetchLike`（`(input, init) => Promise<Response>`），把方法 + 路径映射到上表的受约束命令，再把结果还原成标准 `Response`（流式用 `ReadableStream` 包装 Channel 事件，`AbortSignal` → `http_cancel`）。三个既有适配器通过已有的 `options.fetch` 注入点接入，解析逻辑、错误映射与 60+ 现有单测原样复用。
- 浏览器预览（无 `__TAURI_INTERNALS__`）保持 `globalThis.fetch`：E2E 假宿主、`vite preview` 与 `tests/wiring` 不受影响；仅 `src/main.tsx` 的 `isTauri` 分支改用桥接 fetch。
- Rust 单测留在 `http_egress.rs` 的 `#[cfg(test)]`：路径枚举、外部 host / 相对 URL / 查询串注入被拒、取消表清理、上限判定；不新增测试依赖。

### 4. CSP 与契约测试

- `tauri.conf.json` 的 `connect-src` 删掉 `http://127.0.0.1:8010`、`http://127.0.0.1:8000`、`https://translate.googleapis.com`、`https://api.mymemory.translated.net`，只留 `'self' ipc: http://ipc.localhost`。
- `tests/config/tauri-config.test.ts` 改方向：不再要求「源码字面量 origin ∈ CSP」，改为断言 `connect-src` 恰为 IPC 三项，并扫描 `src/**` 非测试文件禁止出现直接 `fetch(`（浏览器预览回落在单独文件内白名单放行一次）。
- `gate:ipc` 继续保证前端 `invoke` 的命令名都在 `lib.rs` 的 `generate_handler!` 注册；新增命令时按既有流程补 `tests/config/tauri-config.test.ts` 与桥接单测。
- ADR 0026 的「关键约束：地址可配置时 CSP 必须同步」由本 ADR 取代（ADR 0026 文末补修订）；`job_guard` / `run_job` 白名单不变。

## 否决的方案

- **把 CSP 放开到 `http://127.0.0.1:*` 或 `connect-src *`**：能救本机改端口，但改远端 https 地址仍失败，且扩大 WebView 网络面（XSS 后可扫本机端口），也解决不了 API Key 进入页面上下文的问题。
- **运行时按配置生成 CSP / 自定义协议处理器**：Tauri 2 的 CSP 构建期注入，改造成本高于把出口搬到 Rust（ADR 0026 已否决一次）。
- **`tauri-plugin-http`**：请求仍由 WebView 发起，权限 scope 是能力配置里的静态 URL 模式，改端口同样要改配置重建；流式 SSE 的取消与背压也不如自定义 Channel 直接。
- **Rust 侧做通用 `http_request` 代理**：把白名单守卫退化成开放代理，XSS 后可直接打任意 URL，违背 ADR 0026 的最小权限原则。
- **Rust 侧重写 SSE / OpenAI 流解析**：TS 侧已有完整单测（`rag2.test.ts`、`omlx.test.ts`），重写等于双份实现与双份测试。

## 后果

- 收益：改 `rag_url` / `llm_url`（换端口、换主机、https）只改配置即生效，不需要重建应用；`connect-src` 收敛到 IPC 自身；后续 API Key 可留在 Rust / Keychain，不进入页面上下文；CORS 问题一并消失。
- 成本：新增 `reqwest` + `futures-util` 两个 Rust 依赖，`cargo build` 时间与二进制体积略增；`gate:license` 目前只覆盖 npm 依赖，实施时要人工核对 `cargo tree` 的许可证（或顺手补 `cargo deny` 门禁）。
- 实施步骤（按序，每步跑 `pnpm check` + `pnpm check:rust`）：
  1. Rust：`http_egress.rs` + `commands/http.rs` + `lib.rs` 注册 + 模块内单测（白名单、取消、超时、上限）。
  2. TS：`src/adapters/tauri/http-bridge.ts` + 单测（假 `invoke` / 假 Channel 覆盖 JSON、SSE、取消、非 2xx、超时）。
  3. `src/main.tsx` 的 `isTauri` 分支用桥接 fetch 装配 `createRag2Adapter` / `createOmlxAdapter` / `createOnlineTranslate`；浏览器分支不动。
  4. `tauri.conf.json` 收 `connect-src`，改 `tests/config/tauri-config.test.ts`；ADR 0026 与 `docs/10-TROUBLESHOOTING.md` 同步。
  5. 真机冒烟（`pnpm tauri dev`：问答流式、发布预检、联网翻译、取消），并改一次 `rag_url` 端口验证「改配置即生效」。
- 文档：`docs/02-MODULES.md` 补一句「WebView 不出网，外网请求只经 Rust 命令」；`docs/10-TROUBLESHOOTING.md` 的「CSP 未拦外网源」排查项在实施后改为历史说明。

## 验证（方案期）

- 现状证据见 `docs/reviews/2026-12-24-audit.md` #2：`src-tauri/tauri.conf.json` 的 `connect-src` 与 `src-tauri/src/config.rs`、`src/adapters/tauri/app-config.ts` 的可配置地址不一致；`tests/config/tauri-config.test.ts` 的契约只检查源码字面量。
- 本 ADR 为设计决策，未改代码；实施时逐项补 Rust / TS 契约测试与真机冒烟记录，并记入 `docs/ChangeLog.md`。

## 实施记录 · 2026-12-24（CL-120）

- 状态：已实施（`docs/reviews/2026-12-24-audit.md` F2 关闭）。
- Rust：`src-tauri/src/http_egress.rs` 收口超时/上限常量、URL 与 RAG 路径白名单、JSON 请求体校验、翻译端点枚举构造、`EgressState` 取消表（含取消早于登记的墓碑）、普通请求大小与超时、流式 Channel 分片转发与空闲超时、可中断包装；`src-tauri/src/commands/http.rs` 暴露 `rag_http` / `rag_ask_stream` / `llm_http` / `llm_chat_stream` / `translate_http` / `http_cancel`，命令内经 `config::load_or_create()` 读取 `rag_url` / `llm_url`；`src-tauri/src/lib.rs` 注册 6 个命令（`gate:ipc`：32 commands，0 unmatched）。新增依赖 `reqwest 0.13`（rustls/json/stream）、`futures-util 0.3`、`tokio 1(time)`。
- TS：`src/adapters/tauri/http-bridge.ts` 实现 `FetchLike`，按 URL 路径/主机映射到受约束命令，流式用 `ReadableStream` 包装 Channel 帧，`AbortSignal` 与流取消转发 `http_cancel`；`src/adapters/index.ts` 导出、`src/main.tsx` 仅在 `isTauri` 分支注入 `createRag2Adapter` / `createOmlxAdapter` / `createOnlineTranslate` / `createTranslateChat`，浏览器预览仍用原生 `fetch`。
- CSP 与契约：`src-tauri/tauri.conf.json` 的 `connect-src` 收敛为 `'self' ipc: http://ipc.localhost`；`tests/config/tauri-config.test.ts` 断言恰为三项并扫描 `src/**` 非测试文件禁止直接 `fetch(`（仅三个既有适配器白名单放行），同时断言 `main.tsx` 的 `isTauri ? createTauriHttpFetch() : undefined` 装配。
- 与方案的偏差：TS 适配器保留 `AbortController` 超时计时器，用于浏览器预览回落（无 Rust 桥）与统一取消语义；桌面端同时受 Rust 侧硬超时约束，两边数值与本节常量一致（RAG 5s / 流 120s、oMLX 30s / 流 30s、翻译 30s）。
- 测试：Rust `http_egress` 模块 26 条（`tests.rs` + `tests/extra.rs`，含本地 `TcpListener` 假 HTTP 服务往返、401 保留、上限、发送/读取/空闲超时、流式分片与断流、取消在途、墓碑与锁中毒）；TS `http-bridge.test.ts` 18 条（分类、JSON 往返、非 2xx/304/非法状态、流式 headers/chunk/done/error、取消、Channel 真实工厂、Response 构造失败）。

## 修订 · 2026-12-28 · 回环地址绕过系统代理（CL-290）

- 背景：本机 macOS 系统代理为 `127.0.0.1:1082`，例外列表含 `localhost` 但不含 `127.0.0.1`；`Client::builder()` 未做代理处理，`cargo test --locked` 中两条请求关闭端口 `127.0.0.1:1` 的传输错误用例拿到代理返回的 `503` 而失败。
- 决策：`src-tauri/src/http_egress/client.rs` 新增 `is_loopback_url(&str) -> bool` 与 `client_for(url: &str) -> &'static Client`：主机为 `127.0.0.1`（及回环网段）、`::1`、`localhost`（大小写与端口/路径不敏感）时选用 `.no_proxy()` 客户端；非回环目标沿用原 builder（连接超时 10s、`redirect::Policy::none()`、遵守系统代理）。两个客户端各自用 `OnceLock` 缓存。移除原 `client()`，所有请求构造函数按实际 URL 内部选择客户端，调用方不再显式传入 `Client`。
- 取舍：不全局一刀切 `.no_proxy()`——远程模型/翻译端点仍遵循系统代理，用户在需要代理的网络里访问远端服务不受影响；回环模型/RAG 请求显式绕过，不再依赖 `NO_PROXY` 环境变量。
- 影响：白名单、重定向禁用、超时与体积上限语义不变；`docs/10-TROUBLESHOOTING.md` 补充排障说明。回归锚点：`http_egress::tests::extra::loopback_urls_are_detected_for_proxy_bypass`（纯函数正反例）与既有两条闭端口用例 `transport_errors_map_to_transport_and_timeout`、`media_send_rejects_oversize_binary_and_maps_transport_errors`（不设 `NO_PROXY`、系统代理开启时通过）。

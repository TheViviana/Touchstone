# ADR 0030 · oMLX API Key 只存系统钥匙串，Rust 按请求注入鉴权头

> 2026-12-24 修订：本 ADR 的存储方案已由 [ADR 0036](./0036-local-credential-file.md) 取代；IPC 只写不读与 Rust 注入鉴权头的约束保留。

- 状态：已取代（2026-12-24，由 ADR 0036 改为应用配置目录本地凭据文件）
- 日期：2026-12-24
- 关联：ADR 0028（外部 HTTP 请求下沉 Rust）、`Prompt.md` 8.5 M4、`Plan.md` M4 验收第 1 条、CL-130

## 背景

本机 oMLX（默认 `http://127.0.0.1:8000`）的 `/v1/chat/completions` 要求 `Authorization: Bearer <key>`，无 Key 返回 401，前端 AI 翻译、发布预检与后续 AI 写作都会得到 `LLM_AUTH_FAILED`。`src-tauri/src/config.rs` 已约定密钥不写入 `config.toml`、统一存 Keychain，但尚未实现；`docs/02-MODULES.md` 要求 Keychain 接入前先立 ADR。

ADR 0028 已把全部外部 HTTP 请求下沉 Rust，因此 Key 不需要进入 WebView：Rust 读 Keychain 后直接给请求加头即可，比「把 Key 发给页面再放进 fetch headers」更小暴露面。数据与设置分流：服务地址、工作区仍只由 `config.toml` / `TOUCHSTONE_*` 管理（方向 A，不扩成可编辑配置面板）；设置浮层只增加「模型与密钥」分区，承接规格里唯一允许进界面的密钥。

## 决策

### 1. 存储：系统钥匙串，不落盘明文

- 新增依赖 `keyring 4`（`v1` 特性）：macOS 使用 Keychain Services，Windows 使用 Credential Manager，Linux 使用 Secret Service。
- 固定服务名 `com.touchstone.app`、账户名 `omlx-api-key`，只存这一条 oMLX Key；不读取其他条目。
- 保存前 `trim()`，拒绝空串、含控制字符（含换行）与超过 4096 字节的值；删除不存在的条目视为成功（幂等）。
- Key 不写 `config.toml`、不写 `state.db`、不写 `localStorage`，日志与错误消息不回显 Key 内容。

### 2. IPC：只暴露状态与写操作，永不回传 Key

新增三个只做最小动作的 Rust 命令（`src-tauri/src/commands/secrets.rs`）：

| 命令             | 返回   | 说明                                  |
| ---------------- | ------ | ------------------------------------- |
| `llm_key_status` | `bool` | 只回答「是否已配置」，不返回 Key 本身 |
| `llm_key_set`    | `()`   | 校验后写入系统钥匙串                  |
| `llm_key_clear`  | `()`   | 删除条目，重复删除不报错              |

- 系统钥匙串不可用或读写失败统一映射为既有错误码 `LLM_AUTH_FAILED`（消息说明「无法访问系统钥匙串」），不新增错误码、不改 `ERROR_CODES` 与发布预检的错误分支。
- 未配置 Key 时，`llm_http` / `llm_chat_stream` 在发请求前就返回 `LLM_AUTH_FAILED`（「尚未配置 oMLX API Key，请先在设置中保存」），不发无意义的空头请求；已配置时由 `http_egress::llm_request` 加 `Authorization: Bearer <key>`。

### 3. 前端：设置分区与禁用提示

- 端口 `SecretStore`（`src/ports/secrets.ts`）：`hasLlmKey()`、`setLlmKey(key)`、`clearLlmKey()`；Tauri 适配器调上述命令，浏览器预览无宿主不注入（沿用现有预览降级口径，不算生产链路）。服务 `SettingsService`（`src/services/settings-service.ts`）负责校验 Key 文本与错误换算，组合根装配后经 `AppProps.settings` 传给左栏。
- 设置浮层（`SettingsButton`）新增「模型与密钥」：状态只显示「已配置 / 未配置」，密码输入框只写不读，提供「保存」「清除」与结果提示。
- 未配置（或状态读取失败）时「AI 翻译」单选禁用，并提示先在「模型与密钥」保存 oMLX API Key；`TranslateService` 的 `ai` 分支在发请求前经 `SecretStore` 再校验一次，绕过界面直接调用也会得到明确错误，不会发起模型请求。
- 浏览器预览与未注入 `settings` 的组件测试保持原行为（无密钥分区、不额外禁用），E2E 仍以联网翻译为准。

## 否决的方案

- **把 Key 存进 `config.toml` 或 `localStorage`**：明文落盘/进页面上下文，违反「密钥只存 Keychain」与 ADR 0028 的最小暴露面。
- **让前端读回 Key 再自行拼 `Authorization`**：Key 进入 WebView 与 TS 适配器，XSS 即可读取；也绕开 Rust 出口收口。
- **只用 macOS `security` 命令行**：能跑但把密钥放进进程参数，且 Windows 端没有等价能力；跨平台仍要另写一套。改用 `keyring` 统一平台后端。
- **未配置时默认静默切到联网翻译**：改用户已存偏好且改变翻译语义（AI vs 机器翻译），只禁用并提示更有预期。

## 后果

- 收益：Key 全程不出 Rust；保存/清除即时生效，无需重启；换机器或换用户不携带密钥。
- 成本：新增 `keyring` 及其平台后端依赖；`cargo check` / 打包要包含它们。macOS 上开发二进制重新签名后首次读取 Keychain 可能出现系统授权弹窗，属系统钥匙串行为，文档注明允许即可。
- 限制：浏览器预览没有系统钥匙串，只保留翻译方式/目标语言设置；密钥分区只在桌面宿主出现。

## 验证记录（CL-130）

- Rust 单测：`keychain` 用假后端覆盖保存/状态/清除/读取/校验分支；`http_egress` 用本地 `TcpListener` 假服务断言 LLM 请求带 `Authorization: Bearer <key>` 且空 Key 直接 `LLM_AUTH_FAILED`。
- TS 单测：`secrets` 适配器、`settings-service`、`SettingsButton` 密钥分区与禁用态、`TranslateService` 未配置 Key 阻断 `ai` 模式、`omlx` 对 Rust `LLM_AUTH_FAILED` 错误的映射、`compose` 装配。
- Rust 覆盖：`keychain::tests::system_keychain_wraps_platform_entry` 在 `keyring` v1 初始化后把 `keyring-core` 默认存储换成内存 mock，覆盖 `SystemKeychain` 的读写/删除包装层与幂等删除；`pnpm gate:rust-coverage` → lines 78.5238%，基线同步由 77.7225% 抬升至 78.5238%。
- 真机（`pnpm tauri dev` + 临时工作区 `/tmp/ts-smoke-vault`）：设置浮层「模型与密钥」初始显示「未配置」、AI 翻译单选禁用并提示先在「模型与密钥」保存；粘贴保存后显示「已配置」与「API Key 已保存到系统钥匙串」、输入框清空、AI 翻译恢复可用；清除后回到「未配置」、AI 翻译重新禁用并提示「已清除系统钥匙串中的 API Key」。重启应用后状态仍为「已配置」，AI 翻译经本地 LLM 桩收到 `Authorization: Bearer sk-third-key-789`（与保存值一致）并返回译文；把 `llm_url` 指向真实 oMLX 8000 后错误 Key 返回 401，界面提示「oMLX 鉴权失败」；清除 Key 后直接点「翻译正文」显示「尚未配置 oMLX API Key，请先在左下角「设置 → 模型与密钥」中保存」，桩请求数为 0。验证结束后测试 Key 已清除（`security find-generic-password` 确认无条目），`config.toml` 已恢复原值，本次开发构建读写未弹出系统授权框。

# ADR 0036 · oMLX API Key 改存应用配置目录的本地凭据文件，不再访问系统钥匙串

- 状态：已实施
- 日期：2026-12-24
- 关联：ADR 0030（被本 ADR 取代的系统钥匙串方案）、ADR 0028（HTTP 出口在 Rust）、`docs/02-MODULES.md`、CL-146

## 背景

ADR 0030 把 oMLX API Key 存入系统钥匙串。实际使用中，macOS 在每次读写条目时都会弹出系统授权框，要求输入登录钥匙串密码（应用未签名/重建后签名变化更明显）；用户只需要在设置里输入 API Key 后即可使用，不应被系统钥匙串拦截。本项目的桌面端本来就是单用户本机应用，配置目录（`config.toml` 所在目录）已经按当前用户隔离，Key 继续只留在 Rust 侧、不进入 WebView。

## 决策

1. **不再使用系统钥匙串**：移除 `keyring` / `keyring-core` 依赖，删除 `SystemKeychain` 后端，不读写任何系统钥匙串条目。
2. **本地凭据文件**：Rust 在应用配置目录写入 `secrets.json`（与 `config.toml` 同目录：macOS `~/Library/Application Support/com.touchstone.app/`、Linux `~/.config/com.touchstone.app/`、Windows `%APPDATA%\com.touchstone.app\`），结构为 `{ "omlx_api_key": "..." }`。
3. **权限与原子写**：Unix 上文件创建即以 `0600` 写入，写入时先写同目录临时文件再 rename 替换；Windows 先删旧文件再替换。密钥不写入 `config.toml`、`state.db`、`localStorage`、日志或错误消息。
4. **IPC 契约不变**：继续使用 `llm_key_status` / `llm_key_set` / `llm_key_clear` 三个命令，只返回「是否已配置」，永不回传 Key 明文；Key 仍由 Rust 出口注入 `Authorization: Bearer <key>`。
5. **错误口径**：读写失败统一映射 `LLM_AUTH_FAILED`，消息改为「无法访问本地 API Key 存储（读取/写入/删除）：…」。
6. **不自动迁移旧钥匙串条目**：读取旧钥匙串会再次触发系统授权框，因此启动与保存都不触碰系统钥匙串；旧条目不再使用，用户需要重新输入一次 API Key。

## 否决的方案

- **继续使用钥匙串并在设置页说明允许授权**：用户明确拒绝系统密码弹窗，且每次重建应用都可能重复提示。
- **把 Key 写进 `config.toml` 或 `localStorage`**：前者与用户手工编辑的配置混在一起且容易随配置备份外泄；后者让 Key 进入 WebView 与页面上下文。
- **调用 `security` 命令行写入钥匙串**：仍会触发系统钥匙串授权，且把密钥放进进程参数。
- **用系统派生密钥加密文件**：取值同样依赖钥匙串或硬件标识，跨平台复杂且收益有限；当前按用户配置目录 + `0600` 文件权限收敛。

## 后果

- 收益：保存/读取 API Key 不再弹系统密码框；依赖更少；跨平台行为一致。
- 成本/风险：Key 以明文存于当前用户配置目录，能读取该用户文件的本机进程可读取；文档明确提示不要同步或分享该目录。旧钥匙串条目保留为未使用状态，不自动删除。
- 验证：Rust `secret_store` 单测覆盖保存/状态/读取/清除/重复清除/损坏文件与 IO 失败映射、Unix `0600` 权限；TS 单测更新本地凭据文案；真机保存后不出现系统钥匙串弹窗，重启后状态保持已配置。

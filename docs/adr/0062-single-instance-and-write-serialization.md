# ADR 0062：单实例与进程内写串行化边界

- 状态：已实施
- 日期：2026-12-26
- 关联：ADR 0036（本地凭据文件）、ADR 0058（AppState）、ADR 0060（诊断与崩溃兜底）、CL-221

## 背景

P0-3 的原子写与 SQLite `busy_timeout` 只保证单进程内的文件/SQLite 操作安全，但桌面应用可能被双击多次或 `open -n` 起出两个进程：各持有一份 `rag_index` 内存索引、各自写同一个 SQLite 与 job 队列、同时跑 MinerU，原子写的前提被破坏。进程内同时存在多个写者：设置页并发保存（整段 read-merge-write）、连续导出诊断包、以及凭据文件写入。

## 决策

1. **单实例插件是进程级前提**：`src-tauri/Cargo.toml` 引入 `tauri-plugin-single-instance = "2"`，在 `src-tauri/src/lib.rs` 的插件链**首位**注册（位于 window-state、dialog、log 之前）；第二个进程把已有 `main` 窗口 `unminimize` + `set_focus` 后由插件以退出码 0 结束，不进入任何业务初始化，不写 DB、不迁移、不写启动日志。多窗口 / 多工作区不通过绕过单实例实现。
2. **跨进程并发明确不做**：单实例插件已排除桌面端双进程共用一个 workspace 的场景；不引入跨进程文件锁或 SQLite 跨进程协调。**将来若做 CLI 子命令、系统同步客户端或任何可在主应用运行时写的工具，必须重新评估本边界并另立 ADR**（例如独立状态目录、文件锁或 IPC 代理），不能直接复用当前写入路径。
3. **进程内写串行化**：
   - `atomic_file.rs` 的临时文件名改为 `.<name>.tmp-<pid>-<seq>`，`seq` 来自进程内 `AtomicU64`（`Relaxed`），同进程并发写同一目标互不覆盖；新增 `write_private` 在同一原子写流程上以 Unix `mode(0o600)` 创建临时文件，避免"先 0644 后 chmod"的权限窗口。
   - `secret_store.rs` 删除自有 `write_private_file`/临时文件拼接，统一调用 `atomic_file::write_private(path, payload)`；空文档仍删除凭据文件。
   - `config_save.rs` 增加 `static SAVE_LOCK: Mutex<()>`，`save_config_to` 的 read → merge → write 整段持锁（poison 用 `into_inner`）。注意：当前 IPC 语义是整份配置替换，锁保证并发保存不会交错读旧值/写完半截文件或破坏环境变量覆盖保护；多个**基于同一旧快照的整份配置**并发替换仍是完整文档后写胜出，若需跨字段并发补丁必须在后续版本引入版本号或字段 patch 协议，不在本 ADR 假装修复。
4. **启动失败不 panic**：`AppState::init()` 失败时在 setup 闭包内记录 `启动初始化失败：<ErrorCode>: <message>` 后 `std::process::exit(1)`；不把错误返回给 Tauri setup（返回 Err 会在 Tauri 内部 panic 并触发崩溃日志）。`run()` 末尾不再使用 `expect`，正常错误路径无崩溃日志。日志目标在 `TOUCHSTONE_LOG_DIR` 非空时改用 `TargetKind::Folder`，使真实二进制探针与测试把日志隔离到临时目录，不写用户日志。

## 约束与后果

- 真实二进制探针（`scripts/probe-launch.mjs`）用独立临时目录与 `TOUCHSTONE_{WORKSPACE,CONFIG_DIR,LOG_DIR}` 验证 S1 正常启动、S2 配置损坏、S3 只读工作区、S4 双实例；运行前若检测到已有实例持有单实例 socket 则退出码 2 提示先退出应用。
- 生产代码仍禁用 `unwrap`/`expect`（crate 根 deny）；新增写路径只能调用 `atomic_file`，不得再自建临时文件与 rename。
- 该边界只覆盖桌面单进程；跨进程写入是显式非目标。

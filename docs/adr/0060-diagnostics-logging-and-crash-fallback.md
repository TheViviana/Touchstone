# ADR 0060：可诊断性、诊断包导出与崩溃兜底

- 状态：已实施
- 日期：2026-12-26
- 关联：ADR 0035（诊断与重建）、ADR 0058（AppState）、ADR 0059（ErrorCode）、CL-217

## 背景

桌面端此前只在启动期用 `eprintln!` 输出少量清理失败，没有持久日志；崩溃时无任何落盘信息；设置页「诊断与维护」只能看服务健康与重建数据库，用户反馈问题时无法拿到脱敏且可定位的现场。Rust 生产代码还残留 3 处 `expect`/`unwrap`，panic 边界不清晰。

## 决策

1. 接入 `tauri-plugin-log`（仅 Rust 侧日志目标，不引入前端日志命令）：`TargetKind::LogDir { file_name: "touchstone" }`，`Info` 级别，单文件 5 MB + `KeepOne` 轮转；日志位于系统日志目录（macOS `~/Library/Logs/com.touchstone.app/touchstone.log`）。启动时写入版本与工作区记录；清理失败改用 `log::warn!`。
2. 新增 `src-tauri/src/diagnostics.rs` 与命令 `diagnostics_export`（通过 `State<'_, AppState>` 取工作区与运行时配置）：
   - 崩溃兜底：`install_panic_hook()` 在任何 panic 时把版本、构建时间、workspace、schema_version、panic payload、location 与 `Backtrace::force_capture()` 写入 `crash-<时间>.log`，再交还原钩子。
   - 诊断包：导出 `diagnostics-<时间>.md` 到日志目录，包含版本/构建时间/工作区、schema_migrations 与表计数、索引状态（chunks/dim/loadMs/last_error 等）、脱敏配置 JSON、最近 20 条任务与最近 200 行日志；密钥只输出 `set`/`unset`，不含 prompt 全文与笔记正文。
3. 前端分层：`ports/diagnostics.ts` 增加 `DiagnosticsExport`；Tauri 适配器 `createTauriDiagnosticsExport` 校验返回路径并映射错误；`DiagnosticsService.exportBundle()` 注入端口，未注入（浏览器预览）时明确抛 `STATE_INVALID`；设置页诊断面板增加「导出诊断包」按钮并展示路径或错误，不改布局与配色。
4. Rust crate 级启用 `#![cfg_attr(not(test), deny(clippy::unwrap_used, clippy::expect_used))]`；`state.rs` 锁中毒改用 `unwrap_or_else`；`lib.rs` 仅保留启动失败 `expect("砚启动失败")` 并先 `log::error!`，附一行理由的 `allow`。

## 修订

- CL-239（P0-5 收口 C7，2026-12-26）：诊断包保持单文件 `.md` 形态，不引入 zip 依赖：便于直接粘贴/附给维护者、零新依赖；日志目录实际为 `~/Library/Logs/com.touchstone.app/`（Tauri `LogDir`，`TOUCHSTONE_LOG_DIR` 仅测试/探针隔离用）。新增「## 最近错误（最多 20 条）」小节，从轮转+当前日志合并后过滤含 `ERROR` / `WARN` 的行取最后 20 条（保留 `[文件名]` 来源前缀）。同节登记非原子写白名单审计结论：仅 `mineru.rs` pid 文件、`jobs/run.rs` 临时 stdout/stderr、`mineru/probe.rs` 临时文件三处允许直写（都在 `.touchstone/tmp` 或进程状态，不属于用户数据）；其余用户数据写盘全部走 `atomic_file` / `fs_ops::write_atomic`。
- CL-221（P0-4 C1，2026-12-26）：`run()` 移除唯一 `expect("砚启动失败")`；`AppState::init()` 失败改为 setup 内 `log::error!("启动初始化失败：{error}")` 后 `std::process::exit(1)`，避免 Tauri setup 返回 Err 触发内部 panic 与 `crash-*.log`；`run()` 仅对非 setup 错误兜底记录后退出。`tauri-plugin-log` 在 `TOUCHSTONE_LOG_DIR` 非空时改用 `TargetKind::Folder` 写临时目录，供真实二进制探针隔离；正常使用仍写系统日志目录。crate 根 `deny(clippy::unwrap_used, clippy::expect_used)` 保持不变。

## 约束与后果

- 诊断导出只写系统日志目录，不写工作区 content；测试与探针用 `TOUCHSTONE_LOG_DIR` 隔离。
- 新增诊断字段必须走白名单脱敏；任何密钥原文不得进入报告或日志。
- 日志/崩溃文件失败不得反向阻断启动或业务操作。

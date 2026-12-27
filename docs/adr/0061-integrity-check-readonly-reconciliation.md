# ADR 0061：完整性对账口径与只读边界

- 状态：已实施
- 日期：2026-12-26
- 关联：ADR 0002（SQLite 派生库）、ADR 0035（诊断与重建）、ADR 0058（AppState）、ADR 0060（诊断包）、CL-220

## 背景

用户可能遇到「数据库里有笔记但磁盘文件丢了」「磁盘新增了 Markdown 但数据库没收录」「索引仍引用已删除笔记」三类不一致；在引入自动修复前，需要先有稳定、可解释的只读对账口径，避免各模块对「一致」的计算方式不一致。

## 决策

1. 新增 Rust 模块 `src-tauri/src/integrity.rs`，只依赖 `db`（含 `db::open_connection` 的 5 秒忙等待）、`rag_index::INDEX_DIR` 与只读文件 IO（fs_ops 边界），不承载业务写操作；新增命令 `commands/maintenance.rs::integrity_check`（第 68 条 IPC），经 `State<'_, AppState>` 取工作区根并在 `spawn_blocking` 中调用 `integrity::check(&root)`。
2. `IntegrityReport` 字段与对账口径：
   - `notes_in_db`：`.touchstone/state.db` 的 `notes` 表总行数（数据库文件不存在时视为 0）。
   - `files_on_disk`：`library/**/*.md` 递归文件集合计数；跳过符号链接、`.` 开头条目与任意名为 `trash` 的目录。
   - `chunks_in_index`：`.touchstone/index/chunks.jsonl` 中 `docId`（兼容 `doc_id`）去重后的文档数；索引文件不存在时为 0；无法解析的行返回 `INDEX_STALE`。
   - `missing_files`：数据库 `notes.path` 有记录但磁盘无对应文件的路径集合（DB 有、磁盘无，最危险）。
   - `unindexed_files`：磁盘有 Markdown 但数据库无 `notes.path` 记录的路径集合（导入未完成或被外部新增）。
   - `stale_chunks`：索引块归属的笔记已不在数据库中的块标识；归属依次取 chunk 的 `noteId`、manifest `docs[].noteId`、`publish_records` 的 `doc_id -> note_id` 映射；没有笔记归属的外部索引文档不计入，避免误报。
   - 三类差集各最多返回 50 条；任一集合超出即 `truncated=true`，界面按前 10 条展示并提示截断。
3. 只读不修：`check` 不创建目录、不写数据库、不移动/删除笔记、不改索引、不建 `note_versions`；目录或文件不存在时按空集合参与差集计算。自动修复留给后续阶段，必须先以真实数据验证口径。
4. 前端分层：`ports/diagnostics.ts` 的 `IntegrityReport` 与 `IntegrityCheck` 独立于 `DiagnosticsExport`；Tauri 适配器 `createTauriIntegrityCheck` 校验报告结构并映射错误；`DiagnosticsService.checkIntegrity()` 在浏览器预览（未注入端口）时抛 `STATE_INVALID`；设置页诊断面板提供「检查完整性」按钮与结果区（`check-integrity` / `integrity-report`），仅消费 services 层，不直接触达 Rust。

## 约束与后果

- 对账命令不修改任何持久状态；修复动作若引入，必须另立 ADR 并复用本口径。
- 计数与差集都基于工作区根内相对路径（正斜杠），不暴露工作区以外的文件。
- 新增字段或改变口径必须同步更新本 ADR、`docs/02-MODULES.md` 与 `integrity.rs` 测试。

## 2026-12-27 修订（ADR 0074，CL-262）

- 决策第 3 条中「自动修复留给后续阶段」已被 ADR 0074 落地：启动自动对账（`db::reconcile`）与写路径增量收敛（`db::sync_path`）会在调用 `integrity_check` 之前修复「磁盘有、数据库缺或哈希/元数据不一致」的派生行，并幂等补齐 `note_versions`。
- `integrity_check` 本人仍保持只读不修：不创建目录、不写数据库、不移动/删除文件、不改索引；口径与三类差集定义不变。
- 磁盘缺失（`missing_files`）仍不自动删除数据库行，只作为可恢复线索报告；索引遗留块（`stale_chunks`）仍由「重建索引」或后续重建收敛。

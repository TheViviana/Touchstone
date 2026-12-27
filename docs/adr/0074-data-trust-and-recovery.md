# ADR 0074：数据库自动对账修复、备份恢复与损坏重建

- 状态：已实施
- 日期：2026-12-27
- 关联：ADR 0002（SQLite 派生库）、ADR 0035（诊断与重建）、ADR 0058（AppState）、ADR 0060（诊断包）、ADR 0061（完整性与只读边界，本 ADR 修订其「自动修复留给后续阶段」条款）、ADR 0070（数据前向兼容只读守卫）、CL-262

## 背景

ADR 0061 建立了完整性的只读对账口径：`missing_files`（数据库有、磁盘缺）、`unindexed_files`（磁盘有、数据库缺）与 `stale_chunks`（索引遗留块）。此前后台智能把 Markdown 改动实时写入派生库，外部改盘、崩溃半写或数据库损坏后只能提示人工点「重建数据库」，且损坏的 `state.db` 没有隔离与自动恢复路径；迁移与重建前虽会 `VACUUM INTO` 备份，但用户无法在诊断页看到备份或恢复某个备份。

T2 的目标是让「崩溃或异常中断后，用户重启应用即可恢复到可用状态，且所有恢复动作可预期、可验证」：Markdown 始终是唯一真相，`state.db` 是可重建派生层，自动修复不覆盖用户文件、不静默删除线索。

## 决策

### C1 增量同步与幂等收敛

1. 新增 Rust 模块 `src-tauri/src/db/sync.rs`，与完整性扫描同一口径（`library/**/*.md`，跳过 `.` 开头条目、`trash` 目录与符号链接）。
2. 写路径按单文件增量收敛：`fs_ops::write_atomic` 落盘后、`fs_ops::move_file` 移动前后路径、`fs_ops::move_to_trash` 移入回收站后、`trash::restore` 恢复后调用 `db::sync_path(root, relative)`。文件存在且可解析时 upsert `notes` 并把 `note_versions` 按确定性版本 id（`ver-<noteId>-<bodyHash 前 12 位>`）`INSERT OR IGNORE`；同内容重复写不新增版本行，正文/状态变化更新 `notes` 且新哈希才新增版本行；文件缺失时按 `path` 删除 `notes` 行但保留 `note_versions`。
3. 同一路径 frontmatter 换了 `id` 时，先删除该路径下旧 `id` 的派生行再写入新行，避免占用 `UNIQUE(path)`；同步不出现在 `library/` 之外的路径（附件、staging、发布文件、备份都不触碰派生库）。
4. 启动对账修复 `db::reconcile(root)`：全库扫描后在一个事务里幂等收敛 `notes` / `note_versions`；**磁盘缺失的笔记不自动删除数据库行**（保留为可恢复线索，只由完整性报告 `missing_files`）；重复执行零改动、版本行不膨胀。`AppState::init` 在迁移完成后、完整性检查之前运行对账：有修正时记录 `启动自动对账 修复 inserted=U updated=V versions=W removed=R`，随后只读对账仍一致则记录 `启动对账 一致`，否则记录 `启动对账 不一致 missing=… unindexed=… stale=…`。

### C2 启动自动修复与界面收口

1. 外部磁盘/索引不一致在启动时由对账自动收敛；`notes` 派生表不再依赖人工重建，`integrity_check` 仍保持只读（ADR 0061 口径不变，修订其实现时机条款）。
2. 前端启动顺序不变：Rust `AppState::init` 已完成迁移、自动对账与完整性计算，WebView 再调用 `integrity_check` 读取对账后的最新状态；一致时不显示 `IntegrityBanner`，不新增字体/干扰。
3. `IntegrityBanner` 只为不可自动修复或需用户知情的情况展示：`missing_files` 保留「打开诊断与维护」提示并新增「导出诊断包」动作（经 `DiagnosticsService.exportBundle()`，失败可重试）；`stale_chunks` 提供「重建索引」；`unindexed_files` 保留「重建数据库」兜底（正常自动修复后不应再出现）。损坏库隔离重建由诊断页告知，不带阻断按钮；旧版本遇新库仍按 ADR 0070 在启动阶段拒绝。

### C3 数据库损坏隔离与重建

1. `db::migrate` 统一走 `migrate_with_recovery`：仅当迁移链路返回 `DB_CORRUPT`（`rusqlite::ErrorCode::DatabaseCorrupt | NotADatabase`，如非 SQLite 字节、截断/损坏文件）时，认定 `state.db` 已损坏。
2. 前向不兼容（`DB_MIGRATION_FAILED`）、只读权限（`FILE_READ_ONLY`）、忙/锁等临时错误一律不隔离、不重建、不修改 `library/`，按原错误码返回；只读守卫仍在 `ensure_layout`、PRAGMA、建表、备份与 seed 之前执行。
3. 隔离动作 `quarantine_corrupt`：把损坏的 `state.db` 连同可能存在的 `-wal`/`-shm` 移动到 `.touchstone/backups/corrupt-<UTC 时间戳>.db`（侧车为 `.db-wal` / `.db-shm`），保留原始字节供排查，绝不静默删除；随后新建空库、按既有流程迁移，并复用 `db::rebuild_from_markdown` 从 `library/*.md` 重建 `notes` 与 `note_versions`。若隔离或重建失败，返回可读错误并阻止启动。
4. 启动恢复告知写入 `AppState`（`DbRecoveryInfo`：隔离文件名、重建笔记数/版本数、恢复时间），新增命令 `db_recovery_status`（与 `db_list_backups`、`db_restore_backup` 一起使 IPC 命令总数 70 → 73）返回，前端诊断页展示「已隔离…并从 Markdown 重建 N 篇笔记」，不带阻断按钮；恢复告知只含文件名，不暴露工作区外绝对路径。

### C4 备份与恢复

1. 备份命名与轮转：`.touchstone/backups/state-<本地时间戳>.db`（同秒冲突追加 `-2`、`-3`…），仅保留最新 5 份；`corrupt-*.db` 不参与轮转误删。迁移（有 pending 迁移时）、重建（`rebuild_from_markdown` 清空前）、恢复（替换当前库前）都必须先备份当前库；迁移/重建时备份失败仅告警不阻断，恢复前备份失败则取消恢复。
2. 新增命令 `db_list_backups` 与 `db_restore_backup`（经 `spawn_blocking`）：列出 `.touchstone/backups/` 下 `state-*.db` 与 `corrupt-*.db`（文件名、类型、大小、时间，按时间倒序，跳过符号链接/目录/不匹配文件，不返回工作区外路径）。
3. `restore_backup` 步骤：(a) 文件名只允许 `state-*.db` 单个普通名，路径穿越返回 `FILE_ESCAPE`，非 `state-*`/不存在/符号链接分别返回 `INVALID_INPUT`/`FILE_NOT_FOUND`/`DB_RESTORE_FAILED`；(b) 先只读校验候选备份（可打开、`PRAGMA integrity_check=ok`、无未知结构版本），损坏或来自更新版本的备份拒绝恢复；(c) `VACUUM INTO` 备份当前库；(d) 移除旧 `-wal`/`-shm` 并原子替换 `state.db`；(e) 校验迁移与一次只读完整性对账，任一失败则用恢复前备份回滚（原库不存在时删除新文件）并返回 `DB_RESTORE_FAILED`（detail 带失败原因与回滚结果）；(f) 成功后前端提示「已恢复备份 xxx，请重启应用生效」。
4. 新增错误码 `DB_RESTORE_FAILED`（追加在 `ErrorCode` 枚举末尾，计数 40 → 41，`pnpm gen:error-codes` 同步 TS 表，`error-guidance` 提供人话与动作）。
5. 前端分层沿用 ADR 0049 组合根注入：`ports/diagnostics.ts` 新增 `DatabaseBackups` 与 `DbRecoveryStatus`；`DiagnosticsService` 新增 `listDbBackups` / `restoreDbBackup`（校验名称、拒绝路径穿越）/ `recoveryNotice`（未注入时返回 `null`）；Tauri 适配器 `createTauriDatabaseBackups` / `createTauriDbRecovery` 逐字段校验；设置页拆出 `DiagnosticsBackups` 区块展示恢复告知、备份列表与恢复按钮（仅 `state-*` 可恢复），`corrupt-*` 仅展示不可恢复。`ui` 层不直接 `invoke`。

### C5 迁移护栏与测试

1. `migrate_once(root, migrations)` 抽出迁移列表参数，生产入口仍用 `MIGRATIONS`；`#[cfg(test)] migrate_with(root, migrations)` 允许测试注入迁移，覆盖：第二条迁移按序应用、单事务提交、`schema_migrations`/`schema_version` 更新、pending 迁移前备份、旧数据保留；失败迁移不留下半套结构与版本记录。
2. Rust 测试覆盖：写入/同内容重复写/状态变更/移入回收站/恢复的增量同步；外部修改启动自动修复与日志顺序；磁盘删除保留 DB 行；损坏库隔离与重建（非 SQLite 与截断两种）；前向不兼容不产生 `corrupt-*`；只读库不隔离；备份列表/恢复/回滚/非法与损坏拒绝；迁移注入。
3. 故障注入套件继续运行 `pnpm test:fault-injection`（十类坏输入锚点不删），新的损坏/只读/坏备份场景以 Rust 定向测试锁定。

### 自动修复边界与索引 stale 口径

- **自动修复（不打扰用户）**：`library/**/*.md` 可解析且磁盘存在时，`notes` 行的新增/更新/哈希或状态变更与 `note_versions` 幂等补行；同一路径换 id 后的孤儿派生行清理；写路径同步失败只告警并由下次启动对账兜底。
- **必须报告（不误删）**：`missing_files`（DB 有、磁盘缺）保留 DB 行并在横幅提示「回收站与上一版本找回」+「导出诊断包」；`DB_CORRUPT` 隔离后重建在诊断页告知（只含隔离文件名与重建计数）并保留 `corrupt-*.db`；`DB_MIGRATION_FAILED` 由旧版本拒绝写入新库，启动阶段明确提示且不改盘。
- **索引 stale 口径**：`stale_chunks` 仍由只读完整性报告列出，不由本 ADR 自动重建索引（索引重建可能耗时且需嵌入/模型状态）；启动/保存路径不自动触发索引重建，横幅提供「重建索引」一键动作，发布/撤回链路保持原有重建+重载事务。

## 约束与后果

- Markdown 始终高于派生库：任何修复只重写派生表，不改写、不删除用户笔记；条目恢复与删除仍只走回收站流程。
- `corrupt-*.db` 只增不自动清（体积需用户自行清理，文档给出路径）；`state-*.db` 轮转 5 份。
- 恢复成功后因进程内可能持有旧派生库读缓存，统一提示重启生效；下次启动的自动对账会把手动改动过的 Markdown 继续收敛到恢复后的库。
- 新增迁移或错误码时必须同步更新本文、`docs/02-MODULES.md`、`Prompt.md` 与 `docs/10-TROUBLESHOOTING.md`。

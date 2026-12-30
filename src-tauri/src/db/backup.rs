//! 数据库备份、列出与恢复（ADR 0074）。
//! 备份命名可排序：`.touchstone/backups/state-<本地时间戳>.db`（轮转保留最新 5 份）；
//! 损坏隔离文件命名 `.touchstone/backups/corrupt-<UTC 时间戳>.db`，不参与轮转误删。
use super::{
    applied_migrations, open_connection, prune_backups, schema_version_setting,
    unknown_schema_versions_against, KEEP_DB_BACKUPS, MIGRATIONS,
};
use crate::error::{AppError, ErrorCode};
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::SystemTime;

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupEntry {
    pub name: String,
    pub kind: String,
    pub size: u64,
    pub modified_at: String,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RestoreResult {
    pub restored: String,
    pub backup_before: Option<String>,
}

fn backups_dir(root: &Path) -> PathBuf {
    root.join(".touchstone/backups")
}

fn unique_state_path(dir: &Path) -> PathBuf {
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let mut candidate = dir.join(format!("state-{stamp}.db"));
    let mut index = 2;
    while candidate.exists() {
        candidate = dir.join(format!("state-{stamp}-{index}.db"));
        index += 1;
    }
    candidate
}

/// 把当前数据库快照为 `state-*.db`；`reason` 只进日志（如「迁移前」「重建前」「恢复前」）。
pub(crate) fn backup_state(
    connection: &Connection,
    root: &Path,
    reason: &str,
) -> Result<PathBuf, AppError> {
    let dir = backups_dir(root);
    fs::create_dir_all(&dir)?;
    let target = unique_state_path(&dir);
    connection
        .execute("VACUUM INTO ?1", [target.to_string_lossy().to_string()])
        .map_err(|error| {
            AppError::new(
                ErrorCode::Internal,
                format!("{reason} backup failed: {error}"),
            )
        })?;
    prune_backups(&dir, KEEP_DB_BACKUPS);
    log::info!("{reason} database backup saved: {}", target.display());
    Ok(target)
}

fn kind_of(name: &str) -> Option<&'static str> {
    if name.starts_with("state-") && name.ends_with(".db") {
        Some("state")
    } else if name.starts_with("corrupt-") && name.ends_with(".db") {
        Some("corrupt")
    } else {
        None
    }
}

/// 列出 `.touchstone/backups` 下的 `state-*.db` 与 `corrupt-*.db`（按时间倒序）；
/// 跳过符号链接、目录与不匹配文件，不返回工作区外路径。
pub fn list_backups(root: &Path) -> Result<Vec<BackupEntry>, AppError> {
    let dir = backups_dir(root);
    let items = match fs::read_dir(&dir) {
        Ok(items) => items,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error.into()),
    };
    let mut collected: Vec<(SystemTime, BackupEntry)> = Vec::new();
    for item in items {
        let Ok(item) = item else { continue };
        let Ok(status) = fs::symlink_metadata(item.path()) else {
            continue;
        };
        if status.file_type().is_symlink() || !status.is_file() {
            continue;
        }
        let name = item.file_name().to_string_lossy().to_string();
        let Some(kind) = kind_of(&name) else {
            continue;
        };
        let modified = status.modified().unwrap_or(SystemTime::UNIX_EPOCH);
        let modified_at = chrono::DateTime::<chrono::Local>::from(modified)
            .format("%Y-%m-%d %H:%M:%S")
            .to_string();
        collected.push((
            modified,
            BackupEntry {
                name,
                kind: kind.to_string(),
                size: status.len(),
                modified_at,
            },
        ));
    }
    collected.sort_by(|left, right| {
        right
            .0
            .cmp(&left.0)
            .then_with(|| right.1.name.cmp(&left.1.name))
    });
    Ok(collected.into_iter().map(|(_, entry)| entry).collect())
}

fn restore_error(message: impl Into<String>) -> AppError {
    AppError::new(ErrorCode::DbRestoreFailed, message)
}

fn validate_backup_name(name: &str) -> Result<(), AppError> {
    if name.is_empty() || name.contains('/') || name.contains('\\') || name.contains("..") {
        return Err(AppError::new(
            ErrorCode::FileEscape,
            format!("Invalid backup file name: {name}"),
        ));
    }
    let mut components = Path::new(name).components();
    if !matches!(
        (components.next(), components.next()),
        (Some(Component::Normal(_)), None)
    ) {
        return Err(AppError::new(
            ErrorCode::FileEscape,
            format!("Invalid backup file name: {name}"),
        ));
    }
    if kind_of(name) != Some("state") {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            format!("Only state-*.db automatic backups can be restored: {name}"),
        ));
    }
    Ok(())
}

fn validate_backup_database(path: &Path, name: &str) -> Result<(), AppError> {
    let probe =
        Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|error| {
            restore_error(format!("Unable to open backup: {name}")).with_detail(error.to_string())
        })?;
    let check: String = probe
        .query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .map_err(|error| {
            restore_error(format!(
                "Backup is corrupted or not a valid database: {name}"
            ))
            .with_detail(error.to_string())
        })?;
    if check != "ok" {
        return Err(
            restore_error(format!("Backup integrity check failed: {name}")).with_detail(check),
        );
    }
    let applied = applied_migrations(&probe).map_err(|error| {
        restore_error(format!("Unable to read backup schema: {name}")).with_detail(error.message)
    })?;
    let version = schema_version_setting(&probe).map_err(|error| {
        restore_error(format!("Unable to read backup schema: {name}")).with_detail(error.message)
    })?;
    let unknown = unknown_schema_versions_against(&applied, version.as_deref(), MIGRATIONS);
    if !unknown.is_empty() {
        return Err(restore_error(format!(
            "Backup comes from a newer version of Touchstone (unknown schema versions: {}). Current version {} cannot restore it; please upgrade the app and try again.",
            unknown.join(", "),
            env!("CARGO_PKG_VERSION")
        )));
    }
    Ok(())
}

fn remove_sidecars(root: &Path) {
    for suffix in ["-wal", "-shm"] {
        let sidecar = root.join(format!(".touchstone/state.db{suffix}"));
        if sidecar.is_file() {
            let _ = fs::remove_file(sidecar);
        }
    }
}

fn rollback_restore(root: &Path, backup_before: Option<&str>, dir: &Path) -> Result<(), AppError> {
    let current = root.join(".touchstone/state.db");
    match backup_before {
        Some(file) => {
            let bytes = fs::read(dir.join(file))?;
            remove_sidecars(root);
            crate::atomic_file::write(&current, &bytes)?;
        }
        None => {
            if current.is_file() {
                fs::remove_file(&current)?;
            }
            remove_sidecars(root);
        }
    }
    Ok(())
}

/// 把指定 `state-*.db` 备份恢复到 `state.db`：恢复前先备份当前库，恢复后校验
/// （可打开 + 迁移检查 + 一次只读对账），失败回滚到恢复前状态并返回 `DB_RESTORE_FAILED`。
pub fn restore_backup(root: &Path, name: &str) -> Result<RestoreResult, AppError> {
    validate_backup_name(name)?;
    let dir = backups_dir(root);
    let backup_path = dir.join(name);
    let meta = match fs::symlink_metadata(&backup_path) {
        Ok(meta) => meta,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Err(AppError::new(
                ErrorCode::FileNotFound,
                format!("Backup not found: {name}"),
            ));
        }
        Err(error) => return Err(error.into()),
    };
    if meta.file_type().is_symlink() || !meta.is_file() {
        return Err(restore_error(format!("Backup is not a valid file: {name}")));
    }
    validate_backup_database(&backup_path, name)?;

    let current = root.join(".touchstone/state.db");
    let backup_before = if current.is_file() {
        let connection = open_connection(&current).map_err(|error| {
            restore_error("Unable to read current database; restore cancelled")
                .with_detail(error.message)
        })?;
        let saved = backup_state(&connection, root, "pre-restore").map_err(|error| {
            restore_error("Failed to back up current database before restore; restore cancelled")
                .with_detail(error.message)
        })?;
        drop(connection);
        Some(
            saved
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or_default()
                .to_string(),
        )
    } else {
        None
    };

    let bytes = fs::read(&backup_path).map_err(|error| {
        restore_error(format!("Failed to read backup: {name}")).with_detail(error.to_string())
    })?;
    remove_sidecars(root);
    crate::atomic_file::write(&current, &bytes).map_err(|error| {
        restore_error(format!("Failed to write restored file: {name}"))
            .with_detail(error.to_string())
    })?;

    let verify = (|| -> Result<(), AppError> {
        super::migrate(root)?;
        crate::integrity::check(root)?;
        Ok(())
    })();
    if let Err(error) = verify {
        let rollback = rollback_restore(root, backup_before.as_deref(), &dir);
        let detail = match rollback {
            Ok(()) => format!("verification failed: {error}"),
            Err(rollback_error) => {
                format!("verification failed: {error}; rollback failed: {rollback_error}")
            }
        };
        return Err(restore_error(format!(
            "Failed to restore backup {name}; rolled back to the pre-restore state"
        ))
        .with_detail(detail));
    }
    log::info!(
        "已恢复数据库备份：{name}（恢复前备份 {}）",
        backup_before.as_deref().unwrap_or("无")
    );
    Ok(RestoreResult {
        restored: name.to_string(),
        backup_before,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::stats;
    use crate::workspace;
    use rusqlite::params;
    use tempfile::tempdir;

    fn setup(root: &Path) {
        workspace::ensure_layout(root).unwrap();
        crate::db::migrate(root).unwrap();
    }

    fn insert_note(root: &Path, id: &str) {
        let connection = open_connection(root.join(".touchstone/state.db")).unwrap();
        connection
            .execute(
                "INSERT INTO notes (id, path, title, status, verdict, body_hash, updated_at) \
                 VALUES (?1, ?2, ?3, 'draft', 'open', 'hash', '2026-01-01T00:00:00Z')",
                params![id, format!("library/{id}.md"), id],
            )
            .unwrap();
    }

    fn note_ids(root: &Path) -> Vec<String> {
        let connection = open_connection(root.join(".touchstone/state.db")).unwrap();
        let mut statement = connection
            .prepare("SELECT id FROM notes ORDER BY id")
            .unwrap();
        let rows = statement
            .query_map([], |row| row.get::<_, String>(0))
            .unwrap();
        rows.map(Result::unwrap).collect()
    }

    fn backup_files(root: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(root.join(".touchstone/backups"))
            .map(|items| {
                items
                    .filter_map(Result::ok)
                    .map(|item| item.file_name().to_string_lossy().to_string())
                    .collect()
            })
            .unwrap_or_default();
        names.sort();
        names
    }

    #[test]
    fn backup_list_and_restore_round_trip() {
        let root = tempdir().unwrap();
        setup(root.path());
        insert_note(root.path(), "note-a");
        let connection = open_connection(root.path().join(".touchstone/state.db")).unwrap();
        let backup = backup_state(&connection, root.path(), "测试前").unwrap();
        let backup_name = backup.file_name().unwrap().to_string_lossy().to_string();
        drop(connection);
        insert_note(root.path(), "note-b");

        let entries = list_backups(root.path()).unwrap();
        let entry = entries
            .iter()
            .find(|entry| entry.name == backup_name)
            .expect("应列出刚生成的备份");
        assert_eq!(entry.kind, "state");
        assert!(entry.size > 0);
        assert_eq!(entry.modified_at.len(), 19);

        let result = restore_backup(root.path(), &backup_name).unwrap();
        assert_eq!(result.restored, backup_name);
        let before = result.backup_before.expect("恢复前必须自动备份当前库");
        assert_ne!(before, backup_name);
        assert_eq!(note_ids(root.path()), vec!["note-a".to_string()]);
        // 恢复前备份包含恢复之前的两条笔记。
        let entries = list_backups(root.path()).unwrap();
        assert!(entries.iter().any(|entry| entry.name == before));
        assert!(entries.iter().any(|entry| entry.kind == "state"));
    }

    #[test]
    fn restore_rejects_invalid_missing_corrupt_and_foreign_files() {
        let root = tempdir().unwrap();
        setup(root.path());
        insert_note(root.path(), "note-keep");

        assert_eq!(
            restore_backup(root.path(), "../outside.db")
                .unwrap_err()
                .code,
            "FILE_ESCAPE"
        );
        assert_eq!(
            restore_backup(root.path(), "").unwrap_err().code,
            "FILE_ESCAPE"
        );
        assert_eq!(
            restore_backup(root.path(), "note.txt").unwrap_err().code,
            "INVALID_INPUT"
        );
        assert_eq!(
            restore_backup(root.path(), "corrupt-20260101T000000000Z.db")
                .unwrap_err()
                .code,
            "INVALID_INPUT"
        );
        assert_eq!(
            restore_backup(root.path(), "state-missing.db")
                .unwrap_err()
                .code,
            "FILE_NOT_FOUND"
        );

        let dir = root.path().join(".touchstone/backups");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("state-broken.db"), b"not a sqlite database").unwrap();
        let error = restore_backup(root.path(), "state-broken.db").unwrap_err();
        assert_eq!(error.code, "DB_RESTORE_FAILED");
        assert!(error.message.contains("corrupted or not a valid database"));
        assert_eq!(note_ids(root.path()), vec!["note-keep".to_string()]);
    }

    #[test]
    fn restore_rejects_future_backup_and_symlink() {
        let root = tempdir().unwrap();
        setup(root.path());
        let dir = root.path().join(".touchstone/backups");
        fs::create_dir_all(&dir).unwrap();
        let connection = open_connection(root.path().join(".touchstone/state.db")).unwrap();
        let backup = backup_state(&connection, root.path(), "未来库").unwrap();
        drop(connection);
        let name = backup.file_name().unwrap().to_string_lossy().to_string();
        let future = open_connection(&backup).unwrap();
        future
            .execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES ('0099_future.sql', 'now')",
                [],
            )
            .unwrap();
        drop(future);
        let error = restore_backup(root.path(), &name).unwrap_err();
        assert_eq!(error.code, "DB_RESTORE_FAILED");
        assert!(error.message.contains("newer version"));

        #[cfg(unix)]
        {
            let outside = tempdir().unwrap();
            let linked = outside.path().join("state-link.db");
            fs::write(&linked, b"x").unwrap();
            std::os::unix::fs::symlink(&linked, dir.join("state-link.db")).unwrap();
            let error = restore_backup(root.path(), "state-link.db").unwrap_err();
            assert_eq!(error.code, "DB_RESTORE_FAILED");
        }
    }

    #[test]
    fn restore_rolls_back_when_verification_fails() {
        let root = tempdir().unwrap();
        setup(root.path());
        insert_note(root.path(), "note-keep");
        let connection = open_connection(root.path().join(".touchstone/state.db")).unwrap();
        let backup = backup_state(&connection, root.path(), "校验失败").unwrap();
        let name = backup.file_name().unwrap().to_string_lossy().to_string();
        drop(connection);
        // 让恢复后校验失败：chunks.jsonl 损坏会返回 INDEX_STALE。
        let index = root.path().join(".touchstone/index");
        fs::create_dir_all(&index).unwrap();
        fs::write(index.join("chunks.jsonl"), "{bad").unwrap();
        let error = restore_backup(root.path(), &name).unwrap_err();
        assert_eq!(error.code, "DB_RESTORE_FAILED");
        assert!(error.message.contains("rolled back"));
        assert!(error
            .detail
            .as_deref()
            .is_some_and(|detail| detail.contains("INDEX_STALE")));
        // 当前库恢复为恢复前状态（含已存在的笔记与原备份）。
        assert!(!note_ids(root.path()).is_empty());
        assert!(dir_has_state_backup(root.path()));
    }

    fn dir_has_state_backup(root: &Path) -> bool {
        backup_files(root)
            .iter()
            .any(|name| name.starts_with("state-") && name.ends_with(".db"))
    }

    #[test]
    fn list_backups_skips_others_and_sorts_newest_first() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        let dir = root.path().join(".touchstone/backups");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("state-20260101-000000.db"), b"a").unwrap();
        fs::write(dir.join("state-20260102-000000.db"), b"b").unwrap();
        fs::write(dir.join("corrupt-20260103T000000000Z.db"), b"c").unwrap();
        fs::write(dir.join("corrupt-20260103T000000000Z.db-wal"), b"w").unwrap();
        fs::write(dir.join("other.db"), b"o").unwrap();
        #[cfg(unix)]
        {
            let outside = tempdir().unwrap();
            let target = outside.path().join("state-outside.db");
            fs::write(&target, b"x").unwrap();
            std::os::unix::fs::symlink(&target, dir.join("state-link.db")).unwrap();
        }
        let entries = list_backups(root.path()).unwrap();
        let names: Vec<&str> = entries.iter().map(|entry| entry.name.as_str()).collect();
        assert_eq!(names.len(), 3);
        assert!(names.contains(&"state-20260101-000000.db"));
        assert!(names.contains(&"state-20260102-000000.db"));
        assert!(names.contains(&"corrupt-20260103T000000000Z.db"));
        assert!(!names.contains(&"other.db"));
        assert!(!names.contains(&"corrupt-20260103T000000000Z.db-wal"));
        assert!(!names.contains(&"state-link.db"));
        let corrupt = entries
            .iter()
            .find(|entry| entry.kind == "corrupt")
            .unwrap();
        assert_eq!(corrupt.name, "corrupt-20260103T000000000Z.db");
    }

    #[test]
    fn list_backups_returns_empty_when_directory_missing() {
        let root = tempdir().unwrap();
        assert!(list_backups(root.path()).unwrap().is_empty());
    }

    #[test]
    fn restore_on_missing_current_database_removes_new_file_on_failure() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        crate::db::migrate(root.path()).unwrap();
        let connection = open_connection(root.path().join(".touchstone/state.db")).unwrap();
        let backup = backup_state(&connection, root.path(), "无当前库").unwrap();
        let name = backup.file_name().unwrap().to_string_lossy().to_string();
        drop(connection);
        fs::remove_file(root.path().join(".touchstone/state.db")).unwrap();
        let index = root.path().join(".touchstone/index");
        fs::create_dir_all(&index).unwrap();
        fs::write(index.join("chunks.jsonl"), "{bad").unwrap();
        let error = restore_backup(root.path(), &name).unwrap_err();
        assert_eq!(error.code, "DB_RESTORE_FAILED");
        assert!(!root.path().join(".touchstone/state.db").is_file());
    }

    #[test]
    fn rebuild_backs_up_database_before_rewriting() {
        let root = tempdir().unwrap();
        setup(root.path());
        insert_note(root.path(), "note-before");
        let result = crate::db::rebuild_from_markdown(root.path()).unwrap();
        assert_eq!(result.notes, 0);
        assert!(note_ids(root.path()).is_empty());
        let dir = root.path().join(".touchstone/backups");
        let has_old_row = list_backups(root.path()).unwrap().into_iter().any(|entry| {
            if entry.kind != "state" {
                return false;
            }
            let connection = match Connection::open(dir.join(&entry.name)) {
                Ok(connection) => connection,
                Err(_) => return false,
            };
            connection
                .query_row(
                    "SELECT COUNT(*) FROM notes WHERE id = 'note-before'",
                    [],
                    |row| row.get::<_, i64>(0),
                )
                .unwrap_or(0)
                == 1
        });
        assert!(has_old_row, "重建前应先生成包含旧派生行的 state-*.db 备份");
    }

    #[test]
    fn prune_keeps_latest_five_state_backups_and_keeps_corrupt() {
        let root = tempdir().unwrap();
        setup(root.path());
        let connection = open_connection(root.path().join(".touchstone/state.db")).unwrap();
        for _ in 0..7 {
            backup_state(&connection, root.path(), "轮转").unwrap();
        }
        drop(connection);
        let dir = root.path().join(".touchstone/backups");
        fs::write(dir.join("corrupt-20260101T000000000Z.db"), b"c").unwrap();
        let entries = list_backups(root.path()).unwrap();
        let state_count = entries.iter().filter(|entry| entry.kind == "state").count();
        assert_eq!(state_count, 5);
        assert!(entries.iter().any(|entry| entry.kind == "corrupt"));
        let after = stats(root.path()).unwrap();
        assert!(after
            .migrations
            .iter()
            .any(|version| version == "0001_init.sql"));
    }
}

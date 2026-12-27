//! 数据库损坏隔离（ADR 0074）：打不开/损坏的 `state.db` 不静默删除，
//! 而是移到 `.touchstone/backups/corrupt-<UTC 时间戳>.db` 保留证据，再从 Markdown 重建新库。
use crate::error::AppError;
use std::fs;
use std::path::Path;

fn unique_corrupt_base(dir: &Path) -> String {
    let stamp = chrono::Utc::now().format("%Y%m%dT%H%M%S%3fZ").to_string();
    let mut base = format!("corrupt-{stamp}");
    let mut index = 2;
    while dir.join(format!("{base}.db")).exists() {
        base = format!("corrupt-{stamp}-{index}");
        index += 1;
    }
    base
}

/// 把损坏的 `state.db`（连同可能存在的 `-wal`/`-shm`）移入备份目录并保留，返回隔离文件名。
pub(crate) fn quarantine_corrupt(root: &Path) -> Result<String, AppError> {
    let dir = root.join(".touchstone/backups");
    fs::create_dir_all(&dir)?;
    let base = unique_corrupt_base(&dir);
    let source = root.join(".touchstone/state.db");
    let target = dir.join(format!("{base}.db"));
    fs::rename(&source, &target)?;
    for (suffix, ext) in [("-wal", "wal"), ("-shm", "shm")] {
        let sidecar = root.join(format!(".touchstone/state.db{suffix}"));
        if sidecar.is_file() {
            let _ = fs::rename(&sidecar, dir.join(format!("{base}.db-{ext}")));
        }
    }
    let name = format!("{base}.db");
    log::error!("数据库损坏，已隔离到 .touchstone/backups/{name}，将从 Markdown 重建");
    Ok(name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{list_backups, open_connection, stats, DbRecoveryInfo, MigrateOutcome};
    use crate::workspace;
    use rusqlite::params;
    use tempfile::tempdir;

    fn write_note(root: &Path, id: &str, body: &str) {
        let dir = root.join("library");
        fs::create_dir_all(&dir).unwrap();
        let meta = serde_json::json!({
            "id": id,
            "title": format!("标题 {id}"),
            "status": "reviewed",
            "verdict": "open",
            "tags": [],
            "source": { "kind": "manual", "path": "", "sha256": "", "importedAt": "2026-12-24T10:00:00+08:00" },
            "cleaning": { "mode": "fidelity", "report": null, "coverage": null },
            "rag": { "docId": null, "publishedTitle": null, "publishedAt": null, "contentHash": null, "workspace": "rag2" },
            "createdAt": "2026-12-24T10:00:00+08:00",
            "updatedAt": "2026-12-24T10:00:00+08:00"
        });
        fs::write(
            dir.join(format!("{id}.md")),
            format!(
                "---\n{}\n---\n{body}",
                serde_json::to_string(&meta).unwrap()
            ),
        )
        .unwrap();
    }

    fn corrupt_files(root: &Path) -> Vec<String> {
        list_backups(root)
            .unwrap()
            .into_iter()
            .filter(|entry| entry.kind == "corrupt")
            .map(|entry| entry.name)
            .collect()
    }

    fn assert_recovered(root: &Path, mode: &str, original: &[u8]) {
        let outcome: MigrateOutcome = crate::db::migrate_with_recovery(root).unwrap();
        let recovery: DbRecoveryInfo = outcome.recovery.expect("应返回损坏恢复告知");
        assert!(recovery.quarantined_file.starts_with("corrupt-"));
        assert!(recovery.quarantined_file.ends_with(".db"));
        assert_eq!(recovery.rebuilt_notes, 1);
        assert_eq!(recovery.rebuilt_versions, 1);
        let quarantined = root
            .join(".touchstone/backups")
            .join(&recovery.quarantined_file);
        assert_eq!(
            fs::read(&quarantined).unwrap(),
            original,
            "隔离文件必须保留原始字节"
        );
        assert!(root.join(".touchstone/state.db").is_file());
        let after = stats(root).unwrap();
        assert_eq!(after.tables.get("notes"), Some(&1));
        let integrity = crate::integrity::check(root).unwrap();
        assert!(integrity.missing_files.is_empty());
        assert!(integrity.unindexed_files.is_empty());
        assert_eq!(corrupt_files(root), vec![recovery.quarantined_file]);
        eprintln!("recovered {mode}");
    }

    #[test]
    fn non_sqlite_state_db_is_quarantined_and_rebuilt_from_markdown() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        write_note(root.path(), "note-a", "正文 A");
        let dir = root.path().join(".touchstone");
        fs::create_dir_all(&dir).unwrap();
        let original = b"this is not a sqlite database at all".to_vec();
        fs::write(dir.join("state.db"), &original).unwrap();
        fs::write(dir.join("state.db-wal"), b"wal-bytes").unwrap();

        assert_recovered(root.path(), "non-sqlite", &original);
        // 次生文件也一并移走，不留在工作区根目录。
        assert!(!dir.join("state.db-wal").is_file());
        let wal_files: Vec<String> = fs::read_dir(dir.join("backups"))
            .unwrap()
            .filter_map(Result::ok)
            .map(|entry| entry.file_name().to_string_lossy().to_string())
            .filter(|name| name.ends_with(".db-wal"))
            .collect();
        assert_eq!(wal_files.len(), 1);

        // 再次迁移不再触发恢复。
        let second = crate::db::migrate_with_recovery(root.path()).unwrap();
        assert!(second.recovery.is_none());
    }

    #[test]
    fn truncated_database_is_quarantined_and_rebuilt() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        write_note(root.path(), "note-a", "正文 A");
        crate::db::migrate(root.path()).unwrap();
        {
            let connection = open_connection(root.path().join(".touchstone/state.db")).unwrap();
            connection
                .execute(
                    "INSERT INTO notes (id, path, title, status, verdict, body_hash, updated_at) \
                     VALUES ('old', 'library/old.md', '旧', 'draft', 'open', 'h', 'now')",
                    params![],
                )
                .unwrap();
        }
        let path = root.path().join(".touchstone/state.db");
        let bytes = fs::read(&path).unwrap();
        fs::write(&path, &bytes[..bytes.len() / 3]).unwrap();
        let original = fs::read(&path).unwrap();

        assert_recovered(root.path(), "truncated", &original);
    }

    #[test]
    fn bit_flipped_database_is_quarantined_and_rebuilt() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        write_note(root.path(), "note-a", "正文 A");
        crate::db::migrate(root.path()).unwrap();
        let path = root.path().join(".touchstone/state.db");
        let mut corrupted = fs::read(&path).unwrap();
        for byte in &mut corrupted[64..192] {
            *byte ^= 0xFF;
        }
        fs::write(&path, &corrupted).unwrap();
        assert_recovered(root.path(), "bit-flip", &corrupted);
    }

    #[test]
    fn future_schema_database_is_not_quarantined() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        crate::db::migrate(root.path()).unwrap();
        {
            let connection = open_connection(root.path().join(".touchstone/state.db")).unwrap();
            connection
                .execute(
                    "INSERT INTO schema_migrations (version, applied_at) VALUES ('0099_future.sql', 'now')",
                    [],
                )
                .unwrap();
            connection
                .execute(
                    "UPDATE settings SET value = '0099_future.sql' WHERE key = 'schema_version'",
                    [],
                )
                .unwrap();
        }
        let before = fs::read(root.path().join(".touchstone/state.db")).unwrap();
        let error = crate::db::migrate(root.path()).unwrap_err();
        assert_eq!(error.code, "DB_MIGRATION_FAILED");
        assert!(corrupt_files(root.path()).is_empty());
        assert_eq!(
            fs::read(root.path().join(".touchstone/state.db")).unwrap(),
            before
        );
    }

    #[cfg(unix)]
    #[test]
    fn read_only_database_is_not_quarantined() {
        use std::os::unix::fs::PermissionsExt;
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        crate::db::migrate(root.path()).unwrap();
        let path = root.path().join(".touchstone/state.db");
        let before = fs::read(&path).unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o444)).unwrap();
        let error = crate::db::migrate(root.path()).unwrap_err();
        assert_ne!(error.code, "DB_CORRUPT");
        assert!(
            error.code == "FILE_READ_ONLY" || error.code == "DB_MIGRATION_FAILED",
            "只读库应返回可读错误，实际：{}",
            error.code.as_str()
        );
        assert!(corrupt_files(root.path()).is_empty());
        assert_eq!(fs::read(&path).unwrap(), before);
        fs::set_permissions(&path, fs::Permissions::from_mode(0o644)).unwrap();
    }
}

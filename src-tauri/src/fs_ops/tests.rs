use super::*;
use crate::workspace::ensure_layout;
use std::fs;
use tempfile::tempdir;

fn has_tmp_residue(dir: &Path) -> bool {
    let Ok(entries) = fs::read_dir(dir) else {
        return false;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if has_tmp_residue(&path) {
                return true;
            }
        } else if entry.file_name().to_string_lossy().contains(".tmp-") {
            return true;
        }
    }
    false
}

#[test]
fn atomic_write_keeps_previous_content_in_trash() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    write_atomic(root.path(), "library/a.md", "old").unwrap();
    write_atomic(root.path(), "library/a.md", "new").unwrap();

    assert_eq!(read_text(root.path(), "library/a.md").unwrap(), "new");
    let trash_root = root.path().join(".touchstone/trash");
    let mut found = false;
    for entry in fs::read_dir(&trash_root).unwrap() {
        let entry = entry.unwrap();
        if entry.path().join("library/a.md").exists() {
            found = true;
        }
    }
    assert!(found, "旧版本必须进入 trash");
    assert!(
        !has_tmp_residue(root.path()),
        "原子写不得留下 .tmp- 临时文件"
    );
}

#[test]
fn hash_matches_content() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    let result = write_atomic(root.path(), "library/a.md", "abc").unwrap();
    assert_eq!(result.hash, hash_file(root.path(), "library/a.md").unwrap());
    assert_eq!(result.bytes, 3);
}

#[test]
fn read_bytes_returns_binary_content() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    let bytes = [0_u8, 159, 146, 150];
    fs::write(root.path().join("library/bin.dat"), bytes).unwrap();
    assert_eq!(read_bytes(root.path(), "library/bin.dat").unwrap(), bytes);
    assert_eq!(
        read_bytes(root.path(), "library/missing.dat")
            .unwrap_err()
            .code,
        "FILE_NOT_FOUND"
    );
}

#[test]
fn write_bytes_round_trips_binary_attachment() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    let bytes = [0_u8, 159, 146, 150];

    let result = write_bytes(root.path(), "attachments/pic.png", &bytes).unwrap();

    assert_eq!(result.bytes, 4);
    assert_eq!(result.hash, sha256_bytes(&bytes));
    assert_eq!(
        read_bytes(root.path(), "attachments/pic.png").unwrap(),
        bytes
    );
    assert_eq!(
        write_bytes(root.path(), "attachments/../escape.png", &bytes)
            .unwrap_err()
            .code,
        "FILE_ESCAPE"
    );
}

#[test]
fn list_is_sorted() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    write_atomic(root.path(), "library/b.md", "b").unwrap();
    write_atomic(root.path(), "library/a.md", "a").unwrap();
    let entries = list(root.path(), "library").unwrap();
    assert_eq!(entries.first().unwrap().name, "a.md");
}

#[test]
fn path_escape_is_rejected() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    assert_eq!(
        read_text(root.path(), "../escape.md").unwrap_err().code,
        "FILE_ESCAPE"
    );
    assert_eq!(
        write_atomic(root.path(), "../escape.md", "x")
            .unwrap_err()
            .code,
        "FILE_ESCAPE"
    );
}

#[test]
fn move_to_trash_removes_file_and_keeps_copy() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    write_atomic(root.path(), "library/a.md", "old").unwrap();

    let target = move_to_trash(root.path(), "library/a.md").unwrap();
    assert!(!root.path().join("library/a.md").exists());
    assert!(root.path().join(target).exists());
}

#[test]
fn stat_reports_missing_file_as_absent() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    let value = stat(root.path(), "library/missing.md").unwrap();
    assert_eq!(value["exists"], serde_json::json!(false));
    assert_eq!(value["size"], serde_json::json!(0));
}

#[test]
fn missing_file_maps_to_file_not_found() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    let error = hash_file(root.path(), "library/missing.md").unwrap_err();
    assert_eq!(error.code, "FILE_NOT_FOUND");
}

#[test]
fn store_original_is_idempotent_and_hashes_content() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    let source_dir = tempdir().unwrap();
    let source = source_dir.path().join("note.md");
    fs::write(&source, "Backup Notes\n").unwrap();

    let first = store_original(root.path(), source.to_str().unwrap(), "md").unwrap();
    let second = store_original(root.path(), source.to_str().unwrap(), "md").unwrap();

    assert!(first.created);
    assert!(!second.created);
    assert_eq!(first.path, second.path);
    assert_eq!(first.sha256, hash_file(root.path(), &first.path).unwrap());
    assert_eq!(
        read_text(root.path(), &first.path).unwrap(),
        "Backup Notes\n"
    );
    assert_eq!(
        fs::read_dir(root.path().join("inbox/originals"))
            .unwrap()
            .count(),
        1
    );
}

#[test]
fn store_original_rejects_symlink_and_bad_extension() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    let outside = tempdir().unwrap();
    let target = outside.path().join("note.md");
    fs::write(&target, "x").unwrap();
    let link = outside.path().join("link.md");
    std::os::unix::fs::symlink(&target, &link).unwrap();

    assert_eq!(
        store_original(root.path(), link.to_str().unwrap(), "md")
            .unwrap_err()
            .code,
        "FILE_ESCAPE"
    );
    assert_eq!(
        store_original(root.path(), target.to_str().unwrap(), "../md")
            .unwrap_err()
            .code,
        "FILE_ESCAPE"
    );
}

#[test]
fn store_original_reports_missing_source() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    let error = store_original(root.path(), "/missing/note.md", "md").unwrap_err();
    assert_eq!(error.code, "FILE_NOT_FOUND");
}
#[test]
fn move_file_replaces_target_and_backs_up_old_content_once() {
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    write_atomic(root.path(), "custom-documents/a.json", "old").unwrap();
    write_atomic(root.path(), "custom-documents/a.json.tmp-1", "new").unwrap();

    move_file(
        root.path(),
        "custom-documents/a.json.tmp-1",
        "custom-documents/a.json",
    )
    .unwrap();

    assert_eq!(
        read_text(root.path(), "custom-documents/a.json").unwrap(),
        "new"
    );
    assert!(!root.path().join("custom-documents/a.json.tmp-1").exists());
    let trash_root = root.path().join(".touchstone/trash");
    let mut backups = 0;
    for entry in fs::read_dir(trash_root).unwrap() {
        if entry
            .unwrap()
            .path()
            .join("custom-documents/a.json")
            .exists()
        {
            backups += 1;
        }
    }
    assert_eq!(backups, 1);
    assert_eq!(
        move_file(
            root.path(),
            "custom-documents/missing.json",
            "custom-documents/b.json"
        )
        .unwrap_err()
        .code,
        "FILE_NOT_FOUND"
    );
}

fn note_text(id: &str, status: &str) -> String {
    let meta = serde_json::json!({
        "id": id,
        "title": format!("标题 {id}"),
        "status": status,
        "verdict": "open",
        "tags": [],
        "source": { "kind": "manual", "path": "", "sha256": "", "importedAt": "2026-12-24T10:00:00+08:00" },
        "cleaning": { "mode": "fidelity", "report": null, "coverage": null },
        "rag": { "docId": null, "publishedTitle": null, "publishedAt": null, "contentHash": null, "workspace": "rag2" },
        "createdAt": "2026-12-24T10:00:00+08:00",
        "updatedAt": "2026-12-24T10:00:00+08:00"
    });
    format!(
        "---\n{}\n---\n正文内容",
        serde_json::to_string(&meta).unwrap()
    )
}

#[test]
fn write_status_change_trash_and_restore_keep_derived_rows_in_sync() {
    use crate::db::open_connection;
    let root = tempdir().unwrap();
    ensure_layout(root.path()).unwrap();
    crate::db::migrate(root.path()).unwrap();
    let db_path = || root.path().join(".touchstone/state.db");
    let note_count = || -> i64 {
        open_connection(db_path())
            .unwrap()
            .query_row("SELECT COUNT(*) FROM notes", [], |row| row.get(0))
            .unwrap()
    };
    let version_count = || -> i64 {
        open_connection(db_path())
            .unwrap()
            .query_row("SELECT COUNT(*) FROM note_versions", [], |row| row.get(0))
            .unwrap()
    };
    let status = || -> String {
        open_connection(db_path())
            .unwrap()
            .query_row("SELECT status FROM notes WHERE id = 'note-a'", [], |row| {
                row.get(0)
            })
            .unwrap()
    };

    write_atomic(
        root.path(),
        "library/a.md",
        &note_text("note-a", "reviewed"),
    )
    .unwrap();
    assert_eq!(note_count(), 1);
    assert_eq!(version_count(), 1);
    assert_eq!(status(), "reviewed");

    // 同内容重复写不新增版本行；状态变更更新 notes.status。
    write_atomic(
        root.path(),
        "library/a.md",
        &note_text("note-a", "reviewed"),
    )
    .unwrap();
    assert_eq!(version_count(), 1);
    write_atomic(root.path(), "library/a.md", &note_text("note-a", "draft")).unwrap();
    assert_eq!(status(), "draft");
    assert_eq!(version_count(), 1);

    // 移入回收站后派生行删除、版本保留；恢复后重新出现。
    let trashed = move_to_trash(root.path(), "library/a.md").unwrap();
    assert_eq!(note_count(), 0);
    assert_eq!(version_count(), 1);
    let integrity = crate::integrity::check(root.path()).unwrap();
    assert_eq!(integrity.unindexed_files.len(), 0);
    assert_eq!(integrity.missing_files, Vec::<String>::new());
    let id = trashed
        .split(".touchstone/trash/")
        .nth(1)
        .and_then(|rest| rest.split('/').next())
        .expect("回收站路径应含备份 id");
    crate::trash::restore(root.path(), id).unwrap();
    assert_eq!(note_count(), 1);
    assert_eq!(status(), "draft");
    assert_eq!(version_count(), 1);
}

#[cfg(unix)]
#[test]
fn io_error_maps_unix_special_errors_to_english_messages() {
    let loop_error = io_error(
        "library/a.md",
        std::io::Error::from_raw_os_error(if cfg!(target_os = "macos") { 62 } else { 40 }),
    );
    assert_eq!(loop_error.code, "FILE_ESCAPE");
    assert!(loop_error
        .message
        .contains("Symlink loop; cannot resolve path"));
    assert!(loop_error.detail.is_some());

    let long_error = io_error(
        "library/a.md",
        std::io::Error::from_raw_os_error(if cfg!(target_os = "macos") { 63 } else { 36 }),
    );
    assert_eq!(long_error.code, "INVALID_INPUT");
    assert!(long_error.message.contains("Path too long"));

    let disk_error = io_error("library/a.md", std::io::Error::from_raw_os_error(28));
    assert_eq!(disk_error.code, "DISK_FULL");
    assert!(disk_error.message.contains("Insufficient disk space"));

    let other_error = io_error("library/a.md", std::io::Error::other("boom"));
    assert_eq!(other_error.code, "INTERNAL");
    assert!(other_error.message.contains("boom"));
}

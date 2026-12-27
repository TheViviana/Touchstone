//! 自动增量对账（ADR 0074）：Markdown 是唯一真相，`notes` / `note_versions` 是派生表。
//! 写路径按单文件收敛；启动时对全库做一次幂等对账，补/更新派生行但不删除磁盘缺失的线索行。
use super::{open_connection, parse_markdown_note, sha256_hex, version_id, MarkdownNote};
use crate::error::AppError;
use rusqlite::{params, OptionalExtension, Transaction};
use serde::Serialize;
use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ReconcileReport {
    pub inserted: usize,
    pub updated: usize,
    pub versions_added: usize,
    pub removed: usize,
    pub skipped: usize,
}

impl ReconcileReport {
    /// 是否发生了对派生表的实际修正（坏文件跳过不算修正）。
    pub fn has_fixes(&self) -> bool {
        self.inserted + self.updated + self.versions_added + self.removed > 0
    }
}

#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct SyncOutcome {
    pub changed: bool,
}

/// 与完整性扫描同一口径：`library/` 下的 `.md`，跳过 `.` 开头条目、`trash` 目录与符号链接。
pub(crate) fn is_library_markdown(relative: &str) -> bool {
    let normalized = relative.replace('\\', "/");
    let Some(rest) = normalized.strip_prefix("library/") else {
        return false;
    };
    if rest.is_empty() || !rest.ends_with(".md") {
        return false;
    }
    rest.split('/')
        .all(|part| !part.is_empty() && !part.starts_with('.') && part != "trash")
}

/// 递归扫描 `library/**/*.md`，返回相对工作区根的路径（正斜杠、已排序）。
pub(crate) fn scan_library_markdown(root: &Path) -> Result<Vec<String>, AppError> {
    let mut files = Vec::new();
    scan_recursive(root, &root.join("library"), &mut files)?;
    files.sort();
    Ok(files)
}

fn scan_recursive(root: &Path, dir: &Path, out: &mut Vec<String>) -> Result<(), AppError> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.into()),
    };
    let mut paths: Vec<PathBuf> = entries
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| !name.starts_with('.'))
        })
        .collect();
    paths.sort();
    for path in paths {
        let meta = match fs::symlink_metadata(&path) {
            Ok(meta) => meta,
            Err(_) => continue,
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        if meta.is_dir() {
            if path.file_name().and_then(|name| name.to_str()) == Some("trash") {
                continue;
            }
            scan_recursive(root, &path, out)?;
        } else if meta.is_file() && path.extension().and_then(|ext| ext.to_str()) == Some("md") {
            if let Ok(relative) = path.strip_prefix(root) {
                let relative = relative.to_string_lossy().replace('\\', "/");
                if is_library_markdown(&relative) {
                    out.push(relative);
                }
            }
        }
    }
    Ok(())
}

fn notes_table_ready(connection: &rusqlite::Connection) -> Result<bool, AppError> {
    let exists: i64 = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'notes')",
        [],
        |row| row.get(0),
    )?;
    Ok(exists == 1)
}

struct Applied {
    inserted: bool,
    updated: bool,
    versions_added: bool,
    removed: usize,
}

fn apply_note(
    transaction: &Transaction<'_>,
    relative: &str,
    note: &MarkdownNote,
) -> Result<Applied, AppError> {
    let body_hash = sha256_hex(note.body.as_bytes());
    // 同一路径下换了 id：旧 id 派生行是孤儿，删掉以免占用 UNIQUE(path)。
    let removed = transaction.execute(
        "DELETE FROM notes WHERE path = ?1 AND id <> ?2",
        params![relative, note.id],
    )?;
    let existing: Option<(String, String, String, String, String, String)> = transaction
        .query_row(
            "SELECT path, title, status, verdict, body_hash, updated_at FROM notes WHERE id = ?1",
            params![note.id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                    row.get(5)?,
                ))
            },
        )
        .optional()?;
    let desired = (
        relative.to_string(),
        note.title.clone(),
        note.status.clone(),
        note.verdict.clone(),
        body_hash.clone(),
        note.updated_at.clone(),
    );
    let (inserted, updated) = match existing {
        None => (true, false),
        Some(current) if current == desired => (false, false),
        Some(_) => (false, true),
    };
    transaction.execute(
        "INSERT INTO notes (id, path, title, status, verdict, body_hash, updated_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) \
         ON CONFLICT(id) DO UPDATE SET path = excluded.path, title = excluded.title, \
         status = excluded.status, verdict = excluded.verdict, \
         body_hash = excluded.body_hash, updated_at = excluded.updated_at",
        params![
            note.id,
            relative,
            note.title,
            note.status,
            note.verdict,
            body_hash,
            note.updated_at
        ],
    )?;
    let versions_added = transaction.execute(
        "INSERT OR IGNORE INTO note_versions (id, note_id, body_hash, path, created_at) \
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![
            version_id(&note.id, &body_hash),
            note.id,
            body_hash,
            relative,
            note.updated_at
        ],
    )? > 0;
    Ok(Applied {
        inserted,
        updated,
        versions_added,
        removed,
    })
}

/// 单文件收敛：笔记落盘/移动/删除后立即增量更新派生表；失败只记录不阻断写入，
/// 下次启动对账会兜底收敛。数据库尚未建好时安静跳过。
pub(crate) fn sync_path(root: &Path, relative: &str) -> Result<SyncOutcome, AppError> {
    if !is_library_markdown(relative) {
        return Ok(SyncOutcome::default());
    }
    let db_path = root.join(".touchstone/state.db");
    if !db_path.is_file() {
        return Ok(SyncOutcome::default());
    }
    let relative = relative.replace('\\', "/");
    let file_path = root.join(&relative);
    let mut connection = open_connection(&db_path)?;
    if !notes_table_ready(&connection)? {
        return Ok(SyncOutcome::default());
    }
    let outcome = if file_path.is_file() {
        let raw = match fs::read_to_string(&file_path) {
            Ok(raw) => raw,
            Err(error) => {
                log::warn!("笔记同步跳过（读取失败）：{relative} {error}");
                return Ok(SyncOutcome::default());
            }
        };
        match parse_markdown_note(&raw) {
            Ok(note) => {
                let transaction = connection.transaction()?;
                let applied = apply_note(&transaction, &relative, &note)?;
                transaction.commit()?;
                SyncOutcome {
                    changed: applied.inserted
                        || applied.updated
                        || applied.versions_added
                        || applied.removed > 0,
                }
            }
            Err(reason) => {
                log::warn!("笔记同步跳过（解析失败）：{relative} {reason}");
                SyncOutcome::default()
            }
        }
    } else {
        let removed = connection.execute(
            "DELETE FROM notes WHERE path = ?1",
            params![relative.as_str()],
        )?;
        SyncOutcome {
            changed: removed > 0,
        }
    };
    Ok(outcome)
}

/// 启动自动对账修复：磁盘有而库里没有或哈希/元数据不一致 → upsert + 幂等补版本；
/// 磁盘缺失的笔记保留数据库行（可恢复线索），只由完整性报告 missing_files。
pub(crate) fn reconcile(root: &Path) -> Result<ReconcileReport, AppError> {
    let db_path = root.join(".touchstone/state.db");
    if !db_path.is_file() {
        return Ok(ReconcileReport::default());
    }
    let files = scan_library_markdown(root)?;
    let mut parsed: Vec<(String, MarkdownNote)> = Vec::new();
    let mut skipped = 0usize;
    let mut seen_ids: BTreeSet<String> = BTreeSet::new();
    for relative in files {
        let raw = match fs::read_to_string(root.join(&relative)) {
            Ok(raw) => raw,
            Err(error) => {
                log::warn!("自动对账跳过不可读笔记：{relative} {error}");
                skipped += 1;
                continue;
            }
        };
        match parse_markdown_note(&raw) {
            Ok(note) => {
                if !seen_ids.insert(note.id.clone()) {
                    log::warn!("自动对账跳过重复 id 笔记：{relative}（id={}）", note.id);
                    skipped += 1;
                    continue;
                }
                parsed.push((relative, note));
            }
            Err(reason) => {
                log::warn!("自动对账跳过无效笔记：{relative}（{reason}）");
                skipped += 1;
            }
        }
    }

    let mut connection = open_connection(&db_path)?;
    if !notes_table_ready(&connection)? {
        return Ok(ReconcileReport::default());
    }
    let transaction = connection.transaction()?;
    let mut report = ReconcileReport {
        skipped,
        ..Default::default()
    };
    for (relative, note) in &parsed {
        let applied = apply_note(&transaction, relative, note)?;
        report.inserted += usize::from(applied.inserted);
        report.updated += usize::from(applied.updated);
        report.versions_added += usize::from(applied.versions_added);
        report.removed += applied.removed;
    }
    transaction.commit()?;
    Ok(report)
}

/// 供变更日志与测试复用的轻量统计：返回笔记 id -> body_hash 的映射。
#[cfg(test)]
pub(crate) fn note_hashes(root: &Path) -> std::collections::BTreeMap<String, String> {
    let connection = open_connection(root.join(".touchstone/state.db"))
        .unwrap_or_else(|_| panic!("数据库打开失败"));
    let mut statement = connection
        .prepare("SELECT id, body_hash FROM notes ORDER BY id")
        .expect("查询 notes 失败");
    let rows = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .expect("读取 notes 失败");
    rows.map(Result::unwrap).collect()
}

#[cfg(test)]
pub(crate) fn version_count(root: &Path, note_id: &str) -> usize {
    let connection = open_connection(root.join(".touchstone/state.db")).expect("数据库打开失败");
    let count: i64 = connection
        .query_row(
            "SELECT COUNT(*) FROM note_versions WHERE note_id = ?1",
            params![note_id],
            |row| row.get(0),
        )
        .expect("读取 note_versions 失败");
    count as usize
}

#[cfg(test)]
fn write_note_file(path: &Path, id: &str, body: &str) {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).unwrap();
    }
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
        path,
        format!(
            "---\n{}\n---\n{body}",
            serde_json::to_string(&meta).unwrap()
        ),
    )
    .unwrap();
}

#[cfg(test)]
fn write_note(root: &Path, file: &str, id: &str, body: &str) {
    write_note_file(&root.join("library").join(file), id, body);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::integrity;
    use crate::workspace;
    use tempfile::tempdir;

    fn setup(root: &Path) {
        workspace::ensure_layout(root).unwrap();
        super::super::migrate(root).unwrap();
    }

    #[test]
    fn write_syncs_note_and_versions_idempotently() {
        let root = tempdir().unwrap();
        setup(root.path());
        write_note(root.path(), "a.md", "note-a", "正文 A");
        let outcome = sync_path(root.path(), "library/a.md").unwrap();
        assert!(outcome.changed);
        let hashes = note_hashes(root.path());
        let expected = sha256_hex("正文 A".as_bytes());
        assert_eq!(hashes.get("note-a"), Some(&expected));
        assert_eq!(version_count(root.path(), "note-a"), 1);

        // 同内容重复写不新增版本行。
        sync_path(root.path(), "library/a.md").unwrap();
        assert_eq!(version_count(root.path(), "note-a"), 1);

        write_note(root.path(), "a.md", "note-a", "正文 B");
        sync_path(root.path(), "library/a.md").unwrap();
        assert_eq!(version_count(root.path(), "note-a"), 2);
        assert_eq!(
            note_hashes(root.path()).get("note-a"),
            Some(&sha256_hex("正文 B".as_bytes()))
        );
    }

    #[test]
    fn removing_note_file_deletes_row_and_leaves_versions() {
        let root = tempdir().unwrap();
        setup(root.path());
        write_note(root.path(), "a.md", "note-a", "正文 A");
        sync_path(root.path(), "library/a.md").unwrap();
        fs::remove_file(root.path().join("library/a.md")).unwrap();
        let outcome = sync_path(root.path(), "library/a.md").unwrap();
        assert!(outcome.changed);
        assert!(note_hashes(root.path()).is_empty());
        assert_eq!(version_count(root.path(), "note-a"), 1);
        let report = integrity::check(root.path()).unwrap();
        assert_eq!(report.unindexed_files.len(), 0);
        assert_eq!(report.missing_files.len(), 0);
    }

    #[test]
    fn external_library_edits_converge_on_reconcile() {
        let root = tempdir().unwrap();
        setup(root.path());
        // 外部直接写入，不经过 fs_ops 写路径。
        write_note(root.path(), "ext.md", "note-ext", "外部正文");
        let report = reconcile(root.path()).unwrap();
        assert_eq!(report.inserted, 1);
        assert_eq!(report.versions_added, 1);
        assert!(report.has_fixes());
        assert!(integrity::check(root.path())
            .unwrap()
            .unindexed_files
            .is_empty());

        // 再跑一次幂等：无任何修复、无多余版本行。
        let second = reconcile(root.path()).unwrap();
        assert_eq!(second, ReconcileReport::default());
        assert_eq!(version_count(root.path(), "note-ext"), 1);
    }

    #[test]
    fn reconcile_keeps_db_row_when_disk_file_is_missing() {
        let root = tempdir().unwrap();
        setup(root.path());
        write_note(root.path(), "gone.md", "note-gone", "正文");
        sync_path(root.path(), "library/gone.md").unwrap();
        fs::remove_file(root.path().join("library/gone.md")).unwrap();

        let report = reconcile(root.path()).unwrap();
        assert!(!report.has_fixes());
        assert!(note_hashes(root.path()).contains_key("note-gone"));
        let integrity = integrity::check(root.path()).unwrap();
        assert_eq!(integrity.missing_files, vec!["library/gone.md".to_string()]);
    }

    #[test]
    fn sync_skips_non_library_invalid_and_missing_database() {
        let root = tempdir().unwrap();
        setup(root.path());
        // 非 library 路径不触碰数据库。
        assert!(!sync_path(root.path(), "staging/x.md").unwrap().changed);
        write_note(root.path(), "bad.md", "note-bad", "正文");
        fs::write(root.path().join("library/bad.md"), "没有 frontmatter").unwrap();
        assert!(!sync_path(root.path(), "library/bad.md").unwrap().changed);
        // 嵌套目录可被同步，`.` 开头文件被扫描规则排除。
        write_note_file(
            &root.path().join("library/nested/deep.md"),
            "note-deep",
            "嵌套",
        );
        assert!(
            sync_path(root.path(), "library/nested/deep.md")
                .unwrap()
                .changed
        );
        assert_eq!(
            scan_library_markdown(root.path()).unwrap(),
            vec!["library/bad.md", "library/nested/deep.md"]
        );
        fs::write(root.path().join("library/.hidden.md"), "x").unwrap();
        assert!(!scan_library_markdown(root.path())
            .unwrap()
            .contains(&"library/.hidden.md".to_string()));

        let fresh = tempdir().unwrap();
        workspace::ensure_layout(fresh.path()).unwrap();
        assert!(!sync_path(fresh.path(), "library/a.md").unwrap().changed);
    }

    #[test]
    fn reconcile_replaces_stale_id_for_same_path_and_counts_invalid_files() {
        let root = tempdir().unwrap();
        setup(root.path());
        write_note(root.path(), "a.md", "note-a", "正文");
        sync_path(root.path(), "library/a.md").unwrap();
        // 同一路径 frontmatter 换了 id：旧 id 行应被清理，不留 UNIQUE(path) 冲突。
        let raw = fs::read_to_string(root.path().join("library/a.md")).unwrap();
        fs::write(
            root.path().join("library/a.md"),
            raw.replace("\"note-a\"", "\"note-new\""),
        )
        .unwrap();
        let report = reconcile(root.path()).unwrap();
        assert_eq!(report.removed, 1);
        assert_eq!(report.inserted, 1);
        let hashes = note_hashes(root.path());
        assert!(!hashes.contains_key("note-a"));
        assert!(hashes.contains_key("note-new"));

        fs::write(root.path().join("library/broken.md"), "坏文件").unwrap();
        let broken = reconcile(root.path()).unwrap();
        assert_eq!(broken.skipped, 1);
        assert!(!broken.has_fixes());
    }

    #[test]
    fn report_serializes_camel_case() {
        let json = serde_json::to_value(ReconcileReport {
            inserted: 1,
            updated: 2,
            versions_added: 3,
            removed: 4,
            skipped: 5,
        })
        .unwrap();
        assert_eq!(json["inserted"], 1);
        assert_eq!(json["versionsAdded"], 3);
        assert_eq!(json["skipped"], 5);
    }

    #[test]
    fn sync_path_reports_internal_error_when_notes_table_missing() {
        let root = tempdir().unwrap();
        setup(root.path());
        let connection = open_connection(root.path().join(".touchstone/state.db")).unwrap();
        connection.execute("DROP TABLE notes", []).unwrap();
        drop(connection);
        assert!(!sync_path(root.path(), "library/a.md").unwrap().changed);
        assert!(!reconcile(root.path()).unwrap().has_fixes());
    }

    #[test]
    fn sync_path_without_notes_table_is_noop_even_with_file() {
        let root = tempdir().unwrap();
        setup(root.path());
        write_note(root.path(), "a.md", "note-a", "正文");
        let connection = open_connection(root.path().join(".touchstone/state.db")).unwrap();
        connection.execute("DROP TABLE notes", []).unwrap();
        drop(connection);
        assert!(!sync_path(root.path(), "library/a.md").unwrap().changed);
    }
}

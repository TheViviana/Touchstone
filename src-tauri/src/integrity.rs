//! 只读完整性对账（ADR 0061）：比较数据库笔记、磁盘 Markdown 与向量索引引用。
//! 只报告事实，不做任何自动修复。
use crate::db;
use crate::error::{AppError, ErrorCode};
use crate::rag_index::INDEX_DIR;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

const MAX_ITEMS: usize = 50;

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct IntegrityReport {
    pub notes_in_db: i64,
    pub files_on_disk: i64,
    pub chunks_in_index: i64,
    pub missing_files: Vec<String>,
    pub unindexed_files: Vec<String>,
    pub stale_chunks: Vec<String>,
    pub truncated: bool,
}

fn is_library_markdown(path: &Path) -> bool {
    path.extension().and_then(|ext| ext.to_str()) == Some("md")
}

/// 递归扫描 `library/**/*.md`：跳过 symlink、`.` 开头条目与 `trash/` 目录。
fn scan_library(root: &Path, dir: &Path, out: &mut Vec<String>) -> Result<(), AppError> {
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
            scan_library(root, &path, out)?;
        } else if meta.is_file() && is_library_markdown(&path) {
            if let Ok(relative) = path.strip_prefix(root) {
                out.push(relative.to_string_lossy().replace('\\', "/"));
            }
        }
    }
    Ok(())
}

struct DbView {
    paths: BTreeSet<String>,
    note_ids: BTreeSet<String>,
    doc_to_note: BTreeMap<String, String>,
}

fn db_notes_and_doc_map(root: &Path) -> Result<DbView, AppError> {
    let db_path = root.join(".touchstone/state.db");
    let mut paths = BTreeSet::new();
    let mut note_ids = BTreeSet::new();
    let mut doc_to_note = BTreeMap::new();
    if !db_path.is_file() {
        return Ok(DbView {
            paths,
            note_ids,
            doc_to_note,
        });
    }
    let connection = db::open_connection(&db_path)?;
    let mut statement = connection.prepare("SELECT id, path FROM notes")?;
    let rows = statement.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    for row in rows {
        let (id, path) = row?;
        note_ids.insert(id);
        paths.insert(path);
    }
    if let Ok(mut records) = connection.prepare("SELECT note_id, doc_id FROM publish_records") {
        if let Ok(rows) = records.query_map([], |row| {
            Ok((row.get::<_, Option<String>>(0)?, row.get::<_, String>(1)?))
        }) {
            for row in rows {
                let (note_id, doc_id) = row?;
                if let Some(note_id) = note_id {
                    doc_to_note.insert(doc_id, note_id);
                }
            }
        }
    }
    Ok(DbView {
        paths,
        note_ids,
        doc_to_note,
    })
}

fn manifest_doc_map(root: &Path) -> BTreeMap<String, String> {
    let manifest_path = root.join(INDEX_DIR).join("manifest.json");
    let Ok(raw) = fs::read_to_string(manifest_path) else {
        return BTreeMap::new();
    };
    let Ok(value) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return BTreeMap::new();
    };
    let mut map = BTreeMap::new();
    if let Some(docs) = value.get("docs").and_then(|docs| docs.as_array()) {
        for doc in docs {
            let Some(doc_id) = doc.get("docId").and_then(|item| item.as_str()) else {
                continue;
            };
            if let Some(note_id) = doc.get("noteId").and_then(|item| item.as_str()) {
                map.insert(doc_id.to_string(), note_id.to_string());
            }
        }
    }
    map
}

struct IndexScan {
    doc_ids: BTreeSet<String>,
    stale_chunks: BTreeSet<String>,
}

fn scan_index(
    root: &Path,
    note_ids: &BTreeSet<String>,
    doc_to_note: &BTreeMap<String, String>,
) -> Result<IndexScan, AppError> {
    let chunks_path = root.join(INDEX_DIR).join("chunks.jsonl");
    let raw = match fs::read_to_string(&chunks_path) {
        Ok(raw) => raw,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Ok(IndexScan {
                doc_ids: BTreeSet::new(),
                stale_chunks: BTreeSet::new(),
            });
        }
        Err(error) => return Err(error.into()),
    };
    let mut doc_ids = BTreeSet::new();
    let mut stale_chunks = BTreeSet::new();
    let manifest_map = manifest_doc_map(root);
    for line in raw.lines().filter(|line| !line.trim().is_empty()) {
        let value: serde_json::Value = serde_json::from_str(line).map_err(|error| {
            AppError::new(
                ErrorCode::IndexStale,
                format!("Unparseable line in chunks.jsonl: {error}"),
            )
        })?;
        let chunk_id = value
            .get("id")
            .and_then(|item| item.as_str())
            .unwrap_or_default();
        let doc_id = value
            .get("docId")
            .or_else(|| value.get("doc_id"))
            .and_then(|item| item.as_str())
            .unwrap_or_default();
        if !doc_id.is_empty() {
            doc_ids.insert(doc_id.to_string());
        }
        let note_id = value
            .get("noteId")
            .or_else(|| value.get("note_id"))
            .and_then(|item| item.as_str())
            .or_else(|| {
                manifest_map
                    .get(doc_id)
                    .map(|item| item.as_str())
                    .or_else(|| doc_to_note.get(doc_id).map(|item| item.as_str()))
            });
        if let Some(note_id) = note_id {
            if !note_ids.contains(note_id) {
                let label = if chunk_id.is_empty() {
                    doc_id
                } else {
                    chunk_id
                };
                if !label.is_empty() {
                    stale_chunks.insert(label.to_string());
                }
            }
        }
    }
    Ok(IndexScan {
        doc_ids,
        stale_chunks,
    })
}

fn capped(items: BTreeSet<String>, truncated: &mut bool) -> Vec<String> {
    let mut list: Vec<String> = items.into_iter().collect();
    if list.len() > MAX_ITEMS {
        *truncated = true;
        // 长度守卫：只有超过 MAX_ITEMS 才截断，切片界恒在范围内。
        list.truncate(MAX_ITEMS);
    }
    list
}

pub fn check(root: &Path) -> Result<IntegrityReport, AppError> {
    let db_view = db_notes_and_doc_map(root)?;
    let note_paths = db_view.paths;
    let mut disk_files = Vec::new();
    scan_library(root, &root.join("library"), &mut disk_files)?;
    let disk_set: BTreeSet<String> = disk_files.iter().cloned().collect();
    let scan = scan_index(root, &db_view.note_ids, &db_view.doc_to_note)?;

    let mut truncated = false;
    let missing: BTreeSet<String> = note_paths.difference(&disk_set).cloned().collect();
    let unindexed: BTreeSet<String> = disk_set.difference(&note_paths).cloned().collect();
    let report = IntegrityReport {
        notes_in_db: note_paths.len() as i64,
        files_on_disk: disk_set.len() as i64,
        chunks_in_index: scan.doc_ids.len() as i64,
        missing_files: capped(missing, &mut truncated),
        unindexed_files: capped(unindexed, &mut truncated),
        stale_chunks: capped(scan.stale_chunks, &mut truncated),
        truncated,
    };
    let (missing, unindexed, stale) = (
        report.missing_files.len(),
        report.unindexed_files.len(),
        report.stale_chunks.len(),
    );
    let (db, disk, chunks) = (
        report.notes_in_db,
        report.files_on_disk,
        report.chunks_in_index,
    );
    log::info!("integrity db={db} disk={disk} chunks={chunks}");
    log::info!("diff missing={missing} unindexed={unindexed} stale={stale}");
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::workspace;
    use rusqlite::params;
    use tempfile::tempdir;

    fn write_note(root: &Path, relative: &str, body: &str) {
        let path = root.join(relative);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(path, body).unwrap();
    }

    fn setup_db(root: &Path, notes: &[(&str, &str)]) {
        db::migrate(root).unwrap();
        let connection = db::open_connection(root.join(".touchstone/state.db")).unwrap();
        for (id, path) in notes {
            connection
                .execute(
                    "INSERT INTO notes (id, path, title, status, verdict, body_hash, updated_at) \
                     VALUES (?1, ?2, ?3, 'draft', 'open', 'hash', '2026-01-01T00:00:00Z')",
                    params![id, path, id],
                )
                .unwrap();
        }
    }

    fn write_index(root: &Path, docs: &[(&str, &str)], chunks: &[(&str, &str, &str)]) {
        let dir = root.join(INDEX_DIR);
        fs::create_dir_all(&dir).unwrap();
        let docs_json: Vec<serde_json::Value> = docs
            .iter()
            .map(|(doc_id, note_id)| serde_json::json!({ "docId": doc_id, "noteId": note_id }))
            .collect();
        fs::write(
            dir.join("manifest.json"),
            serde_json::json!({ "docs": docs_json }).to_string(),
        )
        .unwrap();
        let lines: Vec<String> = chunks
            .iter()
            .map(|(id, doc_id, note_id)| {
                serde_json::json!({ "id": id, "docId": doc_id, "noteId": note_id }).to_string()
            })
            .collect();
        fs::write(dir.join("chunks.jsonl"), lines.join("\n")).unwrap();
    }

    #[test]
    fn consistent_workspace_reports_no_issues() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        write_note(root.path(), "library/a.md", "a");
        setup_db(root.path(), &[("note-a", "library/a.md")]);
        write_index(
            root.path(),
            &[("kb-a", "note-a")],
            &[("c1", "kb-a", "note-a"), ("c2", "kb-a", "note-a")],
        );
        let report = check(root.path()).unwrap();
        assert_eq!(report.notes_in_db, 1);
        assert_eq!(report.files_on_disk, 1);
        assert_eq!(report.chunks_in_index, 1);
        assert!(report.missing_files.is_empty());
        assert!(report.unindexed_files.is_empty());
        assert!(report.stale_chunks.is_empty());
        assert!(!report.truncated);
    }

    #[test]
    fn reports_missing_files_when_db_row_has_no_disk_file() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        write_note(root.path(), "library/keep.md", "k");
        setup_db(
            root.path(),
            &[("note-a", "library/a.md"), ("note-b", "library/keep.md")],
        );
        let report = check(root.path()).unwrap();
        assert_eq!(report.notes_in_db, 2);
        assert_eq!(report.files_on_disk, 1);
        assert_eq!(report.missing_files, vec!["library/a.md".to_string()]);
        assert!(!report.truncated);
    }

    #[test]
    fn reports_unindexed_files_and_ignores_dot_and_trash_and_symlink() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        write_note(root.path(), "library/known.md", "k");
        write_note(root.path(), "library/new.md", "n");
        write_note(root.path(), "library/nested/deep.md", "d");
        write_note(root.path(), "library/trash/old.md", "o");
        write_note(root.path(), "library/.hidden.md", "h");
        #[cfg(unix)]
        std::os::unix::fs::symlink(
            root.path().join("library/new.md"),
            root.path().join("library/link.md"),
        )
        .unwrap();
        setup_db(root.path(), &[("note-a", "library/known.md")]);
        let report = check(root.path()).unwrap();
        assert_eq!(report.files_on_disk, 3);
        assert_eq!(
            report.unindexed_files,
            vec![
                "library/nested/deep.md".to_string(),
                "library/new.md".to_string()
            ]
        );
    }

    #[test]
    fn reports_stale_chunks_when_note_is_gone() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        write_note(root.path(), "library/a.md", "a");
        setup_db(root.path(), &[("note-a", "library/a.md")]);
        write_index(
            root.path(),
            &[("kb-a", "note-a"), ("kb-gone", "note-gone")],
            &[("c1", "kb-a", "note-a"), ("c2", "kb-gone", "note-gone")],
        );
        let report = check(root.path()).unwrap();
        assert_eq!(report.chunks_in_index, 2);
        assert_eq!(report.stale_chunks, vec!["c2".to_string()]);
    }

    #[test]
    fn caps_each_category_at_fifty_and_marks_truncated() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        let entries: Vec<(String, String)> = (0..55)
            .map(|index| {
                (
                    format!("note-{index}"),
                    format!("library/missing-{index}.md"),
                )
            })
            .collect();
        let borrowed: Vec<(&str, &str)> = entries
            .iter()
            .map(|(id, path)| (id.as_str(), path.as_str()))
            .collect();
        setup_db(root.path(), &borrowed);
        let report = check(root.path()).unwrap();
        assert_eq!(report.notes_in_db, 55);
        assert_eq!(report.missing_files.len(), 50);
        assert!(report.truncated);
    }

    #[test]
    fn missing_index_and_database_are_treated_as_empty() {
        let root = tempdir().unwrap();
        let report = check(root.path()).unwrap();
        assert_eq!(report.notes_in_db, 0);
        assert_eq!(report.files_on_disk, 0);
        assert_eq!(report.chunks_in_index, 0);
        assert!(!report.truncated);
    }

    #[test]
    fn reports_stale_chunks_from_publish_records_fallback() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        write_note(root.path(), "library/a.md", "a");
        setup_db(root.path(), &[("note-a", "library/a.md")]);
        let connection = db::open_connection(root.path().join(".touchstone/state.db")).unwrap();
        connection
            .execute(
                "INSERT INTO publish_records (id, note_id, doc_id, doc_path, published_title, content_hash, published_at, status) \
                 VALUES ('pub-1', 'note-gone', 'kb-pub', 'custom-documents/gone.json', 'gone', 'h', '2026-01-01T00:00:00Z', 'published')",
                [],
            )
            .unwrap();
        let dir = root.path().join(INDEX_DIR);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("manifest.json"), "{not-json").unwrap();
        fs::write(
            dir.join("chunks.jsonl"),
            serde_json::json!({ "id": "chunk-pub", "doc_id": "kb-pub" }).to_string(),
        )
        .unwrap();
        let report = check(root.path()).unwrap();
        assert_eq!(report.chunks_in_index, 1);
        assert_eq!(report.stale_chunks, vec!["chunk-pub".to_string()]);
    }

    #[test]
    fn manifest_doc_map_skips_incomplete_docs_and_falls_back_to_manifest_note() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        write_note(root.path(), "library/a.md", "a");
        setup_db(root.path(), &[("note-a", "library/a.md")]);
        let dir = root.path().join(INDEX_DIR);
        fs::create_dir_all(&dir).unwrap();
        let manifest = serde_json::json!({
            "docs": [
                { "noteId": "note-a" },
                { "docId": "kb-empty" },
                { "docId": "kb-a", "noteId": "note-a" }
            ]
        });
        fs::write(dir.join("manifest.json"), manifest.to_string()).unwrap();
        let lines = [
            serde_json::json!({ "id": "c1", "docId": "kb-a" }).to_string(),
            serde_json::json!({ "id": "c2", "docId": "kb-empty" }).to_string(),
        ];
        fs::write(dir.join("chunks.jsonl"), lines.join("\n")).unwrap();
        let report = check(root.path()).unwrap();
        assert_eq!(report.chunks_in_index, 2);
        assert!(report.stale_chunks.is_empty());
        assert_eq!(report.missing_files.len(), 0);
    }

    #[test]
    fn malformed_chunks_line_returns_index_stale() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        let dir = root.path().join(INDEX_DIR);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("chunks.jsonl"), "{bad").unwrap();
        let error = check(root.path()).unwrap_err();
        assert_eq!(error.code, "INDEX_STALE");
    }

    #[test]
    fn icloud_placeholder_is_not_counted_as_unindexed() {
        let root = tempdir().unwrap();
        workspace::ensure_layout(root.path()).unwrap();
        write_note(root.path(), "library/known.md", "k");
        write_note(root.path(), "library/.pending.md.icloud", "");
        setup_db(root.path(), &[("note-a", "library/known.md")]);
        let report = check(root.path()).unwrap();
        assert_eq!(report.files_on_disk, 1);
        assert!(report.unindexed_files.is_empty());
        assert!(report.missing_files.is_empty());
    }

    #[test]
    fn library_path_that_is_a_file_returns_io_error() {
        let root = tempdir().unwrap();
        fs::write(root.path().join("library"), "not-a-directory").unwrap();
        let error = check(root.path()).unwrap_err();
        assert_eq!(error.code, "INTERNAL");
    }
}

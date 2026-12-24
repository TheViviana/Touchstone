use crate::error::AppError;
use crate::workspace::ensure_layout;
use rusqlite::{params, Connection};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::Path;

const MIGRATIONS: &[(&str, &str)] =
    &[("0001_init.sql", include_str!("../migrations/0001_init.sql"))];

const TABLES: &[&str] = &[
    "notes",
    "note_versions",
    "publish_records",
    "jobs",
    "ask_sessions",
    "ask_messages",
    "citations",
    "settings",
];

#[derive(Debug, Serialize)]
pub struct DbStats {
    pub migrations: Vec<String>,
    pub tables: BTreeMap<String, i64>,
}

pub fn migrate(root: &Path) -> Result<Vec<String>, AppError> {
    ensure_layout(root)?;
    let path = root.join(".touchstone/state.db");
    let mut connection = Connection::open(path)?;
    connection.pragma_update(None, "journal_mode", "WAL")?;
    connection.pragma_update(None, "foreign_keys", "ON")?;
    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version TEXT PRIMARY KEY,
            applied_at TEXT NOT NULL
        );",
    )?;

    let mut applied: HashSet<String> = HashSet::new();
    {
        let mut statement = connection.prepare("SELECT version FROM schema_migrations")?;
        let rows = statement.query_map([], |row| row.get::<_, String>(0))?;
        for row in rows {
            applied.insert(row?);
        }
    }

    let mut versions = Vec::new();
    for (name, sql) in MIGRATIONS {
        if applied.contains(*name) {
            versions.push((*name).to_string());
            continue;
        }
        let transaction = connection.transaction()?;
        transaction.execute_batch(sql)?;
        transaction.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
            params![name, chrono::Local::now().to_rfc3339()],
        )?;
        transaction.commit()?;
        versions.push((*name).to_string());
    }

    seed_minimal_metadata(&connection)?;
    Ok(versions)
}

fn seed_minimal_metadata(connection: &Connection) -> Result<(), AppError> {
    let schema_version = MIGRATIONS.last().map(|(name, _)| *name).unwrap_or_default();
    let initialized_at = chrono::Local::now().to_rfc3339();
    // schema_version 与 app_version 跟随当前构建：升级后必须改写，否则界面报旧版本。
    for (key, value) in [
        ("schema_version", schema_version),
        ("app_version", env!("CARGO_PKG_VERSION")),
    ] {
        connection.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2) \
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
    }
    // 首次初始化时间只写一次，后续迁移不得改写。
    connection.execute(
        "INSERT OR IGNORE INTO settings (key, value) VALUES (?1, ?2)",
        params!["workspace_initialized_at", initialized_at.as_str()],
    )?;
    Ok(())
}

pub fn stats(root: &Path) -> Result<DbStats, AppError> {
    let path = root.join(".touchstone/state.db");
    let connection = Connection::open(path)?;
    let mut migrations = Vec::new();
    {
        let mut statement =
            connection.prepare("SELECT version FROM schema_migrations ORDER BY version")?;
        let rows = statement.query_map([], |row| row.get::<_, String>(0))?;
        for row in rows {
            migrations.push(row?);
        }
    }

    let mut tables = BTreeMap::new();
    for table in TABLES {
        let count: i64 =
            connection.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| {
                row.get(0)
            })?;
        tables.insert((*table).to_string(), count);
    }

    Ok(DbStats { migrations, tables })
}

#[derive(Debug, Serialize, PartialEq)]
pub struct SkippedNote {
    pub path: String,
    pub reason: String,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DbRebuildResult {
    pub notes: usize,
    pub versions: usize,
    pub skipped: Vec<SkippedNote>,
}

struct MarkdownNote {
    id: String,
    title: String,
    status: String,
    verdict: String,
    updated_at: String,
    body: String,
}

const NOTE_STATUSES: &[&str] = &["draft", "cleaned", "reviewed", "published", "withdrawn"];
const VERDICTS: &[&str] = &["supported", "refuted", "open"];

fn parse_markdown_note(raw: &str) -> Result<MarkdownNote, String> {
    let rest = raw
        .strip_prefix("---\n")
        .ok_or_else(|| "笔记缺少 frontmatter".to_string())?;
    let end = rest
        .find("\n---")
        .ok_or_else(|| "笔记 frontmatter 未闭合".to_string())?;
    let value: serde_json::Value = serde_json::from_str(&rest[..end])
        .map_err(|_| "笔记 frontmatter 不是合法 JSON".to_string())?;
    let field = |name: &str| -> Result<String, String> {
        value
            .get(name)
            .and_then(serde_json::Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| format!("frontmatter 缺少字符串字段：{name}"))
    };
    let id = field("id")?;
    if id.is_empty() {
        return Err("frontmatter 的 id 为空".to_string());
    }
    let status = field("status")?;
    if !NOTE_STATUSES.contains(&status.as_str()) {
        return Err(format!("frontmatter 的 status 不合法：{status}"));
    }
    let verdict = field("verdict")?;
    if !VERDICTS.contains(&verdict.as_str()) {
        return Err(format!("frontmatter 的 verdict 不合法：{verdict}"));
    }
    let body = rest[end + 4..]
        .strip_prefix('\n')
        .unwrap_or(&rest[end + 4..])
        .to_string();
    Ok(MarkdownNote {
        id,
        title: field("title")?,
        status,
        verdict,
        updated_at: field("updatedAt")?,
        body,
    })
}

fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    digest.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// 从 `library/*.md` 重建 `notes` 与 `note_versions`（`Prompt.md` 5.4、ADR 0035）：
/// 先迁移建表，再在一个事务里清空并重写两张派生表；坏文件逐条跳过并返回原因，不阻断整体重建。
pub fn rebuild_from_markdown(root: &Path) -> Result<DbRebuildResult, AppError> {
    migrate(root)?;
    let library = root.join("library");
    let mut files: Vec<_> = fs::read_dir(&library)?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.is_file() && path.extension().and_then(|ext| ext.to_str()) == Some("md")
        })
        .collect();
    files.sort();

    let mut parsed: Vec<(String, MarkdownNote)> = Vec::new();
    let mut skipped: Vec<SkippedNote> = Vec::new();
    let mut seen_ids: HashSet<String> = HashSet::new();
    for path in files {
        let name = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or_default()
            .to_string();
        let relative = format!("library/{name}");
        let raw = match fs::read_to_string(&path) {
            Ok(text) => text,
            Err(error) => {
                skipped.push(SkippedNote {
                    path: relative,
                    reason: format!("读取失败：{error}"),
                });
                continue;
            }
        };
        match parse_markdown_note(&raw) {
            Ok(note) => {
                if !seen_ids.insert(note.id.clone()) {
                    skipped.push(SkippedNote {
                        path: relative,
                        reason: format!("笔记 id 重复：{}", note.id),
                    });
                    continue;
                }
                parsed.push((relative, note));
            }
            Err(reason) => skipped.push(SkippedNote {
                path: relative,
                reason,
            }),
        }
    }

    let mut connection = Connection::open(root.join(".touchstone/state.db"))?;
    connection.pragma_update(None, "foreign_keys", "ON")?;
    let transaction = connection.transaction()?;
    transaction.execute("DELETE FROM note_versions", [])?;
    transaction.execute("DELETE FROM notes", [])?;
    {
        let mut insert_note = transaction.prepare(
            "INSERT INTO notes (id, path, title, status, verdict, body_hash, updated_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        )?;
        let mut insert_version = transaction.prepare(
            "INSERT INTO note_versions (id, note_id, body_hash, path, created_at) \
             VALUES (?1, ?2, ?3, ?4, ?5)",
        )?;
        for (relative, note) in &parsed {
            let body_hash = sha256_hex(note.body.as_bytes());
            insert_note.execute(params![
                note.id,
                relative,
                note.title,
                note.status,
                note.verdict,
                body_hash,
                note.updated_at
            ])?;
            let version_id = format!("ver-{}-{}", note.id, &body_hash[..12.min(body_hash.len())]);
            insert_version.execute(params![
                version_id,
                note.id,
                body_hash,
                relative,
                note.updated_at
            ])?;
        }
    }
    transaction.commit()?;

    Ok(DbRebuildResult {
        notes: parsed.len(),
        versions: parsed.len(),
        skipped,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn migrations_are_idempotent() {
        let root = tempdir().unwrap();
        let first = migrate(root.path()).unwrap();
        let second = migrate(root.path()).unwrap();
        assert_eq!(first, vec!["0001_init.sql".to_string()]);
        assert_eq!(second, first);
    }

    fn settings_map(root: &Path) -> BTreeMap<String, String> {
        let connection = Connection::open(root.join(".touchstone/state.db")).unwrap();
        let mut statement = connection
            .prepare("SELECT key, value FROM settings")
            .unwrap();
        let rows = statement
            .query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })
            .unwrap();
        rows.map(Result::unwrap).collect()
    }

    #[test]
    fn seeds_minimal_metadata_on_empty_database() {
        let root = tempdir().unwrap();
        migrate(root.path()).unwrap();

        let settings = settings_map(root.path());
        assert_eq!(
            settings.get("schema_version").map(String::as_str),
            Some("0001_init.sql")
        );
        assert_eq!(
            settings.get("app_version").map(String::as_str),
            Some(env!("CARGO_PKG_VERSION"))
        );
        assert!(settings
            .get("workspace_initialized_at")
            .is_some_and(|value| !value.is_empty()));
    }

    #[test]
    fn metadata_seed_is_idempotent() {
        let root = tempdir().unwrap();
        migrate(root.path()).unwrap();
        let first = settings_map(root.path());
        migrate(root.path()).unwrap();
        let second = settings_map(root.path());
        assert_eq!(first, second);
    }

    #[test]
    fn upgrade_rewrites_schema_and_app_version_but_keeps_initialized_at() {
        let root = tempdir().unwrap();
        migrate(root.path()).unwrap();
        {
            let connection = Connection::open(root.path().join(".touchstone/state.db")).unwrap();
            connection
                .execute(
                    "UPDATE settings SET value = ?1 WHERE key IN ('schema_version', 'app_version')",
                    params!["0.0.1-legacy"],
                )
                .unwrap();
            connection
                .execute(
                    "UPDATE settings SET value = ?1 WHERE key = 'workspace_initialized_at'",
                    params!["2026-01-01T00:00:00+08:00"],
                )
                .unwrap();
        }

        migrate(root.path()).unwrap();

        let settings = settings_map(root.path());
        assert_eq!(
            settings.get("schema_version").map(String::as_str),
            Some("0001_init.sql")
        );
        assert_eq!(
            settings.get("app_version").map(String::as_str),
            Some(env!("CARGO_PKG_VERSION"))
        );
        assert_eq!(
            settings.get("workspace_initialized_at").map(String::as_str),
            Some("2026-01-01T00:00:00+08:00")
        );
    }

    #[test]
    fn stats_reports_empty_tables() {
        let root = tempdir().unwrap();
        migrate(root.path()).unwrap();
        let stats = stats(root.path()).unwrap();
        assert_eq!(stats.migrations, vec!["0001_init.sql".to_string()]);
        assert_eq!(stats.tables.get("notes"), Some(&0));
        assert_eq!(stats.tables.len(), TABLES.len());
    }

    fn write_note(root: &Path, file: &str, id: &str, body: &str) {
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
            dir.join(file),
            format!(
                "---\n{}\n---\n{body}",
                serde_json::to_string(&meta).unwrap()
            ),
        )
        .unwrap();
    }

    #[test]
    fn rebuild_restores_notes_and_versions_after_database_deleted() {
        let root = tempdir().unwrap();
        write_note(root.path(), "note-a.md", "note-a", "# A\n\n正文 A");
        write_note(root.path(), "note-b.md", "note-b", "# B");
        migrate(root.path()).unwrap();
        let result = rebuild_from_markdown(root.path()).unwrap();
        assert_eq!(result.notes, 2);
        assert_eq!(result.versions, 2);
        assert!(result.skipped.is_empty());

        let before = stats(root.path()).unwrap();
        assert_eq!(before.tables.get("notes"), Some(&2));
        assert_eq!(before.tables.get("note_versions"), Some(&2));

        // 删除 state.db 后仍能从 Markdown 完整重建。
        fs::remove_file(root.path().join(".touchstone/state.db")).unwrap();
        let rebuilt = rebuild_from_markdown(root.path()).unwrap();
        assert_eq!(rebuilt.notes, 2);
        let restored = stats(root.path()).unwrap();
        assert_eq!(restored.tables.get("notes"), Some(&2));
        assert_eq!(restored.tables.get("note_versions"), Some(&2));
    }

    #[test]
    fn rebuild_skips_invalid_files_and_removes_stale_rows() {
        let root = tempdir().unwrap();
        write_note(root.path(), "note-a.md", "note-a", "正文 A");
        fs::write(root.path().join("library/broken.md"), "没有 frontmatter").unwrap();
        fs::write(
            root.path().join("library/bad-status.md"),
            "---\n{\"id\":\"note-c\",\"title\":\"C\",\"status\":\"unknown\",\"verdict\":\"open\",\"updatedAt\":\"2026-12-24T10:00:00+08:00\"}\n---\n正文",
        )
        .unwrap();
        write_note(root.path(), "dup.md", "note-a", "重复 id");
        migrate(root.path()).unwrap();
        {
            let connection = Connection::open(root.path().join(".touchstone/state.db")).unwrap();
            connection
                .execute(
                    "INSERT INTO notes (id, path, title, status, verdict, body_hash, updated_at) \
                     VALUES ('stale', 'library/stale.md', '旧行', 'draft', 'open', 'h', '2026-01-01T00:00:00+08:00')",
                    [],
                )
                .unwrap();
        }

        let result = rebuild_from_markdown(root.path()).unwrap();
        assert_eq!(result.notes, 1);
        assert_eq!(result.versions, 1);
        let reasons: Vec<&str> = result
            .skipped
            .iter()
            .map(|item| item.reason.as_str())
            .collect();
        assert_eq!(
            reasons,
            vec![
                "frontmatter 的 status 不合法：unknown",
                "笔记缺少 frontmatter",
                "笔记 id 重复：note-a"
            ]
        );
        let stats = stats(root.path()).unwrap();
        assert_eq!(stats.tables.get("notes"), Some(&1));
        let connection = Connection::open(root.path().join(".touchstone/state.db")).unwrap();
        let stale: i64 = connection
            .query_row("SELECT COUNT(*) FROM notes WHERE id = 'stale'", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(stale, 0);
    }

    #[test]
    fn rebuild_is_idempotent() {
        let root = tempdir().unwrap();
        write_note(root.path(), "note-a.md", "note-a", "正文 A");
        let first = rebuild_from_markdown(root.path()).unwrap();
        let second = rebuild_from_markdown(root.path()).unwrap();
        assert_eq!(first, second);
        let stats = stats(root.path()).unwrap();
        assert_eq!(stats.tables.get("notes"), Some(&1));
        assert_eq!(stats.tables.get("note_versions"), Some(&1));
    }
}

use crate::error::{AppError, ErrorCode};
use crate::workspace::ensure_layout;
use rusqlite::{params, Connection, OpenFlags};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::Path;
use std::time::Duration;

mod backup;
#[cfg(test)]
mod migration_tests;
mod recovery;
mod sync;
#[cfg(test)]
mod tests;

pub use backup::{list_backups, restore_backup, BackupEntry, RestoreResult};
pub(crate) use sync::{reconcile, scan_library_markdown, sync_path};

const MIGRATIONS: &[(&str, &str)] =
    &[("0001_init.sql", include_str!("../migrations/0001_init.sql"))];
const KEEP_DB_BACKUPS: usize = 5;
const BUSY_TIMEOUT: Duration = Duration::from_secs(5);

pub(crate) fn open_connection(path: impl AsRef<Path>) -> Result<Connection, AppError> {
    let connection = Connection::open(path)?;
    connection.busy_timeout(BUSY_TIMEOUT)?;
    Ok(connection)
}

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

fn prune_backups(dir: &Path, keep: usize) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut files: Vec<_> = entries
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.is_file()
                && path
                    .file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.starts_with("state-") && name.ends_with(".db"))
        })
        .collect();
    files.sort();
    if files.len() > keep {
        // 长度守卫：只有超出 keep 才切片，len - keep 恒为正。
        for path in &files[..files.len() - keep] {
            let _ = fs::remove_file(path);
        }
    }
}

/// 判断库里是否出现当前构建不认识的迁移或更高 `schema_version`（纯函数，供前向兼容守卫与测试）。
pub(crate) fn unknown_schema_versions_against(
    applied: &[String],
    schema_version: Option<&str>,
    migrations: &[(&str, &str)],
) -> Vec<String> {
    let known: HashSet<&str> = migrations.iter().map(|(name, _)| *name).collect();
    let mut unknown: Vec<String> = applied
        .iter()
        .filter(|version| !known.contains(version.as_str()))
        .cloned()
        .collect();
    if let Some(version) = schema_version
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        if !known.contains(version) {
            unknown.push(version.to_string());
        }
    }
    unknown.sort();
    unknown.dedup();
    unknown
}

/// 前向兼容拒绝消息：明确提示数据库来自更新版本、当前版本拒绝写入，并给出可操作恢复路径。
pub(crate) fn schema_incompatible_message(unknown: &[String]) -> String {
    format!(
        "Database was created by a newer version (unknown schema versions: {}). Current version {} refuses to write to protect your data. Please upgrade Touchstone to a newer version, or back up the workspace and rebuild from Markdown.",
        unknown.join(", "),
        env!("CARGO_PKG_VERSION")
    )
}

fn table_exists(connection: &Connection, table: &str) -> Result<bool, AppError> {
    let exists: i64 = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1)",
        [table],
        |row| row.get(0),
    )?;
    Ok(exists == 1)
}

pub(crate) fn applied_migrations(connection: &Connection) -> Result<Vec<String>, AppError> {
    let mut applied = Vec::new();
    if table_exists(connection, "schema_migrations")? {
        let mut statement =
            connection.prepare("SELECT version FROM schema_migrations ORDER BY version")?;
        let rows = statement.query_map([], |row| row.get::<_, String>(0))?;
        for row in rows {
            applied.push(row?);
        }
    }
    Ok(applied)
}

pub(crate) fn schema_version_setting(connection: &Connection) -> Result<Option<String>, AppError> {
    if !table_exists(connection, "settings")? {
        return Ok(None);
    }
    let mut statement =
        connection.prepare("SELECT value FROM settings WHERE key = 'schema_version'")?;
    let mut rows = statement.query([])?;
    if let Some(row) = rows.next()? {
        return Ok(Some(row.get::<_, String>(0)?));
    }
    Ok(None)
}

/// 只读守卫（ADR 0070）：在 `ensure_layout`、PRAGMA、建表、备份、seed 之前运行；
/// 旧版本遇到更新版本创建的库必须明确拒绝且不写库，缺表/空版本按旧数据放行。
fn guard_schema_compatibility(root: &Path, migrations: &[(&str, &str)]) -> Result<(), AppError> {
    let path = root.join(".touchstone/state.db");
    if !path.is_file() {
        return Ok(());
    }
    let connection = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let applied = applied_migrations(&connection)?;
    let schema_version = schema_version_setting(&connection)?;
    let unknown = unknown_schema_versions_against(&applied, schema_version.as_deref(), migrations);
    if unknown.is_empty() {
        return Ok(());
    }
    Err(AppError::new(
        ErrorCode::DbMigrationFailed,
        schema_incompatible_message(&unknown),
    )
    .with_detail(format!("Unknown schema versions: {}", unknown.join(", "))))
}

fn migrate_once(root: &Path, migrations: &[(&str, &str)]) -> Result<Vec<String>, AppError> {
    guard_schema_compatibility(root, migrations)?;
    ensure_layout(root)?;
    let path = root.join(".touchstone/state.db");
    let mut connection = open_connection(path)?;
    connection.pragma_update(None, "journal_mode", "WAL")?;
    connection.pragma_update(None, "foreign_keys", "ON")?;
    connection.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version TEXT PRIMARY KEY,
            applied_at TEXT NOT NULL
        );",
    )?;

    let applied: HashSet<String> = applied_migrations(&connection)?.into_iter().collect();
    let pending: Vec<&str> = migrations
        .iter()
        .filter(|(name, _)| !applied.contains(*name))
        .map(|(name, _)| *name)
        .collect();
    if !pending.is_empty() {
        if let Err(error) = backup::backup_state(&connection, root, "pre-migration") {
            log::warn!("迁移前备份跳过：{}", error.message);
        }
    }

    let mut versions = Vec::new();
    for (name, sql) in migrations {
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

    seed_minimal_metadata(&connection, migrations)?;
    log::info!("数据库迁移完成：{}", versions.join(", "));
    Ok(versions)
}

fn seed_minimal_metadata(
    connection: &Connection,
    migrations: &[(&str, &str)],
) -> Result<(), AppError> {
    let schema_version = migrations.last().map(|(name, _)| *name).unwrap_or_default();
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

/// 损坏恢复告知：由启动路径写入 AppState，前端经 `db_recovery_status` 展示（ADR 0074）。
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DbRecoveryInfo {
    pub quarantined_file: String,
    pub rebuilt_notes: usize,
    pub rebuilt_versions: usize,
    pub recovered_at: String,
}

#[derive(Debug)]
pub(crate) struct MigrateOutcome {
    pub versions: Vec<String>,
    pub recovery: Option<DbRecoveryInfo>,
}

pub fn migrate(root: &Path) -> Result<Vec<String>, AppError> {
    Ok(migrate_with_recovery(root)?.versions)
}

/// 启动/迁移入口：仅在「数据库损坏/不可读」（`DB_CORRUPT`）时隔离并重建；
/// 前向兼容拒绝（`DB_MIGRATION_FAILED`）与只读/忙等临时错误原样返回，绝不误伤。
pub(crate) fn migrate_with_recovery(root: &Path) -> Result<MigrateOutcome, AppError> {
    match migrate_once(root, MIGRATIONS) {
        Ok(versions) => Ok(MigrateOutcome {
            versions,
            recovery: None,
        }),
        Err(error) if error.code == ErrorCode::DbCorrupt => {
            let quarantined_file = recovery::quarantine_corrupt(root)?;
            let versions = migrate_once(root, MIGRATIONS)?;
            let rebuilt = rebuild_from_markdown(root)?;
            log::warn!(
                "数据库损坏已隔离（{quarantined_file}），并从 Markdown 重建：notes={} versions={}",
                rebuilt.notes,
                rebuilt.versions
            );
            Ok(MigrateOutcome {
                versions,
                recovery: Some(DbRecoveryInfo {
                    quarantined_file,
                    rebuilt_notes: rebuilt.notes,
                    rebuilt_versions: rebuilt.versions,
                    recovered_at: chrono::Local::now().to_rfc3339(),
                }),
            })
        }
        Err(error) => Err(error),
    }
}

/// 测试迁移入口：允许注入测试专用迁移列表，验证多迁移按序、事务与回滚（ADR 0074）。
#[cfg(test)]
fn migrate_with(root: &Path, migrations: &[(&str, &str)]) -> Result<Vec<String>, AppError> {
    migrate_once(root, migrations)
}

pub fn stats(root: &Path) -> Result<DbStats, AppError> {
    let path = root.join(".touchstone/state.db");
    let connection = open_connection(path)?;
    let migrations = applied_migrations(&connection)?;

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
        .ok_or_else(|| "Note is missing frontmatter".to_string())?;
    let end = rest
        .find("\n---")
        .ok_or_else(|| "Note frontmatter is unclosed".to_string())?;
    let value: serde_json::Value = serde_json::from_str(&rest[..end])
        .map_err(|_| "Note frontmatter is not valid JSON".to_string())?;
    let field = |name: &str| -> Result<String, String> {
        value
            .get(name)
            .and_then(serde_json::Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| format!("Missing string field in frontmatter: {name}"))
    };
    let id = field("id")?;
    if id.is_empty() {
        return Err("Frontmatter id is empty".to_string());
    }
    let status = field("status")?;
    if !NOTE_STATUSES.contains(&status.as_str()) {
        return Err(format!("Invalid frontmatter status: {status}"));
    }
    let verdict = field("verdict")?;
    if !VERDICTS.contains(&verdict.as_str()) {
        return Err(format!("Invalid frontmatter verdict: {verdict}"));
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

pub(crate) fn version_id(note_id: &str, body_hash: &str) -> String {
    format!("ver-{note_id}-{}", &body_hash[..12.min(body_hash.len())])
}

/// 从 `library/*.md` 重建 `notes` 与 `note_versions`（`Prompt.md` 5.4、ADR 0074）：
/// 先迁移建表并备份当前库，再在一个事务里清空并重写两张派生表；坏文件逐条跳过并返回原因，
/// 不阻断整体重建。
pub fn rebuild_from_markdown(root: &Path) -> Result<DbRebuildResult, AppError> {
    migrate(root)?;
    let files = scan_library_markdown(root)?;

    let mut parsed: Vec<(String, MarkdownNote)> = Vec::new();
    let mut skipped: Vec<SkippedNote> = Vec::new();
    let mut seen_ids: HashSet<String> = HashSet::new();
    for relative in files {
        let raw = match fs::read_to_string(root.join(&relative)) {
            Ok(text) => text,
            Err(error) => {
                skipped.push(SkippedNote {
                    path: relative,
                    reason: format!("Read failed: {error}"),
                });
                continue;
            }
        };
        match parse_markdown_note(&raw) {
            Ok(note) => {
                if !seen_ids.insert(note.id.clone()) {
                    skipped.push(SkippedNote {
                        path: relative,
                        reason: format!("Duplicate note id: {}", note.id),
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

    let mut connection = open_connection(root.join(".touchstone/state.db"))?;
    if let Err(error) = backup::backup_state(&connection, root, "pre-rebuild") {
        log::warn!("重建前备份跳过：{}", error.message);
    }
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
            insert_version.execute(params![
                version_id(&note.id, &body_hash),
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

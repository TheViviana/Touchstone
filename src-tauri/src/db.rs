use crate::error::AppError;
use crate::workspace::ensure_layout;
use rusqlite::{params, Connection};
use serde::Serialize;
use std::collections::{BTreeMap, HashSet};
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
}

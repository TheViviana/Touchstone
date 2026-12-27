use super::*;
use tempfile::tempdir;

const SECOND: (&str, &str) = (
    "0002_test_notes_extra.sql",
    "CREATE TABLE IF NOT EXISTS extra_items (id TEXT PRIMARY KEY, value TEXT NOT NULL);",
);
const FAILING: (&str, &str) = (
    "0002_test_fail.sql",
    "CREATE TABLE half_done (id TEXT PRIMARY KEY); \
     INSERT INTO missing_table (id) VALUES ('x');",
);

fn backup_names(root: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(root.join(".touchstone/backups"))
        .map(|entries| {
            entries
                .filter_map(Result::ok)
                .map(|entry| entry.file_name().to_string_lossy().to_string())
                .collect()
        })
        .unwrap_or_default();
    names.sort();
    names
}

fn schema_version(root: &Path) -> Option<String> {
    let connection = open_connection(root.join(".touchstone/state.db")).unwrap();
    schema_version_setting(&connection).unwrap()
}

#[test]
fn second_migration_applies_in_order_with_backup_and_keeps_old_data() {
    let root = tempdir().unwrap();
    let first = migrate_with(root.path(), MIGRATIONS).unwrap();
    assert_eq!(first, vec!["0001_init.sql".to_string()]);
    {
        let connection = open_connection(root.path().join(".touchstone/state.db")).unwrap();
        connection
            .execute(
                "INSERT INTO notes (id, path, title, status, verdict, body_hash, updated_at) \
                 VALUES ('legacy', 'library/legacy.md', '旧笔记', 'reviewed', 'open', 'h', '2026-01-01T00:00:00Z')",
                [],
            )
            .unwrap();
    }
    let backups_after_first = backup_names(root.path());
    assert_eq!(backups_after_first.len(), 1, "首次迁移前应生成一份备份");

    let combined = [MIGRATIONS[0], SECOND];
    let versions = migrate_with(root.path(), &combined).unwrap();
    assert_eq!(
        versions,
        vec![
            "0001_init.sql".to_string(),
            "0002_test_notes_extra.sql".to_string()
        ]
    );
    let backups_after_second = backup_names(root.path());
    assert_eq!(
        backups_after_second.len(),
        2,
        "pending 迁移前应再生成一份备份"
    );
    assert_eq!(schema_version(root.path()).as_deref(), Some(SECOND.0));

    let connection = open_connection(root.path().join(".touchstone/state.db")).unwrap();
    let applied = applied_migrations(&connection).unwrap();
    assert_eq!(applied, vec!["0001_init.sql", SECOND.0]);
    let extra_table: i64 = connection
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'extra_items'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(extra_table, 1);
    let legacy: String = connection
        .query_row("SELECT title FROM notes WHERE id = 'legacy'", [], |row| {
            row.get(0)
        })
        .unwrap();
    assert_eq!(legacy, "旧笔记", "第二条迁移应用后旧数据必须保留");

    // 再跑一次幂等：不重复执行、不再新增备份。
    let again = migrate_with(root.path(), &combined).unwrap();
    assert_eq!(again, versions);
    assert_eq!(backup_names(root.path()).len(), 2);
}

#[test]
fn failing_migration_rolls_back_without_half_schema_or_version_record() {
    let root = tempdir().unwrap();
    let combined = [MIGRATIONS[0], FAILING];
    let error = migrate_with(root.path(), &combined).unwrap_err();
    assert_eq!(error.code, "DB_MIGRATION_FAILED");
    // 第一条迁移已提交，失败的第二条不入账。
    let connection = open_connection(root.path().join(".touchstone/state.db")).unwrap();
    let applied = applied_migrations(&connection).unwrap();
    assert_eq!(applied, vec!["0001_init.sql".to_string()]);
    let half_table: i64 = connection
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'half_done'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(half_table, 0, "失败迁移不得留下半套结构");
    assert_eq!(
        backup_names(root.path()).len(),
        1,
        "pending 迁移前仍先生成备份"
    );
    assert_eq!(
        schema_version_setting(&connection).unwrap(),
        None,
        "失败迁移不会写入 schema_version"
    );
    drop(connection);

    // 后续正常迁移可继续启动并补齐版本戳（失败不破坏旧库）。
    migrate(root.path()).unwrap();
    assert_eq!(
        schema_version(root.path()).as_deref(),
        Some("0001_init.sql")
    );
}

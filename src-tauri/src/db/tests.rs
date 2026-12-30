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

fn notes_rows(root: &Path) -> Vec<String> {
    let connection = Connection::open(root.join(".touchstone/state.db")).unwrap();
    let mut statement = connection
        .prepare("SELECT id FROM notes ORDER BY id")
        .unwrap();
    let rows = statement
        .query_map([], |row| row.get::<_, String>(0))
        .unwrap();
    rows.map(Result::unwrap).collect()
}

fn migrations_rows(root: &Path) -> Vec<String> {
    let connection = Connection::open(root.join(".touchstone/state.db")).unwrap();
    let mut statement = connection
        .prepare("SELECT version FROM schema_migrations ORDER BY version")
        .unwrap();
    let rows = statement
        .query_map([], |row| row.get::<_, String>(0))
        .unwrap();
    rows.map(Result::unwrap).collect()
}

fn backup_names(root: &Path) -> Vec<String> {
    let dir = root.join(".touchstone/backups");
    let mut names: Vec<String> = fs::read_dir(dir)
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
        // 旧库只写旧 app_version 与空 schema_version（缺失/空版本按旧数据放行，ADR 0070）。
        connection
            .execute(
                "UPDATE settings SET value = '' WHERE key = 'schema_version'",
                [],
            )
            .unwrap();
        connection
            .execute(
                "UPDATE settings SET value = ?1 WHERE key = 'app_version'",
                params!["0.0.1-legacy"],
            )
            .unwrap();
        connection
            .execute(
                "UPDATE settings SET value = ?1 WHERE key = 'workspace_initialized_at'",
                params!["2026-01-01T00:00:00+08:00"],
            )
            .unwrap();
        connection
            .execute(
                "INSERT INTO notes (id, path, title, status, verdict, body_hash, updated_at) \
                 VALUES ('old-note', 'library/old.md', '旧笔记', 'reviewed', 'open', 'h', '2026-01-01T00:00:00+08:00')",
                [],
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
    assert_eq!(notes_rows(root.path()), vec!["old-note".to_string()]);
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
            "Invalid frontmatter status: unknown",
            "Note is missing frontmatter",
            "Duplicate note id: note-a"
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

fn seed_db_with_future_version(root: &Path, unknown_version: &str) {
    migrate(root).unwrap();
    let connection = Connection::open(root.join(".touchstone/state.db")).unwrap();
    connection
        .execute(
            "INSERT INTO notes (id, path, title, status, verdict, body_hash, updated_at) \
             VALUES ('n-future', 'library/future.md', '未来笔记', 'reviewed', 'open', 'h', '2026-12-27T00:00:00+08:00')",
            [],
        )
        .unwrap();
    connection
        .execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
            params![unknown_version, "2026-12-27T00:00:00+08:00"],
        )
        .unwrap();
    connection
        .execute(
            "UPDATE settings SET value = ?1 WHERE key = 'schema_version'",
            params![unknown_version],
        )
        .unwrap();
}

fn assert_future_db_rejected(root: &Path, unknown_version: &str) {
    let before_notes = notes_rows(root);
    let before_settings = settings_map(root);
    let before_migrations = migrations_rows(root);
    let before_backups = backup_names(root);

    let error = migrate(root).unwrap_err();
    assert_eq!(error.code, "DB_MIGRATION_FAILED");
    assert!(error.message.contains(unknown_version));
    assert!(error.message.contains("newer version"));
    assert!(error.message.contains("Current version"));
    assert!(error.message.contains(env!("CARGO_PKG_VERSION")));
    assert!(error
        .message
        .contains("refuses to write to protect your data"));
    assert!(error.message.contains("Please upgrade Touchstone"));
    assert!(error.message.contains("rebuild from Markdown"));
    assert!(error
        .detail
        .as_deref()
        .is_some_and(|detail| detail.contains(unknown_version)));

    assert_eq!(notes_rows(root), before_notes);
    assert_eq!(settings_map(root), before_settings);
    assert_eq!(migrations_rows(root), before_migrations);
    assert_eq!(backup_names(root), before_backups);
    assert!(notes_rows(root).contains(&"n-future".to_string()));
}

#[test]
fn future_migration_in_schema_migrations_is_rejected_without_mutation() {
    let root = tempdir().unwrap();
    seed_db_with_future_version(root.path(), "0002_future.sql");
    assert_future_db_rejected(root.path(), "0002_future.sql");
}

#[test]
fn future_schema_version_in_settings_is_rejected_without_mutation() {
    let root = tempdir().unwrap();
    migrate(root.path()).unwrap();
    {
        let connection = Connection::open(root.path().join(".touchstone/state.db")).unwrap();
        connection
            .execute(
                "UPDATE settings SET value = '0099_future.sql' WHERE key = 'schema_version'",
                [],
            )
            .unwrap();
    }
    let before_settings = settings_map(root.path());
    let before_migrations = migrations_rows(root.path());
    let error = migrate(root.path()).unwrap_err();
    assert_eq!(error.code, "DB_MIGRATION_FAILED");
    assert!(error.message.contains("0099_future.sql"));
    assert!(error.message.contains("Please upgrade Touchstone"));
    assert_eq!(migrations_rows(root.path()), before_migrations);
    assert_eq!(settings_map(root.path()), before_settings);
}

#[test]
fn rebuild_from_markdown_rejects_future_database_and_keeps_library() {
    let root = tempdir().unwrap();
    write_note(root.path(), "note-a.md", "note-a", "旧正文");
    seed_db_with_future_version(root.path(), "0002_future.sql");
    let library_before = fs::read_to_string(root.path().join("library/note-a.md")).unwrap();
    let notes_before = notes_rows(root.path());

    let error = rebuild_from_markdown(root.path()).unwrap_err();
    assert_eq!(error.code, "DB_MIGRATION_FAILED");
    assert!(error.message.contains("0002_future.sql"));
    assert_eq!(notes_rows(root.path()), notes_before);
    assert_eq!(
        fs::read_to_string(root.path().join("library/note-a.md")).unwrap(),
        library_before
    );
}

#[test]
fn startup_dialog_helpers_only_target_db_migration_failure() {
    let unknown = vec!["0002_future.sql".to_string()];
    let migration_error = AppError::new(
        ErrorCode::DbMigrationFailed,
        schema_incompatible_message(&unknown),
    );
    assert!(crate::should_show_startup_dialog(&migration_error));
    let body = crate::startup_error_dialog_body(&migration_error);
    assert!(crate::STARTUP_DIALOG_TITLE.contains("cannot open the workspace"));
    assert!(body.contains(&migration_error.message));
    assert!(body.contains("upgrade the app") && body.contains("rebuild from Markdown"));

    let workspace_error = AppError::new(ErrorCode::WorkspaceInvalid, "Workspace not found");
    assert!(!crate::should_show_startup_dialog(&workspace_error));
}

#[test]
fn rebuild_recovers_when_schema_migrations_table_is_missing() {
    let root = tempdir().unwrap();
    write_note(root.path(), "note-a.md", "note-a", "正文 A");
    migrate(root.path()).unwrap();
    {
        let connection = Connection::open(root.path().join(".touchstone/state.db")).unwrap();
        connection
            .execute("DROP TABLE schema_migrations", [])
            .unwrap();
    }
    let result = rebuild_from_markdown(root.path()).unwrap();
    assert_eq!(result.notes, 1);
    let stats = stats(root.path()).unwrap();
    assert_eq!(stats.migrations, vec!["0001_init.sql".to_string()]);
    assert_eq!(stats.tables.get("notes"), Some(&1));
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

#[test]
fn migrate_backs_up_database_before_pending_migrations() {
    let root = tempdir().unwrap();
    migrate(root.path()).unwrap();
    let backups = root.path().join(".touchstone/backups");
    let files: Vec<_> = fs::read_dir(&backups)
        .unwrap()
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| path.extension().is_some_and(|ext| ext == "db"))
        .collect();
    assert_eq!(files.len(), 1);
    let backup = Connection::open(&files[0]).unwrap();
    let has_migrations: i64 = backup
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='schema_migrations'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    let has_notes: i64 = backup
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='notes'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(has_migrations, 1);
    assert_eq!(has_notes, 0);
    migrate(root.path()).unwrap();
    let after = fs::read_dir(&backups).unwrap().count();
    assert_eq!(after, 1);
}

#[test]
fn backup_failure_does_not_block_migration() {
    let root = tempdir().unwrap();
    fs::create_dir_all(root.path().join(".touchstone")).unwrap();
    fs::write(root.path().join(".touchstone/backups"), "not-a-dir").unwrap();
    let versions = migrate(root.path()).unwrap();
    assert_eq!(versions, vec!["0001_init.sql".to_string()]);
    assert_eq!(stats(root.path()).unwrap().tables.get("notes"), Some(&0));
}

#[test]
fn prune_backups_keeps_newest_five() {
    let dir = tempdir().unwrap();
    for index in 0..7 {
        fs::write(
            dir.path().join(format!("state-2026010{index}-000000.db")),
            "x",
        )
        .unwrap();
    }
    fs::write(dir.path().join("other.db"), "x").unwrap();
    prune_backups(dir.path(), 5);
    let mut names: Vec<String> = fs::read_dir(dir.path())
        .unwrap()
        .filter_map(Result::ok)
        .map(|entry| entry.file_name().to_string_lossy().to_string())
        .collect();
    names.sort();
    assert_eq!(names.len(), 6);
    assert!(names.contains(&"other.db".to_string()));
    assert!(!names.contains(&"state-20260100-000000.db".to_string()));
    assert!(!names.contains(&"state-20260101-000000.db".to_string()));
    assert!(names.contains(&"state-20260106-000000.db".to_string()));
    prune_backups(&dir.path().join("missing"), 5);
    prune_backups(dir.path(), 10);
}

#[test]
fn busy_timeout_waits_for_concurrent_writer() {
    let root = tempdir().unwrap();
    migrate(root.path()).unwrap();
    let path = root.path().join(".touchstone/state.db");
    let writer_path = path.clone();
    let (ready_tx, ready_rx) = std::sync::mpsc::channel();
    let writer = std::thread::spawn(move || {
        let connection = Connection::open(writer_path).unwrap();
        connection.busy_timeout(Duration::from_secs(5)).unwrap();
        connection.execute_batch("BEGIN IMMEDIATE").unwrap();
        ready_tx.send(()).unwrap();
        std::thread::sleep(Duration::from_millis(1000));
        connection.execute_batch("COMMIT").unwrap();
    });
    ready_rx.recv().unwrap();
    let second = open_connection(&path).unwrap();
    second
        .execute(
            "INSERT INTO settings (key, value) VALUES ('busy', 'ok')",
            [],
        )
        .unwrap();
    writer.join().unwrap();
}

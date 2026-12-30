use super::*;
use tempfile::TempDir;

fn make_app(path: &Path, marker: &str) {
    fs::create_dir_all(path.join("Contents/MacOS")).expect("mkdir");
    fs::write(path.join("Contents/MacOS/touchstone"), marker).expect("write binary");
    fs::write(path.join("Contents/Info.plist"), marker).expect("write plist");
}

fn read_marker(app: &Path) -> String {
    fs::read_to_string(app.join("Contents/Info.plist")).unwrap_or_default()
}

#[test]
fn first_startup_without_state_keeps_zero_attempts_and_initial_state() {
    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    let report = startup_prepare(&data, "0.5.0", "2026-12-27T00:00:00Z", None, |_| Ok(()));
    assert_eq!(report.attempts, 0);
    assert_eq!(report.action, StartupAction::None);
    let state = read_launch_state(&data).expect("state file");
    assert_eq!(state.version, "0.5.0");
    assert_eq!(state.last_good_version, None);
    assert_eq!(state.attempts, 0);
}

#[test]
fn mark_ready_writes_last_good_and_resets_attempts() {
    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    let previous = LaunchState {
        schema_version: 1,
        version: "0.5.0".into(),
        last_good_version: Some("0.4.0".into()),
        attempts: 2,
        rolled_back_to: None,
        rollback_failure: Some("旧失败".into()),
        updated_at: "2026-12-26T00:00:00Z".into(),
    };
    let ready = mark_ready_state(Some(previous), "0.5.0", "2026-12-27T01:00:00Z");
    assert_eq!(ready.last_good_version.as_deref(), Some("0.5.0"));
    assert_eq!(ready.attempts, 0);
    assert_eq!(ready.version, "0.5.0");
    write_launch_state(&data, &ready).expect("write");
    let loaded = read_launch_state(&data).expect("read");
    assert_eq!(loaded, ready);
    let outcome = record_startup(Some(loaded), "0.5.0", "2026-12-27T02:00:00Z");
    assert_eq!(outcome.attempts, 0);
    assert!(!outcome.should_rollback);
}

#[test]
fn mismatched_last_good_increments_and_third_failure_triggers_rollback() {
    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    let apps = dir.path().join("Applications");
    let current = apps.join("Touchstone.app");
    make_app(&current, "new-0.5.0");
    let backup = data.join("rollback/Touchstone-0.4.0.app");
    make_app(&backup, "old-0.4.0");
    write_launch_state(
        &data,
        &LaunchState {
            schema_version: 1,
            version: "0.4.0".into(),
            last_good_version: Some("0.4.0".into()),
            attempts: 2,
            rolled_back_to: None,
            rollback_failure: None,
            updated_at: "2026-12-26T00:00:00Z".into(),
        },
    )
    .expect("seed state");
    let mut launched = Vec::new();
    let report = startup_prepare(
        &data,
        "0.5.0",
        "2026-12-27T00:00:00Z",
        Some(&current),
        |path| {
            launched.push(path.to_path_buf());
            Ok(())
        },
    );
    assert_eq!(report.attempts, 3);
    assert_eq!(
        report.action,
        StartupAction::RolledBack {
            version: "0.4.0".into()
        }
    );
    assert_eq!(read_marker(&current), "old-0.4.0");
    assert_eq!(launched, vec![current.clone()]);
    assert!(backup.is_dir(), "备份保留供排查与再次回滚");
    let state = read_launch_state(&data).expect("state");
    assert_eq!(state.rolled_back_to.as_deref(), Some("0.4.0"));
    assert_eq!(state.last_good_version.as_deref(), Some("0.4.0"));
    assert_eq!(state.attempts, 0);
    assert_eq!(state.rollback_failure, None);
    assert!(!apps.join(".Touchstone-rollback-0.app").exists());
}

#[test]
fn missing_backup_skips_auto_rollback_and_records_reason() {
    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    let current = dir.path().join("Apps/Touchstone.app");
    make_app(&current, "new-0.5.0");
    write_launch_state(
        &data,
        &LaunchState {
            schema_version: 1,
            version: "0.5.0".into(),
            last_good_version: Some("0.4.0".into()),
            attempts: 2,
            rolled_back_to: None,
            rollback_failure: None,
            updated_at: "2026-12-26T00:00:00Z".into(),
        },
    )
    .expect("seed");
    let report = startup_prepare(
        &data,
        "0.5.0",
        "2026-12-27T00:00:00Z",
        Some(&current),
        |_| panic!("无备份时不应替换应用包"),
    );
    match report.action {
        StartupAction::RollbackFailed { reason } => assert!(reason.contains("backup")),
        other => panic!("应降级为手动回滚：{other:?}"),
    }
    assert_eq!(read_marker(&current), "new-0.5.0");
    let info = rollback_info(&data);
    assert!(!info.available);
    assert!(info.version.is_none());
    assert!(info.failure_reason.unwrap_or_default().contains("backup"));
}

#[test]
fn rollback_failure_degrades_without_losing_current_app() {
    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    let backup = data.join("rollback/Touchstone-0.4.0.app");
    make_app(&backup, "old-0.4.0");
    write_launch_state(
        &data,
        &LaunchState {
            schema_version: 1,
            version: "0.5.0".into(),
            last_good_version: Some("0.4.0".into()),
            attempts: 2,
            rolled_back_to: None,
            rollback_failure: None,
            updated_at: "2026-12-26T00:00:00Z".into(),
        },
    )
    .expect("seed");
    let missing_parent = dir.path().join("no-such-parent/Touchstone.app");
    let report = startup_prepare(
        &data,
        "0.5.0",
        "2026-12-27T00:00:00Z",
        Some(&missing_parent),
        |_| Ok(()),
    );
    match report.action {
        StartupAction::RollbackFailed { reason } => assert!(reason.contains("Directory")),
        other => panic!("应降级：{other:?}"),
    }
    let info = rollback_info(&data);
    assert!(info.available);
    assert_eq!(info.version.as_deref(), Some("0.4.0"));
    assert!(info.failure_reason.is_some());
}

#[test]
fn snapshot_keeps_latest_one_and_rejects_non_bundle() {
    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    let current = dir.path().join("Apps/Touchstone.app");
    make_app(&current, "v0.5.0");
    let saved = snapshot_current_app(&data, "0.5.0", &current).expect("snapshot");
    let target = data.join("rollback/Touchstone-0.5.0.app");
    assert_eq!(saved, SnapshotOutcome::Saved(target.clone()));
    assert_eq!(read_marker(&target), "v0.5.0");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = fs::metadata(data.join(ROLLBACK_DIR_NAME))
            .expect("meta")
            .permissions()
            .mode()
            & 0o777;
        assert_eq!(mode, 0o700);
    }
    let again = snapshot_current_app(&data, "0.5.0", &current).expect("snapshot again");
    assert_eq!(again, SnapshotOutcome::SkippedSameVersion(target.clone()));
    let next = snapshot_current_app(&data, "0.5.1", &current).expect("snapshot next");
    assert!(matches!(next, SnapshotOutcome::Saved(_)));
    assert!(!target.exists(), "只保留最近 1 份");
    assert!(data.join("rollback/Touchstone-0.5.1.app").is_dir());
    let skipped = snapshot_current_app(&data, "0.5.1", &dir.path().join("plain-dir"))
        .expect("skip non bundle");
    assert!(matches!(skipped, SnapshotOutcome::SkippedNotBundle(_)));
}

#[test]
fn backup_helpers_parse_names_and_find_bundle() {
    assert_eq!(
        parse_backup_version("Touchstone-0.5.0.app").as_deref(),
        Some("0.5.0")
    );
    assert_eq!(parse_backup_version("Other-0.5.0.app"), None);
    assert_eq!(parse_backup_version("Touchstone-.app"), None);
    assert_eq!(parse_backup_version("Touchstone-0.5.0.zip"), None);
    let exe = Path::new("/Applications/Touchstone.app/Contents/MacOS/touchstone");
    assert_eq!(
        find_app_bundle_from_exe(exe),
        Some(PathBuf::from("/Applications/Touchstone.app"))
    );
    assert_eq!(
        find_app_bundle_from_exe(Path::new("/usr/local/bin/touchstone")),
        None
    );
    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    make_app(&data.join("rollback/Touchstone-0.4.0.app"), "old");
    assert_eq!(
        rollback_candidate(&data).map(|item| item.version),
        Some("0.4.0".into())
    );
    assert!(rollback_candidate(&dir.path().join("empty")).is_none());
}

#[test]
fn manual_rollback_replaces_app_and_errors_are_mapped() {
    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    let apps = dir.path().join("Apps");
    let current = apps.join("Touchstone.app");
    make_app(&current, "new-0.5.0");
    let missing = manual_rollback(&data, &current, "2026-12-27T00:00:00Z", |_| Ok(()));
    assert_eq!(missing.unwrap_err().code, "FILE_NOT_FOUND");
    make_app(&data.join("rollback/Touchstone-0.4.0.app"), "old-0.4.0");
    let version =
        manual_rollback(&data, &current, "2026-12-27T00:00:00Z", |_| Ok(())).expect("rollback");
    assert_eq!(version, "0.4.0");
    assert_eq!(read_marker(&current), "old-0.4.0");
    let state = read_launch_state(&data).expect("state");
    assert_eq!(state.last_good_version.as_deref(), Some("0.4.0"));
    assert_eq!(state.attempts, 0);
    let info = rollback_info(&data);
    assert!(info.available);
    assert_eq!(info.rolled_back_to.as_deref(), Some("0.4.0"));

    let failing = manual_rollback(
        &data,
        Path::new("/no/such/dir/Touchstone.app"),
        "now",
        |_| Ok(()),
    );
    assert_eq!(failing.unwrap_err().code, "FILE_READ_ONLY");
}

#[test]
fn write_launch_state_io_errors_and_first_run_startup_failure_are_reported() {
    let dir = TempDir::new().expect("temp");
    let state = LaunchState::fresh("0.5.0", "now");
    let file_as_dir = dir.path().join("not-a-dir");
    fs::write(&file_as_dir, "x").expect("write file");
    let failed = write_launch_state(&file_as_dir, &state).expect_err("create dir fails");
    assert_eq!(failed.code, "INTERNAL");
    assert!(failed
        .message
        .contains("Failed to create app data directory"));

    // 启动早期写状态失败也不能 panic，仍返回首次启动结果。
    let report = startup_prepare(&file_as_dir, "0.5.0", "now", None, |_| Ok(()));
    assert_eq!(report.attempts, 0);
    assert_eq!(report.action, StartupAction::None);

    let data = dir.path().join("appdata");
    fs::create_dir_all(data.join("launch-state.json")).expect("mkdir state dir");
    let replace_failed = write_launch_state(&data, &state).expect_err("rename onto dir fails");
    assert!(replace_failed
        .message
        .contains("Failed to replace launch state"));

    let tmp_blocked = dir.path().join("tmp-blocked-appdata");
    fs::create_dir_all(tmp_blocked.join("launch-state.json.tmp")).expect("mkdir tmp blocker");
    let write_failed = write_launch_state(&tmp_blocked, &state).expect_err("write fails");
    assert!(write_failed
        .message
        .contains("Failed to write launch state"));
}

#[test]
fn snapshot_reports_errors_and_preserves_symlinks() {
    let dir = TempDir::new().expect("temp");
    let app = dir.path().join("Apps/Touchstone.app");
    make_app(&app, "v5");
    #[cfg(unix)]
    std::os::unix::fs::symlink("Info.plist", app.join("Contents/link")).expect("symlink");

    let blocked_data = dir.path().join("blocked-data");
    fs::create_dir_all(&blocked_data).expect("mkdir");
    fs::write(blocked_data.join(ROLLBACK_DIR_NAME), "file").expect("write");
    let dir_failed =
        snapshot_current_app(&blocked_data, "0.5.0", &app).expect_err("rollback dir is file");
    assert!(dir_failed
        .message
        .contains("Failed to create rollback backup directory"));

    let data = dir.path().join("appdata");
    let saved = snapshot_current_app(&data, "0.5.0", &app).expect("snapshot");
    let SnapshotOutcome::Saved(target) = saved else {
        panic!("应保存备份");
    };
    #[cfg(unix)]
    assert_eq!(
        fs::read_link(target.join("Contents/link")).expect("read link"),
        PathBuf::from("Info.plist")
    );

    let unreadable = dir.path().join("Unreadable/Touchstone.app");
    make_app(&unreadable, "new");
    let secret = unreadable.join("Contents/secret.bin");
    fs::write(&secret, "secret").expect("write");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&secret, fs::Permissions::from_mode(0o000)).expect("chmod 000");
        let copy_failed = snapshot_current_app(&data, "0.6.0", &unreadable)
            .expect_err("copy unreadable file fails");
        assert!(copy_failed
            .message
            .contains("Failed to save previous app bundle"));
        assert!(!data.join("rollback/Touchstone-0.6.0.app").exists());
        fs::set_permissions(&secret, fs::Permissions::from_mode(0o600)).expect("restore");
    }
}

#[test]
fn perform_rollback_error_paths_keep_or_replace_app_safely() {
    let dir = TempDir::new().expect("temp");
    let backup_file = dir.path().join("Touchstone-0.4.0.app");
    fs::write(&backup_file, "not dir").expect("write file");
    assert_eq!(
        perform_rollback(Path::new("/tmp/Touchstone.app"), &backup_file, |_| Ok(())),
        Err("Rollback backup is missing or not an app bundle".to_string())
    );

    let backup = dir.path().join("backup/Touchstone-0.4.0.app");
    make_app(&backup, "old");
    let root = Path::new("/");
    let no_parent = perform_rollback(root, &backup, |_| Ok(())).expect_err("no parent");
    assert!(no_parent.contains("no parent directory"));

    let apps = dir.path().join("Apps");
    let current = apps.join("Touchstone.app");
    make_app(&current, "new");
    let old_path = apps.join(format!(
        ".Touchstone-rollback-old-{}.app",
        std::process::id()
    ));
    fs::write(&old_path, "occupied").expect("write old blocker");
    let blocked = perform_rollback(&current, &backup, |_| Ok(())).expect_err("rename blocked");
    assert!(blocked.contains("Failed to move current app bundle"));
    assert_eq!(read_marker(&current), "new");
    assert!(!apps
        .join(format!(".Touchstone-rollback-{}.app", std::process::id()))
        .exists());
    fs::remove_file(&old_path).expect("cleanup");

    let launch_failed = perform_rollback(&current, &backup, |_| Err("open failed".into()))
        .expect_err("launch failure reported");
    assert!(launch_failed.contains("App bundle replaced but restart failed"));
    assert_eq!(read_marker(&current), "old");

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let broken_backup = dir.path().join("broken/Touchstone-0.3.0.app");
        make_app(&broken_backup, "broken");
        let locked_dir = broken_backup.join("locked");
        fs::create_dir_all(&locked_dir).expect("locked dir");
        fs::write(locked_dir.join("file.txt"), "x").expect("write");
        fs::set_permissions(&locked_dir, fs::Permissions::from_mode(0o000)).expect("chmod");
        let copy_failed = perform_rollback(&current, &broken_backup, |_| Ok(()))
            .expect_err("unreadable backup copy fails");
        assert!(copy_failed.contains("Failed to copy rollback bundle"));
        fs::set_permissions(&locked_dir, fs::Permissions::from_mode(0o700)).expect("restore chmod");
        assert_eq!(read_marker(&current), "old");
    }
}

#[test]
fn rollback_candidate_ignores_symlinks_and_regular_files() {
    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    let rollback_dir = data.join(ROLLBACK_DIR_NAME);
    make_app(&rollback_dir.join("Touchstone-0.4.0.app"), "old");
    fs::write(rollback_dir.join("Touchstone-0.8.0.app"), "file").expect("file");
    #[cfg(unix)]
    std::os::unix::fs::symlink(
        rollback_dir.join("Touchstone-0.4.0.app"),
        rollback_dir.join("Touchstone-0.9.0.app"),
    )
    .expect("symlink");
    fs::write(rollback_dir.join("notes.txt"), "ignore").expect("other");
    let candidate = rollback_candidate(&data).expect("candidate");
    assert_eq!(candidate.version, "0.4.0");
}

#[test]
fn startup_without_current_app_location_degrades_to_manual_rollback() {
    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    make_app(&data.join("rollback/Touchstone-0.4.0.app"), "old");
    write_launch_state(
        &data,
        &LaunchState {
            schema_version: 1,
            version: "0.5.0".into(),
            last_good_version: Some("0.4.0".into()),
            attempts: 2,
            rolled_back_to: None,
            rollback_failure: None,
            updated_at: "2026-12-26T00:00:00Z".into(),
        },
    )
    .expect("seed");
    let report = startup_prepare(&data, "0.5.0", "2026-12-27T00:00:00Z", None, |_| {
        panic!("无法定位应用包时不应替换")
    });
    match report.action {
        StartupAction::RollbackFailed { reason } => assert!(reason.contains("app bundle")),
        other => panic!("应降级为手动回滚：{other:?}"),
    }
    let state = read_launch_state(&data).expect("state");
    assert!(state
        .rollback_failure
        .unwrap_or_default()
        .contains("app bundle"));
}

#[test]
fn mark_ready_without_previous_state_and_invalid_backup_names() {
    let ready = mark_ready_state(None, "0.5.0", "2026-12-27T00:00:00Z");
    assert_eq!(ready.last_good_version.as_deref(), Some("0.5.0"));
    assert_eq!(ready.attempts, 0);
    assert_eq!(
        parse_backup_version("Touchstone-0.5.0.app").as_deref(),
        Some("0.5.0")
    );
    assert_eq!(parse_backup_version("Touchstone-bad$name.app"), None);
    assert_eq!(parse_backup_version("Touchstone-0.5.0"), None);

    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    let rollback_dir = data.join(ROLLBACK_DIR_NAME);
    make_app(&rollback_dir.join("Touchstone-0.4.0.app"), "old");
    assert_eq!(
        rollback_candidate(&data).map(|item| item.version),
        Some("0.4.0".into())
    );
}

#[test]
fn corrupt_state_file_is_treated_as_first_run() {
    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    fs::create_dir_all(&data).expect("mkdir");
    fs::write(launch_state_path(&data), "{not json").expect("write");
    assert!(read_launch_state(&data).is_none());
    let outcome = record_startup(None, "0.5.0", "now");
    assert!(outcome.first_run);
    assert_eq!(outcome.attempts, 0);
}

#[test]
fn rollback_info_omits_none_fields_on_the_wire() {
    // 回归 CL-278：前端 parseRollbackInfo 拒收 null；无备份/无回滚记录时只允许出现 available
    // 等实际有值的字段，否则有备份也会被静默当成「暂无可回滚的上一版本应用包」。
    let empty = RollbackInfo {
        available: false,
        version: None,
        rolled_back_to: None,
        failure_reason: None,
    };
    assert_eq!(
        serde_json::to_value(&empty).expect("serialize"),
        serde_json::json!({ "available": false })
    );

    let rolled_back = RollbackInfo {
        available: true,
        version: Some("0.6.0".into()),
        rolled_back_to: Some("0.6.0".into()),
        failure_reason: None,
    };
    assert_eq!(
        serde_json::to_value(&rolled_back).expect("serialize"),
        serde_json::json!({ "available": true, "version": "0.6.0", "rolledBackTo": "0.6.0" })
    );
}

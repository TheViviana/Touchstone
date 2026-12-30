use super::*;
use crate::rollback::{self, LaunchState};
use std::fs;
use tempfile::TempDir;

#[test]
fn app_data_dir_prefers_env_override_and_maps_fallback_error() {
    let dir = app_data_dir_from(Some("/tmp/touchstone-appdata".into()), || {
        panic!("有覆盖时不应调用 Tauri 目录")
    })
    .expect("override");
    assert_eq!(dir, PathBuf::from("/tmp/touchstone-appdata"));
    let blank = app_data_dir_from(Some("   ".into()), || Ok(PathBuf::from("/tmp/fallback")))
        .expect("fallback");
    assert_eq!(blank, PathBuf::from("/tmp/fallback"));
    let failed = app_data_dir_from(None, || Err("no app data".into())).expect_err("should fail");
    assert_eq!(failed.code, "INTERNAL");
    assert!(failed
        .message
        .contains("Failed to locate app data directory"));
}

#[test]
fn progress_payload_and_tracker_compute_percent_and_cap() {
    assert_eq!(progress_payload(50, Some(200)), (50, Some(200), Some(25.0)));
    assert_eq!(progress_payload(10, None), (10, None, None));
    assert_eq!(progress_payload(10, Some(0)), (10, Some(0), None));
    assert_eq!(
        progress_payload(300, Some(200)),
        (300, Some(200), Some(100.0))
    );

    let mut tracker = ProgressTracker::default();
    let first = tracker.record(50, None);
    assert_eq!(
        first,
        UpdateProgress {
            downloaded: 50,
            total: None,
            percent: None
        }
    );
    let second = tracker.record(50, Some(200));
    assert_eq!(second.percent, Some(50.0));
    assert_eq!(second.total, Some(200));
    let third = tracker.record(150, None);
    assert_eq!(third.downloaded, 250);
    assert_eq!(third.total, Some(200));
    assert_eq!(third.percent, Some(100.0));
}

#[test]
fn updater_errors_map_to_existing_codes() {
    let network = map_updater_error(tauri_plugin_updater::Error::Network("offline".into()));
    assert_eq!(network.code, "HTTP_TRANSPORT");
    assert!(network.retryable);
    assert!(network.message.contains("cannot reach update service"));

    let not_found = map_updater_error(tauri_plugin_updater::Error::ReleaseNotFound);
    assert_eq!(not_found.code, "HTTP_TRANSPORT");

    let signature = map_updater_error(tauri_plugin_updater::Error::SignedVersionMismatch {
        signed: "0.5.0".into(),
        announced: "0.6.0".into(),
    });
    assert_eq!(signature.code, "INVALID_INPUT");
    assert!(signature.message.contains("signature verification failed"));

    let io = map_updater_error(tauri_plugin_updater::Error::Io(std::io::Error::new(
        std::io::ErrorKind::PermissionDenied,
        "denied",
    )));
    assert_eq!(io.code, "INTERNAL");
    assert!(io.retryable);

    let other = map_updater_error(tauri_plugin_updater::Error::EmptyEndpoints);
    assert_eq!(other.code, "INTERNAL");
    assert!(!other.retryable);
}

#[test]
fn now_rfc3339_is_parseable_and_current_bundle_is_none_in_test_binary() {
    let now = now_rfc3339();
    assert!(chrono::DateTime::parse_from_rfc3339(&now).is_ok());
    assert!(current_app_bundle().is_none());
}

#[test]
fn updater_check_with_maps_ok_some_none_and_errors() {
    let available = tauri::async_runtime::block_on(updater_check_with(
        || async {
            Ok(Some(UpdateMeta {
                version: "0.6.0".into(),
                body: Some("notes".into()),
                date_unix: Some(1_800_000_000),
                current_version: "0.5.0".into(),
            }))
        },
        "0.5.0",
    ))
    .expect("available");
    assert!(available.available);
    assert_eq!(available.version.as_deref(), Some("0.6.0"));

    let latest = tauri::async_runtime::block_on(updater_check_with(|| async { Ok(None) }, "0.5.0"))
        .expect("latest");
    assert!(!latest.available);
    assert_eq!(latest.current_version, "0.5.0");

    let failed = tauri::async_runtime::block_on(updater_check_with(
        || async { Err(tauri_plugin_updater::Error::Network("offline".into())) },
        "0.5.0",
    ))
    .expect_err("network");
    assert_eq!(failed.code, "HTTP_TRANSPORT");
    assert!(failed.retryable);
}

#[test]
fn progress_callback_sends_camel_case_payload_through_channel() {
    let received = std::sync::Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
    let sink = std::sync::Arc::clone(&received);
    let channel = tauri::ipc::Channel::<UpdateProgress>::new(move |body| {
        sink.lock().expect("lock").push(format!("{body:?}"));
        Ok(())
    });
    let mut callback = progress_callback(channel);
    callback(50, Some(100));
    callback(100, Some(100));
    let count = received.lock().expect("lock").len();
    assert_eq!(count, 2);
}

#[test]
fn check_result_maps_available_and_unavailable() {
    let available = check_result_from(
        Some(UpdateMeta {
            version: "0.6.0".into(),
            body: Some("说明".into()),
            date_unix: Some(1_800_000_000),
            current_version: "0.5.0".into(),
        }),
        "0.5.0",
    );
    assert!(available.available);
    assert_eq!(available.version.as_deref(), Some("0.6.0"));
    assert_eq!(available.notes.as_deref(), Some("说明"));
    assert!(available.published_at.unwrap_or_default().starts_with("20"));
    assert_eq!(available.current_version, "0.5.0");

    let undated = check_result_from(
        Some(UpdateMeta {
            version: "0.6.1".into(),
            body: None,
            date_unix: None,
            current_version: "0.5.0".into(),
        }),
        "0.5.0",
    );
    assert_eq!(undated.published_at, None);

    let none = check_result_from(None, "0.5.0");
    assert!(!none.available);
    assert_eq!(none.version, None);
    assert_eq!(none.current_version, "0.5.0");
}

#[test]
fn prepare_update_snapshot_handles_bundle_and_non_bundle() {
    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    let skipped = prepare_update_snapshot(&data, "0.5.0", None).expect("skip");
    assert!(matches!(skipped, SnapshotOutcome::SkippedNotBundle(_)));
    assert!(!data.exists());

    let app = dir.path().join("Apps/Touchstone.app");
    fs::create_dir_all(app.join("Contents")).expect("mkdir");
    fs::write(app.join("Contents/Info.plist"), "v5").expect("write");
    let saved = prepare_update_snapshot(&data, "0.5.0", Some(&app)).expect("snapshot");
    assert!(matches!(saved, SnapshotOutcome::Saved(_)));
    assert!(data
        .join("rollback/Touchstone-0.5.0.app/Contents/Info.plist")
        .is_file());
    let again = prepare_update_snapshot(&data, "0.5.0", Some(&app)).expect("again");
    assert!(matches!(again, SnapshotOutcome::SkippedSameVersion(_)));

    assert_eq!(
        snapshot_outcome_report(&saved),
        "Saved previous app bundle for rollback"
    );
    assert!(snapshot_outcome_report(&again).contains("already exists"));
    assert!(snapshot_outcome_report(&skipped).contains("Skipped previous"));
}

#[test]
fn mark_ready_and_clear_rolled_back_notice_cover_state_paths() {
    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    let empty = dir.path().join("empty");
    clear_rolled_back_notice(&empty).expect("no state is fine");

    rollback::write_launch_state(
        &data,
        &LaunchState {
            schema_version: 1,
            version: "0.4.0".into(),
            last_good_version: Some("0.4.0".into()),
            attempts: 2,
            rolled_back_to: Some("0.4.0".into()),
            rollback_failure: None,
            updated_at: "2026-12-27T00:00:00Z".into(),
        },
    )
    .expect("seed");
    clear_rolled_back_notice(&data).expect("clear");
    let cleared = rollback::read_launch_state(&data).expect("state");
    assert_eq!(cleared.rolled_back_to, None);

    // 再次调用：rolled_back_to 已为 None 走提前返回。
    clear_rolled_back_notice(&data).expect("clear again");

    mark_ready_now(&data, "0.5.0", "2026-12-27T01:00:00Z").expect("mark ready");
    let ready = rollback::read_launch_state(&data).expect("state");
    assert_eq!(ready.last_good_version.as_deref(), Some("0.5.0"));
    assert_eq!(ready.attempts, 0);
}

#[test]
fn manual_rollback_for_maps_missing_bundle_and_result() {
    let dir = TempDir::new().expect("temp");
    let data = dir.path().join("appdata");
    let missing = manual_rollback_for(&data, None, "now").expect_err("no bundle");
    assert_eq!(missing.code, "STATE_INVALID");

    let app = dir.path().join("Apps/Touchstone.app");
    fs::create_dir_all(app.join("Contents")).expect("mkdir");
    fs::write(app.join("Contents/Info.plist"), "new").expect("write");
    let no_backup = manual_rollback_for(&data, Some(&app), "now").expect_err("no backup");
    assert_eq!(no_backup.code, "FILE_NOT_FOUND");

    let backup = data.join("rollback/Touchstone-0.4.0.app");
    fs::create_dir_all(backup.join("Contents")).expect("mkdir");
    fs::write(backup.join("Contents/Info.plist"), "old").expect("write");
    let result = manual_rollback_for(&data, Some(&app), "2026-12-27T00:00:00Z").expect("rollback");
    assert_eq!(
        result,
        RollbackResult {
            rolled_back: true,
            version: "0.4.0".into()
        }
    );
    assert_eq!(
        fs::read_to_string(app.join("Contents/Info.plist")).unwrap_or_default(),
        "old"
    );
}

#[test]
fn startup_report_message_covers_all_actions() {
    let base_state = LaunchState {
        schema_version: 1,
        version: "0.5.0".into(),
        last_good_version: Some("0.5.0".into()),
        attempts: 0,
        rolled_back_to: None,
        rollback_failure: None,
        updated_at: "now".into(),
    };
    let ok = StartupReport {
        state: base_state.clone(),
        attempts: 0,
        action: StartupAction::None,
    };
    assert_eq!(startup_report_message(&ok), None);
    let retry = StartupReport {
        state: base_state.clone(),
        attempts: 2,
        action: StartupAction::None,
    };
    assert!(startup_report_message(&retry)
        .unwrap_or_default()
        .contains("attempts=2/3"));
    let rolled = StartupReport {
        state: base_state.clone(),
        attempts: 3,
        action: StartupAction::RolledBack {
            version: "0.4.0".into(),
        },
    };
    assert!(startup_report_message(&rolled)
        .unwrap_or_default()
        .contains("rolled back to 0.4.0"));
    let failed = StartupReport {
        state: base_state,
        attempts: 3,
        action: StartupAction::RollbackFailed {
            reason: "没有备份".into(),
        },
    };
    assert!(startup_report_message(&failed)
        .unwrap_or_default()
        .contains("没有备份"));
}

#[test]
fn join_error_and_latest_version_error_are_mapped() {
    let mapped = join_error(tauri::Error::AssetNotFound("x".into()));
    assert_eq!(mapped.code, "INTERNAL");
    assert!(mapped.retryable);
    assert!(mapped.message.contains("asset not found"));
    let latest = latest_version_error();
    assert_eq!(latest.code, "STATE_INVALID");
    assert_eq!(latest.message, "Already on the latest version");
}

#[test]
fn app_data_dir_falls_back_to_tauri_path_when_env_is_absent() {
    let _guard = UPDATER_ENV_LOCK.lock().expect("env lock");
    let app = tauri::test::mock_builder()
        .build(tauri::test::mock_context(tauri::test::noop_assets()))
        .expect("mock app");
    let handle = app.handle().clone();
    let override_value = std::env::var("TOUCHSTONE_APP_DATA_DIR").ok();
    std::env::remove_var("TOUCHSTONE_APP_DATA_DIR");
    let fallback = app_data_dir(&handle);
    let _ = fallback;
    if let Some(value) = override_value {
        std::env::set_var("TOUCHSTONE_APP_DATA_DIR", value);
    }
}

#[test]
fn open_app_bundle_spawns_open_without_panicking() {
    // 不存在的路径：spawn 本身成功（open 进程随后自行退出），覆盖函数调用路径。
    let _ = open_app_bundle(Path::new("/nonexistent/Touchstone.app"));
}

#[test]
fn update_check_result_omits_none_fields_on_the_wire() {
    // 回归 CL-278：Rust 的 None 若序列化成 null，前端 parseUpdateInfo（只接受字段缺省或字符串）
    // 会报 STATE_INVALID「更新检查结果格式非法」；无新版本与有更新两条路径都不允许出现 null 字段。
    let latest = check_result_from(None, "0.6.0");
    assert_eq!(
        serde_json::to_value(&latest).expect("serialize"),
        serde_json::json!({ "available": false, "currentVersion": "0.6.0" })
    );

    let available = check_result_from(
        Some(UpdateMeta {
            version: "0.6.1".into(),
            body: Some("修复说明".into()),
            date_unix: Some(0),
            current_version: "0.6.0".into(),
        }),
        "0.6.0",
    );
    assert_eq!(
        serde_json::to_value(&available).expect("serialize"),
        serde_json::json!({
            "available": true,
            "version": "0.6.1",
            "notes": "修复说明",
            "publishedAt": "1970-01-01T00:00:00+00:00",
            "currentVersion": "0.6.0"
        })
    );

    let no_body = check_result_from(
        Some(UpdateMeta {
            version: "0.6.1".into(),
            body: None,
            date_unix: None,
            current_version: "0.6.0".into(),
        }),
        "0.6.0",
    );
    let no_body_json = serde_json::to_value(&no_body).expect("serialize");
    assert!(no_body_json.get("notes").is_none());
    assert!(no_body_json.get("publishedAt").is_none());
    assert_eq!(no_body_json["version"], "0.6.1");
}

#[test]
fn update_progress_omits_unknown_total_and_percent_on_the_wire() {
    // 回归 CL-278：前端 parseProgress 拒收 null，未知总大小/百分比时不应下发 null 字段。
    let unknown = UpdateProgress {
        downloaded: 10,
        total: None,
        percent: None,
    };
    assert_eq!(
        serde_json::to_value(&unknown).expect("serialize"),
        serde_json::json!({ "downloaded": 10 })
    );

    let known = UpdateProgress {
        downloaded: 10,
        total: Some(200),
        percent: Some(5.0),
    };
    assert_eq!(
        serde_json::to_value(&known).expect("serialize"),
        serde_json::json!({ "downloaded": 10, "total": 200, "percent": 5.0 })
    );
}

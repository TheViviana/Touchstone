use super::*;
use tauri::test::{mock_builder, mock_context, noop_assets, MockRuntime};
use tempfile::TempDir;

fn build_mock_app() -> tauri::App<MockRuntime> {
    mock_builder()
        .build(mock_context(noop_assets()))
        .expect("mock app")
}

#[test]
fn commands_cover_mark_ready_info_rollback_and_update_environment() {
    let dir = TempDir::new().expect("temp");
    let data_dir = dir.path().join("appdata");
    let _guard = crate::updater::UPDATER_ENV_LOCK.lock().expect("env lock");
    let previous = std::env::var("TOUCHSTONE_APP_DATA_DIR").ok();
    std::env::set_var("TOUCHSTONE_APP_DATA_DIR", &data_dir);

    let app = build_mock_app();
    let handle = app.handle().clone();
    assert_eq!(
        crate::updater::app_data_dir(&handle).expect("data dir"),
        data_dir
    );
    // 首次启动守卫：无状态 → 写初始状态、不退出。
    crate::updater::startup_guard(&handle);
    assert_eq!(
        crate::rollback::read_launch_state(&data_dir)
            .expect("state")
            .attempts,
        0
    );

    // 连续 3 次未就绪且测试二进制无法定位 .app：降级记录失败原因而不退出。
    crate::rollback::write_launch_state(
        &data_dir,
        &crate::rollback::LaunchState {
            schema_version: 1,
            version: "0.5.0".into(),
            last_good_version: Some("0.4.0".into()),
            attempts: 2,
            rolled_back_to: None,
            rollback_failure: None,
            updated_at: "2026-12-26T00:00:00Z".into(),
        },
    )
    .expect("seed state");
    crate::updater::startup_guard(&handle);
    let degraded = crate::rollback::read_launch_state(&data_dir).expect("state");
    assert!(degraded.rollback_failure.is_some());

    tauri::async_runtime::block_on(async {
        updater_mark_ready(handle.clone())
            .await
            .expect("mark ready");
        let state = crate::rollback::read_launch_state(&data_dir).expect("state written");
        assert_eq!(
            state.last_good_version.as_deref(),
            Some(env!("CARGO_PKG_VERSION"))
        );
        assert_eq!(state.attempts, 0);

        let info = updater_rollback_info(handle.clone())
            .await
            .expect("rollback info");
        assert!(!info.available);

        let rollback = updater_rollback(handle.clone())
            .await
            .expect_err("测试二进制不是 .app 应用包");
        assert_eq!(rollback.code, "STATE_INVALID");

        let (prepared_dir, snapshot) = crate::updater::prepare_update_environment(&handle)
            .await
            .expect("prepare");
        assert_eq!(prepared_dir, data_dir);
        assert!(matches!(
            snapshot,
            crate::rollback::SnapshotOutcome::SkippedNotBundle(_)
        ));
        // updater_check/updater_download_install 依赖插件状态，本测试不注册插件；
        // updater_relaunch 的 request_restart 在 mock runtime 中未实现。
        let _ = handle;
    });

    match previous {
        Some(value) => std::env::set_var("TOUCHSTONE_APP_DATA_DIR", value),
        None => std::env::remove_var("TOUCHSTONE_APP_DATA_DIR"),
    }
}

#[test]
fn commands_without_updater_plugin_fail_instead_of_silently_succeeding() {
    let _guard = crate::updater::UPDATER_ENV_LOCK.lock().expect("env lock");
    let dir = TempDir::new().expect("temp");
    let data_dir = dir.path().join("appdata");
    let previous = std::env::var("TOUCHSTONE_APP_DATA_DIR").ok();
    std::env::set_var("TOUCHSTONE_APP_DATA_DIR", &data_dir);
    let app = build_mock_app();
    let handle = app.handle().clone();
    let channel = tauri::ipc::Channel::<UpdateProgress>::new(|_| Ok(()));

    let previous_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(|_| {}));
    let check_failed = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        tauri::async_runtime::block_on(updater_check(handle.clone()))
    }))
    .is_err();
    let download_failed = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        tauri::async_runtime::block_on(updater_download_install(handle.clone(), channel))
    }))
    .is_err();
    let relaunch_failed = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        tauri::async_runtime::block_on(updater_relaunch(handle.clone()))
    }))
    .is_err();
    std::panic::set_hook(previous_hook);
    assert!(check_failed, "缺少插件状态时不应静默成功");
    assert!(download_failed, "缺少插件状态时不应静默成功");
    assert!(relaunch_failed, "mock runtime 不支持 restart 应显式失败");

    match previous {
        Some(value) => std::env::set_var("TOUCHSTONE_APP_DATA_DIR", value),
        None => std::env::remove_var("TOUCHSTONE_APP_DATA_DIR"),
    }
}

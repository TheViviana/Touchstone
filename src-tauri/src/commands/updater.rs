//! 应用内更新与回滚 IPC 命令（T3 · D2/D3/D4，ADR 0075）。
//! 前端只经 ports → services → adapters 调用，不直接接触 updater/process 插件 JS API。
//! 命令对 Runtime 泛型化，由 `commands/updater/tests.rs` 用 mock runtime 覆盖可测部分。

use crate::error::AppError;
use crate::updater::{
    app_data_dir, clear_rolled_back_notice, current_app_bundle, join_error, latest_version_error,
    manual_rollback_for, map_updater_error, mark_ready_now, now_rfc3339,
    prepare_update_environment, progress_callback, snapshot_outcome_report, updater_check_with,
    RollbackResult, UpdateCheckResult, UpdateMeta, UpdateProgress,
};
use tauri::ipc::Channel;
use tauri::{AppHandle, Runtime};
use tauri_plugin_updater::UpdaterExt;

#[tauri::command(async)]
pub async fn updater_check<R: Runtime>(app: AppHandle<R>) -> Result<UpdateCheckResult, AppError> {
    let updater = app.updater().map_err(map_updater_error)?;
    updater_check_with(
        || async {
            Ok(updater.check().await?.map(|update| UpdateMeta {
                version: update.version,
                body: update.body,
                date_unix: update.date.map(|date| date.unix_timestamp()),
                current_version: update.current_version,
            }))
        },
        env!("CARGO_PKG_VERSION"),
    )
    .await
}

/// 下载并安装更新：先保留当前 `.app` 到 `<appData>/rollback/`，再下载验签安装；
/// 安装完成后不自动重启，由用户在界面点击「重启并更新」再调用 `updater_relaunch`。
#[tauri::command(async)]
pub async fn updater_download_install<R: Runtime>(
    app: AppHandle<R>,
    on_progress: Channel<UpdateProgress>,
) -> Result<(), AppError> {
    let (data_dir, snapshot) = prepare_update_environment(&app).await?;
    log::info!("{}", snapshot_outcome_report(&snapshot));
    let updater = app.updater().map_err(map_updater_error)?;
    let update = updater
        .check()
        .await
        .map_err(map_updater_error)?
        .ok_or_else(latest_version_error)?;
    update
        .download_and_install(progress_callback(on_progress), || {})
        .await
        .map_err(map_updater_error)?;
    clear_rolled_back_notice(&data_dir)?;
    Ok(())
}

/// 用户确认后重启应用（不强制、不静默）。
#[tauri::command(async)]
pub async fn updater_relaunch<R: Runtime>(app: AppHandle<R>) -> Result<(), AppError> {
    app.request_restart();
    Ok(())
}

/// 首屏就绪：写 last-good 并清零启动尝试计数。
#[tauri::command(async)]
pub async fn updater_mark_ready<R: Runtime>(app: AppHandle<R>) -> Result<(), AppError> {
    let data_dir = app_data_dir(&app)?;
    let now = now_rfc3339();
    tauri::async_runtime::spawn_blocking(move || {
        mark_ready_now(&data_dir, env!("CARGO_PKG_VERSION"), &now)
    })
    .await
    .map_err(join_error)?
}

/// 回滚入口状态：是否有上一版备份、是否刚自动回滚以及降级原因。
#[tauri::command(async)]
pub async fn updater_rollback_info<R: Runtime>(
    app: AppHandle<R>,
) -> Result<crate::rollback::RollbackInfo, AppError> {
    let data_dir = app_data_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || crate::rollback::rollback_info(&data_dir))
        .await
        .map_err(join_error)
}

/// 手动回滚：替换为上一版 `.app` 并等待界面随后调用 `updater_relaunch` 重启。
#[tauri::command(async)]
pub async fn updater_rollback<R: Runtime>(app: AppHandle<R>) -> Result<RollbackResult, AppError> {
    let data_dir = app_data_dir(&app)?;
    let current = current_app_bundle();
    let now = now_rfc3339();
    tauri::async_runtime::spawn_blocking(move || {
        manual_rollback_for(&data_dir, current.as_deref(), &now)
    })
    .await
    .map_err(join_error)?
}

#[cfg(test)]
mod tests;

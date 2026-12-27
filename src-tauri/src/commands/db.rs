use crate::db::{self, DbRebuildResult, DbStats};
use crate::error::{AppError, ErrorCode};
use crate::state::AppState;
use tauri::State;

fn join_error(error: tauri::Error) -> AppError {
    AppError::new(ErrorCode::Internal, error.to_string()).retryable()
}

#[tauri::command(async)]
pub async fn db_migrate(state: State<'_, AppState>) -> Result<Vec<String>, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || db::migrate(&root))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn db_stats(state: State<'_, AppState>) -> Result<DbStats, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || db::stats(&root))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn db_rebuild_from_markdown(
    state: State<'_, AppState>,
) -> Result<DbRebuildResult, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || db::rebuild_from_markdown(&root))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn db_list_backups(state: State<'_, AppState>) -> Result<Vec<db::BackupEntry>, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || db::list_backups(&root))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn db_restore_backup(
    state: State<'_, AppState>,
    name: String,
) -> Result<db::RestoreResult, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || db::restore_backup(&root, &name))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn db_recovery_status(
    state: State<'_, AppState>,
) -> Result<Option<db::DbRecoveryInfo>, AppError> {
    Ok(state.recovery_info())
}

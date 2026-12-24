use crate::db::{self, DbRebuildResult, DbStats};
use crate::error::AppError;
use crate::workspace;

#[tauri::command(async)]
pub async fn db_migrate() -> Result<Vec<String>, AppError> {
    tauri::async_runtime::spawn_blocking(|| {
        let root = workspace::workspace_root()?;
        db::migrate(&root)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn db_stats() -> Result<DbStats, AppError> {
    tauri::async_runtime::spawn_blocking(|| {
        let root = workspace::workspace_root()?;
        db::stats(&root)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn db_rebuild_from_markdown() -> Result<DbRebuildResult, AppError> {
    tauri::async_runtime::spawn_blocking(|| {
        let root = workspace::workspace_root()?;
        db::rebuild_from_markdown(&root)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

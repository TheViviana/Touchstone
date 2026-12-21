use crate::error::AppError;
use crate::fs_ops::{self, OriginalResult};
use crate::workspace;

#[tauri::command(async)]
pub async fn import_store_original(
    source_path: String,
    extension: String,
) -> Result<OriginalResult, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        fs_ops::store_original(&root, &source_path, &extension)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

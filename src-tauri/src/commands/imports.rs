use crate::error::{AppError, ErrorCode};
use crate::fs_ops::{self, OriginalResult};
use crate::state::AppState;
use tauri::State;

fn join_error(error: tauri::Error) -> AppError {
    AppError::new(ErrorCode::Internal, error.to_string()).retryable()
}

#[tauri::command(async)]
pub async fn import_store_original(
    state: State<'_, AppState>,
    source_path: String,
    extension: String,
) -> Result<OriginalResult, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        fs_ops::store_original(&root, &source_path, &extension)
    })
    .await
    .map_err(join_error)?
}

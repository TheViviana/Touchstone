use crate::error::{AppError, ErrorCode};
use crate::fs_ops::{self, Entry, WriteResult};
use crate::publish_lock;
use crate::state::AppState;
use serde_json::Value;
use tauri::State;

fn join_error(error: tauri::Error) -> AppError {
    AppError::new(ErrorCode::Internal, error.to_string()).retryable()
}

#[tauri::command(async)]
pub async fn fs_read_text(state: State<'_, AppState>, path: String) -> Result<String, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || fs_ops::read_text(&root, &path))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn fs_read_bytes(
    state: State<'_, AppState>,
    path: String,
) -> Result<tauri::ipc::Response, AppError> {
    let root = state.workspace().root().to_path_buf();
    let bytes = tauri::async_runtime::spawn_blocking(move || fs_ops::read_bytes(&root, &path))
        .await
        .map_err(join_error)??;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command(async)]
pub async fn fs_write_atomic(
    state: State<'_, AppState>,
    path: String,
    contents: String,
) -> Result<WriteResult, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || fs_ops::write_atomic(&root, &path, &contents))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn fs_write_bytes(
    state: State<'_, AppState>,
    path: String,
    bytes: Vec<u8>,
) -> Result<WriteResult, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || fs_ops::write_bytes(&root, &path, &bytes))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn fs_list(state: State<'_, AppState>, path: String) -> Result<Vec<Entry>, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || fs_ops::list(&root, &path))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn fs_ensure_dir(state: State<'_, AppState>, path: String) -> Result<bool, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || fs_ops::ensure_dir(&root, &path).map(|()| true))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn fs_stat(state: State<'_, AppState>, path: String) -> Result<Value, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || fs_ops::stat(&root, &path))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn fs_move_file(
    state: State<'_, AppState>,
    from: String,
    to: String,
) -> Result<bool, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        fs_ops::move_file(&root, &from, &to).map(|()| true)
    })
    .await
    .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn fs_move_to_trash(
    state: State<'_, AppState>,
    path: String,
) -> Result<String, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || fs_ops::move_to_trash(&root, &path))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn hash_file(state: State<'_, AppState>, path: String) -> Result<String, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || fs_ops::hash_file(&root, &path))
        .await
        .map_err(join_error)?
}

/// 独占创建发布锁；锁被占用抛 STATE_INVALID（发布必须在任何写入前失败）。
#[tauri::command(async)]
pub async fn publish_lock_acquire(
    state: State<'_, AppState>,
    stale_ms: u64,
) -> Result<u32, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        publish_lock::acquire_publish_lock(&root, stale_ms as i64)
    })
    .await
    .map_err(join_error)?
}

/// 只释放自己持有的发布锁；返回是否真的删掉了锁文件。
#[tauri::command(async)]
pub async fn publish_lock_release(state: State<'_, AppState>, pid: u32) -> Result<bool, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || publish_lock::release_publish_lock(&root, pid))
        .await
        .map_err(join_error)?
}

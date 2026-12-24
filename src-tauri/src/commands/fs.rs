use crate::error::AppError;
use crate::fs_ops::{self, Entry, WriteResult};
use crate::publish_lock;
use crate::workspace;
use serde_json::Value;

#[tauri::command(async)]
pub async fn fs_read_text(path: String) -> Result<String, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        fs_ops::read_text(&root, &path)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn fs_read_bytes(path: String) -> Result<tauri::ipc::Response, AppError> {
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        fs_ops::read_bytes(&root, &path)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))??;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command(async)]
pub async fn fs_write_atomic(path: String, contents: String) -> Result<WriteResult, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        fs_ops::write_atomic(&root, &path, &contents)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn fs_write_bytes(path: String, bytes: Vec<u8>) -> Result<WriteResult, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        fs_ops::write_bytes(&root, &path, &bytes)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn fs_list(path: String) -> Result<Vec<Entry>, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        fs_ops::list(&root, &path)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn fs_ensure_dir(path: String) -> Result<bool, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        fs_ops::ensure_dir(&root, &path).map(|()| true)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn fs_stat(path: String) -> Result<Value, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        fs_ops::stat(&root, &path)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn fs_move_file(from: String, to: String) -> Result<bool, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        fs_ops::move_file(&root, &from, &to).map(|()| true)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn fs_move_to_trash(path: String) -> Result<String, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        fs_ops::move_to_trash(&root, &path)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn hash_file(path: String) -> Result<String, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        fs_ops::hash_file(&root, &path)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

/// 独占创建发布锁；锁被占用抛 STATE_INVALID（发布必须在任何写入前失败）。
#[tauri::command(async)]
pub async fn publish_lock_acquire(stale_ms: u64) -> Result<u32, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        publish_lock::acquire_publish_lock(&root, stale_ms as i64)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

/// 只释放自己持有的发布锁；返回是否真的删掉了锁文件。
#[tauri::command(async)]
pub async fn publish_lock_release(pid: u32) -> Result<bool, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        publish_lock::release_publish_lock(&root, pid)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

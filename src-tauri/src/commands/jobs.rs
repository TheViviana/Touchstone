use crate::error::AppError;
use crate::jobs::{self, JobRecord};
use crate::workspace;

/// 任务记录的读写都在 SQLite 与 jsonl 上，走阻塞线程，避免卡住 IPC 主线程。
#[tauri::command(async)]
pub async fn job_enqueue(kind: String, input_json: String) -> Result<JobRecord, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        jobs::enqueue(&root, &kind, &input_json)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn job_finish(
    id: String,
    status: String,
    output_json: Option<String>,
    error: Option<String>,
) -> Result<JobRecord, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        jobs::finish(
            &root,
            &id,
            &status,
            output_json.as_deref(),
            error.as_deref(),
        )
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn job_status(id: String) -> Result<Option<JobRecord>, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        jobs::status_of(&root, &id)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn job_list(limit: Option<u32>) -> Result<Vec<JobRecord>, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        jobs::list(&root, limit)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

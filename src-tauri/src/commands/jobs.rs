use crate::config;
use crate::error::AppError;
use crate::job_guard;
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

#[tauri::command(async)]
pub async fn job_clear() -> Result<usize, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        jobs::clear_finished(&root)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

/// 跑一次外部维护进程（索引重建）。进程等待与超时都在阻塞线程里，
/// 不占 IPC 线程；退出码由调用方映射为发布错误码。
/// 命令与参数先过白名单（ADR 0026）：`run_job` 只接受索引重建这一种固定形态。
#[tauri::command(async)]
pub async fn run_job(
    command: String,
    args: Vec<String>,
    timeout_ms: u64,
) -> Result<jobs::ProgramOutput, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        let (config, _) = config::load_or_create()?;
        job_guard::validate_run_job(&root, &command, &args, &config)?;
        jobs::run_program(&command, &args, timeout_ms)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

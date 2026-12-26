use crate::error::{AppError, ErrorCode};
use crate::job_guard;
use crate::jobs::{self, JobRecord};
use crate::state::AppState;
use tauri::State;

fn join_error(error: tauri::Error) -> AppError {
    AppError::new(ErrorCode::Internal, error.to_string()).retryable()
}

/// 任务记录的读写都在 SQLite 与 jsonl 上，走阻塞线程，避免卡住 IPC 主线程。
#[tauri::command(async)]
pub async fn job_enqueue(
    state: State<'_, AppState>,
    kind: String,
    input_json: String,
) -> Result<JobRecord, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || jobs::enqueue(&root, &kind, &input_json))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn job_finish(
    state: State<'_, AppState>,
    id: String,
    status: String,
    output_json: Option<String>,
    error: Option<String>,
) -> Result<JobRecord, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        jobs::finish(
            &root,
            &id,
            &status,
            output_json.as_deref(),
            error.as_deref(),
        )
    })
    .await
    .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn job_status(
    state: State<'_, AppState>,
    id: String,
) -> Result<Option<JobRecord>, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || jobs::status_of(&root, &id))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn job_list(
    state: State<'_, AppState>,
    limit: Option<u32>,
) -> Result<Vec<JobRecord>, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || jobs::list(&root, limit))
        .await
        .map_err(join_error)?
}

#[tauri::command(async)]
pub async fn job_clear(state: State<'_, AppState>) -> Result<usize, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || jobs::clear_finished(&root))
        .await
        .map_err(join_error)?
}

/// 跑一次外部维护进程（索引重建）。进程等待与超时都在阻塞线程里，
/// 不占 IPC 线程；退出码由调用方映射为发布错误码。
/// 命令与参数先过白名单（ADR 0026）：`run_job` 只接受索引重建这一种固定形态。
#[tauri::command(async)]
pub async fn run_job(
    state: State<'_, AppState>,
    command: String,
    args: Vec<String>,
    timeout_ms: u64,
) -> Result<jobs::ProgramOutput, AppError> {
    let root = state.workspace().root().to_path_buf();
    let config = state.config();
    tauri::async_runtime::spawn_blocking(move || {
        job_guard::validate_run_job(&root, &command, &args, &config)?;
        jobs::run_program(&command, &args, timeout_ms)
    })
    .await
    .map_err(join_error)?
}

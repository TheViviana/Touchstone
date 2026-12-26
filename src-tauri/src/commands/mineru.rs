use crate::error::{AppError, ErrorCode};
use crate::mineru;
use crate::state::AppState;
use serde::{Deserialize, Serialize};
use tauri::State;

fn join_error(error: tauri::Error) -> AppError {
    AppError::new(ErrorCode::Internal, error.to_string()).retryable()
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MineruRunRequest {
    pub bin: String,
    pub args: Vec<String>,
    pub cwd: String,
    pub timeout_ms: u64,
}

#[derive(Debug, Serialize)]
pub struct MineruRunResponse {
    pub code: i32,
}

/// 外部解析进程的唯一入口：参数、路径、超时与并发都在 `mineru` 模块里校验。
#[tauri::command(async)]
pub async fn mineru_run(
    state: State<'_, AppState>,
    request: MineruRunRequest,
) -> Result<MineruRunResponse, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        let spec = mineru::CommandSpec {
            bin: request.bin,
            args: request.args,
            cwd: request.cwd,
            timeout_ms: request.timeout_ms,
        };
        mineru::run_spec(&root, &spec).map(|code| MineruRunResponse { code })
    })
    .await
    .map_err(join_error)?
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MineruProbeRequest {
    pub configured_bin: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MineruProbeResponse {
    pub found: bool,
    pub bin: Option<String>,
    pub version: Option<String>,
    pub version_output: Option<String>,
    pub reason: Option<String>,
}

#[tauri::command(async)]
pub async fn mineru_probe(
    _state: State<'_, AppState>,
    request: MineruProbeRequest,
) -> Result<MineruProbeResponse, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let bins = mineru::candidate_bins(
            request.configured_bin.as_deref(),
            std::env::var(mineru::BIN_ENV).ok(),
            std::env::var("PATH").ok(),
        );
        let outcome = mineru::probe_bins(&bins);
        MineruProbeResponse {
            found: outcome.found,
            bin: outcome.bin,
            version: outcome.version,
            version_output: outcome.version_output,
            reason: outcome.reason,
        }
    })
    .await
    .map_err(join_error)
}

#[tauri::command(async)]
pub async fn mineru_cleanup(state: State<'_, AppState>, dir: String) -> Result<bool, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || mineru::cleanup(&root, &dir))
        .await
        .map_err(join_error)?
}

/// 解开 `--format zip` 产物；只允许临时目录内的 zip 解到临时目录内。
#[tauri::command(async)]
pub async fn mineru_extract(
    state: State<'_, AppState>,
    archive: String,
    dest: String,
) -> Result<bool, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || mineru::extract_archive(&root, &archive, &dest))
        .await
        .map_err(join_error)?
}

use crate::diagnostics;
use crate::error::{AppError, ErrorCode};
use crate::state::AppState;
use tauri::State;

/// 导出脱敏诊断包到日志目录，返回生成文件的绝对路径（ADR 0060）。
#[tauri::command(async)]
pub async fn diagnostics_export(state: State<'_, AppState>) -> Result<String, AppError> {
    let root = state.workspace().root().to_path_buf();
    let config = state.config();
    tauri::async_runtime::spawn_blocking(move || {
        diagnostics::export_bundle(&root, &config).map(|path| path.to_string_lossy().to_string())
    })
    .await
    .map_err(|error| AppError::new(ErrorCode::Internal, error.to_string()).retryable())?
}

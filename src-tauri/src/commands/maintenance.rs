use crate::error::{AppError, ErrorCode};
use crate::integrity::{self, IntegrityReport};
use crate::state::AppState;
use tauri::State;

async fn check_integrity(state: &AppState) -> Result<IntegrityReport, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || integrity::check(&root))
        .await
        .map_err(|error| AppError::new(ErrorCode::Internal, error.to_string()).retryable())?
}

/// 只读完整性对账：数据库、磁盘笔记与向量索引三方计数与差集（ADR 0061）。
#[tauri::command(async)]
pub async fn integrity_check(state: State<'_, AppState>) -> Result<IntegrityReport, AppError> {
    check_integrity(&state).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::AppConfig;

    #[test]
    fn check_integrity_runs_in_background_on_workspace_root() {
        let root = tempfile::tempdir().unwrap();
        let state = AppState::for_test(root.path().to_path_buf(), AppConfig::default());
        let report = tauri::async_runtime::block_on(check_integrity(&state)).unwrap();
        assert_eq!(report.notes_in_db, 0);
        assert_eq!(report.files_on_disk, 0);
        assert_eq!(report.chunks_in_index, 0);
        assert!(!report.truncated);
    }
}

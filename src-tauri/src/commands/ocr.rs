use crate::error::{AppError, ErrorCode};
use crate::ocr::{self, OcrPageResult};
use crate::state::AppState;
use tauri::State;

fn join_error(error: tauri::Error) -> AppError {
    AppError::new(ErrorCode::Internal, error.to_string()).retryable()
}

async fn recognize_in_workspace(state: &AppState, path: String) -> Result<OcrPageResult, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || ocr::recognize_original(&root, &path))
        .await
        .map_err(join_error)?
}

/// 对 `inbox/originals/` 内的图片执行原生 OCR（P1-6 B3）。
#[tauri::command(async)]
pub async fn ocr_image(
    state: State<'_, AppState>,
    path: String,
) -> Result<OcrPageResult, AppError> {
    recognize_in_workspace(&state, path).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::AppConfig;

    #[test]
    fn recognize_in_workspace_rejects_outside_originals() {
        let root = tempfile::tempdir().unwrap();
        let state = AppState::for_test(root.path().to_path_buf(), AppConfig::default());
        let error =
            tauri::async_runtime::block_on(recognize_in_workspace(&state, "notes/a.png".into()))
                .unwrap_err();
        assert_eq!(error.code, ErrorCode::FileEscape);
    }

    #[test]
    fn join_error_maps_to_retryable_internal() {
        let error = join_error(tauri::Error::AssetNotFound("missing".into()));
        assert_eq!(error.code, ErrorCode::Internal);
        assert!(error.retryable);
    }
}

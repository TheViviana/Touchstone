use crate::error::{AppError, ErrorCode};
use crate::http_egress::{self, EgressState, HttpResponsePayload};
use crate::rag_index::{self, RagIndexStatus, VectorHit};
use crate::secret_store;
use crate::state::AppState;
use tauri::State;

fn join_error(error: tauri::Error) -> AppError {
    AppError::new(ErrorCode::Internal, error.to_string()).retryable()
}

async fn require_llm_key() -> Result<String, AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::require_llm_key)
        .await
        .map_err(|error| AppError::new(ErrorCode::Internal, error.to_string()).retryable())?
}

async fn index_status(state: &AppState) -> Result<RagIndexStatus, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || Ok(rag_index::status_in(&root)))
        .await
        .map_err(join_error)?
}

async fn index_reload(state: &AppState) -> Result<RagIndexStatus, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || rag_index::reload_in(&root))
        .await
        .map_err(join_error)?
}

async fn index_commit(state: &AppState) -> Result<RagIndexStatus, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || rag_index::commit_in(&root))
        .await
        .map_err(join_error)?
}

async fn index_search(
    state: &AppState,
    query: Vec<f32>,
    top_k: usize,
) -> Result<Vec<VectorHit>, AppError> {
    let root = state.workspace().root().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || rag_index::search_in(&root, &query, top_k))
        .await
        .map_err(join_error)?
}

/// 原子提交暂存索引（`.touchstone/index.staging` → `.touchstone/index`）。
#[tauri::command(async)]
pub async fn rag_index_commit(state: State<'_, AppState>) -> Result<RagIndexStatus, AppError> {
    index_commit(&state).await
}

/// 查询索引状态：首次调用加载索引，后续比较磁盘指纹报告 drift。
#[tauri::command(async)]
pub async fn rag_index_status(state: State<'_, AppState>) -> Result<RagIndexStatus, AppError> {
    index_status(&state).await
}

/// 强制重载磁盘索引；失败时保留旧内存索引并返回错误。
#[tauri::command(async)]
pub async fn rag_index_reload(state: State<'_, AppState>) -> Result<RagIndexStatus, AppError> {
    index_reload(&state).await
}

/// 近邻查询：查询向量只接受数字数组，topK 1–200；校验在工作区索引内完成。
#[tauri::command(async)]
pub async fn rag_index_search(
    state: State<'_, AppState>,
    query: Vec<f32>,
    top_k: usize,
) -> Result<Vec<VectorHit>, AppError> {
    index_search(&state, query, top_k).await
}

/// OpenAI 兼容嵌入端点：`{llm_url}/v1/embeddings`，凭据只在 Rust 侧注入。
#[tauri::command(async)]
pub async fn llm_embed(
    egress: State<'_, EgressState>,
    state: State<'_, AppState>,
    request_id: String,
    body: String,
) -> Result<HttpResponsePayload, AppError> {
    let base = state.config().llm_url.clone();
    let api_key = require_llm_key().await?;
    http_egress::run_llm_embed(&egress, &request_id, &base, &body, &api_key).await
}

/// 可选重排端点：`{llm_url}/v1/rerank`。
#[tauri::command(async)]
pub async fn llm_rerank(
    egress: State<'_, EgressState>,
    state: State<'_, AppState>,
    request_id: String,
    body: String,
) -> Result<HttpResponsePayload, AppError> {
    let base = state.config().llm_url.clone();
    let api_key = require_llm_key().await?;
    http_egress::run_llm_rerank(&egress, &request_id, &base, &body, &api_key).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::AppConfig;
    use std::sync::Mutex;

    static SERIAL: Mutex<()> = Mutex::new(());

    #[test]
    fn rag_index_commands_report_status_search_and_errors() {
        let _serial = SERIAL.lock().unwrap_or_else(|p| p.into_inner());
        let root = tempfile::tempdir().unwrap();
        rag_index::clear_state();
        let state = AppState::for_test(root.path().to_path_buf(), AppConfig::default());
        let status = tauri::async_runtime::block_on(index_status(&state)).unwrap();
        assert_eq!(status.chunks, 0);
        assert_eq!(status.strategy, rag_index::STRATEGY);
        let hits = tauri::async_runtime::block_on(index_search(&state, vec![1.0], 5)).unwrap();
        assert!(hits.is_empty());
        let error = tauri::async_runtime::block_on(index_search(&state, vec![1.0], 0)).unwrap_err();
        assert_eq!(error.code, "INVALID_INPUT");
        let error = tauri::async_runtime::block_on(index_reload(&state)).unwrap_err();
        assert_eq!(error.code, "INDEX_STALE");
        let error = tauri::async_runtime::block_on(index_commit(&state)).unwrap_err();
        assert_eq!(error.code, "INDEX_STALE");
    }
}

use crate::config;
use crate::error::AppError;
use crate::http_egress::{self, EgressState, HttpResponsePayload};
use crate::rag_index::{self, RagIndexStatus, VectorHit};
use crate::secret_store;
use crate::workspace;
use tauri::State;

async fn llm_base() -> Result<String, AppError> {
    tauri::async_runtime::spawn_blocking(|| {
        config::load_or_create().map(|(config, _)| config.llm_url)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

async fn require_llm_key() -> Result<String, AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::require_llm_key)
        .await
        .map_err(|error| AppError::new("LLM_AUTH_FAILED", error.to_string()))?
}

/// 原子提交暂存索引（`.touchstone/index.staging` → `.touchstone/index`）。
#[tauri::command(async)]
pub async fn rag_index_commit() -> Result<RagIndexStatus, AppError> {
    tauri::async_runtime::spawn_blocking(|| {
        let root = workspace::workspace_root()?;
        rag_index::commit_in(&root)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

/// 查询索引状态：首次调用加载索引，后续比较磁盘指纹报告 drift。
#[tauri::command(async)]
pub async fn rag_index_status() -> Result<RagIndexStatus, AppError> {
    tauri::async_runtime::spawn_blocking(|| {
        let root = workspace::workspace_root()?;
        Ok(rag_index::status_in(&root))
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

/// 强制重载磁盘索引；失败时保留旧内存索引并返回错误。
#[tauri::command(async)]
pub async fn rag_index_reload() -> Result<RagIndexStatus, AppError> {
    tauri::async_runtime::spawn_blocking(|| {
        let root = workspace::workspace_root()?;
        rag_index::reload_in(&root)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

/// 近邻查询：查询向量只接受数字数组，topK 1–200；校验在工作区索引内完成。
#[tauri::command(async)]
pub async fn rag_index_search(query: Vec<f32>, top_k: usize) -> Result<Vec<VectorHit>, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = workspace::workspace_root()?;
        rag_index::search_in(&root, &query, top_k)
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

/// OpenAI 兼容嵌入端点：`{llm_url}/v1/embeddings`，凭据只在 Rust 侧注入。
#[tauri::command(async)]
pub async fn llm_embed(
    state: State<'_, EgressState>,
    request_id: String,
    body: String,
) -> Result<HttpResponsePayload, AppError> {
    let base = llm_base().await?;
    let api_key = require_llm_key().await?;
    http_egress::run_llm_embed(&state, &request_id, &base, &body, &api_key).await
}

/// 可选重排端点：`{llm_url}/v1/rerank`。
#[tauri::command(async)]
pub async fn llm_rerank(
    state: State<'_, EgressState>,
    request_id: String,
    body: String,
) -> Result<HttpResponsePayload, AppError> {
    let base = llm_base().await?;
    let api_key = require_llm_key().await?;
    http_egress::run_llm_rerank(&state, &request_id, &base, &body, &api_key).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::ffi::OsString;
    use std::sync::Mutex;

    static ENV_LOCK: Mutex<()> = Mutex::new(());
    static SERIAL: Mutex<()> = Mutex::new(());

    fn with_workspace<T>(root: &std::path::Path, run: impl FnOnce() -> T) -> T {
        let _guard = ENV_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        let previous: Option<OsString> = std::env::var_os("TOUCHSTONE_WORKSPACE");
        std::env::set_var("TOUCHSTONE_WORKSPACE", root);
        let output = run();
        match previous {
            Some(value) => std::env::set_var("TOUCHSTONE_WORKSPACE", value),
            None => std::env::remove_var("TOUCHSTONE_WORKSPACE"),
        }
        output
    }

    #[test]
    fn rag_index_commands_report_status_search_and_errors() {
        let _serial = SERIAL.lock().unwrap_or_else(|p| p.into_inner());
        let root = tempfile::tempdir().unwrap();
        rag_index::clear_state();
        with_workspace(root.path(), || {
            let status = tauri::async_runtime::block_on(rag_index_status()).unwrap();
            assert_eq!(status.chunks, 0);
            assert_eq!(status.strategy, rag_index::STRATEGY);
            let hits = tauri::async_runtime::block_on(rag_index_search(vec![1.0], 5)).unwrap();
            assert!(hits.is_empty());
            let error = tauri::async_runtime::block_on(rag_index_search(vec![1.0], 0)).unwrap_err();
            assert_eq!(error.code, "STATE_INVALID");
            let error = tauri::async_runtime::block_on(rag_index_reload()).unwrap_err();
            assert_eq!(error.code, "STATE_INVALID");
            let error = tauri::async_runtime::block_on(rag_index_commit()).unwrap_err();
            assert_eq!(error.code, "STATE_INVALID");
        });
    }
}

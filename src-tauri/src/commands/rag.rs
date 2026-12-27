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

/// 与 `rag_index_status` 同一条加载路径的同步入口（启动测量钩子复用，避免逻辑分叉）。
pub(crate) fn index_status_sync(state: &AppState) -> RagIndexStatus {
    rag_index::status_in(state.workspace().root())
}

/// `TOUCHSTONE_PERF_INDEX_LOAD=1` 时才在启动阶段预加载索引并打一行可机读日志（ADR 0066）。
pub(crate) fn perf_index_load_message(status: &RagIndexStatus) -> String {
    format!(
        "perf_index_load chunks={} dim={} loadMs={}",
        status.chunks, status.dim, status.load_ms
    )
}

/// 默认（未设环境变量或值非 "1"）零行为、零日志；命中时走与 `rag_index_status` 相同的加载路径。
pub(crate) fn maybe_perf_index_load(state: &AppState) -> Option<RagIndexStatus> {
    if std::env::var("TOUCHSTONE_PERF_INDEX_LOAD").ok().as_deref() != Some("1") {
        return None;
    }
    let status = index_status_sync(state);
    log::info!("{}", perf_index_load_message(&status));
    Some(status)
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

    struct PerfEnvRestore(Option<std::ffi::OsString>);

    impl Drop for PerfEnvRestore {
        fn drop(&mut self) {
            match self.0.take() {
                Some(previous) => std::env::set_var("TOUCHSTONE_PERF_INDEX_LOAD", previous),
                None => std::env::remove_var("TOUCHSTONE_PERF_INDEX_LOAD"),
            }
        }
    }

    fn write_index(root: &std::path::Path) {
        let dir = root.join(rag_index::INDEX_DIR);
        std::fs::create_dir_all(&dir).unwrap();
        let manifest = serde_json::json!({
            "version": 1,
            "indexVersion": "1",
            "model": "synthetic-hash-1024",
            "dim": 2,
            "chunkCount": 1,
            "docCount": 1,
            "builtAt": "2026-12-27T00:00:00.000Z",
            "fingerprint": "deadbeef",
            "docs": [{
                "docId": "doc-1",
                "noteId": null,
                "title": "doc",
                "contentHash": "h1",
                "chunks": 1,
                "tombstone": false
            }]
        });
        std::fs::write(
            dir.join("manifest.json"),
            serde_json::to_string_pretty(&manifest).unwrap(),
        )
        .unwrap();
        std::fs::write(dir.join("chunks.jsonl"), "{\"id\":\"c1\"}\n").unwrap();
        let mut bytes = Vec::new();
        bytes.extend_from_slice(&1.0f32.to_le_bytes());
        bytes.extend_from_slice(&0.0f32.to_le_bytes());
        std::fs::write(dir.join("vectors.bin"), bytes).unwrap();
    }

    #[test]
    fn perf_index_load_hook_is_gated_by_env_and_uses_status_path() {
        let _serial = SERIAL.lock().unwrap_or_else(|p| p.into_inner());
        let _restore = PerfEnvRestore(std::env::var_os("TOUCHSTONE_PERF_INDEX_LOAD"));
        let root = tempfile::tempdir().unwrap();
        write_index(root.path());
        rag_index::clear_state();
        let state = AppState::for_test(root.path().to_path_buf(), AppConfig::default());

        std::env::remove_var("TOUCHSTONE_PERF_INDEX_LOAD");
        assert!(maybe_perf_index_load(&state).is_none());
        std::env::set_var("TOUCHSTONE_PERF_INDEX_LOAD", "0");
        assert!(maybe_perf_index_load(&state).is_none());

        std::env::set_var("TOUCHSTONE_PERF_INDEX_LOAD", "1");
        let status = maybe_perf_index_load(&state).expect("env=1 应返回加载状态");
        assert_eq!(status.chunks, 1);
        assert_eq!(status.dim, 2);
        assert_eq!(status.model, "synthetic-hash-1024");
        assert_eq!(
            perf_index_load_message(&status),
            format!("perf_index_load chunks=1 dim=2 loadMs={}", status.load_ms)
        );
        rag_index::clear_state();
    }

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

use crate::error::AppError;
use crate::keychain;

/// 只回「是否已配置」，Key 本身永不经 IPC 返回页面（ADR 0030）。
#[tauri::command(async)]
pub async fn llm_key_status() -> Result<bool, AppError> {
    tauri::async_runtime::spawn_blocking(keychain::llm_key_status)
        .await
        .map_err(|error| AppError::new("LLM_AUTH_FAILED", error.to_string()))?
}

#[tauri::command(async)]
pub async fn llm_key_set(key: String) -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(move || keychain::set_llm_key(&key))
        .await
        .map_err(|error| AppError::new("LLM_AUTH_FAILED", error.to_string()))?
}

#[tauri::command(async)]
pub async fn llm_key_clear() -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(keychain::clear_llm_key)
        .await
        .map_err(|error| AppError::new("LLM_AUTH_FAILED", error.to_string()))?
}

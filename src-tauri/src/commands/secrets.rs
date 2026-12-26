use crate::error::{AppError, ErrorCode};
use crate::secret_store;

/// 只回「是否已配置」，Key 本身永不经 IPC 返回页面（ADR 0036）。
#[tauri::command(async)]
pub async fn llm_key_status() -> Result<bool, AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::llm_key_status)
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

#[tauri::command(async)]
pub async fn llm_key_set(key: String) -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(move || secret_store::set_llm_key(&key))
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

#[tauri::command(async)]
pub async fn llm_key_clear() -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::clear_llm_key)
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

#[tauri::command(async)]
pub async fn mineru_key_status() -> Result<bool, AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::mineru_key_status)
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

#[tauri::command(async)]
pub async fn mineru_key_set(key: String) -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(move || secret_store::set_mineru_key(&key))
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

#[tauri::command(async)]
pub async fn mineru_key_clear() -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::clear_mineru_key)
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

#[tauri::command(async)]
pub async fn image_key_status() -> Result<bool, AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::image_key_status)
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

#[tauri::command(async)]
pub async fn image_key_set(key: String) -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(move || secret_store::set_image_key(&key))
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

#[tauri::command(async)]
pub async fn image_key_clear() -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::clear_image_key)
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

#[tauri::command(async)]
pub async fn tts_key_status() -> Result<bool, AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::tts_key_status)
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

#[tauri::command(async)]
pub async fn tts_key_set(key: String) -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(move || secret_store::set_tts_key(&key))
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

#[tauri::command(async)]
pub async fn tts_key_clear() -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::clear_tts_key)
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

#[tauri::command(async)]
pub async fn stt_key_status() -> Result<bool, AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::stt_key_status)
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

#[tauri::command(async)]
pub async fn stt_key_set(key: String) -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(move || secret_store::set_stt_key(&key))
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

#[tauri::command(async)]
pub async fn stt_key_clear() -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::clear_stt_key)
        .await
        .map_err(|error| AppError::new(ErrorCode::LlmAuthFailed, error.to_string()))?
}

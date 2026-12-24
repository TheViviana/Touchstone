//! 图像生成 / 语音合成 / 语音转写 / 图片下载命令（ADR 0046）。
//! 服务地址、模型、超时每次请求都从 config.toml 读取，设置里保存后立即生效；
//! API Key 只从本地凭据文件取，不经页面。
use crate::config;
use crate::error::AppError;
use crate::http_egress::{self, EgressState, HttpBinaryPayload, HttpResponsePayload};
use crate::secret_store;
use tauri::State;

fn media_base(service_url: &str, llm_url: &str) -> String {
    if service_url.trim().is_empty() {
        llm_url.trim().to_string()
    } else {
        service_url.trim().to_string()
    }
}

async fn load_media_config() -> Result<(String, String, String, u32), AppError> {
    tauri::async_runtime::spawn_blocking(|| {
        config::load_or_create().map(|(cfg, _)| {
            (
                media_base(&cfg.image_url, &cfg.llm_url),
                media_base(&cfg.tts_url, &cfg.llm_url),
                cfg.image_model,
                cfg.image_timeout_ms,
            )
        })
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

/// 转写地址回落：stt_url → tts_url → llm_url。
fn stt_base(stt_url: &str, tts_url: &str, llm_url: &str) -> String {
    [stt_url, tts_url, llm_url]
        .iter()
        .map(|value| value.trim())
        .find(|value| !value.is_empty())
        .unwrap_or("")
        .to_string()
}

async fn load_stt_config() -> Result<(String, String), AppError> {
    tauri::async_runtime::spawn_blocking(|| {
        config::load_or_create().map(|(cfg, _)| {
            (
                stt_base(&cfg.stt_url, &cfg.tts_url, &cfg.llm_url),
                cfg.stt_model,
            )
        })
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

async fn require_image_key() -> Result<String, AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::require_image_key)
        .await
        .map_err(|error| AppError::new("LLM_AUTH_FAILED", error.to_string()))?
}

async fn require_tts_key() -> Result<String, AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::require_tts_key)
        .await
        .map_err(|error| AppError::new("LLM_AUTH_FAILED", error.to_string()))?
}

async fn require_stt_key() -> Result<String, AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::require_stt_key)
        .await
        .map_err(|error| AppError::new("LLM_AUTH_FAILED", error.to_string()))?
}

/// 模型发现的轻量探活入口：只查 `/v1/models`，不触发生成、不消耗额度。
#[tauri::command(async)]
pub async fn image_models(
    state: State<'_, EgressState>,
    request_id: String,
) -> Result<HttpResponsePayload, AppError> {
    let (image_base, _, _, _) = load_media_config().await?;
    let api_key = require_image_key().await?;
    http_egress::run_image_models(&state, &request_id, &image_base, &api_key).await
}

#[tauri::command(async)]
pub async fn image_generate(
    state: State<'_, EgressState>,
    request_id: String,
    body: String,
) -> Result<HttpResponsePayload, AppError> {
    let (image_base, _, _, timeout_ms) = load_media_config().await?;
    let api_key = require_image_key().await?;
    http_egress::run_image_generate(
        &state,
        &request_id,
        &image_base,
        &body,
        &api_key,
        timeout_ms,
    )
    .await
}

/// 下载图像生成接口返回的 URL；不带鉴权头，只走 Rust 出口。
#[tauri::command(async)]
pub async fn image_fetch(
    state: State<'_, EgressState>,
    request_id: String,
    url: String,
) -> Result<HttpBinaryPayload, AppError> {
    http_egress::run_image_fetch(&state, &request_id, &url).await
}

#[tauri::command(async)]
pub async fn tts_models(
    state: State<'_, EgressState>,
    request_id: String,
) -> Result<HttpResponsePayload, AppError> {
    let (_, tts_base, _, _) = load_media_config().await?;
    let api_key = require_tts_key().await?;
    http_egress::run_tts_models(&state, &request_id, &tts_base, &api_key).await
}

#[tauri::command(async)]
pub async fn tts_speech(
    state: State<'_, EgressState>,
    request_id: String,
    body: String,
) -> Result<HttpBinaryPayload, AppError> {
    let (_, tts_base, _, _) = load_media_config().await?;
    let api_key = require_tts_key().await?;
    http_egress::run_tts_speech(&state, &request_id, &tts_base, &body, &api_key).await
}

#[tauri::command(async)]
pub async fn stt_models(
    state: State<'_, EgressState>,
    request_id: String,
) -> Result<HttpResponsePayload, AppError> {
    let (stt_base, _) = load_stt_config().await?;
    let api_key = require_stt_key().await?;
    http_egress::run_tts_models(&state, &request_id, &stt_base, &api_key).await
}

/// 接收前端录音的 base64（≤25MB 音频），由 Rust 解码并构造 multipart 上传；
/// 不记录音频内容与 Key，模型未指定时回落已保存的 stt_model。
#[tauri::command(async)]
pub async fn stt_transcribe(
    state: State<'_, EgressState>,
    request_id: String,
    model: String,
    filename: String,
    media_type: String,
    audio_base64: String,
) -> Result<HttpResponsePayload, AppError> {
    let (stt_base, saved_model) = load_stt_config().await?;
    let audio = http_egress::base64_decode(&audio_base64)?;
    let chosen = if model.trim().is_empty() {
        saved_model
    } else {
        model
    };
    let api_key = require_stt_key().await?;
    http_egress::run_stt_transcribe(
        &state,
        &request_id,
        http_egress::SttUpload {
            base: &stt_base,
            api_key: &api_key,
            model: &chosen,
            filename: &filename,
            media_type: &media_type,
            audio: &audio,
        },
    )
    .await
}

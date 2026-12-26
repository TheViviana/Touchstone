use crate::error::{AppError, ErrorCode};
use crate::http_egress::{self, EgressState, HttpResponsePayload, StreamPart};
use crate::secret_store;
use crate::state::AppState;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::State;

async fn require_llm_key() -> Result<String, AppError> {
    tauri::async_runtime::spawn_blocking(secret_store::require_llm_key)
        .await
        .map_err(|error| AppError::new(ErrorCode::Internal, error.to_string()).retryable())?
}

fn emit_part(channel: &Channel<InvokeResponseBody>, part: StreamPart) -> Result<(), AppError> {
    let body = match part {
        StreamPart::Headers {
            status,
            content_type,
        } => InvokeResponseBody::Json(http_egress::headers_event_json(status, &content_type)),
        StreamPart::Chunk(bytes) => InvokeResponseBody::Raw(bytes),
    };
    channel
        .send(body)
        .map_err(|error| AppError::new(ErrorCode::HttpChannelFailed, error.to_string()))
}

fn notify_terminal(channel: &Channel<InvokeResponseBody>, result: &Result<(), AppError>) {
    let frame = match result {
        Ok(()) => http_egress::done_event_json().to_string(),
        Err(error) => http_egress::error_event_json(error),
    };
    let _ = channel.send(InvokeResponseBody::Json(frame));
}

#[tauri::command(async)]
pub async fn rag_http(
    state: State<'_, EgressState>,
    app: State<'_, AppState>,
    request_id: String,
    path: String,
    body: Option<String>,
) -> Result<HttpResponsePayload, AppError> {
    let base = app.config().rag_url.clone();
    http_egress::run_rag_json(&state, &request_id, &base, &path, body.as_deref()).await
}

#[tauri::command(async)]
pub async fn rag_ask_stream(
    state: State<'_, EgressState>,
    app: State<'_, AppState>,
    request_id: String,
    body: String,
    on_event: Channel<InvokeResponseBody>,
) -> Result<(), AppError> {
    let base = app.config().rag_url.clone();
    let channel = on_event.clone();
    let result = http_egress::run_rag_stream(&state, &request_id, &base, &body, move |part| {
        emit_part(&channel, part)
    })
    .await;
    notify_terminal(&on_event, &result);
    result
}

#[tauri::command(async)]
pub async fn llm_http(
    state: State<'_, EgressState>,
    app: State<'_, AppState>,
    request_id: String,
    body: String,
) -> Result<HttpResponsePayload, AppError> {
    let base = app.config().llm_url.clone();
    let api_key = require_llm_key().await?;
    http_egress::run_llm_json(&state, &request_id, &base, &body, &api_key).await
}

#[tauri::command(async)]
pub async fn llm_models(
    state: State<'_, EgressState>,
    app: State<'_, AppState>,
    request_id: String,
) -> Result<HttpResponsePayload, AppError> {
    let base = app.config().llm_url.clone();
    let api_key = require_llm_key().await?;
    http_egress::run_llm_models(&state, &request_id, &base, &api_key).await
}

#[tauri::command(async)]
pub async fn llm_chat_stream(
    state: State<'_, EgressState>,
    app: State<'_, AppState>,
    request_id: String,
    body: String,
    on_event: Channel<InvokeResponseBody>,
) -> Result<(), AppError> {
    let base = app.config().llm_url.clone();
    let api_key = require_llm_key().await?;
    let channel = on_event.clone();
    let result =
        http_egress::run_llm_stream(&state, &request_id, &base, &body, &api_key, move |part| {
            emit_part(&channel, part)
        })
        .await;
    notify_terminal(&on_event, &result);
    result
}

#[tauri::command(async)]
pub async fn translate_http(
    state: State<'_, EgressState>,
    _app: State<'_, AppState>,
    request_id: String,
    provider: String,
    text: String,
    target_lang: String,
) -> Result<HttpResponsePayload, AppError> {
    http_egress::run_translate(&state, &request_id, &provider, &text, &target_lang).await
}

#[tauri::command]
pub fn http_cancel(
    state: State<'_, EgressState>,
    _app: State<'_, AppState>,
    request_id: String,
) -> Result<bool, AppError> {
    state.cancel(&request_id)
}

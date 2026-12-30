use crate::error::{AppError, ErrorCode};
use futures_util::future::{AbortRegistration, Abortable};
use futures_util::StreamExt;
use reqwest::header::{AUTHORIZATION, CONTENT_TYPE};
use reqwest::{Method, RequestBuilder, Url};
use serde::Serialize;
use std::future::Future;
use std::time::{Duration, Instant};

/// 超时与上限的单一来源（ADR 0028）：与适配器既有 `timeoutMs` / `streamTimeoutMs` 口径一致。
pub const RAG_TIMEOUT: Duration = Duration::from_secs(5);
pub const RAG_STREAM_TIMEOUT: Duration = Duration::from_secs(120);
pub const LLM_TIMEOUT: Duration = Duration::from_secs(30);
pub const LLM_STREAM_TIMEOUT: Duration = Duration::from_secs(30);
pub const TRANSLATE_TIMEOUT: Duration = Duration::from_secs(30);
pub const MAX_JSON_BYTES: usize = 16 * 1024 * 1024;
pub const MAX_STREAM_BYTES: usize = 8 * 1024 * 1024;
pub const MAX_REQUEST_BODY_BYTES: usize = 1024 * 1024;
pub const MAX_TRANSLATE_CHARS: usize = 2000;

pub const GOOGLE_TRANSLATE_URL: &str = "https://translate.googleapis.com/translate_a/single";
pub const MYMEMORY_TRANSLATE_URL: &str = "https://api.mymemory.translated.net/get";
pub const LLM_PATH: &str = "/v1/chat/completions";
pub const LLM_MODELS_PATH: &str = "/v1/models";
mod extra;
pub use extra::*;
mod media;
pub use media::*;
mod stt;
pub use stt::*;

mod events;
pub use events::*;
mod state;
#[cfg(test)]
pub use state::validate_request_id;
pub use state::EgressState;
#[cfg(test)]
pub(crate) use state::MAX_CANCEL_TOMBSTONES;

/// 普通请求返回的原始结果：状态码、内容类型与响应体原样交给 TS 适配器做领域映射。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpResponsePayload {
    pub status: u16,
    pub content_type: String,
    pub body: String,
}

/// 流式请求向调用方（Tauri Channel）转发的最小片段。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StreamPart {
    Headers { status: u16, content_type: String },
    Chunk(Vec<u8>),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TranslateProvider {
    Google,
    MyMemory,
}

impl TranslateProvider {
    pub fn parse(value: &str) -> Result<Self, AppError> {
        match value {
            "google" => Ok(Self::Google),
            "mymemory" => Ok(Self::MyMemory),
            _ => Err(AppError::new(
                ErrorCode::HttpEndpointRejected,
                format!("Unknown translation provider: {value}"),
            )),
        }
    }
}

mod client;
pub use client::client_for;
#[cfg(test)]
pub use client::is_loopback_url;

fn parse_http_url(raw: &str) -> Result<Url, AppError> {
    let url = Url::parse(raw).map_err(|_| {
        AppError::new(
            ErrorCode::HttpEndpointRejected,
            format!("Invalid service URL: {raw}"),
        )
    })?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err(AppError::new(
            ErrorCode::HttpEndpointRejected,
            "Only http/https URLs are allowed",
        ));
    }
    if url.host_str().is_none() {
        return Err(AppError::new(
            ErrorCode::HttpEndpointRejected,
            "Missing host name",
        ));
    }
    if url.query().is_some() || url.fragment().is_some() {
        return Err(AppError::new(
            ErrorCode::HttpEndpointRejected,
            "Service URL must not include a query string or fragment",
        ));
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(AppError::new(
            ErrorCode::HttpEndpointRejected,
            "Service URL must not embed credentials",
        ));
    }
    Ok(url)
}

/// 基地址 + 固定枚举路径：拒绝带路径前缀、查询串、片段的基地址，最终 path 就是枚举值本身。
fn endpoint_with_path(base: &str, path: &str) -> Result<Url, AppError> {
    if !path.starts_with('/')
        || path.contains('?')
        || path.contains('#')
        || path.contains("..")
        || path.contains("//")
    {
        return Err(AppError::new(
            ErrorCode::HttpPathRejected,
            format!("Invalid path: {path}"),
        ));
    }
    let mut url = parse_http_url(base.trim())?;
    if !url.path().trim_end_matches('/').is_empty() {
        return Err(AppError::new(
            ErrorCode::HttpEndpointRejected,
            "Service URL must not include a path prefix",
        ));
    }
    url.set_path(path);
    Ok(url)
}

/// RAG 路径白名单：方法由 Rust 固定，前端只能选枚举内的路径。
pub fn rag_method(path: &str) -> Result<Method, AppError> {
    match path {
        "/health" | "/docs" => Ok(Method::GET),
        "/search" | "/ask" | "/reload" | "/feedback" => Ok(Method::POST),
        _ => Err(AppError::new(
            ErrorCode::HttpPathRejected,
            format!("RAG path is not in the whitelist: {path}"),
        )),
    }
}

pub fn rag_endpoint(base: &str, path: &str) -> Result<Url, AppError> {
    rag_method(path)?;
    endpoint_with_path(base, path)
}
/// LLM 服务允许带路径前缀；固定路径拼在基地址后，基地址以 `/v1` 结尾时不重复追加。
fn llm_endpoint_with_path(base: &str, path: &str) -> Result<Url, AppError> {
    let mut url = parse_http_url(base.trim())?;
    let base_path = url.path().trim_end_matches('/').to_string();
    let suffix = if base_path.ends_with("/v1") {
        path.strip_prefix("/v1").unwrap_or(path)
    } else {
        path
    };
    url.set_path(&format!("{base_path}{suffix}"));
    Ok(url)
}
pub fn llm_endpoint(base: &str) -> Result<Url, AppError> {
    llm_endpoint_with_path(base, LLM_PATH)
}
pub fn llm_models_endpoint(base: &str) -> Result<Url, AppError> {
    llm_endpoint_with_path(base, LLM_MODELS_PATH)
}
fn validate_json_body(body: Option<&str>) -> Result<Option<&str>, AppError> {
    let Some(text) = body else {
        return Ok(None);
    };
    if text.len() > MAX_REQUEST_BODY_BYTES {
        return Err(AppError::new(
            ErrorCode::HttpRequestTooLarge,
            format!("Request body exceeds the {MAX_REQUEST_BODY_BYTES} byte limit"),
        ));
    }
    if serde_json::from_str::<serde_json::Value>(text).is_err() {
        return Err(AppError::new(
            ErrorCode::HttpRequestInvalid,
            "Request body is not valid JSON",
        ));
    }
    Ok(Some(text))
}
pub fn validate_lang_code(code: &str) -> Result<(), AppError> {
    let valid = !code.is_empty()
        && code.len() <= 10
        && code.chars().all(|character| {
            character.is_ascii_alphanumeric() || character == '-' || character == '_'
        });
    if valid {
        Ok(())
    } else {
        Err(AppError::new(
            ErrorCode::HttpEndpointRejected,
            format!("Invalid language code: {code}"),
        ))
    }
}

/// 翻译端点由 Rust 常量枚举构造，前端只提供 provider + 文本 + 语言码。
pub fn translate_endpoint(
    provider: TranslateProvider,
    text: &str,
    target_lang: &str,
) -> Result<Url, AppError> {
    if text.trim().is_empty() {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            "Nothing to translate",
        ));
    }
    if text.chars().count() > MAX_TRANSLATE_CHARS {
        return Err(AppError::new(
            ErrorCode::HttpRequestTooLarge,
            format!("Translation text exceeds the {MAX_TRANSLATE_CHARS} character limit"),
        ));
    }
    validate_lang_code(target_lang)?;
    let raw = match provider {
        TranslateProvider::Google => GOOGLE_TRANSLATE_URL,
        TranslateProvider::MyMemory => MYMEMORY_TRANSLATE_URL,
    };
    let mut url = parse_http_url(raw)?;
    match provider {
        TranslateProvider::Google => {
            url.query_pairs_mut()
                .append_pair("client", "gtx")
                .append_pair("sl", "auto")
                .append_pair("tl", target_lang)
                .append_pair("dt", "t")
                .append_pair("q", text);
        }
        TranslateProvider::MyMemory => {
            let langpair = format!("Autodetect|{target_lang}");
            url.query_pairs_mut()
                .append_pair("q", text)
                .append_pair("langpair", &langpair);
        }
    }
    Ok(url)
}

fn content_type_of(response: &reqwest::Response) -> String {
    response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_string()
}

fn transport_error(error: reqwest::Error) -> AppError {
    if error.is_timeout() {
        AppError::new(ErrorCode::HttpTimeout, "Request timed out")
    } else {
        AppError::new(
            ErrorCode::HttpTransport,
            format!("Network request failed: {error}"),
        )
    }
}

async fn collect_limited(response: reqwest::Response, limit: usize) -> Result<String, AppError> {
    let mut total = 0usize;
    let mut output = Vec::new();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(transport_error)?;
        total += chunk.len();
        if total > limit {
            return Err(AppError::new(
                ErrorCode::HttpResponseTooLarge,
                format!("Response exceeds the {limit} byte limit"),
            ));
        }
        output.extend_from_slice(&chunk);
    }
    Ok(String::from_utf8_lossy(&output).to_string())
}

/// 一次性请求：超时覆盖连接与读取，响应体超过 `limit` 直接拒绝。
pub async fn send_once(
    request: RequestBuilder,
    timeout: Duration,
    limit: usize,
) -> Result<HttpResponsePayload, AppError> {
    // 一个总截止时间覆盖发送与读体，避免"发送 1×timeout + 读体 1×timeout"变成上限翻倍。
    tokio::time::timeout(timeout, async {
        let response = request.send().await.map_err(transport_error)?;
        let status = response.status().as_u16();
        let content_type = content_type_of(&response);
        let body = collect_limited(response, limit).await?;
        Ok(HttpResponsePayload {
            status,
            content_type,
            body,
        })
    })
    .await
    .map_err(|_| AppError::new(ErrorCode::HttpTimeout, "Request timed out"))?
}

fn rag_request(base: &str, path: &str, body: Option<&str>) -> Result<RequestBuilder, AppError> {
    let url = rag_endpoint(base, path)?;
    let method = rag_method(path)?;
    let payload = validate_json_body(body)?;
    if method == Method::GET && payload.is_some() {
        return Err(AppError::new(
            ErrorCode::HttpRequestInvalid,
            "GET requests do not accept a body",
        ));
    }
    let request = client_for(url.as_str()).request(method, url);
    Ok(match payload {
        Some(text) => request
            .header(CONTENT_TYPE, "application/json")
            .body(text.to_string()),
        None => request,
    })
}

pub async fn rag_json(
    base: &str,
    path: &str,
    body: Option<&str>,
) -> Result<HttpResponsePayload, AppError> {
    let request = rag_request(base, path, body)?;
    send_once(request, RAG_TIMEOUT, MAX_JSON_BYTES).await
}

/// oMLX 鉴权头由 Rust 侧按 Keychain 中的 Key 注入（ADR 0030）；Key 不接受前端传入。
fn auth_header(api_key: &str) -> Result<reqwest::header::HeaderValue, AppError> {
    let trimmed = api_key.trim();
    if trimmed.is_empty() {
        return Err(AppError::new(
            ErrorCode::LlmAuthFailed,
            "oMLX API Key is not configured; save it in Settings first",
        ));
    }
    reqwest::header::HeaderValue::from_str(&format!("Bearer {trimmed}")).map_err(|_| {
        AppError::new(
            ErrorCode::LlmAuthFailed,
            "Invalid API Key format; please save it again in Settings",
        )
    })
}

fn llm_models_request(base: &str, api_key: &str) -> Result<RequestBuilder, AppError> {
    let url = llm_models_endpoint(base)?;
    let authorization = auth_header(api_key)?;
    Ok(client_for(url.as_str())
        .get(url)
        .header(AUTHORIZATION, authorization))
}

fn llm_request(base: &str, body: &str, api_key: &str) -> Result<RequestBuilder, AppError> {
    llm_post_request(llm_endpoint(base)?, body, api_key)
}

pub async fn llm_json(
    base: &str,
    body: &str,
    api_key: &str,
) -> Result<HttpResponsePayload, AppError> {
    let request = llm_request(base, body, api_key)?;
    send_once(request, LLM_TIMEOUT, MAX_JSON_BYTES).await
}

pub async fn llm_models_json(base: &str, api_key: &str) -> Result<HttpResponsePayload, AppError> {
    let request = llm_models_request(base, api_key)?;
    send_once(request, LLM_TIMEOUT, MAX_JSON_BYTES).await
}

pub async fn translate_json(
    provider: TranslateProvider,
    text: &str,
    target_lang: &str,
) -> Result<HttpResponsePayload, AppError> {
    let url = translate_endpoint(provider, text, target_lang)?;
    send_once(
        client_for(url.as_str()).get(url),
        TRANSLATE_TIMEOUT,
        MAX_JSON_BYTES,
    )
    .await
}

/// 流式请求：先发 `Headers`，再按网络分片原样转发，整段读取超时按「空闲超时」计。
pub async fn stream_request<F>(
    request: RequestBuilder,
    idle_timeout: Duration,
    max_bytes: usize,
    mut emit: F,
) -> Result<(), AppError>
where
    F: FnMut(StreamPart) -> Result<(), AppError>,
{
    let response = tokio::time::timeout(idle_timeout, request.send())
        .await
        .map_err(|_| AppError::new(ErrorCode::HttpTimeout, "Request timed out"))?
        .map_err(transport_error)?;
    let status = response.status().as_u16();
    let content_type = content_type_of(&response);
    emit(StreamPart::Headers {
        status,
        content_type,
    })?;
    let mut total = 0usize;
    let mut stream = response.bytes_stream();
    loop {
        let next = tokio::time::timeout(idle_timeout, stream.next())
            .await
            .map_err(|_| AppError::new(ErrorCode::HttpTimeout, "Streaming response timed out"))?;
        match next {
            None => break,
            Some(Ok(chunk)) => {
                if chunk.is_empty() {
                    continue;
                }
                total += chunk.len();
                if total > max_bytes {
                    return Err(AppError::new(
                        ErrorCode::HttpResponseTooLarge,
                        format!("Streaming response exceeds the {max_bytes} byte limit"),
                    ));
                }
                emit(StreamPart::Chunk(chunk.to_vec()))?;
            }
            Some(Err(error)) => return Err(transport_error(error)),
        }
    }
    Ok(())
}

pub async fn rag_ask_stream<F>(base: &str, body: &str, emit: F) -> Result<(), AppError>
where
    F: FnMut(StreamPart) -> Result<(), AppError>,
{
    let request = rag_request(base, "/ask", Some(body))?;
    stream_request(request, RAG_STREAM_TIMEOUT, MAX_STREAM_BYTES, emit).await
}

pub async fn llm_stream<F>(base: &str, body: &str, api_key: &str, emit: F) -> Result<(), AppError>
where
    F: FnMut(StreamPart) -> Result<(), AppError>,
{
    let request = llm_request(base, body, api_key)?;
    stream_request(request, LLM_STREAM_TIMEOUT, MAX_STREAM_BYTES, emit).await
}

/// 命令层入口：登记取消表、执行可中断请求、结束时清理请求 ID。
pub async fn run_rag_json(
    state: &EgressState,
    request_id: &str,
    base: &str,
    path: &str,
    body: Option<&str>,
) -> Result<HttpResponsePayload, AppError> {
    let registration = state.register(request_id)?;
    let started = Instant::now();
    let result = run_cancellable(registration, rag_json(base, path, body)).await;
    extra::log_http_outcome("rag", started, &result);
    state.finish(request_id);
    result
}

pub async fn run_llm_json(
    state: &EgressState,
    request_id: &str,
    base: &str,
    body: &str,
    api_key: &str,
) -> Result<HttpResponsePayload, AppError> {
    let registration = state.register(request_id)?;
    let started = Instant::now();
    let result = run_cancellable(registration, llm_json(base, body, api_key)).await;
    extra::log_http_outcome("llm", started, &result);
    state.finish(request_id);
    result
}

pub async fn run_llm_models(
    state: &EgressState,
    request_id: &str,
    base: &str,
    api_key: &str,
) -> Result<HttpResponsePayload, AppError> {
    let registration = state.register(request_id)?;
    let started = Instant::now();
    let result = run_cancellable(registration, llm_models_json(base, api_key)).await;
    extra::log_http_outcome("llm_models", started, &result);
    state.finish(request_id);
    result
}

pub async fn run_translate(
    state: &EgressState,
    request_id: &str,
    provider: &str,
    text: &str,
    target_lang: &str,
) -> Result<HttpResponsePayload, AppError> {
    let provider = TranslateProvider::parse(provider)?;
    let registration = state.register(request_id)?;
    let started = Instant::now();
    let result = run_cancellable(registration, translate_json(provider, text, target_lang)).await;
    extra::log_http_outcome("translate", started, &result);
    state.finish(request_id);
    result
}

pub async fn run_rag_stream<F>(
    state: &EgressState,
    request_id: &str,
    base: &str,
    body: &str,
    emit: F,
) -> Result<(), AppError>
where
    F: FnMut(StreamPart) -> Result<(), AppError>,
{
    let registration = state.register(request_id)?;
    let started = Instant::now();
    let result = run_cancellable(registration, rag_ask_stream(base, body, emit)).await;
    if let Err(error) = &result {
        let elapsed = started.elapsed().as_millis();
        let code = error.code.as_str();
        log::warn!("stream_failed rag_stream {code} {elapsed}ms");
    }
    state.finish(request_id);
    result
}

pub async fn run_llm_stream<F>(
    state: &EgressState,
    request_id: &str,
    base: &str,
    body: &str,
    api_key: &str,
    emit: F,
) -> Result<(), AppError>
where
    F: FnMut(StreamPart) -> Result<(), AppError>,
{
    let registration = state.register(request_id)?;
    let result = run_cancellable(registration, llm_stream(base, body, api_key, emit)).await;
    state.finish(request_id);
    result
}

pub async fn run_cancellable<F, T>(
    registration: AbortRegistration,
    future: F,
) -> Result<T, AppError>
where
    F: Future<Output = Result<T, AppError>>,
{
    match Abortable::new(future, registration).await {
        Ok(result) => result,
        Err(_) => Err(AppError::new(ErrorCode::HttpAborted, "Request cancelled").retryable()),
    }
}

#[cfg(test)]
mod race_tests;
#[cfg(test)]
mod redirect_tests;
#[cfg(test)]
mod tests;

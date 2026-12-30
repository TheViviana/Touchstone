//! 图像生成与语音合成出口（ADR 0046）：与 LLM 出口共用鉴权头、取消表、超时与体积上限；
//! 媒体响应可能是二进制（TTS 音频、图片下载），统一以 base64 回传前端。
use super::*;

pub const IMAGE_GENERATE_PATH: &str = "/v1/images/generations";
pub const TTS_SPEECH_PATH: &str = "/v1/audio/speech";
pub const MAX_MEDIA_BYTES: usize = 32 * 1024 * 1024;
pub const MEDIA_TIMEOUT: Duration = Duration::from_secs(120);
pub const IMAGE_FETCH_TIMEOUT: Duration = Duration::from_secs(60);
pub const IMAGE_TIMEOUT_MIN_MS: u32 = 10_000;
pub const IMAGE_TIMEOUT_MAX_MS: u32 = 300_000;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct HttpBinaryPayload {
    pub status: u16,
    pub content_type: String,
    pub body_base64: String,
}

pub fn image_generate_endpoint(base: &str) -> Result<Url, AppError> {
    llm_endpoint_with_path(base, IMAGE_GENERATE_PATH)
}

/// 图像与语音的模型发现都复用 OpenAI 兼容 `/v1/models`。
pub fn media_models_endpoint(base: &str) -> Result<Url, AppError> {
    llm_endpoint_with_path(base, LLM_MODELS_PATH)
}

pub fn tts_speech_endpoint(base: &str) -> Result<Url, AppError> {
    llm_endpoint_with_path(base, TTS_SPEECH_PATH)
}

/// 图片下载地址允许携带查询串（签名 URL），但拒绝内嵌凭据与片段。
pub fn parse_media_url(raw: &str) -> Result<Url, AppError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 4096 {
        return Err(AppError::new(
            ErrorCode::HttpEndpointRejected,
            "Invalid image URL",
        ));
    }
    let url = Url::parse(trimmed)
        .map_err(|_| AppError::new(ErrorCode::HttpEndpointRejected, "Invalid image URL"))?;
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
    if url.fragment().is_some() {
        return Err(AppError::new(
            ErrorCode::HttpEndpointRejected,
            "Image URL must not include a fragment",
        ));
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(AppError::new(
            ErrorCode::HttpEndpointRejected,
            "Image URL must not embed credentials",
        ));
    }
    Ok(url)
}

pub fn resolve_image_timeout(timeout_ms: u32) -> Result<Duration, AppError> {
    if !(IMAGE_TIMEOUT_MIN_MS..=IMAGE_TIMEOUT_MAX_MS).contains(&timeout_ms) {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            "image_timeout_ms must be between 10000 and 300000",
        ));
    }
    Ok(Duration::from_millis(u64::from(timeout_ms)))
}

/// 不引入 base64 依赖的最小标准编码器；空切片返回空串。
pub fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = u32::from(chunk[0]);
        let b1 = if chunk.len() > 1 {
            u32::from(chunk[1])
        } else {
            0
        };
        let b2 = if chunk.len() > 2 {
            u32::from(chunk[2])
        } else {
            0
        };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

async fn collect_bytes_limited(
    response: reqwest::Response,
    limit: usize,
) -> Result<Vec<u8>, AppError> {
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
    Ok(output)
}

pub async fn send_binary(
    request: RequestBuilder,
    timeout: Duration,
    limit: usize,
) -> Result<HttpBinaryPayload, AppError> {
    tokio::time::timeout(timeout, async {
        let response = request.send().await.map_err(transport_error)?;
        let status = response.status().as_u16();
        let content_type = content_type_of(&response);
        let bytes = collect_bytes_limited(response, limit).await?;
        Ok(HttpBinaryPayload {
            status,
            content_type,
            body_base64: base64_encode(&bytes),
        })
    })
    .await
    .map_err(|_| AppError::new(ErrorCode::HttpTimeout, "Request timed out"))?
}

pub async fn image_models_json(base: &str, api_key: &str) -> Result<HttpResponsePayload, AppError> {
    let url = media_models_endpoint(base)?;
    let authorization = auth_header(api_key)?;
    send_once(
        client_for(url.as_str())
            .get(url)
            .header(AUTHORIZATION, authorization),
        LLM_TIMEOUT,
        MAX_JSON_BYTES,
    )
    .await
}

pub async fn tts_models_json(base: &str, api_key: &str) -> Result<HttpResponsePayload, AppError> {
    image_models_json(base, api_key).await
}

pub async fn image_generate_json(
    base: &str,
    body: &str,
    api_key: &str,
    timeout_ms: u32,
) -> Result<HttpResponsePayload, AppError> {
    let request = llm_post_request(image_generate_endpoint(base)?, body, api_key)?;
    send_once(request, resolve_image_timeout(timeout_ms)?, MAX_MEDIA_BYTES).await
}

pub async fn tts_speech_json(
    base: &str,
    body: &str,
    api_key: &str,
) -> Result<HttpBinaryPayload, AppError> {
    let request = llm_post_request(tts_speech_endpoint(base)?, body, api_key)?;
    send_binary(request, MEDIA_TIMEOUT, MAX_MEDIA_BYTES).await
}

/// 下载服务返回的图片 URL：不附带 API Key，避免把密钥泄露给第三方 CDN。
pub async fn image_fetch_binary(raw_url: &str) -> Result<HttpBinaryPayload, AppError> {
    let url = parse_media_url(raw_url)?;
    send_binary(
        client_for(url.as_str()).get(url),
        IMAGE_FETCH_TIMEOUT,
        MAX_MEDIA_BYTES,
    )
    .await
}

pub async fn run_image_models(
    state: &EgressState,
    request_id: &str,
    base: &str,
    api_key: &str,
) -> Result<HttpResponsePayload, AppError> {
    let registration = state.register(request_id)?;
    let result = run_cancellable(registration, image_models_json(base, api_key)).await;
    state.finish(request_id);
    result
}

pub async fn run_image_generate(
    state: &EgressState,
    request_id: &str,
    base: &str,
    body: &str,
    api_key: &str,
    timeout_ms: u32,
) -> Result<HttpResponsePayload, AppError> {
    let registration = state.register(request_id)?;
    let result = run_cancellable(
        registration,
        image_generate_json(base, body, api_key, timeout_ms),
    )
    .await;
    state.finish(request_id);
    result
}

pub async fn run_image_fetch(
    state: &EgressState,
    request_id: &str,
    url: &str,
) -> Result<HttpBinaryPayload, AppError> {
    let registration = state.register(request_id)?;
    let result = run_cancellable(registration, image_fetch_binary(url)).await;
    state.finish(request_id);
    result
}

pub async fn run_tts_models(
    state: &EgressState,
    request_id: &str,
    base: &str,
    api_key: &str,
) -> Result<HttpResponsePayload, AppError> {
    let registration = state.register(request_id)?;
    let result = run_cancellable(registration, tts_models_json(base, api_key)).await;
    state.finish(request_id);
    result
}

pub async fn run_tts_speech(
    state: &EgressState,
    request_id: &str,
    base: &str,
    body: &str,
    api_key: &str,
) -> Result<HttpBinaryPayload, AppError> {
    let registration = state.register(request_id)?;
    let result = run_cancellable(registration, tts_speech_json(base, body, api_key)).await;
    state.finish(request_id);
    result
}

//! 语音转写（STT）出口（ADR 0046）：OpenAI 兼容 `POST /v1/audio/transcriptions`。
//! reqwest 未启用 multipart 特性，这里手写 multipart 请求体与严格 base64 解码，不引入新依赖。
use super::*;

pub const STT_TRANSCRIPTIONS_PATH: &str = "/v1/audio/transcriptions";
pub const STT_TIMEOUT: Duration = Duration::from_secs(120);
pub const MAX_STT_AUDIO_BYTES: usize = 25 * 1024 * 1024;
const STT_BOUNDARY: &str = "----touchstone-stt-boundary-7d1c4f";

pub fn stt_transcriptions_endpoint(base: &str) -> Result<Url, AppError> {
    llm_endpoint_with_path(base, STT_TRANSCRIPTIONS_PATH)
}

/// 严格标准 base64 解码：只接受 A–Z a–z 0–9 + / 与合规 `=` 填充，拒绝非法字符。
pub fn base64_decode(input: &str) -> Result<Vec<u8>, AppError> {
    let invalid = || AppError::new(ErrorCode::InvalidInput, "Audio data is not valid base64");
    let compact: Vec<u8> = input
        .bytes()
        .filter(|byte| !byte.is_ascii_whitespace())
        .collect();
    if compact.is_empty() {
        return Ok(Vec::new());
    }
    if !compact.len().is_multiple_of(4) {
        return Err(invalid());
    }
    let mut out = Vec::with_capacity(compact.len() / 4 * 3);
    for (index, chunk) in compact.chunks(4).enumerate() {
        let last = index + 1 == compact.len() / 4;
        let eq2 = chunk[2] == b'=';
        let eq3 = chunk[3] == b'=';
        if chunk[0] == b'=' || chunk[1] == b'=' || (eq2 && !eq3) {
            return Err(invalid());
        }
        if (eq2 || eq3) && !last {
            return Err(invalid());
        }
        let mut values = [0u8; 4];
        for (slot, raw) in chunk.iter().enumerate() {
            if *raw == b'=' {
                continue;
            }
            values[slot] = match *raw {
                b'A'..=b'Z' => raw - b'A',
                b'a'..=b'z' => raw - b'a' + 26,
                b'0'..=b'9' => raw - b'0' + 52,
                b'+' => 62,
                b'/' => 63,
                _ => return Err(invalid()),
            };
        }
        let n = (u32::from(values[0]) << 18)
            | (u32::from(values[1]) << 12)
            | (u32::from(values[2]) << 6)
            | u32::from(values[3]);
        out.push(((n >> 16) & 0xff) as u8);
        if !eq2 {
            out.push(((n >> 8) & 0xff) as u8);
        }
        if !eq2 && !eq3 {
            out.push((n & 0xff) as u8);
        }
    }
    Ok(out)
}

fn sanitize_filename(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '_' | '-'))
        .take(64)
        .collect();
    if cleaned.is_empty() || cleaned.starts_with('.') {
        "audio.webm".to_string()
    } else {
        cleaned
    }
}

fn sanitize_audio_type(raw: &str) -> String {
    let lower = raw.trim().to_ascii_lowercase();
    let valid = lower.starts_with("audio/")
        && lower.len() <= 64
        && lower.chars().all(|ch| {
            ch.is_ascii_lowercase() || ch.is_ascii_digit() || matches!(ch, '/' | '+' | '.' | '-')
        });
    if valid {
        lower
    } else {
        "audio/webm".to_string()
    }
}

/// 构造 `multipart/form-data` 请求体：model、response_format=json 与 file 三部分。
pub fn build_stt_multipart(model: &str, filename: &str, media_type: &str, audio: &[u8]) -> Vec<u8> {
    let filename = sanitize_filename(filename);
    let media_type = sanitize_audio_type(media_type);
    let mut body = Vec::with_capacity(audio.len() + 512);
    let mut text_field = |name: &str, value: &str| {
        body.extend_from_slice(
            format!(
                "--{STT_BOUNDARY}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n"
            )
            .as_bytes(),
        );
    };
    text_field("model", model);
    text_field("response_format", "json");
    body.extend_from_slice(
        format!(
            "--{STT_BOUNDARY}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\nContent-Type: {media_type}\r\n\r\n"
        )
        .as_bytes(),
    );
    body.extend_from_slice(audio);
    body.extend_from_slice(format!("\r\n--{STT_BOUNDARY}--\r\n").as_bytes());
    body
}

pub async fn stt_transcribe_json(
    base: &str,
    api_key: &str,
    model: &str,
    filename: &str,
    media_type: &str,
    audio: &[u8],
) -> Result<HttpResponsePayload, AppError> {
    let model = model.trim();
    if model.is_empty() {
        return Err(AppError::new(
            ErrorCode::ModelUnavailable,
            "No speech transcription model selected; detect and save a model in Settings → Speech first",
        ));
    }
    if audio.is_empty() {
        return Err(AppError::new(
            ErrorCode::InvalidInput,
            "Recording is empty; cannot transcribe",
        ));
    }
    if audio.len() > MAX_STT_AUDIO_BYTES {
        return Err(AppError::new(
            ErrorCode::HttpRequestTooLarge,
            format!(
                "Recording exceeds the {} MB transcription limit",
                MAX_STT_AUDIO_BYTES / 1024 / 1024
            ),
        ));
    }
    let url = stt_transcriptions_endpoint(base)?;
    let authorization = auth_header(api_key)?;
    let body = build_stt_multipart(model, filename, media_type, audio);
    let request = client_for(url.as_str())
        .post(url)
        .header(AUTHORIZATION, authorization)
        .header(
            CONTENT_TYPE,
            format!("multipart/form-data; boundary={STT_BOUNDARY}"),
        )
        .body(body);
    send_once(request, STT_TIMEOUT, MAX_JSON_BYTES).await
}

/// 一次转写上传所需的参数；打包成结构体以免出口函数参数过多。
pub struct SttUpload<'a> {
    pub base: &'a str,
    pub api_key: &'a str,
    pub model: &'a str,
    pub filename: &'a str,
    pub media_type: &'a str,
    pub audio: &'a [u8],
}

pub async fn run_stt_transcribe(
    state: &EgressState,
    request_id: &str,
    upload: SttUpload<'_>,
) -> Result<HttpResponsePayload, AppError> {
    let registration = state.register(request_id)?;
    let result = run_cancellable(
        registration,
        stt_transcribe_json(
            upload.base,
            upload.api_key,
            upload.model,
            upload.filename,
            upload.media_type,
            upload.audio,
        ),
    )
    .await;
    state.finish(request_id);
    result
}

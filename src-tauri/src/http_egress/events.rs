use crate::error::AppError;

/// Channel 控制帧的 JSON 形状（TS `http-bridge` 按 type 分发）。
pub fn headers_event_json(status: u16, content_type: &str) -> String {
    serde_json::json!({
        "type": "headers",
        "status": status,
        "contentType": content_type,
    })
    .to_string()
}

pub fn done_event_json() -> &'static str {
    r#"{"type":"done"}"#
}

pub fn error_event_json(error: &AppError) -> String {
    serde_json::json!({
        "type": "error",
        "code": error.code,
        "message": error.message,
    })
    .to_string()
}

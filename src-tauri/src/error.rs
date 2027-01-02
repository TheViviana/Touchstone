use serde::{Deserialize, Serialize};
use std::fmt;
use std::path::Path;

/// 错误码单一来源：一张表同时展开 `enum`、`ALL` 与 `as_str`，新增变体不会再漏登记。
macro_rules! error_codes {
    ($($variant:ident => $code:literal),+ $(,)?) => {
        /// 全局错误码（ADR 0059）：serde 输出保持与历史线上字符串完全一致（SCREAMING_SNAKE_CASE）。
        /// 新增变体只追加不复用旧名；TS 侧由 `scripts/gen-error-codes.mjs` 从 `ALL` 生成。
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, specta::Type)]
        #[serde(rename_all = "SCREAMING_SNAKE_CASE")]
        pub enum ErrorCode {
            $($variant),+
        }

        impl ErrorCode {
            pub const ALL: &'static [ErrorCode] = &[$(Self::$variant),+];

            pub fn as_str(self) -> &'static str {
                match self {
                    $(Self::$variant => $code),+
                }
            }
        }
    };
}

error_codes! {
    // 既有契约（Prompt 6.6，线上字符串不变）
    StateInvalid => "STATE_INVALID",
    WorkspaceInvalid => "WORKSPACE_INVALID",
    FileEscape => "FILE_ESCAPE",
    FileTooLarge => "FILE_TOO_LARGE",
    ImportUnsupported => "IMPORT_UNSUPPORTED",
    ImportNoText => "IMPORT_NO_TEXT",
    ImportParseFailed => "IMPORT_PARSE_FAILED",
    CoverageFailed => "COVERAGE_FAILED",
    RagUnavailable => "RAG_UNAVAILABLE",
    RagPublishFailed => "RAG_PUBLISH_FAILED",
    RagVerifyFailed => "RAG_VERIFY_FAILED",
    RagRollbackFailed => "RAG_ROLLBACK_FAILED",
    LlmUnavailable => "LLM_UNAVAILABLE",
    LlmAuthFailed => "LLM_AUTH_FAILED",
    LlmStreamAborted => "LLM_STREAM_ABORTED",
    DbMigrationFailed => "DB_MIGRATION_FAILED",
    ConfigInvalid => "CONFIG_INVALID",
    Cancelled => "CANCELLED",
    // 既有 Rust 出口码（此前前端未登记，S2 补齐）
    HttpTimeout => "HTTP_TIMEOUT",
    HttpAborted => "HTTP_ABORTED",
    HttpTransport => "HTTP_TRANSPORT",
    HttpEndpointRejected => "HTTP_ENDPOINT_REJECTED",
    HttpPathRejected => "HTTP_PATH_REJECTED",
    HttpRequestTooLarge => "HTTP_REQUEST_TOO_LARGE",
    HttpResponseTooLarge => "HTTP_RESPONSE_TOO_LARGE",
    HttpRequestInvalid => "HTTP_REQUEST_INVALID",
    HttpChannelFailed => "HTTP_CHANNEL_FAILED",
    // S2 新增（精确分流）
    FileNotFound => "FILE_NOT_FOUND",
    FileReadOnly => "FILE_READ_ONLY",
    FilePlaceholder => "FILE_PLACEHOLDER",
    DiskFull => "DISK_FULL",
    DbBusy => "DB_BUSY",
    DbCorrupt => "DB_CORRUPT",
    IndexNotLoaded => "INDEX_NOT_LOADED",
    IndexStale => "INDEX_STALE",
    IndexDimMismatch => "INDEX_DIM_MISMATCH",
    ModelUnavailable => "MODEL_UNAVAILABLE",
    NetUnauthorized => "NET_UNAUTHORIZED",
    InvalidInput => "INVALID_INPUT",
    Internal => "INTERNAL",
    // T2 新增（ADR 0074）：数据库备份恢复失败（校验失败/回滚等）
    DbRestoreFailed => "DB_RESTORE_FAILED",
    // P1-6 B3（ADR 0083）：原生 Vision OCR 不可用/失败
    OcrUnavailable => "OCR_UNAVAILABLE",
}

/// 便于测试断言线上字符串；不参与生产序列化（生产始终走 serde 枚举输出）。
#[cfg(test)]
impl PartialEq<&str> for ErrorCode {
    fn eq(&self, other: &&str) -> bool {
        self.as_str() == *other
    }
}

#[derive(Debug, Clone, Serialize, specta::Type)]
pub struct AppError {
    pub code: ErrorCode,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    pub retryable: bool,
}

impl AppError {
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            detail: None,
            retryable: false,
        }
    }

    pub fn retryable(mut self) -> Self {
        self.retryable = true;
        self
    }

    pub fn with_detail(mut self, detail: impl Into<String>) -> Self {
        self.detail = Some(detail.into());
        self
    }

    /// 带路径与 os error 的 IO 错误：message 给人看，detail 进日志。
    pub fn io(code: ErrorCode, path: &Path, error: std::io::Error) -> Self {
        Self {
            code,
            message: format!("Cannot access {}", path.display()),
            detail: Some(error.to_string()),
            retryable: false,
        }
    }
}

impl fmt::Display for AppError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}: {}", self.code.as_str(), self.message)
    }
}

impl std::error::Error for AppError {}

#[cfg(unix)]
pub(crate) fn is_eloop_error(error: &std::io::Error) -> bool {
    error.raw_os_error() == Some(if cfg!(target_os = "macos") { 62 } else { 40 })
}

#[cfg(not(unix))]
pub(crate) fn is_eloop_error(_error: &std::io::Error) -> bool {
    false
}

#[cfg(unix)]
pub(crate) fn is_enametoolong_error(error: &std::io::Error) -> bool {
    error.raw_os_error() == Some(if cfg!(target_os = "macos") { 63 } else { 36 })
}

#[cfg(not(unix))]
pub(crate) fn is_enametoolong_error(_error: &std::io::Error) -> bool {
    false
}

#[cfg(unix)]
pub(crate) fn is_enospc_error(error: &std::io::Error) -> bool {
    error.raw_os_error() == Some(28)
}

#[cfg(not(unix))]
pub(crate) fn is_enospc_error(_error: &std::io::Error) -> bool {
    false
}

fn map_io_error(error: &std::io::Error) -> (ErrorCode, bool) {
    use std::io::ErrorKind::*;
    match error.kind() {
        NotFound => (ErrorCode::FileNotFound, false),
        PermissionDenied => (ErrorCode::FileReadOnly, false),
        AlreadyExists => (ErrorCode::StateInvalid, false),
        InvalidInput | InvalidData => (ErrorCode::InvalidInput, false),
        _ if is_eloop_error(error) => (ErrorCode::FileEscape, false),
        _ if is_enametoolong_error(error) => (ErrorCode::InvalidInput, false),
        _ if is_enospc_error(error) => (ErrorCode::DiskFull, false),
        Other => (ErrorCode::Internal, true),
        _ => (ErrorCode::Internal, false),
    }
}

fn io_error_message(error: &std::io::Error) -> String {
    if is_eloop_error(error) {
        "Symlink loop: cannot resolve path".to_string()
    } else if is_enametoolong_error(error) {
        "Path too long".to_string()
    } else if is_enospc_error(error) {
        "Not enough disk space".to_string()
    } else {
        error.to_string()
    }
}

impl From<std::io::Error> for AppError {
    fn from(error: std::io::Error) -> Self {
        let (code, retryable) = map_io_error(&error);
        let message = io_error_message(&error);
        Self {
            code,
            message,
            detail: None,
            retryable,
        }
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(error: rusqlite::Error) -> Self {
        let (code, retryable) = match &error {
            rusqlite::Error::SqliteFailure(failure, _) => match failure.code {
                rusqlite::ErrorCode::DatabaseBusy | rusqlite::ErrorCode::DatabaseLocked => {
                    (ErrorCode::DbBusy, true)
                }
                rusqlite::ErrorCode::DatabaseCorrupt | rusqlite::ErrorCode::NotADatabase => {
                    (ErrorCode::DbCorrupt, false)
                }
                rusqlite::ErrorCode::ReadOnly => (ErrorCode::FileReadOnly, false),
                _ => (ErrorCode::DbMigrationFailed, false),
            },
            _ => (ErrorCode::DbMigrationFailed, false),
        };
        let mut mapped = Self::new(code, error.to_string());
        mapped.retryable = retryable;
        mapped
    }
}

impl From<toml::de::Error> for AppError {
    fn from(error: toml::de::Error) -> Self {
        Self::new(ErrorCode::ConfigInvalid, error.to_string())
    }
}

impl From<toml::ser::Error> for AppError {
    fn from(error: toml::ser::Error) -> Self {
        Self::new(ErrorCode::ConfigInvalid, error.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::{AppError, ErrorCode};

    #[test]
    fn display_prints_code_and_message() {
        let error = AppError::new(ErrorCode::FileEscape, "Path is empty");
        assert_eq!(error.to_string(), "FILE_ESCAPE: Path is empty");
    }

    #[test]
    fn io_errors_map_to_precise_codes() {
        let not_found: AppError =
            std::io::Error::new(std::io::ErrorKind::NotFound, "missing file").into();
        assert_eq!(not_found.code, "FILE_NOT_FOUND");
        assert!(not_found.message.contains("missing file"));

        let denied: AppError =
            std::io::Error::new(std::io::ErrorKind::PermissionDenied, "read only").into();
        assert_eq!(denied.code, "FILE_READ_ONLY");

        let invalid: AppError =
            std::io::Error::new(std::io::ErrorKind::InvalidData, "bad data").into();
        assert_eq!(invalid.code, "INVALID_INPUT");

        let other: AppError = std::io::Error::other("unknown").into();
        assert_eq!(other.code, "INTERNAL");
        assert!(other.retryable);

        #[cfg(unix)]
        {
            let full: AppError = std::io::Error::from_raw_os_error(28).into();
            assert_eq!(full.code, "DISK_FULL");
            assert_eq!(full.message, "Not enough disk space");
            let loop_err: AppError =
                std::io::Error::from_raw_os_error(if cfg!(target_os = "macos") { 62 } else { 40 })
                    .into();
            assert_eq!(loop_err.code, "FILE_ESCAPE");
            assert_eq!(loop_err.message, "Symlink loop: cannot resolve path");
            let long_err: AppError =
                std::io::Error::from_raw_os_error(if cfg!(target_os = "macos") { 63 } else { 36 })
                    .into();
            assert_eq!(long_err.code, "INVALID_INPUT");
            assert_eq!(long_err.message, "Path too long");
        }
    }

    #[test]
    fn from_io_keeps_raw_detail_and_english_messages() {
        let error: AppError = std::io::Error::new(std::io::ErrorKind::NotFound, "missing").into();
        assert_eq!(error.message, "missing");
        assert!(error.detail.is_none());
    }

    #[test]
    fn io_helper_carries_path_and_detail() {
        let error = AppError::io(
            ErrorCode::WorkspaceInvalid,
            std::path::Path::new("/tmp/vault"),
            std::io::Error::new(std::io::ErrorKind::NotFound, "missing"),
        );
        assert_eq!(error.code, "WORKSPACE_INVALID");
        assert_eq!(error.message, "Cannot access /tmp/vault");
        assert!(error.message.contains("/tmp/vault"));
        assert_eq!(error.detail.as_deref(), Some("missing"));
        let with_detail = AppError::new(ErrorCode::Internal, "Internal error").with_detail("trace");
        assert_eq!(with_detail.detail.as_deref(), Some("trace"));
    }

    #[test]
    fn rusqlite_errors_map_to_db_codes() {
        let error: AppError = rusqlite::Error::InvalidQuery.into();
        assert_eq!(error.code, "DB_MIGRATION_FAILED");
        let busy = rusqlite::Error::SqliteFailure(
            rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_BUSY),
            None,
        );
        let mapped: AppError = busy.into();
        assert_eq!(mapped.code, "DB_BUSY");
        assert!(mapped.retryable);
    }

    #[test]
    fn toml_decode_errors_map_to_config_invalid() {
        let error: toml::de::Error = "a = ".parse::<toml::Value>().unwrap_err();
        let mapped: AppError = error.into();
        assert_eq!(mapped.code, "CONFIG_INVALID");
    }

    #[test]
    fn toml_encode_errors_map_to_config_invalid() {
        let error = toml::to_string(&(1u8, 2u8)).unwrap_err();
        let mapped: AppError = error.into();
        assert_eq!(mapped.code, "CONFIG_INVALID");
    }

    #[test]
    fn error_code_serializes_to_legacy_strings() {
        assert_eq!(
            serde_json::to_string(&ErrorCode::StateInvalid).unwrap(),
            "\"STATE_INVALID\""
        );
        assert_eq!(
            serde_json::to_string(&ErrorCode::LlmAuthFailed).unwrap(),
            "\"LLM_AUTH_FAILED\""
        );
        assert_eq!(
            serde_json::to_string(&ErrorCode::HttpTimeout).unwrap(),
            "\"HTTP_TIMEOUT\""
        );
        for code in ErrorCode::ALL {
            assert_eq!(
                serde_json::to_string(code).unwrap(),
                format!("\"{}\"", code.as_str())
            );
            assert_eq!(*code, code.as_str());
        }
    }

    #[test]
    fn app_error_serializes_optional_fields() {
        let error = AppError::new(ErrorCode::Internal, "Internal error").retryable();
        let json = serde_json::to_value(&error).unwrap();
        assert_eq!(json["code"], "INTERNAL");
        assert_eq!(json["retryable"], true);
        assert!(json.get("detail").is_none());
        let with_detail = AppError::new(ErrorCode::InvalidInput, "Bad input").with_detail("info");
        let detailed = serde_json::to_value(&with_detail).unwrap();
        assert_eq!(detailed["detail"], "info");
        assert_eq!(detailed["retryable"], false);
    }

    #[test]
    fn error_code_all_is_unique_and_round_trips() {
        assert_eq!(ErrorCode::ALL.len(), 42);
        let mut names: Vec<&str> = ErrorCode::ALL.iter().map(|code| code.as_str()).collect();
        names.sort_unstable();
        names.dedup();
        assert_eq!(names.len(), ErrorCode::ALL.len(), "错误码 as_str 不得重复");
        for code in ErrorCode::ALL {
            let text = serde_json::to_string(code).unwrap();
            let parsed: ErrorCode = serde_json::from_str(&text).unwrap();
            assert_eq!(parsed, *code);
            assert_eq!(format!("\"{}\"", code.as_str()), text);
        }
    }

    /// 供 `scripts/gen-error-codes.mjs` 读取；输出带固定标记的一行 JSON。
    #[test]
    fn error_code_snapshot() {
        let json = serde_json::to_string(ErrorCode::ALL).unwrap();
        println!("ERROR_CODES_SNAPSHOT={json}");
    }
}

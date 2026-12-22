use serde::Serialize;
use std::fmt;

#[derive(Debug, Clone, Serialize)]
pub struct AppError {
    pub code: String,
    pub message: String,
}

impl AppError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_string(),
            message: message.into(),
        }
    }
}

impl fmt::Display for AppError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for AppError {}

impl From<std::io::Error> for AppError {
    fn from(error: std::io::Error) -> Self {
        Self::new("WORKSPACE_INVALID", error.to_string())
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(error: rusqlite::Error) -> Self {
        Self::new("DB_MIGRATION_FAILED", error.to_string())
    }
}

impl From<toml::de::Error> for AppError {
    fn from(error: toml::de::Error) -> Self {
        Self::new("CONFIG_INVALID", error.to_string())
    }
}

impl From<toml::ser::Error> for AppError {
    fn from(error: toml::ser::Error) -> Self {
        Self::new("CONFIG_INVALID", error.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::AppError;

    #[test]
    fn display_prints_code_and_message() {
        let error = AppError::new("FILE_ESCAPE", "路径为空");
        assert_eq!(error.to_string(), "FILE_ESCAPE: 路径为空");
    }

    #[test]
    fn io_errors_map_to_workspace_invalid() {
        let error: AppError = std::io::Error::new(std::io::ErrorKind::NotFound, "文件缺失").into();
        assert_eq!(error.code, "WORKSPACE_INVALID");
        assert!(error.message.contains("文件缺失"));
    }

    #[test]
    fn rusqlite_errors_map_to_db_migration_failed() {
        let error: AppError = rusqlite::Error::InvalidQuery.into();
        assert_eq!(error.code, "DB_MIGRATION_FAILED");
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
}

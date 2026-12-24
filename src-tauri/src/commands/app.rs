use crate::config::{self, AppConfig};
use crate::config_save;
use crate::error::AppError;
use crate::workspace;
use reqwest::Url;
use serde::Serialize;
use std::process::Command;

#[derive(Debug, Serialize)]
pub struct AppInfo {
    pub version: String,
    pub workspace: String,
    pub config_path: String,
}

#[tauri::command(async)]
pub async fn app_info() -> Result<AppInfo, AppError> {
    tauri::async_runtime::spawn_blocking(|| {
        let (config, path) = config::load_or_create()?;
        Ok(AppInfo {
            version: env!("CARGO_PKG_VERSION").to_string(),
            workspace: config.workspace,
            config_path: path.to_string_lossy().to_string(),
        })
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn config_load() -> Result<AppConfig, AppError> {
    tauri::async_runtime::spawn_blocking(|| config::load_or_create().map(|(config, _)| config))
        .await
        .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[tauri::command(async)]
pub async fn workspace_resolve() -> Result<String, AppError> {
    tauri::async_runtime::spawn_blocking(|| {
        let root = workspace::workspace_root()?;
        workspace::ensure_layout(&root)?;
        Ok(root.to_string_lossy().to_string())
    })
    .await
    .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

/// 写入 config.toml（校验、环境变量覆盖字段保持文件旧值、原子替换）；密钥不经过本命令。
#[tauri::command(async)]
pub async fn config_save(config: AppConfig) -> Result<AppConfig, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        config_save::save_config(config).map(|(saved, _)| saved)
    })
    .await
    .map_err(|error| AppError::new("CONFIG_INVALID", error.to_string()))?
}

const MAX_EXTERNAL_URL_BYTES: usize = 4096;

/// 外链白名单：只允许 http/https/mailto，且不得携带控制字符或过长内容。
/// 返回规范化后的 URL，供系统默认浏览器打开。
pub fn validate_external_url(raw: &str) -> Result<String, AppError> {
    if raw.chars().any(char::is_control) {
        return Err(AppError::new("STATE_INVALID", "链接包含非法控制字符"));
    }
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > MAX_EXTERNAL_URL_BYTES {
        return Err(AppError::new("STATE_INVALID", "链接为空或过长"));
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("mailto:") {
        let address = trimmed[7..].trim();
        if address.is_empty() || !address.contains('@') {
            return Err(AppError::new("STATE_INVALID", "邮件链接格式不合法"));
        }
        return Ok(trimmed.to_string());
    }
    let parsed =
        Url::parse(trimmed).map_err(|_| AppError::new("STATE_INVALID", "链接格式不合法"))?;
    if !matches!(parsed.scheme(), "http" | "https") || parsed.host_str().is_none() {
        return Err(AppError::new(
            "STATE_INVALID",
            "只允许打开 http/https/mailto 链接",
        ));
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(AppError::new("STATE_INVALID", "链接不允许内嵌凭据"));
    }
    Ok(trimmed.to_string())
}

fn browser_command(url: &str) -> Command {
    #[cfg(target_os = "macos")]
    let mut command = Command::new("open");
    #[cfg(target_os = "windows")]
    let mut command = Command::new("cmd");
    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    let mut command = Command::new("xdg-open");
    #[cfg(target_os = "windows")]
    command.args(["/C", "start", "", url]);
    #[cfg(not(target_os = "windows"))]
    command.arg(url);
    command
}

fn spawn_browser(command: &mut Command) -> Result<(), AppError> {
    command
        .spawn()
        .map(|_| ())
        .map_err(|error| AppError::new("STATE_INVALID", format!("无法打开系统浏览器：{error}")))
}

fn open_in_system_browser(url: &str) -> Result<(), AppError> {
    let mut command = browser_command(url);
    spawn_browser(&mut command)
}

/// 阅读模式外链：由 Rust 校验后交给系统默认浏览器，不接管 WebView 导航。
#[tauri::command(async)]
pub async fn open_external_url(url: String) -> Result<(), AppError> {
    let safe = validate_external_url(&url)?;
    tauri::async_runtime::spawn_blocking(move || open_in_system_browser(&safe))
        .await
        .map_err(|error| AppError::new("STATE_INVALID", error.to_string()))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn external_url_only_allows_safe_schemes() {
        assert!(validate_external_url("https://example.com/a?b=1").is_ok());
        assert!(validate_external_url("http://127.0.0.1:8010/docs").is_ok());
        assert!(validate_external_url("mailto:a@example.com").is_ok());
        assert!(validate_external_url("javascript:alert(1)").is_err());
        assert!(validate_external_url("file:///etc/passwd").is_err());
        assert!(validate_external_url("mailto:").is_err());
        assert!(validate_external_url("https://user:pass@example.com").is_err());
        assert!(validate_external_url("   ").is_err());
        assert!(validate_external_url("https://example.com/\n").is_err());
        assert!(validate_external_url("https://user@example.com").is_err());
        assert!(
            validate_external_url(&format!("https://example.com/{}", "a".repeat(4096))).is_err()
        );
        assert!(validate_external_url("not a url").is_err());
        assert!(validate_external_url("https://example.com").is_ok());
    }

    #[test]
    fn browser_command_uses_system_opener_and_spawn_failure_maps_to_state_error() {
        let command = browser_command("https://example.com/a");
        #[cfg(target_os = "macos")]
        assert_eq!(command.get_program(), "open");
        #[cfg(target_os = "windows")]
        assert_eq!(command.get_program(), "cmd");
        #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
        assert_eq!(command.get_program(), "xdg-open");
        let args: Vec<_> = command.get_args().collect();
        assert!(args.iter().any(|arg| *arg == "https://example.com/a"));

        #[cfg(not(target_os = "windows"))]
        let mut missing = Command::new("/nonexistent-touchstone-browser");
        #[cfg(target_os = "windows")]
        let mut missing = Command::new("C:/nonexistent-touchstone-browser.exe");
        let error = spawn_browser(&mut missing).unwrap_err();
        assert_eq!(error.code, "STATE_INVALID");
    }

    #[test]
    fn open_external_url_rejects_unsafe_url_before_spawning() {
        let error =
            tauri::async_runtime::block_on(open_external_url("javascript:alert(1)".to_string()))
                .unwrap_err();
        assert_eq!(error.code, "STATE_INVALID");
    }
}

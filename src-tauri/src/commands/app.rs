use crate::config::{self, AppConfig};
use crate::config_save;
use crate::error::AppError;
use crate::workspace;
use serde::Serialize;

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

//! 应用配置目录、`config.toml` 定位与首次创建（从 config.rs 拆出，保持单文件 ≤ 600 行）。
use super::validate::{
    validate_image_engine, validate_mineru_mode, validate_mineru_ocr_mode, validate_mineru_tier,
    validate_pdf_engine,
};
use super::{apply_env_overrides, default_config_text, AppConfig};
use crate::error::{AppError, ErrorCode};
use std::fs;
use std::path::PathBuf;

pub fn config_dir() -> Result<PathBuf, AppError> {
    // 显式指定应用配置目录（测试隔离与便携场景）；默认按平台配置目录 + 应用标识。
    if let Some(dir) = std::env::var("TOUCHSTONE_CONFIG_DIR")
        .ok()
        .filter(|value| !value.trim().is_empty())
    {
        return Ok(PathBuf::from(dir));
    }
    let base = dirs::config_dir().ok_or_else(|| {
        AppError::new(
            ErrorCode::ConfigInvalid,
            "Cannot locate user config directory",
        )
    })?;
    Ok(base.join("com.touchstone.app"))
}

pub fn config_path() -> Result<PathBuf, AppError> {
    Ok(config_dir()?.join("config.toml"))
}

pub fn load_or_create() -> Result<(AppConfig, PathBuf), AppError> {
    let path = config_path()?;
    let mut config = if path.exists() {
        let text = fs::read_to_string(&path)?;
        toml::from_str(&text)?
    } else {
        let mut defaults = AppConfig::default();
        if let Ok(value) = std::env::var("TOUCHSTONE_WORKSPACE") {
            if !value.trim().is_empty() {
                defaults.workspace = value.trim().to_string();
            }
        }
        crate::atomic_file::write(&path, default_config_text(&defaults)?.as_bytes())?;
        defaults
    };
    apply_env_overrides(&mut config, |key| std::env::var(key).ok());
    validate_pdf_engine(&config.pdf_engine)?;
    validate_image_engine(&config.image_engine)?;
    validate_mineru_tier(&config.mineru_tier)?;
    validate_mineru_ocr_mode(&config.mineru_ocr_mode)?;
    validate_mineru_mode(&config.mineru_mode)?;
    Ok((config, path))
}

use crate::error::AppError;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub workspace: String,
    pub rag_url: String,
    pub llm_url: String,
    pub anythingllm_url: String,
    pub rag_workspace: String,
    /// PDF 解析引擎：builtin / mineru / auto（ADR 0012）。
    #[serde(default = "default_pdf_engine")]
    pub pdf_engine: String,
    /// MinerU 可执行文件绝对路径；空串表示按 PATH 探测。
    #[serde(default)]
    pub mineru_bin: String,
    /// MinerU 解析档位：flash / basic / standard / advanced（默认 standard）。
    #[serde(default = "default_mineru_tier")]
    pub mineru_tier: String,
    /// MinerU OCR 模式：auto / txt / ocr（默认 ocr，优先保住文本完整性）。
    #[serde(default = "default_mineru_ocr_mode")]
    pub mineru_ocr_mode: String,
    /// 索引重建脚本（index_build.py）所在目录；空串表示未配置，发布重建时由守卫提示配置。
    #[serde(default)]
    pub rag_tools_dir: String,
    /// 调用索引重建的 Python 解释器；默认 python3。
    #[serde(default = "default_rag_python")]
    pub rag_python: String,
}

pub const PDF_ENGINES: [&str; 3] = ["builtin", "mineru", "auto"];
pub const MINERU_TIERS: [&str; 4] = ["flash", "basic", "standard", "advanced"];
pub const MINERU_OCR_MODES: [&str; 3] = ["auto", "txt", "ocr"];

fn default_pdf_engine() -> String {
    "builtin".to_string()
}

fn default_mineru_tier() -> String {
    "standard".to_string()
}

fn default_mineru_ocr_mode() -> String {
    "ocr".to_string()
}

fn default_rag_python() -> String {
    "python3".to_string()
}

impl Default for AppConfig {
    fn default() -> Self {
        let workspace = dirs::document_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("Touchstone Vault")
            .to_string_lossy()
            .to_string();
        Self {
            workspace,
            rag_url: "http://127.0.0.1:8010".to_string(),
            llm_url: "http://127.0.0.1:8000".to_string(),
            anythingllm_url: "http://127.0.0.1:3001".to_string(),
            rag_workspace: "rag2".to_string(),
            pdf_engine: default_pdf_engine(),
            mineru_bin: String::new(),
            mineru_tier: default_mineru_tier(),
            mineru_ocr_mode: default_mineru_ocr_mode(),
            rag_tools_dir: String::new(),
            rag_python: default_rag_python(),
        }
    }
}

pub fn validate_pdf_engine(value: &str) -> Result<(), AppError> {
    if PDF_ENGINES.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        "CONFIG_INVALID",
        format!("pdf_engine 只能是 builtin/mineru/auto，当前为 {value}"),
    ))
}

pub fn validate_mineru_tier(value: &str) -> Result<(), AppError> {
    if MINERU_TIERS.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        "CONFIG_INVALID",
        format!("mineru_tier 只能是 flash/basic/standard/advanced，当前为 {value}"),
    ))
}

pub fn validate_mineru_ocr_mode(value: &str) -> Result<(), AppError> {
    if MINERU_OCR_MODES.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        "CONFIG_INVALID",
        format!("mineru_ocr_mode 只能是 auto/txt/ocr，当前为 {value}"),
    ))
}

pub fn config_dir() -> Result<PathBuf, AppError> {
    // 显式指定应用配置目录（测试隔离与便携场景）；默认按平台配置目录 + 应用标识。
    if let Some(dir) = std::env::var("TOUCHSTONE_CONFIG_DIR")
        .ok()
        .filter(|value| !value.trim().is_empty())
    {
        return Ok(PathBuf::from(dir));
    }
    let base =
        dirs::config_dir().ok_or_else(|| AppError::new("CONFIG_INVALID", "找不到用户配置目录"))?;
    Ok(base.join("com.touchstone.app"))
}

pub fn config_path() -> Result<PathBuf, AppError> {
    Ok(config_dir()?.join("config.toml"))
}

pub fn default_config_text(config: &AppConfig) -> Result<String, AppError> {
    let text = |value: &str| toml::Value::String(value.to_string()).to_string();
    Ok(format!(
        "# 砚 Touchstone 配置\n\
         # 环境变量 TOUCHSTONE_WORKSPACE / TOUCHSTONE_RAG_URL / TOUCHSTONE_LLM_URL / TOUCHSTONE_ANYTHINGLLM_URL\n\
         # 与 TOUCHSTONE_RAG_TOOLS / TOUCHSTONE_PYTHON 会覆盖本文件；TOUCHSTONE_CONFIG_DIR 可指定配置目录。\n\
         # 密钥不写入本文件，统一存应用配置目录的 secrets.json（仅当前用户可读，ADR 0036）。\n\
         workspace = {}\n\
         rag_url = {}\n\
         llm_url = {}\n\
         anythingllm_url = {}\n\
         rag_workspace = {}\n\
         # PDF 解析引擎：builtin（只用内置解析）/ mineru（强制外部，失败即报错）/ auto（探测通过才用外部）。\n\
         # 外部引擎需自行安装 MinerU，不随应用分发。\n\
         pdf_engine = {}\n\
         # MinerU 可执行文件绝对路径；留空表示按 PATH 探测 mineru-kit / mineru。\n\
         mineru_bin = {}\n\
         # MinerU 解析档位：flash / basic / standard / advanced；默认 standard。\n\
         mineru_tier = {}\n\
         # MinerU OCR 模式：auto（自动）/ txt（文本层优先）/ ocr（强制 OCR）；默认 ocr。\n\
         mineru_ocr_mode = {}\n\
         # 索引重建脚本 index_build.py 所在目录；留空表示未配置，发布重建会提示设置 rag_tools_dir 或 TOUCHSTONE_RAG_TOOLS。\n\
         rag_tools_dir = {}\n\
         # 调用索引重建的 Python 解释器；默认 python3。\n\
         rag_python = {}\n",
        text(&config.workspace),
        text(&config.rag_url),
        text(&config.llm_url),
        text(&config.anythingllm_url),
        text(&config.rag_workspace),
        text(&config.pdf_engine),
        text(&config.mineru_bin),
        text(&config.mineru_tier),
        text(&config.mineru_ocr_mode),
        text(&config.rag_tools_dir),
        text(&config.rag_python),
    ))
}

fn override_value(field: &mut String, key: &str, lookup: &impl Fn(&str) -> Option<String>) {
    if let Some(value) = lookup(key) {
        if !value.trim().is_empty() {
            *field = value;
        }
    }
}

pub fn apply_env_overrides(config: &mut AppConfig, lookup: impl Fn(&str) -> Option<String>) {
    override_value(&mut config.workspace, "TOUCHSTONE_WORKSPACE", &lookup);
    override_value(&mut config.rag_url, "TOUCHSTONE_RAG_URL", &lookup);
    override_value(&mut config.llm_url, "TOUCHSTONE_LLM_URL", &lookup);
    override_value(
        &mut config.anythingllm_url,
        "TOUCHSTONE_ANYTHINGLLM_URL",
        &lookup,
    );
    override_value(&mut config.pdf_engine, "TOUCHSTONE_PDF_ENGINE", &lookup);
    override_value(&mut config.mineru_bin, "TOUCHSTONE_MINERU_BIN", &lookup);
    override_value(&mut config.mineru_tier, "TOUCHSTONE_MINERU_TIER", &lookup);
    override_value(
        &mut config.mineru_ocr_mode,
        "TOUCHSTONE_MINERU_OCR_MODE",
        &lookup,
    );
    override_value(&mut config.rag_tools_dir, "TOUCHSTONE_RAG_TOOLS", &lookup);
    override_value(&mut config.rag_python, "TOUCHSTONE_PYTHON", &lookup);
}

pub fn load_or_create() -> Result<(AppConfig, PathBuf), AppError> {
    let path = config_path()?;
    let mut config = if path.exists() {
        let text = fs::read_to_string(&path)?;
        toml::from_str(&text)?
    } else {
        let defaults = AppConfig::default();
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&path, default_config_text(&defaults)?)?;
        defaults
    };
    apply_env_overrides(&mut config, |key| std::env::var(key).ok());
    validate_pdf_engine(&config.pdf_engine)?;
    validate_mineru_tier(&config.mineru_tier)?;
    validate_mineru_ocr_mode(&config.mineru_ocr_mode)?;
    Ok((config, path))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn lookup<'a>(vars: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
        let map: HashMap<String, String> = vars
            .iter()
            .map(|(key, value)| ((*key).to_string(), (*value).to_string()))
            .collect();
        move |key| map.get(key).cloned()
    }

    #[test]
    fn defaults_point_to_local_services() {
        let config = AppConfig::default();
        assert_eq!(config.rag_url, "http://127.0.0.1:8010");
        assert_eq!(config.llm_url, "http://127.0.0.1:8000");
        assert_eq!(config.anythingllm_url, "http://127.0.0.1:3001");
        assert_eq!(config.rag_workspace, "rag2");
    }

    #[test]
    fn default_config_file_is_commented_and_round_trips() {
        let config = AppConfig::default();
        let text = default_config_text(&config).unwrap();
        assert!(text.contains('#'));
        let parsed: AppConfig = toml::from_str(&text).unwrap();
        assert_eq!(parsed.workspace, config.workspace);
        assert_eq!(parsed.rag_url, config.rag_url);
        assert_eq!(parsed.llm_url, config.llm_url);
        assert_eq!(parsed.anythingllm_url, config.anythingllm_url);
        assert_eq!(parsed.rag_workspace, config.rag_workspace);
    }

    #[test]
    fn env_overrides_all_four_addresses() {
        let mut config = AppConfig::default();
        apply_env_overrides(
            &mut config,
            lookup(&[
                ("TOUCHSTONE_WORKSPACE", "/tmp/injected-vault"),
                ("TOUCHSTONE_RAG_URL", "http://127.0.0.1:9101"),
                ("TOUCHSTONE_LLM_URL", "http://127.0.0.1:9102"),
                ("TOUCHSTONE_ANYTHINGLLM_URL", "http://127.0.0.1:9103"),
            ]),
        );
        assert_eq!(config.workspace, "/tmp/injected-vault");
        assert_eq!(config.rag_url, "http://127.0.0.1:9101");
        assert_eq!(config.llm_url, "http://127.0.0.1:9102");
        assert_eq!(config.anythingllm_url, "http://127.0.0.1:9103");
    }

    #[test]
    fn blank_env_keeps_config_values() {
        let mut config = AppConfig::default();
        let original = config.clone();
        apply_env_overrides(
            &mut config,
            lookup(&[
                ("TOUCHSTONE_WORKSPACE", "   "),
                ("TOUCHSTONE_RAG_URL", ""),
                ("TOUCHSTONE_LLM_URL", "  "),
                ("TOUCHSTONE_ANYTHINGLLM_URL", ""),
            ]),
        );
        assert_eq!(config.workspace, original.workspace);
        assert_eq!(config.rag_url, original.rag_url);
        assert_eq!(config.llm_url, original.llm_url);
        assert_eq!(config.anythingllm_url, original.anythingllm_url);
    }

    #[test]
    fn pdf_engine_defaults_to_builtin_and_accepts_three_modes() {
        let config = AppConfig::default();
        assert_eq!(config.pdf_engine, "builtin");
        assert!(config.mineru_bin.is_empty());
        for mode in PDF_ENGINES {
            assert!(validate_pdf_engine(mode).is_ok());
        }
        assert!(validate_pdf_engine("cloud").is_err());
    }

    #[test]
    fn legacy_config_without_pdf_keys_keeps_builtin() {
        let legacy = "workspace = \"/tmp/vault\"\n\
             rag_url = \"http://127.0.0.1:8010\"\n\
             llm_url = \"http://127.0.0.1:8000\"\n\
             anythingllm_url = \"http://127.0.0.1:3001\"\n\
             rag_workspace = \"rag2\"\n";
        let parsed: AppConfig = toml::from_str(legacy).unwrap();
        assert_eq!(parsed.pdf_engine, "builtin");
        assert!(parsed.mineru_bin.is_empty());
    }

    #[test]
    fn env_overrides_pdf_engine_and_mineru_bin() {
        let mut config = AppConfig::default();
        apply_env_overrides(
            &mut config,
            lookup(&[
                ("TOUCHSTONE_PDF_ENGINE", "auto"),
                ("TOUCHSTONE_MINERU_BIN", "/opt/mineru-kit"),
                ("TOUCHSTONE_MINERU_TIER", "advanced"),
                ("TOUCHSTONE_MINERU_OCR_MODE", "auto"),
            ]),
        );
        assert_eq!(config.pdf_engine, "auto");
        assert_eq!(config.mineru_bin, "/opt/mineru-kit");
        assert_eq!(config.mineru_tier, "advanced");
        assert_eq!(config.mineru_ocr_mode, "auto");
    }

    #[test]
    fn mineru_tier_and_ocr_mode_default_round_trip_and_validate() {
        let config = AppConfig::default();
        assert_eq!(config.mineru_tier, "standard");
        assert_eq!(config.mineru_ocr_mode, "ocr");
        let text = default_config_text(&config).unwrap();
        let parsed: AppConfig = toml::from_str(&text).unwrap();
        assert_eq!(parsed.mineru_tier, "standard");
        assert_eq!(parsed.mineru_ocr_mode, "ocr");
        for tier in MINERU_TIERS {
            assert!(validate_mineru_tier(tier).is_ok());
        }
        for mode in MINERU_OCR_MODES {
            assert!(validate_mineru_ocr_mode(mode).is_ok());
        }
        assert!(validate_mineru_tier("ultra").is_err());
        assert!(validate_mineru_ocr_mode("force").is_err());
    }

    #[test]
    fn rag_endpoints_default_and_round_trip_through_config_file() {
        let config = AppConfig::default();
        assert!(config.rag_tools_dir.is_empty());
        assert_eq!(config.rag_python, "python3");

        let text = default_config_text(&config).unwrap();
        assert!(text.contains("rag_tools_dir"));
        assert!(text.contains("rag_python"));
        let parsed: AppConfig = toml::from_str(&text).unwrap();
        assert_eq!(parsed.rag_tools_dir, config.rag_tools_dir);
        assert_eq!(parsed.rag_python, config.rag_python);
    }

    #[test]
    fn env_overrides_rag_tools_and_python() {
        let mut config = AppConfig::default();
        apply_env_overrides(
            &mut config,
            lookup(&[
                ("TOUCHSTONE_RAG_TOOLS", "/opt/rag/tools"),
                ("TOUCHSTONE_PYTHON", "/opt/venv/bin/python"),
            ]),
        );
        assert_eq!(config.rag_tools_dir, "/opt/rag/tools");
        assert_eq!(config.rag_python, "/opt/venv/bin/python");
    }

    #[test]
    fn legacy_config_without_rag_keys_keeps_defaults() {
        let legacy = "workspace = \"/tmp/vault\"\n\
             rag_url = \"http://127.0.0.1:8010\"\n\
             llm_url = \"http://127.0.0.1:8000\"\n\
             anythingllm_url = \"http://127.0.0.1:3001\"\n\
             rag_workspace = \"rag2\"\n";
        let parsed: AppConfig = toml::from_str(legacy).unwrap();
        assert!(parsed.rag_tools_dir.is_empty());
        assert_eq!(parsed.rag_python, "python3");
    }
}

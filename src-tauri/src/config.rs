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
        }
    }
}

pub fn config_path() -> Result<PathBuf, AppError> {
    let base =
        dirs::config_dir().ok_or_else(|| AppError::new("CONFIG_INVALID", "找不到用户配置目录"))?;
    Ok(base.join("com.touchstone.app").join("config.toml"))
}

pub fn default_config_text(config: &AppConfig) -> Result<String, AppError> {
    let text = |value: &str| toml::Value::String(value.to_string()).to_string();
    Ok(format!(
        "# 金石 Touchstone 配置\n\
         # 环境变量 TOUCHSTONE_WORKSPACE / TOUCHSTONE_RAG_URL / TOUCHSTONE_LLM_URL / TOUCHSTONE_ANYTHINGLLM_URL 会覆盖本文件。\n\
         # 密钥不写入本文件，统一存 keychain。\n\
         workspace = {}\n\
         rag_url = {}\n\
         llm_url = {}\n\
         anythingllm_url = {}\n\
         rag_workspace = {}\n",
        text(&config.workspace),
        text(&config.rag_url),
        text(&config.llm_url),
        text(&config.anythingllm_url),
        text(&config.rag_workspace),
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
}

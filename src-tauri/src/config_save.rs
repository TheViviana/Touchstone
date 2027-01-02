use crate::config::{self, AppConfig};
use crate::error::{AppError, ErrorCode};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// 配置保存必须串行：read → merge → write 之间被打断会丢更新或读到旧文件。
static SAVE_LOCK: Mutex<()> = Mutex::new(());

fn env_active(lookup: &impl Fn(&str) -> Option<String>, key: &str) -> bool {
    lookup(key).is_some_and(|value| !value.trim().is_empty())
}

/// 环境变量已覆盖的字段保存时保持文件旧值，避免把环境注入值固化进 config.toml。
fn keep_env_overridden(
    target: &mut String,
    key: &str,
    file_value: String,
    lookup: &impl Fn(&str) -> Option<String>,
) {
    if env_active(lookup, key) {
        *target = file_value;
    }
}

fn merge_config(
    existing: &AppConfig,
    incoming: AppConfig,
    lookup: &impl Fn(&str) -> Option<String>,
) -> AppConfig {
    let mut merged = incoming;
    keep_env_overridden(
        &mut merged.workspace,
        "TOUCHSTONE_WORKSPACE",
        existing.workspace.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.rag_url,
        "TOUCHSTONE_RAG_URL",
        existing.rag_url.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.llm_url,
        "TOUCHSTONE_LLM_URL",
        existing.llm_url.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.anythingllm_url,
        "TOUCHSTONE_ANYTHINGLLM_URL",
        existing.anythingllm_url.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.pdf_engine,
        "TOUCHSTONE_PDF_ENGINE",
        existing.pdf_engine.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.image_engine,
        "TOUCHSTONE_IMAGE_ENGINE",
        existing.image_engine.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.mineru_bin,
        "TOUCHSTONE_MINERU_BIN",
        existing.mineru_bin.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.mineru_tier,
        "TOUCHSTONE_MINERU_TIER",
        existing.mineru_tier.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.mineru_ocr_mode,
        "TOUCHSTONE_MINERU_OCR_MODE",
        existing.mineru_ocr_mode.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.mineru_mode,
        "TOUCHSTONE_MINERU_MODE",
        existing.mineru_mode.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.rag_tools_dir,
        "TOUCHSTONE_RAG_TOOLS",
        existing.rag_tools_dir.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.rag_python,
        "TOUCHSTONE_PYTHON",
        existing.rag_python.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.llm_model,
        "TOUCHSTONE_LLM_MODEL",
        existing.llm_model.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.rag_embed_model,
        "TOUCHSTONE_RAG_EMBED_MODEL",
        existing.rag_embed_model.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.image_url,
        "TOUCHSTONE_IMAGE_URL",
        existing.image_url.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.tts_url,
        "TOUCHSTONE_TTS_URL",
        existing.tts_url.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.image_model,
        "TOUCHSTONE_IMAGE_MODEL",
        existing.image_model.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.tts_model,
        "TOUCHSTONE_TTS_MODEL",
        existing.tts_model.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.stt_url,
        "TOUCHSTONE_STT_URL",
        existing.stt_url.clone(),
        lookup,
    );
    keep_env_overridden(
        &mut merged.stt_model,
        "TOUCHSTONE_STT_MODEL",
        existing.stt_model.clone(),
        lookup,
    );
    merged
}

fn read_file_config(path: &PathBuf) -> Result<AppConfig, AppError> {
    if !path.exists() {
        return Ok(AppConfig::default());
    }
    Ok(toml::from_str(&fs::read_to_string(path)?)?)
}

fn write_config_atomic(path: &Path, config: &AppConfig) -> Result<(), AppError> {
    let parent = path
        .parent()
        .ok_or_else(|| AppError::new(ErrorCode::ConfigInvalid, "Invalid config path"))?;
    fs::create_dir_all(parent)?;
    crate::atomic_file::write(path, config::default_config_text(config)?.as_bytes())?;
    Ok(())
}

pub fn save_config_to(
    path: &PathBuf,
    mut incoming: AppConfig,
    lookup: impl Fn(&str) -> Option<String>,
) -> Result<AppConfig, AppError> {
    let _guard = SAVE_LOCK
        .lock()
        .unwrap_or_else(|poison| poison.into_inner());
    config::normalize_config(&mut incoming)?;
    // 保存前先校验用户输入（含官方 API 授权），再合并环境覆盖字段落盘。
    config::validate_config(&incoming)?;
    let existing = read_file_config(path)?;
    let mut merged = merge_config(&existing, incoming, &lookup);
    config::validate_config(&merged)?;
    write_config_atomic(path, &merged)?;
    let modified = fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok()
        .map(|time| {
            let stamp: chrono::DateTime<chrono::Local> = time.into();
            stamp.to_rfc3339()
        })
        .unwrap_or_else(|| "未知".to_string());
    log::info!("配置已保存：{}（mtime={modified}）", path.display());
    config::apply_env_overrides(&mut merged, &lookup);
    config::validate_mineru_mode(&merged.mineru_mode)?;
    Ok(merged)
}

pub fn save_config(incoming: AppConfig) -> Result<(AppConfig, PathBuf), AppError> {
    let path = config::config_path()?;
    let config = save_config_to(&path, incoming, |key| std::env::var(key).ok())?;
    Ok((config, path))
}

#[cfg(test)]
fn update_config_locked(
    path: &PathBuf,
    lookup: impl Fn(&str) -> Option<String>,
    update: impl FnOnce(&mut AppConfig),
) -> Result<AppConfig, AppError> {
    let _guard = SAVE_LOCK
        .lock()
        .unwrap_or_else(|poison| poison.into_inner());
    let mut config = read_file_config(path)?;
    update(&mut config);
    config::normalize_config(&mut config)?;
    config::validate_config(&config)?;
    write_config_atomic(path, &config)?;
    config::apply_env_overrides(&mut config, &lookup);
    Ok(config)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::AppConfig;

    #[test]
    fn save_roundtrips_and_keeps_env_overridden_fields() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("com.touchstone.app").join("config.toml");
        let incoming = AppConfig {
            rag_url: "http://127.0.0.1:9101".to_string(),
            llm_url: "http://127.0.0.1:9102".to_string(),
            mineru_mode: "official".to_string(),
            mineru_upload_consent: true,
            pdf_engine: "mineru".to_string(),
            mineru_tier: "flash".to_string(),
            mineru_ocr_mode: "auto".to_string(),
            mineru_bin: "/opt/mineru-kit".to_string(),
            ..Default::default()
        };

        let saved = save_config_to(&path, incoming.clone(), |_| None).unwrap();
        assert_eq!(saved.rag_url, "http://127.0.0.1:9101");
        assert_eq!(saved.mineru_mode, "official");
        assert!(saved.mineru_upload_consent);
        let text = fs::read_to_string(&path).unwrap();
        assert!(text.contains("mineru_mode"));
        assert!(text.contains("mineru_upload_consent"));
        let parsed: AppConfig = toml::from_str(&text).unwrap();
        assert_eq!(parsed.llm_url, "http://127.0.0.1:9102");

        // 环境变量覆盖的字段保存时保留文件旧值，最终返回值应用环境变量。
        let mut next = incoming;
        next.rag_url = "http://127.0.0.1:9999".to_string();
        let env_saved = save_config_to(&path, next, |key| {
            if key == "TOUCHSTONE_RAG_URL" {
                Some("http://127.0.0.1:7777".to_string())
            } else {
                None
            }
        })
        .unwrap();
        assert_eq!(env_saved.rag_url, "http://127.0.0.1:7777");
        let parsed_again: AppConfig = toml::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(parsed_again.rag_url, "http://127.0.0.1:9101");
    }

    #[test]
    fn save_rejects_invalid_inputs_and_official_without_consent() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        let mut config = AppConfig {
            rag_url: "ftp://bad".to_string(),
            ..Default::default()
        };
        assert_eq!(
            save_config_to(&path, config.clone(), |_| None)
                .unwrap_err()
                .code,
            "CONFIG_INVALID"
        );
        assert!(!path.exists());

        config.rag_url = "http://127.0.0.1:8010".to_string();
        config.mineru_bin = "mineru-kit".to_string();
        assert_eq!(
            save_config_to(&path, config.clone(), |_| None)
                .unwrap_err()
                .code,
            "CONFIG_INVALID"
        );
        config.mineru_bin = String::new();
        config.mineru_mode = "official".to_string();
        config.mineru_upload_consent = false;
        let error = save_config_to(&path, config.clone(), |_| None).unwrap_err();
        assert!(error.message.contains("upload documents to mineru.net"));

        config.mineru_upload_consent = true;
        config.mineru_mode = "cloud".to_string();
        assert_eq!(
            save_config_to(&path, config, |_| None).unwrap_err().code,
            "CONFIG_INVALID"
        );
    }

    #[test]
    fn save_refuses_corrupted_existing_file_instead_of_overwriting() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        fs::write(&path, "not = [toml").unwrap();
        let error = save_config_to(&path, AppConfig::default(), |_| None).unwrap_err();
        assert_eq!(error.code, "CONFIG_INVALID");
        assert_eq!(fs::read_to_string(&path).unwrap(), "not = [toml");
    }

    #[test]
    fn config_save_keeps_both_concurrent_changes() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        save_config_to(&path, AppConfig::default(), |_| None).unwrap();
        let barrier = std::sync::Arc::new(std::sync::Barrier::new(2));
        let mut handles = Vec::new();
        for is_llm in [true, false] {
            let path = path.clone();
            let barrier = std::sync::Arc::clone(&barrier);
            handles.push(std::thread::spawn(move || {
                barrier.wait();
                update_config_locked(
                    &path,
                    |_| None,
                    |config| {
                        if is_llm {
                            config.llm_model = "model-a".to_string();
                        } else {
                            config.tts_model = "tts-b".to_string();
                        }
                    },
                )
                .unwrap();
            }));
        }
        for handle in handles {
            handle.join().unwrap();
        }
        let parsed: AppConfig = toml::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(parsed.llm_model, "model-a");
        assert_eq!(parsed.tts_model, "tts-b");
    }

    #[test]
    fn config_save_to_serializes_concurrent_full_document_writes() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        let mut handles = Vec::new();
        for index in 0..20 {
            let path = path.clone();
            handles.push(std::thread::spawn(move || {
                let incoming = AppConfig {
                    llm_model: format!("model-{index}"),
                    tts_model: format!("tts-{index}"),
                    ..Default::default()
                };
                save_config_to(&path, incoming, |_| None).unwrap();
            }));
        }
        for handle in handles {
            handle.join().unwrap();
        }
        let parsed: AppConfig = toml::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        let index = parsed.llm_model.strip_prefix("model-").unwrap();
        assert_eq!(parsed.tts_model, format!("tts-{index}"));
        let leftovers: Vec<_> = fs::read_dir(dir.path())
            .unwrap()
            .filter_map(Result::ok)
            .map(|entry| entry.file_name().to_string_lossy().to_string())
            .filter(|name| name.contains(".tmp-"))
            .collect();
        assert!(leftovers.is_empty());
    }

    #[test]
    fn write_config_atomic_rejects_invalid_parent_and_cleans_tmp_on_rename_failure() {
        let invalid = write_config_atomic(&PathBuf::new(), &AppConfig::default()).unwrap_err();
        assert_eq!(invalid.code, "CONFIG_INVALID");

        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("config.toml");
        fs::create_dir(&target).unwrap();
        assert!(write_config_atomic(&target, &AppConfig::default()).is_err());
        assert!(target.is_dir());
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }
}

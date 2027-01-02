use super::validate::*;
use super::*;
use crate::error::AppError;
use std::collections::HashMap;
use std::fs;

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
fn image_engine_defaults_to_builtin_and_accepts_three_modes() {
    let config = AppConfig::default();
    assert_eq!(config.image_engine, "builtin");
    for mode in IMAGE_ENGINES {
        assert!(validate_image_engine(mode).is_ok());
    }
    assert!(validate_image_engine("cloud").is_err());
    let legacy = "workspace = \"/tmp/vault\"\n\
         rag_url = \"http://127.0.0.1:8010\"\n\
         llm_url = \"http://127.0.0.1:8000\"\n";
    let parsed: AppConfig = toml::from_str(legacy).unwrap();
    assert_eq!(parsed.image_engine, "builtin");
    let mut overridden = AppConfig::default();
    apply_env_overrides(
        &mut overridden,
        lookup(&[("TOUCHSTONE_IMAGE_ENGINE", "mineru")]),
    );
    assert_eq!(overridden.image_engine, "mineru");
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

#[test]
fn minimal_legacy_config_only_five_keys_uses_existing_defaults() {
    let minimal = "workspace = \"/tmp/vault\"\n\
         rag_url = \"http://127.0.0.1:8010\"\n\
         llm_url = \"http://127.0.0.1:8000\"\n\
         llm_model = \"mock-chat\"\n\
         rag_embed_model = \"mock-embed\"\n";
    let parsed: AppConfig = toml::from_str(minimal).unwrap();
    assert_eq!(parsed.anythingllm_url, "http://127.0.0.1:3001");
    assert_eq!(parsed.rag_workspace, "rag2");
    assert_eq!(parsed.rag_engine, "builtin");
    assert_eq!(parsed.pdf_engine, "builtin");
    assert!(!parsed.rag_rerank);
    assert!(!parsed.rag_cross_lingual);
    assert_eq!(parsed.rag_contextual, "off");
    assert_eq!(parsed.rag_self_check, "off");
    assert_eq!(parsed.rag_min_score, 0.0);
}

#[test]
fn normalize_config_trims_model_and_rag_fields() {
    let mut config = AppConfig {
        llm_model: "  m1  ".into(),
        rag_embed_model: " bge ".into(),
        ..AppConfig::default()
    };
    normalize_config(&mut config).unwrap();
    assert_eq!(config.llm_model, "m1");
    assert_eq!(config.rag_embed_model, "bge");
    validate_config(&config).unwrap();
}

#[test]
fn rag_engine_and_retrieval_limits_are_validated() {
    assert!(validate_rag_engine("builtin").is_ok());
    assert!(validate_rag_engine("external").is_ok());
    assert!(validate_rag_engine("off").is_ok());
    let error = validate_rag_engine("sqlite").unwrap_err();
    assert_eq!(error.code, "CONFIG_INVALID");
    assert!(error.message.contains("builtin/external/off"));
    let contextual = validate_rag_contextual("bad").unwrap_err();
    assert_eq!(contextual.code, "CONFIG_INVALID");
    assert!(contextual.message.contains("rag_contextual"));
    let memory = validate_assistant_memory("bad").unwrap_err();
    assert_eq!(memory.code, "CONFIG_INVALID");
    assert!(memory.message.contains("assistant_memory"));
    let self_check = validate_rag_self_check("bad").unwrap_err();
    assert_eq!(self_check.code, "CONFIG_INVALID");
    assert!(self_check.message.contains("rag_self_check"));

    let mut config = AppConfig {
        rag_topn: 0,
        ..AppConfig::default()
    };
    assert!(validate_config(&config).is_err());
    config.rag_topn = 51;
    assert!(validate_config(&config).is_err());
    config.rag_topn = 8;
    config.rag_pool = 0;
    assert!(validate_config(&config).is_err());
    config.rag_pool = 201;
    assert!(validate_config(&config).is_err());
    config.rag_pool = 40;
    config.rag_min_score = 1.1;
    assert!(validate_config(&config).is_err());
    config.rag_min_score = -0.1;
    assert!(validate_config(&config).is_err());
    config.rag_min_score = 0.0;
    config.rag_rerank_model = "bad\nname".into();
    assert!(validate_config(&config).is_err());
    config.rag_rerank_model = "bge-reranker-v2-m3".into();
    assert!(validate_config(&config).is_ok());
}

#[test]
fn media_and_routing_defaults_roundtrip_through_toml() {
    let config = AppConfig::default();
    assert_eq!(config.image_url, "");
    assert_eq!(config.image_size, "1024x1024");
    assert_eq!(config.image_count, 1);
    assert_eq!(config.image_timeout_ms, 120_000);
    assert_eq!(config.tts_url, "");
    assert_eq!(config.tts_voice, "alloy");
    assert_eq!(config.tts_speed, 1.0);
    assert_eq!(config.tts_format, "mp3");
    assert_eq!(config.stt_url, "");
    assert_eq!(config.stt_model, "");
    assert!(config.route_chat_model.is_empty());
    let text = default_config_text(&config).unwrap();
    assert!(text.contains("image_url"));
    assert!(text.contains("tts_format"));
    assert!(text.contains("stt_url"));
    assert!(text.contains("stt_model"));
    let parsed: AppConfig = toml::from_str(&text).unwrap();
    assert_eq!(parsed.image_size, "1024x1024");
    assert_eq!(parsed.tts_speed, 1.0);
    // 旧配置文件缺新字段时使用 serde 默认值。
    let full = toml::to_string(&config).unwrap();
    let legacy_text = full
        .lines()
        .filter(|line| {
            !line.starts_with("image_")
                && !line.starts_with("tts_")
                && !line.starts_with("stt_")
                && !line.starts_with("route_")
        })
        .collect::<Vec<_>>()
        .join("\n");
    let legacy: AppConfig = toml::from_str(&legacy_text).unwrap();
    assert_eq!(legacy.image_count, 1);
    assert_eq!(legacy.tts_format, "mp3");
    assert_eq!(legacy.image_size, "1024x1024");
    assert_eq!(legacy.stt_url, "");
    assert_eq!(legacy.stt_model, "");
}

#[test]
fn media_and_routing_validation_rejects_out_of_range_values() {
    let base = AppConfig::default();
    let mut config = base.clone();
    config.image_url = "ftp://bad".to_string();
    assert_eq!(validate_config(&config).unwrap_err().code, "CONFIG_INVALID");
    config = base.clone();
    config.tts_url = "ftp://bad".to_string();
    assert_eq!(validate_config(&config).unwrap_err().code, "CONFIG_INVALID");
    config = base.clone();
    config.stt_url = "ftp://bad".to_string();
    assert_eq!(validate_config(&config).unwrap_err().code, "CONFIG_INVALID");
    config = base.clone();
    config.stt_model = "bad\nmodel".to_string();
    assert_eq!(validate_config(&config).unwrap_err().code, "CONFIG_INVALID");
    config = base.clone();
    config.image_size = "999x999".to_string();
    assert!(validate_image_size("auto").is_ok());
    assert_eq!(validate_config(&config).unwrap_err().code, "CONFIG_INVALID");
    config = base.clone();
    config.image_count = 5;
    assert_eq!(validate_config(&config).unwrap_err().code, "CONFIG_INVALID");
    config = base.clone();
    config.image_timeout_ms = 999;
    assert_eq!(validate_config(&config).unwrap_err().code, "CONFIG_INVALID");
    config = base.clone();
    config.tts_voice = "   ".to_string();
    assert_eq!(validate_config(&config).unwrap_err().code, "CONFIG_INVALID");
    config = base.clone();
    config.tts_speed = 4.5;
    assert_eq!(validate_config(&config).unwrap_err().code, "CONFIG_INVALID");
    config = base.clone();
    config.tts_format = "ogg".to_string();
    assert!(validate_tts_format("wav").is_ok());
    assert_eq!(validate_config(&config).unwrap_err().code, "CONFIG_INVALID");
    config = base.clone();
    config.image_url = "http://127.0.0.1:9000".to_string();
    config.tts_url = "https://tts.example.test".to_string();
    config.stt_url = "https://stt.example.test".to_string();
    config.image_count = 4;
    config.image_timeout_ms = 300_000;
    config.tts_speed = 0.25;
    assert!(validate_config(&config).is_ok());
}

#[test]
fn env_overrides_media_addresses_and_models() {
    let mut config = AppConfig::default();
    apply_env_overrides(
        &mut config,
        lookup(&[
            ("TOUCHSTONE_IMAGE_URL", "http://127.0.0.1:9201"),
            ("TOUCHSTONE_TTS_URL", "http://127.0.0.1:9202"),
            ("TOUCHSTONE_IMAGE_MODEL", "m-image"),
            ("TOUCHSTONE_TTS_MODEL", "m-tts"),
            ("TOUCHSTONE_STT_URL", "http://127.0.0.1:9203"),
            ("TOUCHSTONE_STT_MODEL", "m-stt"),
        ]),
    );
    assert_eq!(config.image_url, "http://127.0.0.1:9201");
    assert_eq!(config.tts_url, "http://127.0.0.1:9202");
    assert_eq!(config.stt_url, "http://127.0.0.1:9203");
    assert_eq!(config.image_model, "m-image");
    assert_eq!(config.tts_model, "m-tts");
    assert_eq!(config.stt_model, "m-stt");
}

#[test]
fn load_or_create_writes_defaults_reads_back_and_resolves_default_dir() {
    let _guard = crate::TEST_CONFIG_ENV_LOCK
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    let dir = tempfile::tempdir().unwrap();
    std::env::set_var("TOUCHSTONE_CONFIG_DIR", dir.path());
    let outcome = (|| -> Result<(), AppError> {
        assert_eq!(config_dir()?, dir.path());
        let expected = dir.path().join("config.toml");
        assert_eq!(config_path()?, expected);
        let (created, path) = load_or_create()?;
        assert_eq!(path, expected);
        assert!(expected.exists());
        let (loaded, _) = load_or_create()?;
        assert_eq!(created.llm_url, loaded.llm_url);
        assert_eq!(created.stt_model, loaded.stt_model);
        fs::write(&expected, "not = [valid").unwrap();
        assert_eq!(load_or_create().unwrap_err().code, "CONFIG_INVALID");
        fs::remove_file(&expected).unwrap();
        Ok(())
    })();
    std::env::remove_var("TOUCHSTONE_CONFIG_DIR");
    outcome.unwrap();
    let fallback = config_dir().unwrap();
    assert!(fallback.ends_with("com.touchstone.app"));
}

#[cfg(unix)]
#[test]
fn load_or_create_leaves_no_partial_config_in_unwritable_directory() {
    use std::os::unix::fs::PermissionsExt;
    let _guard = crate::TEST_CONFIG_ENV_LOCK
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    let dir = tempfile::tempdir().unwrap();
    let parent = dir.path().join("read-only");
    fs::create_dir_all(&parent).unwrap();
    fs::set_permissions(&parent, fs::Permissions::from_mode(0o500)).unwrap();
    std::env::set_var("TOUCHSTONE_CONFIG_DIR", &parent);
    let outcome = load_or_create();
    std::env::remove_var("TOUCHSTONE_CONFIG_DIR");
    let error = outcome.unwrap_err();
    assert_eq!(error.code, "FILE_READ_ONLY");
    assert!(!parent.join("config.toml").exists());
    let leftovers: Vec<_> = fs::read_dir(&parent)
        .unwrap()
        .filter_map(Result::ok)
        .map(|entry| entry.file_name().to_string_lossy().to_string())
        .filter(|name| name.contains("config"))
        .collect();
    assert!(leftovers.is_empty(), "不应残留半截配置：{leftovers:?}");
    fs::set_permissions(&parent, fs::Permissions::from_mode(0o700)).unwrap();
}

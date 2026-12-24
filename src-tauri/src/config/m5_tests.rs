use super::*;

#[test]
fn llm_model_and_rag_index_defaults_round_trip_and_env_override() {
    let config = AppConfig::default();
    assert_eq!(config.llm_model, "");
    assert_eq!(config.rag_embed_model, "bge-m3-mlx-4bit");
    assert_eq!(config.rag_chunk_max_chars, 700);
    assert_eq!(config.rag_chunk_min_chars, 150);
    assert_eq!(config.rag_chunk_overlap, 110);
    assert_eq!(config.rag_section_max_chars, 1800);
    let text = default_config_text(&config).unwrap();
    let parsed: AppConfig = toml::from_str(&text).unwrap();
    assert_eq!(parsed.rag_embed_model, config.rag_embed_model);
    assert_eq!(parsed.rag_chunk_max_chars, 700);

    let mut overridden = AppConfig::default();
    let vars = [
        ("TOUCHSTONE_LLM_MODEL", "中文主力MoE-日常对话/Agent"),
        ("TOUCHSTONE_RAG_EMBED_MODEL", "bge-m3"),
    ];
    apply_env_overrides(&mut overridden, |name| {
        vars.iter()
            .find(|(key, _)| *key == name)
            .map(|(_, value)| value.to_string())
    });
    assert_eq!(overridden.llm_model, "中文主力MoE-日常对话/Agent");
    assert_eq!(overridden.rag_embed_model, "bge-m3");
}

#[test]
fn rag_index_parameters_validate_ranges_and_relations() {
    let mut config = AppConfig::default();
    assert!(validate_config(&config).is_ok());

    config.rag_chunk_max_chars = 199;
    assert!(validate_config(&config).is_err());
    config.rag_chunk_max_chars = 700;

    config.rag_chunk_min_chars = 800;
    assert!(validate_config(&config).is_err());
    config.rag_chunk_min_chars = 150;

    config.rag_chunk_overlap = 701;
    assert!(validate_config(&config).is_err());
    config.rag_chunk_overlap = 110;

    config.rag_section_max_chars = 699;
    assert!(validate_config(&config).is_err());
    config.rag_section_max_chars = 1800;

    config.rag_embed_model = "   ".to_string();
    assert!(validate_config(&config).is_err());
}

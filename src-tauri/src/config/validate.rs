//! 配置字段校验与归一化（从 config.rs 拆出，保持单文件 ≤ 600 行）。
use super::{
    AppConfig, ASSISTANT_MEMORY_MODES, IMAGE_ENGINES, IMAGE_SIZES, MINERU_MODES, MINERU_OCR_MODES,
    MINERU_TIERS, PDF_ENGINES, RAG_CONTEXTUAL_MODES, RAG_ENGINES, RAG_SELF_CHECK_MODES,
    TTS_FORMATS,
};
use crate::error::{AppError, ErrorCode};
use std::path::PathBuf;

pub fn validate_pdf_engine(value: &str) -> Result<(), AppError> {
    if PDF_ENGINES.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        ErrorCode::ConfigInvalid,
        format!("pdf_engine must be one of builtin/mineru/auto, got {value}"),
    ))
}

pub fn validate_image_engine(value: &str) -> Result<(), AppError> {
    if IMAGE_ENGINES.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        ErrorCode::ConfigInvalid,
        format!("image_engine must be one of builtin/mineru/auto, got {value}"),
    ))
}

pub fn validate_mineru_tier(value: &str) -> Result<(), AppError> {
    if MINERU_TIERS.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        ErrorCode::ConfigInvalid,
        format!("mineru_tier must be one of flash/basic/standard/advanced, got {value}"),
    ))
}

pub fn validate_mineru_ocr_mode(value: &str) -> Result<(), AppError> {
    if MINERU_OCR_MODES.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        ErrorCode::ConfigInvalid,
        format!("mineru_ocr_mode must be one of auto/txt/ocr, got {value}"),
    ))
}

pub fn validate_rag_engine(value: &str) -> Result<(), AppError> {
    if RAG_ENGINES.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        ErrorCode::ConfigInvalid,
        format!("rag_engine must be one of builtin/external/off, got {value}"),
    ))
}

pub fn validate_rag_contextual(value: &str) -> Result<(), AppError> {
    if RAG_CONTEXTUAL_MODES.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        ErrorCode::ConfigInvalid,
        format!("rag_contextual must be one of off/deterministic/model, got {value}"),
    ))
}

pub fn validate_assistant_memory(value: &str) -> Result<(), AppError> {
    if ASSISTANT_MEMORY_MODES.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        ErrorCode::ConfigInvalid,
        format!("assistant_memory must be one of off/keyword/vector, got {value}"),
    ))
}

pub fn validate_rag_self_check(value: &str) -> Result<(), AppError> {
    if RAG_SELF_CHECK_MODES.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        ErrorCode::ConfigInvalid,
        format!("rag_self_check must be one of off/advisory/blocking, got {value}"),
    ))
}

pub fn validate_mineru_mode(value: &str) -> Result<(), AppError> {
    if MINERU_MODES.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        ErrorCode::ConfigInvalid,
        format!("mineru_mode must be one of local/official, got {value}"),
    ))
}

pub fn validate_image_size(value: &str) -> Result<(), AppError> {
    if IMAGE_SIZES.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        ErrorCode::ConfigInvalid,
        format!("image_size is not in the allowed list, got {value}"),
    ))
}

pub fn validate_tts_format(value: &str) -> Result<(), AppError> {
    if TTS_FORMATS.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        ErrorCode::ConfigInvalid,
        format!("tts_format must be one of mp3/wav/opus/aac/flac/pcm, got {value}"),
    ))
}

fn validate_text(field: &str, value: &str, required: bool) -> Result<(), AppError> {
    if required && value.trim().is_empty() {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            format!("{field} must not be empty"),
        ));
    }
    if value.chars().any(char::is_control) {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            format!("{field} contains illegal control characters"),
        ));
    }
    Ok(())
}

fn validate_url(field: &str, value: &str) -> Result<(), AppError> {
    validate_text(field, value, true)?;
    if !(value.starts_with("http://") || value.starts_with("https://")) || value.contains(' ') {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            format!("{field} must be an http(s) URL"),
        ));
    }
    Ok(())
}

pub fn normalize_config(config: &mut AppConfig) -> Result<(), AppError> {
    let fields = [
        &mut config.workspace,
        &mut config.rag_url,
        &mut config.llm_url,
        &mut config.anythingllm_url,
        &mut config.rag_workspace,
        &mut config.pdf_engine,
        &mut config.image_engine,
        &mut config.mineru_bin,
        &mut config.mineru_tier,
        &mut config.mineru_ocr_mode,
        &mut config.mineru_mode,
        &mut config.rag_tools_dir,
        &mut config.rag_python,
        &mut config.llm_model,
        &mut config.rag_embed_model,
        &mut config.rag_engine,
        &mut config.rag_rerank_model,
        &mut config.rag_contextual,
        &mut config.assistant_memory,
        &mut config.rag_self_check,
        &mut config.image_url,
        &mut config.image_model,
        &mut config.image_size,
        &mut config.tts_url,
        &mut config.tts_model,
        &mut config.tts_voice,
        &mut config.tts_format,
        &mut config.stt_url,
        &mut config.stt_model,
        &mut config.route_chat_model,
        &mut config.route_writing_model,
        &mut config.route_translate_model,
    ];
    for field in fields {
        *field = field.trim().to_string();
    }
    Ok(())
}

pub fn validate_config(config: &AppConfig) -> Result<(), AppError> {
    validate_text("workspace", &config.workspace, true)?;
    validate_url("rag_url", &config.rag_url)?;
    validate_url("llm_url", &config.llm_url)?;
    validate_url("anythingllm_url", &config.anythingllm_url)?;
    validate_text("rag_workspace", &config.rag_workspace, true)?;
    validate_text("rag_python", &config.rag_python, true)?;
    validate_text("rag_tools_dir", &config.rag_tools_dir, false)?;
    validate_text("llm_model", &config.llm_model, false)?;
    validate_text("rag_embed_model", &config.rag_embed_model, true)?;
    validate_rag_engine(&config.rag_engine)?;
    if !(1..=50).contains(&config.rag_topn) {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            "rag_topn must be between 1 and 50",
        ));
    }
    if !(1..=200).contains(&config.rag_pool) {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            "rag_pool must be between 1 and 200",
        ));
    }
    if !config.rag_min_score.is_finite() || !(0.0..=1.0).contains(&config.rag_min_score) {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            "rag_min_score must be between 0 and 1",
        ));
    }
    validate_text("rag_rerank_model", &config.rag_rerank_model, true)?;
    validate_rag_contextual(&config.rag_contextual)?;
    validate_assistant_memory(&config.assistant_memory)?;
    validate_rag_self_check(&config.rag_self_check)?;
    if !(200..=4000).contains(&config.rag_chunk_max_chars) {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            "rag_chunk_max_chars must be between 200 and 4000",
        ));
    }
    if !(20..=2000).contains(&config.rag_chunk_min_chars)
        || config.rag_chunk_min_chars > config.rag_chunk_max_chars
    {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            "rag_chunk_min_chars must be between 20 and 2000 and no greater than rag_chunk_max_chars",
        ));
    }
    if config.rag_chunk_overlap > 1000 || config.rag_chunk_overlap > config.rag_chunk_max_chars {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            "rag_chunk_overlap must be between 0 and 1000 and no greater than rag_chunk_max_chars",
        ));
    }
    if !(400..=8000).contains(&config.rag_section_max_chars)
        || config.rag_section_max_chars < config.rag_chunk_max_chars
    {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            "rag_section_max_chars must be between 400 and 8000 and no less than rag_chunk_max_chars",
        ));
    }
    validate_text("mineru_bin", &config.mineru_bin, false)?;
    if !config.mineru_bin.is_empty() && !PathBuf::from(&config.mineru_bin).is_absolute() {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            "mineru_bin must be an absolute path or empty",
        ));
    }
    validate_pdf_engine(&config.pdf_engine)?;
    validate_image_engine(&config.image_engine)?;
    validate_mineru_tier(&config.mineru_tier)?;
    validate_mineru_ocr_mode(&config.mineru_ocr_mode)?;
    validate_mineru_mode(&config.mineru_mode)?;
    if config.mineru_mode == "official" && !config.mineru_upload_consent {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            "Official MinerU API requires explicit confirmation to upload documents to mineru.net",
        ));
    }
    if !config.image_url.trim().is_empty() {
        validate_url("image_url", &config.image_url)?;
    }
    if !config.tts_url.trim().is_empty() {
        validate_url("tts_url", &config.tts_url)?;
    }
    validate_text("image_model", &config.image_model, false)?;
    validate_image_size(&config.image_size)?;
    if !(1..=4).contains(&config.image_count) {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            "image_count must be between 1 and 4",
        ));
    }
    if !(10_000..=300_000).contains(&config.image_timeout_ms) {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            "image_timeout_ms must be between 10000 and 300000",
        ));
    }
    validate_text("tts_model", &config.tts_model, false)?;
    validate_text("tts_voice", &config.tts_voice, true)?;
    if !config.tts_speed.is_finite() || !(0.25..=4.0).contains(&config.tts_speed) {
        return Err(AppError::new(
            ErrorCode::ConfigInvalid,
            "tts_speed must be between 0.25 and 4.0",
        ));
    }
    validate_tts_format(&config.tts_format)?;
    if !config.stt_url.trim().is_empty() {
        validate_url("stt_url", &config.stt_url)?;
    }
    validate_text("stt_model", &config.stt_model, false)?;
    validate_text("route_chat_model", &config.route_chat_model, false)?;
    validate_text("route_writing_model", &config.route_writing_model, false)?;
    validate_text(
        "route_translate_model",
        &config.route_translate_model,
        false,
    )?;
    Ok(())
}

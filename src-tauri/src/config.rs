use crate::error::AppError;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

mod render;
pub use render::{apply_env_overrides, default_config_text};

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
    /// MinerU 运行方式：local（本机解析）/ official（mineru-kit --remote 官方 API）。
    #[serde(default = "default_mineru_mode")]
    pub mineru_mode: String,
    /// 官方 API 需要显式授权上传文档到 mineru.net，默认关闭。
    #[serde(default)]
    pub mineru_upload_consent: bool,
    /// 索引重建脚本（index_build.py）所在目录；空串表示未配置，发布重建时由守卫提示配置。
    #[serde(default)]
    pub rag_tools_dir: String,
    /// 调用索引重建的 Python 解释器；默认 python3。
    #[serde(default = "default_rag_python")]
    pub rag_python: String,
    /// oMLX 模型名；空串表示自动从 /v1/models 选择首个对话模型。
    #[serde(default)]
    pub llm_model: String,
    /// RAG 索引嵌入模型（AnythingLLM 兼容索引参数）。
    #[serde(default = "default_rag_embed_model")]
    pub rag_embed_model: String,
    /// 切块最大字符数。
    #[serde(default = "default_rag_chunk_max_chars")]
    pub rag_chunk_max_chars: u32,
    /// 切块最小字符数。
    #[serde(default = "default_rag_chunk_min_chars")]
    pub rag_chunk_min_chars: u32,
    /// 切块重叠字符数。
    #[serde(default = "default_rag_chunk_overlap")]
    pub rag_chunk_overlap: u32,
    /// 分段最大字符数。
    #[serde(default = "default_rag_section_max_chars")]
    pub rag_section_max_chars: u32,
    /// 检索引擎档位：builtin（默认，内置）/ external（过渡期 RAG2 桥）/ off（关闭检索）。
    #[serde(default = "default_rag_engine")]
    pub rag_engine: String,
    /// 检索返回块数上限。
    #[serde(default = "default_rag_topn")]
    pub rag_topn: u32,
    /// 每路召回的候选池大小。
    #[serde(default = "default_rag_pool")]
    pub rag_pool: u32,
    /// 相关度阈值；0 表示不启用。
    #[serde(default)]
    pub rag_min_score: f64,
    /// 是否启用重排（默认关闭；失败自动回退 RRF）。
    #[serde(default)]
    pub rag_rerank: bool,
    /// 重排模型名。
    #[serde(default = "default_rag_rerank_model")]
    pub rag_rerank_model: String,
    /// 图像生成服务地址；空串表示跟随 llm_url。
    #[serde(default)]
    pub image_url: String,
    /// 图像生成模型；空串表示从服务模型列表自动选择图像模型。
    #[serde(default)]
    pub image_model: String,
    /// 默认图像尺寸/比例。
    #[serde(default = "default_image_size")]
    pub image_size: String,
    /// 每次生成的图片数量（1–4）。
    #[serde(default = "default_image_count")]
    pub image_count: u32,
    /// 图像生成请求超时（毫秒，10s–300s）。
    #[serde(default = "default_image_timeout_ms")]
    pub image_timeout_ms: u32,
    /// 语音合成服务地址；空串表示跟随 llm_url。
    #[serde(default)]
    pub tts_url: String,
    /// 语音合成模型；空串表示从服务模型列表自动选择语音模型。
    #[serde(default)]
    pub tts_model: String,
    /// 默认音色。
    #[serde(default = "default_tts_voice")]
    pub tts_voice: String,
    /// 默认语速（0.25–4.0）。
    #[serde(default = "default_tts_speed")]
    pub tts_speed: f64,
    /// 默认输出格式：mp3 / wav / opus / aac / flac / pcm。
    #[serde(default = "default_tts_format")]
    pub tts_format: String,
    /// 语音转写（STT）服务地址；空串表示依次跟随 tts_url、llm_url。
    #[serde(default)]
    pub stt_url: String,
    /// 语音转写模型；空串表示从服务模型列表自动选择转写模型。
    #[serde(default)]
    pub stt_model: String,
    /// 模型路由：对话模型；空串表示跟随默认模型。
    #[serde(default)]
    pub route_chat_model: String,
    /// 模型路由：写作模型；空串表示跟随默认模型。
    #[serde(default)]
    pub route_writing_model: String,
    /// 模型路由：翻译模型；空串表示跟随默认模型。
    #[serde(default)]
    pub route_translate_model: String,
}

pub const PDF_ENGINES: [&str; 3] = ["builtin", "mineru", "auto"];
pub const MINERU_TIERS: [&str; 4] = ["flash", "basic", "standard", "advanced"];
pub const MINERU_OCR_MODES: [&str; 3] = ["auto", "txt", "ocr"];
pub const MINERU_MODES: [&str; 2] = ["local", "official"];
pub const RAG_ENGINES: [&str; 3] = ["builtin", "external", "off"];
pub const IMAGE_SIZES: [&str; 8] = [
    "auto",
    "256x256",
    "512x512",
    "1024x1024",
    "1024x1536",
    "1536x1024",
    "1792x1024",
    "1024x1792",
];
pub const TTS_FORMATS: [&str; 6] = ["mp3", "wav", "opus", "aac", "flac", "pcm"];

fn default_pdf_engine() -> String {
    "builtin".to_string()
}

fn default_mineru_tier() -> String {
    "standard".to_string()
}

fn default_mineru_ocr_mode() -> String {
    "ocr".to_string()
}

fn default_mineru_mode() -> String {
    "local".to_string()
}

fn default_rag_python() -> String {
    "python3".to_string()
}

fn default_rag_embed_model() -> String {
    "bge-m3-mlx-4bit".to_string()
}

fn default_rag_chunk_max_chars() -> u32 {
    700
}

fn default_rag_chunk_min_chars() -> u32 {
    150
}

fn default_rag_chunk_overlap() -> u32 {
    110
}

fn default_rag_section_max_chars() -> u32 {
    1800
}

fn default_rag_engine() -> String {
    "builtin".to_string()
}

fn default_rag_topn() -> u32 {
    8
}

fn default_rag_pool() -> u32 {
    40
}

fn default_rag_rerank_model() -> String {
    "bge-reranker-v2-m3".to_string()
}

fn default_image_size() -> String {
    "1024x1024".to_string()
}

fn default_image_count() -> u32 {
    1
}

fn default_image_timeout_ms() -> u32 {
    120_000
}

fn default_tts_voice() -> String {
    "alloy".to_string()
}

fn default_tts_speed() -> f64 {
    1.0
}

fn default_tts_format() -> String {
    "mp3".to_string()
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
            mineru_mode: default_mineru_mode(),
            mineru_upload_consent: false,
            rag_tools_dir: String::new(),
            rag_python: default_rag_python(),
            llm_model: String::new(),
            rag_embed_model: default_rag_embed_model(),
            rag_chunk_max_chars: default_rag_chunk_max_chars(),
            rag_chunk_min_chars: default_rag_chunk_min_chars(),
            rag_chunk_overlap: default_rag_chunk_overlap(),
            rag_section_max_chars: default_rag_section_max_chars(),
            rag_engine: default_rag_engine(),
            rag_topn: default_rag_topn(),
            rag_pool: default_rag_pool(),
            rag_min_score: 0.0,
            rag_rerank: false,
            rag_rerank_model: default_rag_rerank_model(),
            image_url: String::new(),
            image_model: String::new(),
            image_size: default_image_size(),
            image_count: default_image_count(),
            image_timeout_ms: default_image_timeout_ms(),
            tts_url: String::new(),
            tts_model: String::new(),
            tts_voice: default_tts_voice(),
            tts_speed: default_tts_speed(),
            tts_format: default_tts_format(),
            stt_url: String::new(),
            stt_model: String::new(),
            route_chat_model: String::new(),
            route_writing_model: String::new(),
            route_translate_model: String::new(),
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

pub fn validate_rag_engine(value: &str) -> Result<(), AppError> {
    if RAG_ENGINES.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        "CONFIG_INVALID",
        format!("rag_engine 只能是 builtin/external/off，当前为 {value}"),
    ))
}

pub fn validate_mineru_mode(value: &str) -> Result<(), AppError> {
    if MINERU_MODES.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        "CONFIG_INVALID",
        format!("mineru_mode 只能是 local/official，当前为 {value}"),
    ))
}

pub fn validate_image_size(value: &str) -> Result<(), AppError> {
    if IMAGE_SIZES.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        "CONFIG_INVALID",
        format!("image_size 不在允许列表内，当前为 {value}"),
    ))
}

pub fn validate_tts_format(value: &str) -> Result<(), AppError> {
    if TTS_FORMATS.contains(&value) {
        return Ok(());
    }
    Err(AppError::new(
        "CONFIG_INVALID",
        format!("tts_format 只能是 mp3/wav/opus/aac/flac/pcm，当前为 {value}"),
    ))
}

fn validate_text(field: &str, value: &str, required: bool) -> Result<(), AppError> {
    if required && value.trim().is_empty() {
        return Err(AppError::new("CONFIG_INVALID", format!("{field} 不能为空")));
    }
    if value.chars().any(char::is_control) {
        return Err(AppError::new(
            "CONFIG_INVALID",
            format!("{field} 含有非法控制字符"),
        ));
    }
    Ok(())
}

fn validate_url(field: &str, value: &str) -> Result<(), AppError> {
    validate_text(field, value, true)?;
    if !(value.starts_with("http://") || value.starts_with("https://")) || value.contains(' ') {
        return Err(AppError::new(
            "CONFIG_INVALID",
            format!("{field} 必须是 http(s) 地址"),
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
        return Err(AppError::new("CONFIG_INVALID", "rag_topn 必须在 1–50 之间"));
    }
    if !(1..=200).contains(&config.rag_pool) {
        return Err(AppError::new(
            "CONFIG_INVALID",
            "rag_pool 必须在 1–200 之间",
        ));
    }
    if !config.rag_min_score.is_finite() || !(0.0..=1.0).contains(&config.rag_min_score) {
        return Err(AppError::new(
            "CONFIG_INVALID",
            "rag_min_score 必须在 0–1 之间",
        ));
    }
    validate_text("rag_rerank_model", &config.rag_rerank_model, true)?;
    if !(200..=4000).contains(&config.rag_chunk_max_chars) {
        return Err(AppError::new(
            "CONFIG_INVALID",
            "rag_chunk_max_chars 必须在 200–4000 之间",
        ));
    }
    if !(20..=2000).contains(&config.rag_chunk_min_chars)
        || config.rag_chunk_min_chars > config.rag_chunk_max_chars
    {
        return Err(AppError::new(
            "CONFIG_INVALID",
            "rag_chunk_min_chars 必须在 20–2000 之间且不大于 rag_chunk_max_chars",
        ));
    }
    if config.rag_chunk_overlap > 1000 || config.rag_chunk_overlap > config.rag_chunk_max_chars {
        return Err(AppError::new(
            "CONFIG_INVALID",
            "rag_chunk_overlap 必须在 0–1000 之间且不大于 rag_chunk_max_chars",
        ));
    }
    if !(400..=8000).contains(&config.rag_section_max_chars)
        || config.rag_section_max_chars < config.rag_chunk_max_chars
    {
        return Err(AppError::new(
            "CONFIG_INVALID",
            "rag_section_max_chars 必须在 400–8000 之间且不小于 rag_chunk_max_chars",
        ));
    }
    validate_text("mineru_bin", &config.mineru_bin, false)?;
    if !config.mineru_bin.is_empty() && !PathBuf::from(&config.mineru_bin).is_absolute() {
        return Err(AppError::new(
            "CONFIG_INVALID",
            "mineru_bin 必须是绝对路径或留空",
        ));
    }
    validate_pdf_engine(&config.pdf_engine)?;
    validate_mineru_tier(&config.mineru_tier)?;
    validate_mineru_ocr_mode(&config.mineru_ocr_mode)?;
    validate_mineru_mode(&config.mineru_mode)?;
    if config.mineru_mode == "official" && !config.mineru_upload_consent {
        return Err(AppError::new(
            "CONFIG_INVALID",
            "官方 MinerU API 需要显式确认将文档上传到 mineru.net",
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
            "CONFIG_INVALID",
            "image_count 必须在 1–4 之间",
        ));
    }
    if !(10_000..=300_000).contains(&config.image_timeout_ms) {
        return Err(AppError::new(
            "CONFIG_INVALID",
            "image_timeout_ms 必须在 10000–300000 之间",
        ));
    }
    validate_text("tts_model", &config.tts_model, false)?;
    validate_text("tts_voice", &config.tts_voice, true)?;
    if !config.tts_speed.is_finite() || !(0.25..=4.0).contains(&config.tts_speed) {
        return Err(AppError::new(
            "CONFIG_INVALID",
            "tts_speed 必须在 0.25–4.0 之间",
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
    validate_mineru_mode(&config.mineru_mode)?;
    Ok((config, path))
}

#[cfg(test)]
mod tests;

#[cfg(test)]
mod m5_tests;

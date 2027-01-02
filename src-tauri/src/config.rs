use serde::{Deserialize, Serialize};
use std::path::PathBuf;

mod files;
mod render;
pub use files::{config_dir, config_path, load_or_create};
pub use render::{apply_env_overrides, default_config_text};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub workspace: String,
    pub rag_url: String,
    pub llm_url: String,
    #[serde(default = "render::default_anythingllm_url")]
    pub anythingllm_url: String,
    #[serde(default = "render::default_rag_workspace")]
    pub rag_workspace: String,
    /// PDF 解析引擎：builtin / mineru / auto（ADR 0012）。
    #[serde(default = "default_pdf_engine")]
    pub pdf_engine: String,
    /// 图片文档引擎：builtin（macOS Vision）/ mineru / auto（ADR 0083）。
    #[serde(default = "default_image_engine")]
    pub image_engine: String,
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
    /// 跨语言检索：非中文问句并跑一条中文子查询（英文实验期设置项，默认关闭）。
    #[serde(default)]
    pub rag_cross_lingual: bool,
    /// 上下文检索：off / deterministic / model（ADR 0051）。
    #[serde(default = "default_rag_contextual")]
    pub rag_contextual: String,
    /// 本地隐私网关：对外发送前遮蔽敏感形态串。
    #[serde(default)]
    pub privacy_redact: bool,
    /// 长期回忆召回：off / keyword / vector。
    #[serde(default = "default_assistant_memory")]
    pub assistant_memory: String,
    /// 引用核验：off / advisory / blocking。
    #[serde(default = "default_rag_self_check")]
    pub rag_self_check: String,
    /// 受控工具调用（内置只读工具），默认关闭。
    #[serde(default)]
    pub agent_tools: bool,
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
pub const IMAGE_ENGINES: [&str; 3] = ["builtin", "mineru", "auto"];
pub const MINERU_TIERS: [&str; 4] = ["flash", "basic", "standard", "advanced"];
pub const MINERU_OCR_MODES: [&str; 3] = ["auto", "txt", "ocr"];
pub const MINERU_MODES: [&str; 2] = ["local", "official"];
pub const RAG_ENGINES: [&str; 3] = ["builtin", "external", "off"];
pub const RAG_CONTEXTUAL_MODES: [&str; 3] = ["off", "deterministic", "model"];
pub const ASSISTANT_MEMORY_MODES: [&str; 3] = ["off", "keyword", "vector"];
pub const RAG_SELF_CHECK_MODES: [&str; 3] = ["off", "advisory", "blocking"];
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

fn default_image_engine() -> String {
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

fn default_rag_contextual() -> String {
    "off".to_string()
}

fn default_assistant_memory() -> String {
    "keyword".to_string()
}

fn default_rag_self_check() -> String {
    "off".to_string()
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
            image_engine: default_image_engine(),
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
            rag_cross_lingual: false,
            rag_contextual: default_rag_contextual(),
            privacy_redact: false,
            assistant_memory: default_assistant_memory(),
            rag_self_check: default_rag_self_check(),
            agent_tools: false,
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

mod validate;
pub use validate::{normalize_config, validate_config, validate_mineru_mode};

#[cfg(test)]
mod tests;

#[cfg(test)]
mod m5_tests;

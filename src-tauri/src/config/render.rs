//! `config.toml` 的默认文本渲染与环境变量覆盖（从 config.rs 拆出，保持单文件 ≤ 600 行）。
use super::AppConfig;
use crate::error::AppError;

pub(super) fn default_anythingllm_url() -> String {
    "http://127.0.0.1:3001".to_string()
}

pub(super) fn default_rag_workspace() -> String {
    "rag2".to_string()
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
         # 图片文档引擎：builtin（macOS Vision 原生 OCR）/ mineru（强制外部）/ auto（探测通过才用外部）。\n\
         image_engine = {}\n\
         # MinerU 可执行文件绝对路径；留空表示按 PATH 探测 mineru-kit / mineru。\n\
         mineru_bin = {}\n\
         # MinerU 解析档位：flash / basic / standard / advanced；默认 standard。\n\
         mineru_tier = {}\n\
         # MinerU OCR 模式：auto（自动）/ txt（文本层优先）/ ocr（强制 OCR）；默认 ocr。\n\
         mineru_ocr_mode = {}\n\
         # MinerU 运行方式：local（本机解析）/ official（mineru-kit --remote 官方 API）。\n\
         # 官方 API 需要显式授权上传文档到 mineru.net；不授权不会上传。\n\
         mineru_mode = {}\n\
         mineru_upload_consent = {}\n\
         # 索引重建脚本 index_build.py 所在目录；留空表示未配置，发布重建会提示设置 rag_tools_dir 或 TOUCHSTONE_RAG_TOOLS。\n\
         rag_tools_dir = {}\n\
         # 调用索引重建的 Python 解释器；默认 python3。\n\
         rag_python = {}\n\
         # oMLX 模型名；留空自动从 /v1/models 选择首个可用对话模型，也可手动填写。\n\
         llm_model = {}\n\
         # AnythingLLM 兼容的索引构建参数（RAG2 index_build.py）；默认值为推荐配置，可按需手动修改。\n\
         rag_embed_model = {}\n\
         rag_chunk_max_chars = {}\n\
         rag_chunk_min_chars = {}\n\
         rag_chunk_overlap = {}\n\
         rag_section_max_chars = {}\n\
         # 检索引擎：builtin（默认，内置）/ external（过渡期 RAG2 桥）/ off（关闭检索）。\n\
         rag_engine = {}\n\
         rag_topn = {}\n\
         rag_pool = {}\n\
         rag_min_score = {}\n\
         rag_rerank = {}\n\
         rag_rerank_model = {}\n\
         # 跨语言检索：非中文问句并跑一条中文子查询（英文实验期设置项）；默认关闭。\n\
         rag_cross_lingual = {}\n\
         # 上下文检索：off（默认）/ deterministic / model（失败自动降级）；改变会触发全量重建。\n\
         rag_contextual = {}\n\
         # 本地隐私网关：对外发送前遮蔽邮箱/手机号/IPv4/密钥形态串；默认关闭。\n\
         privacy_redact = {}\n\
         # 长期回忆召回：off / keyword（默认）/ vector（失败回退关键词）。\n\
         assistant_memory = {}\n\
         # 引用核验：off（默认）/ advisory / blocking。\n\
         rag_self_check = {}\n\
         # 受控工具调用（只开放内置只读工具）；默认关闭。\n\
         agent_tools = {}\n\
         # 图像生成：OpenAI 兼容服务；image_url 留空表示跟随 llm_url，API Key 存 secrets.json。\n\
         image_url = {}\n\
         image_model = {}\n\
         image_size = {}\n\
         image_count = {}\n\
         image_timeout_ms = {}\n\
         # 语音合成：OpenAI 兼容 /v1/audio/speech；tts_url 留空表示跟随 llm_url。\n\
         tts_url = {}\n\
         tts_model = {}\n\
         tts_voice = {}\n\
         tts_speed = {}\n\
         tts_format = {}\n\
         # 语音转写：OpenAI 兼容 /v1/audio/transcriptions；stt_url 留空依次跟随 tts_url、llm_url。\n\
         stt_url = {}\n\
         stt_model = {}\n\
         # 模型路由：留空表示跟随默认模型 llm_model。\n\
         route_chat_model = {}\n\
         route_writing_model = {}\n\
         route_translate_model = {}\n",
        text(&config.workspace),
        text(&config.rag_url),
        text(&config.llm_url),
        text(&config.anythingllm_url),
        text(&config.rag_workspace),
        text(&config.pdf_engine),
        text(&config.image_engine),
        text(&config.mineru_bin),
        text(&config.mineru_tier),
        text(&config.mineru_ocr_mode),
        text(&config.mineru_mode),
        config.mineru_upload_consent,
        text(&config.rag_tools_dir),
        text(&config.rag_python),
        text(&config.llm_model),
        text(&config.rag_embed_model),
        config.rag_chunk_max_chars,
        config.rag_chunk_min_chars,
        config.rag_chunk_overlap,
        config.rag_section_max_chars,
        text(&config.rag_engine),
        config.rag_topn,
        config.rag_pool,
        config.rag_min_score,
        config.rag_rerank,
        text(&config.rag_rerank_model),
        config.rag_cross_lingual,
        text(&config.rag_contextual),
        config.privacy_redact,
        text(&config.assistant_memory),
        text(&config.rag_self_check),
        config.agent_tools,
        text(&config.image_url),
        text(&config.image_model),
        text(&config.image_size),
        config.image_count,
        config.image_timeout_ms,
        text(&config.tts_url),
        text(&config.tts_model),
        text(&config.tts_voice),
        config.tts_speed,
        text(&config.tts_format),
        text(&config.stt_url),
        text(&config.stt_model),
        text(&config.route_chat_model),
        text(&config.route_writing_model),
        text(&config.route_translate_model),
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
    override_value(&mut config.image_engine, "TOUCHSTONE_IMAGE_ENGINE", &lookup);
    override_value(&mut config.mineru_bin, "TOUCHSTONE_MINERU_BIN", &lookup);
    override_value(&mut config.mineru_tier, "TOUCHSTONE_MINERU_TIER", &lookup);
    override_value(
        &mut config.mineru_ocr_mode,
        "TOUCHSTONE_MINERU_OCR_MODE",
        &lookup,
    );
    override_value(&mut config.mineru_mode, "TOUCHSTONE_MINERU_MODE", &lookup);
    override_value(&mut config.rag_tools_dir, "TOUCHSTONE_RAG_TOOLS", &lookup);
    override_value(&mut config.rag_python, "TOUCHSTONE_PYTHON", &lookup);
    override_value(&mut config.llm_model, "TOUCHSTONE_LLM_MODEL", &lookup);
    override_value(
        &mut config.rag_embed_model,
        "TOUCHSTONE_RAG_EMBED_MODEL",
        &lookup,
    );
    override_value(&mut config.rag_engine, "TOUCHSTONE_RAG_ENGINE", &lookup);
    override_value(
        &mut config.rag_rerank_model,
        "TOUCHSTONE_RAG_RERANK_MODEL",
        &lookup,
    );
    override_value(
        &mut config.rag_contextual,
        "TOUCHSTONE_RAG_CONTEXTUAL",
        &lookup,
    );
    override_value(
        &mut config.assistant_memory,
        "TOUCHSTONE_ASSISTANT_MEMORY",
        &lookup,
    );
    override_value(
        &mut config.rag_self_check,
        "TOUCHSTONE_RAG_SELF_CHECK",
        &lookup,
    );
    override_value(&mut config.image_url, "TOUCHSTONE_IMAGE_URL", &lookup);
    override_value(&mut config.tts_url, "TOUCHSTONE_TTS_URL", &lookup);
    override_value(&mut config.image_model, "TOUCHSTONE_IMAGE_MODEL", &lookup);
    override_value(&mut config.tts_model, "TOUCHSTONE_TTS_MODEL", &lookup);
    override_value(&mut config.stt_url, "TOUCHSTONE_STT_URL", &lookup);
    override_value(&mut config.stt_model, "TOUCHSTONE_STT_MODEL", &lookup);
}

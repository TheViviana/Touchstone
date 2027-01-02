import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { toTouchstoneError } from '@kernel';
import type { AppConfigStore, AppConfigValues } from '@ports';
import { LEGACY_ENDPOINTS } from './app-config';
import { normalizeMineruOcrMode, normalizeMineruTier, normalizePdfEngineMode } from './pdf-engines';
import type { InvokeFn } from './fs';

/**
 * 设置页的完整默认值。与服务地址、检索参数相关的项直接引用 `LEGACY_ENDPOINTS`，
 * 避免同一默认值在两条配置解析路径上各写一份、改一处漏一处。
 */
export const DEFAULT_CONFIG: AppConfigValues = {
  workspace: '',
  ragUrl: LEGACY_ENDPOINTS.ragUrl,
  llmUrl: LEGACY_ENDPOINTS.llmUrl,
  anythingllmUrl: 'http://127.0.0.1:3001',
  ragWorkspace: 'rag2',
  pdfEngine: 'builtin',
  imageEngine: 'builtin',
  mineruBin: '',
  mineruTier: 'standard',
  mineruOcrMode: 'ocr',
  mineruMode: 'local',
  mineruUploadConsent: false,
  ragToolsDir: LEGACY_ENDPOINTS.ragToolsDir,
  ragPython: LEGACY_ENDPOINTS.ragPython,
  llmModel: LEGACY_ENDPOINTS.llmModel,
  ragEmbedModel: LEGACY_ENDPOINTS.ragEmbedModel,
  ragChunkMaxChars: LEGACY_ENDPOINTS.ragChunkMaxChars,
  ragChunkMinChars: LEGACY_ENDPOINTS.ragChunkMinChars,
  ragChunkOverlap: LEGACY_ENDPOINTS.ragChunkOverlap,
  ragSectionMaxChars: LEGACY_ENDPOINTS.ragSectionMaxChars,
  ragEngine: LEGACY_ENDPOINTS.ragEngine,
  ragTopn: LEGACY_ENDPOINTS.ragTopn,
  ragPool: LEGACY_ENDPOINTS.ragPool,
  ragMinScore: LEGACY_ENDPOINTS.ragMinScore,
  ragRerank: LEGACY_ENDPOINTS.ragRerank,
  ragRerankModel: LEGACY_ENDPOINTS.ragRerankModel,
  ragCrossLingual: LEGACY_ENDPOINTS.ragCrossLingual,
  ragContextual: LEGACY_ENDPOINTS.ragContextual,
  privacyRedact: LEGACY_ENDPOINTS.privacyRedact,
  assistantMemory: LEGACY_ENDPOINTS.assistantMemory,
  ragSelfCheck: LEGACY_ENDPOINTS.ragSelfCheck,
  agentTools: LEGACY_ENDPOINTS.agentTools,
  routeChatModel: LEGACY_ENDPOINTS.routeChatModel,
  routeWritingModel: LEGACY_ENDPOINTS.routeWritingModel,
  routeTranslateModel: LEGACY_ENDPOINTS.routeTranslateModel,
  imageUrl: '',
  imageModel: '',
  imageSize: '1024x1024',
  imageCount: 1,
  imageTimeoutMs: 120000,
  ttsUrl: '',
  ttsModel: '',
  ttsVoice: 'alloy',
  ttsSpeed: 1,
  ttsFormat: 'mp3',
  sttUrl: '',
  sttModel: '',
};

function text(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function mineruMode(value: unknown): AppConfigValues['mineruMode'] {
  return value === 'official' ? 'official' : 'local';
}

function ragEngine(value: unknown): AppConfigValues['ragEngine'] {
  return value === 'external' || value === 'off' ? value : 'builtin';
}

function ragContextual(value: unknown): AppConfigValues['ragContextual'] {
  return value === 'deterministic' || value === 'model' ? value : 'off';
}

function assistantMemory(value: unknown): AppConfigValues['assistantMemory'] {
  return value === 'off' || value === 'vector' ? value : 'keyword';
}

function ragSelfCheck(value: unknown): AppConfigValues['ragSelfCheck'] {
  return value === 'advisory' || value === 'blocking' ? value : 'off';
}

function nonNegativeNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function positiveInt(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.trunc(value)
    : fallback;
}

/** config_load/config_save 的 snake_case 负载 ↔ 界面层的 camelCase 配置。 */
export function configFromPayload(payload: unknown): AppConfigValues {
  const raw = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  return {
    workspace: text(raw.workspace, DEFAULT_CONFIG.workspace),
    ragUrl: text(raw.rag_url, DEFAULT_CONFIG.ragUrl),
    llmUrl: text(raw.llm_url, DEFAULT_CONFIG.llmUrl),
    anythingllmUrl: text(raw.anythingllm_url, DEFAULT_CONFIG.anythingllmUrl),
    ragWorkspace: text(raw.rag_workspace, DEFAULT_CONFIG.ragWorkspace),
    pdfEngine: normalizePdfEngineMode(raw.pdf_engine),
    imageEngine: normalizePdfEngineMode(raw.image_engine),
    mineruBin: text(raw.mineru_bin, DEFAULT_CONFIG.mineruBin),
    mineruTier: normalizeMineruTier(raw.mineru_tier),
    mineruOcrMode: normalizeMineruOcrMode(raw.mineru_ocr_mode),
    mineruMode: mineruMode(raw.mineru_mode),
    mineruUploadConsent: raw.mineru_upload_consent === true,
    ragToolsDir: text(raw.rag_tools_dir, DEFAULT_CONFIG.ragToolsDir),
    ragPython: text(raw.rag_python, DEFAULT_CONFIG.ragPython),
    llmModel: text(raw.llm_model, DEFAULT_CONFIG.llmModel),
    ragEmbedModel: text(raw.rag_embed_model, DEFAULT_CONFIG.ragEmbedModel),
    ragChunkMaxChars: positiveInt(raw.rag_chunk_max_chars, DEFAULT_CONFIG.ragChunkMaxChars),
    ragChunkMinChars: positiveInt(raw.rag_chunk_min_chars, DEFAULT_CONFIG.ragChunkMinChars),
    ragChunkOverlap: positiveInt(raw.rag_chunk_overlap, DEFAULT_CONFIG.ragChunkOverlap),
    ragSectionMaxChars: positiveInt(raw.rag_section_max_chars, DEFAULT_CONFIG.ragSectionMaxChars),
    ragEngine: ragEngine(raw.rag_engine),
    ragTopn: positiveInt(raw.rag_topn, DEFAULT_CONFIG.ragTopn),
    ragPool: positiveInt(raw.rag_pool, DEFAULT_CONFIG.ragPool),
    ragMinScore: nonNegativeNumber(raw.rag_min_score, DEFAULT_CONFIG.ragMinScore),
    ragRerank: raw.rag_rerank === true,
    ragRerankModel: text(raw.rag_rerank_model, DEFAULT_CONFIG.ragRerankModel),
    ragCrossLingual: raw.rag_cross_lingual === true,
    ragContextual: ragContextual(raw.rag_contextual),
    privacyRedact: raw.privacy_redact === true,
    assistantMemory: assistantMemory(raw.assistant_memory),
    ragSelfCheck: ragSelfCheck(raw.rag_self_check),
    agentTools: raw.agent_tools === true,
    imageUrl: text(raw.image_url, DEFAULT_CONFIG.imageUrl),
    imageModel: text(raw.image_model, DEFAULT_CONFIG.imageModel),
    imageSize: text(raw.image_size, DEFAULT_CONFIG.imageSize),
    imageCount: positiveInt(raw.image_count, DEFAULT_CONFIG.imageCount),
    imageTimeoutMs: positiveInt(raw.image_timeout_ms, DEFAULT_CONFIG.imageTimeoutMs),
    ttsUrl: text(raw.tts_url, DEFAULT_CONFIG.ttsUrl),
    ttsModel: text(raw.tts_model, DEFAULT_CONFIG.ttsModel),
    ttsVoice: text(raw.tts_voice, DEFAULT_CONFIG.ttsVoice),
    ttsSpeed:
      typeof raw.tts_speed === 'number' && Number.isFinite(raw.tts_speed) && raw.tts_speed > 0
        ? raw.tts_speed
        : DEFAULT_CONFIG.ttsSpeed,
    ttsFormat: text(raw.tts_format, DEFAULT_CONFIG.ttsFormat),
    sttUrl: text(raw.stt_url, DEFAULT_CONFIG.sttUrl),
    sttModel: text(raw.stt_model, DEFAULT_CONFIG.sttModel),
    routeChatModel: text(raw.route_chat_model, DEFAULT_CONFIG.routeChatModel),
    routeWritingModel: text(raw.route_writing_model, DEFAULT_CONFIG.routeWritingModel),
    routeTranslateModel: text(raw.route_translate_model, DEFAULT_CONFIG.routeTranslateModel),
  };
}

export function configToPayload(values: AppConfigValues): Record<string, unknown> {
  return {
    workspace: values.workspace.trim(),
    rag_url: values.ragUrl.trim(),
    llm_url: values.llmUrl.trim(),
    anythingllm_url: values.anythingllmUrl.trim(),
    rag_workspace: values.ragWorkspace.trim(),
    pdf_engine: values.pdfEngine,
    image_engine: values.imageEngine,
    mineru_bin: values.mineruBin.trim(),
    mineru_tier: values.mineruTier,
    mineru_ocr_mode: values.mineruOcrMode,
    mineru_mode: values.mineruMode,
    mineru_upload_consent: values.mineruUploadConsent,
    rag_tools_dir: values.ragToolsDir.trim(),
    rag_python: values.ragPython.trim(),
    llm_model: values.llmModel.trim(),
    rag_embed_model: values.ragEmbedModel.trim(),
    rag_chunk_max_chars: values.ragChunkMaxChars,
    rag_chunk_min_chars: values.ragChunkMinChars,
    rag_chunk_overlap: values.ragChunkOverlap,
    rag_section_max_chars: values.ragSectionMaxChars,
    rag_engine: values.ragEngine,
    rag_topn: values.ragTopn,
    rag_pool: values.ragPool,
    rag_min_score: values.ragMinScore,
    rag_rerank: values.ragRerank,
    rag_rerank_model: values.ragRerankModel.trim(),
    rag_cross_lingual: values.ragCrossLingual,
    rag_contextual: values.ragContextual,
    privacy_redact: values.privacyRedact,
    assistant_memory: values.assistantMemory,
    rag_self_check: values.ragSelfCheck,
    agent_tools: values.agentTools,
    image_url: values.imageUrl.trim(),
    image_model: values.imageModel.trim(),
    image_size: values.imageSize,
    image_count: values.imageCount,
    image_timeout_ms: values.imageTimeoutMs,
    tts_url: values.ttsUrl.trim(),
    tts_model: values.ttsModel.trim(),
    tts_voice: values.ttsVoice.trim(),
    tts_speed: values.ttsSpeed,
    tts_format: values.ttsFormat,
    stt_url: values.sttUrl.trim(),
    stt_model: values.sttModel.trim(),
    route_chat_model: values.routeChatModel.trim(),
    route_writing_model: values.routeWritingModel.trim(),
    route_translate_model: values.routeTranslateModel.trim(),
  };
}

/** 配置适配器：只读写 config.toml；环境变量覆盖字段由 Rust 保存时保留旧值。 */
export function createTauriConfigStore(
  invoke: InvokeFn = tauriInvoke as unknown as InvokeFn,
): AppConfigStore {
  async function call<T>(command: string, args: Record<string, unknown>): Promise<T> {
    try {
      return (await invoke(command, args)) as T;
    } catch (error) {
      throw toTouchstoneError(error, 'CONFIG_INVALID');
    }
  }

  return {
    async load() {
      return configFromPayload(await call<unknown>('config_load', {}));
    },

    async save(values) {
      return configFromPayload(
        await call<unknown>('config_save', { config: configToPayload(values) }),
      );
    },
  };
}

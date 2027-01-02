/**
 * 服务地址解析：`config.toml`（含 `TOUCHSTONE_*` 环境变量覆盖）优先，
 * 其次是 Vite 构建期变量，最后回落到审计前的旧默认值，保证本机行为不变。
 * `anythingllm_url` 目前没有消费方（发布只走文件契约，不接 AnythingLLM API），
 * 保留在配置里但不在此解析，避免硬造用途。
 */
export interface AppConfigPayload {
  rag_url?: unknown;
  llm_url?: unknown;
  rag_tools_dir?: unknown;
  rag_python?: unknown;
  llm_model?: unknown;
  rag_embed_model?: unknown;
  rag_chunk_max_chars?: unknown;
  rag_chunk_min_chars?: unknown;
  rag_chunk_overlap?: unknown;
  rag_section_max_chars?: unknown;
  rag_engine?: unknown;
  rag_topn?: unknown;
  rag_pool?: unknown;
  rag_min_score?: unknown;
  rag_rerank?: unknown;
  rag_rerank_model?: unknown;
  rag_cross_lingual?: unknown;
  rag_contextual?: unknown;
  privacy_redact?: unknown;
  assistant_memory?: unknown;
  rag_self_check?: unknown;
  agent_tools?: unknown;
  pdf_engine?: unknown;
  image_engine?: unknown;
  mineru_bin?: unknown;
  mineru_tier?: unknown;
  mineru_ocr_mode?: unknown;
  mineru_mode?: unknown;
  mineru_upload_consent?: unknown;
  rag_workspace?: unknown;
  anythingllm_url?: unknown;
  workspace?: unknown;
  route_chat_model?: unknown;
  route_writing_model?: unknown;
  route_translate_model?: unknown;
}

/** 构建期可覆盖的变量；浏览器预览没有 config_load，只能靠这一层。 */
export interface ViteEndpointsEnv {
  /** 允许直接传入 `import.meta.env`：其余键一律忽略。 */
  readonly [key: string]: unknown;
  VITE_TOUCHSTONE_RAG_URL?: string;
  VITE_TOUCHSTONE_LLM_URL?: string;
  VITE_TOUCHSTONE_RAG_TOOLS?: string;
  VITE_TOUCHSTONE_PYTHON?: string;
}

export interface ServiceEndpoints {
  ragUrl: string;
  llmUrl: string;
  ragToolsDir: string;
  ragPython: string;
  llmModel: string;
  ragEmbedModel: string;
  ragChunkMaxChars: number;
  ragChunkMinChars: number;
  ragChunkOverlap: number;
  ragSectionMaxChars: number;
  ragEngine: 'builtin' | 'external' | 'off';
  ragTopn: number;
  ragPool: number;
  ragMinScore: number;
  ragRerank: boolean;
  ragRerankModel: string;
  /** 跨语言检索：非中文问句并跑一条中文子查询（英文实验期开关，出厂关闭）。 */
  ragCrossLingual: boolean;
  ragContextual: 'off' | 'deterministic' | 'model';
  privacyRedact: boolean;
  assistantMemory: 'off' | 'keyword' | 'vector';
  ragSelfCheck: 'off' | 'advisory' | 'blocking';
  agentTools: boolean;
  /** 模型路由：空串表示跟随默认模型 llmModel。 */
  routeChatModel: string;
  routeWritingModel: string;
  routeTranslateModel: string;
}

/** 审计前的本机默认值：只在 config 与 Vite 变量都缺省时使用。 */
export const LEGACY_ENDPOINTS: Readonly<ServiceEndpoints> = {
  ragUrl: 'http://127.0.0.1:8010',
  llmUrl: 'http://127.0.0.1:8000',
  // 不内置个人机器路径：未配置时留空，由 Rust `run_job` 守卫给出配置提示（F9）。
  ragToolsDir: '',
  ragPython: 'python3',
  llmModel: '',
  ragEmbedModel: 'bge-m3-mlx-4bit',
  ragChunkMaxChars: 700,
  ragChunkMinChars: 150,
  ragChunkOverlap: 110,
  ragSectionMaxChars: 1800,
  ragEngine: 'builtin',
  ragTopn: 8,
  ragPool: 40,
  ragMinScore: 0,
  ragRerank: false,
  ragRerankModel: 'bge-reranker-v2-m3',
  ragCrossLingual: false,
  ragContextual: 'off',
  privacyRedact: false,
  assistantMemory: 'keyword',
  ragSelfCheck: 'off',
  agentTools: false,
  routeChatModel: '',
  routeWritingModel: '',
  routeTranslateModel: '',
};

/** 取第一个非空字符串；空白串视为「未配置」，继续往下一层回落。 */
function pick(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return null;
}

function pickNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.trunc(value)
    : fallback;
}

function pickNonNegative(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function pickEngine(value: unknown): ServiceEndpoints['ragEngine'] {
  return value === 'external' || value === 'off' ? value : 'builtin';
}

function pickThree<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

export function resolveServiceEndpoints(
  config: AppConfigPayload | null | undefined,
  env: ViteEndpointsEnv = {},
): ServiceEndpoints {
  return {
    ragUrl: pick(config?.rag_url, env.VITE_TOUCHSTONE_RAG_URL) ?? LEGACY_ENDPOINTS.ragUrl,
    llmUrl: pick(config?.llm_url, env.VITE_TOUCHSTONE_LLM_URL) ?? LEGACY_ENDPOINTS.llmUrl,
    ragToolsDir:
      pick(config?.rag_tools_dir, env.VITE_TOUCHSTONE_RAG_TOOLS) ?? LEGACY_ENDPOINTS.ragToolsDir,
    ragPython: pick(config?.rag_python, env.VITE_TOUCHSTONE_PYTHON) ?? LEGACY_ENDPOINTS.ragPython,
    llmModel: pick(config?.llm_model) ?? LEGACY_ENDPOINTS.llmModel,
    ragEmbedModel: pick(config?.rag_embed_model) ?? LEGACY_ENDPOINTS.ragEmbedModel,
    ragChunkMaxChars: pickNumber(config?.rag_chunk_max_chars, LEGACY_ENDPOINTS.ragChunkMaxChars),
    ragChunkMinChars: pickNumber(config?.rag_chunk_min_chars, LEGACY_ENDPOINTS.ragChunkMinChars),
    ragChunkOverlap: pickNumber(config?.rag_chunk_overlap, LEGACY_ENDPOINTS.ragChunkOverlap),
    ragSectionMaxChars: pickNumber(
      config?.rag_section_max_chars,
      LEGACY_ENDPOINTS.ragSectionMaxChars,
    ),
    ragEngine: config?.rag_engine === undefined ? 'builtin' : pickEngine(config.rag_engine),
    ragTopn: pickNumber(config?.rag_topn, LEGACY_ENDPOINTS.ragTopn),
    ragPool: pickNumber(config?.rag_pool, LEGACY_ENDPOINTS.ragPool),
    ragMinScore: pickNonNegative(config?.rag_min_score, LEGACY_ENDPOINTS.ragMinScore),
    ragRerank: config?.rag_rerank === true,
    ragRerankModel: pick(config?.rag_rerank_model) ?? LEGACY_ENDPOINTS.ragRerankModel,
    ragCrossLingual: config?.rag_cross_lingual === true,
    ragContextual: pickThree(config?.rag_contextual, ['off', 'deterministic', 'model'], 'off'),
    privacyRedact: config?.privacy_redact === true,
    assistantMemory: pickThree(config?.assistant_memory, ['off', 'keyword', 'vector'], 'keyword'),
    ragSelfCheck: pickThree(config?.rag_self_check, ['off', 'advisory', 'blocking'], 'off'),
    agentTools: config?.agent_tools === true,
    routeChatModel: pick(config?.route_chat_model) ?? LEGACY_ENDPOINTS.routeChatModel,
    routeWritingModel: pick(config?.route_writing_model) ?? LEGACY_ENDPOINTS.routeWritingModel,
    routeTranslateModel:
      pick(config?.route_translate_model) ?? LEGACY_ENDPOINTS.routeTranslateModel,
  };
}

/**
 * 对话生成偏好：对齐 AnythingLLM 工作区设置的 Chat Settings / LLM Preference，
 * 只迁移本机 RAG2 + OpenAI 兼容模型架构能实际消费的字段。
 */
export interface ChatPreferences {
  temperature: number;
  maxTokens: number;
  topK: number;
  systemPrompt: string;
  /** AnythingLLM Workspace → Chat Settings → Similarity Threshold（默认 0.25）。 */
  similarityThreshold: number;
  /** AnythingLLM Workspace → Chat Settings → Chat History（默认 20 条；RAG2 桥固定截取最近 6 条）。 */
  historyTurns: number;
  /** AnythingLLM Workspace → Chat Settings → Query Refusal Response；留空使用内置文案。 */
  refusalResponse: string;
}

export const DEFAULT_CHAT_PREFERENCES: ChatPreferences = {
  temperature: 0.3,
  maxTokens: 1024,
  topK: 8,
  systemPrompt: '',
  similarityThreshold: 0.25,
  historyTurns: 20,
  refusalResponse: '资料中未提及该问题的确切依据。',
};

export const DEFAULT_REFUSAL_RESPONSE = DEFAULT_CHAT_PREFERENCES.refusalResponse;

const KEY = 'touchstone.chat.preferences';
const MIN_TEMPERATURE = 0;
const MAX_TEMPERATURE = 2;
const MIN_TOKENS = 64;
const MAX_TOKENS = 8192;
const MIN_TOPK = 1;
const MAX_TOPK = 20;
const MIN_SIMILARITY = 0;
const MAX_SIMILARITY = 1;
const MIN_HISTORY = 2;
const MAX_HISTORY = 20;

function clamp(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function sanitizeChatPreferences(
  input: Partial<ChatPreferences> | null | undefined,
): ChatPreferences {
  return {
    temperature: clamp(
      input?.temperature,
      DEFAULT_CHAT_PREFERENCES.temperature,
      MIN_TEMPERATURE,
      MAX_TEMPERATURE,
    ),
    maxTokens: Math.round(
      clamp(input?.maxTokens, DEFAULT_CHAT_PREFERENCES.maxTokens, MIN_TOKENS, MAX_TOKENS),
    ),
    topK: Math.round(clamp(input?.topK, DEFAULT_CHAT_PREFERENCES.topK, MIN_TOPK, MAX_TOPK)),
    systemPrompt:
      typeof input?.systemPrompt === 'string' ? input.systemPrompt.trim().slice(0, 4000) : '',
    similarityThreshold: Number(
      clamp(
        input?.similarityThreshold,
        DEFAULT_CHAT_PREFERENCES.similarityThreshold,
        MIN_SIMILARITY,
        MAX_SIMILARITY,
      ).toFixed(3),
    ),
    historyTurns: Math.round(
      clamp(input?.historyTurns, DEFAULT_CHAT_PREFERENCES.historyTurns, MIN_HISTORY, MAX_HISTORY),
    ),
    refusalResponse:
      typeof input?.refusalResponse === 'string'
        ? input.refusalResponse.trim().slice(0, 1000)
        : DEFAULT_CHAT_PREFERENCES.refusalResponse,
  };
}

export function loadChatPreferences(): ChatPreferences {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (!raw) return { ...DEFAULT_CHAT_PREFERENCES };
    return sanitizeChatPreferences(JSON.parse(raw) as Partial<ChatPreferences>);
  } catch {
    return { ...DEFAULT_CHAT_PREFERENCES };
  }
}

export function saveChatPreferences(preferences: ChatPreferences): ChatPreferences {
  const safe = sanitizeChatPreferences(preferences);
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(safe));
  } catch {
    // 隐私模式等不可写场景仍返回规范化后的当前值。
  }
  return safe;
}

/** 聊天页面模型选择（空串表示默认走 RAG2 桥的自动模型）。 */
const MODEL_KEY = 'touchstone.chat.model';

export function loadSelectedChatModel(): string {
  try {
    return globalThis.localStorage?.getItem(MODEL_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveSelectedChatModel(model: string): void {
  try {
    const trimmed = model.trim();
    if (trimmed) globalThis.localStorage?.setItem(MODEL_KEY, trimmed);
    else globalThis.localStorage?.removeItem(MODEL_KEY);
  } catch {
    // 不可写时仅本次生效。
  }
}

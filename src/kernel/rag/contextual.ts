import { fnv1a64 } from './hash';

/**
 * 上下文检索（ADR 0051 / CL-203）：在块的嵌入文本前加一条 ≤60 字上下文，
 * 块正文与引用回跳偏移保持不变；上下文只在嵌入时使用，不写入 `RagChunk`。
 */
export type ContextualMode = 'off' | 'deterministic' | 'model';

export const CONTEXTUAL_TEMPLATE_VERSION = 'ctx-v1';
export const CONTEXT_MAX_CHARS = 60;
export const DOC_LEAD_MAX_CHARS = 40;
/** 单次模型调用携带的最大块数：避免整篇文档一次发送导致输出过长、条数不一致或超时。 */
export const CONTEXT_BLOCKS_PER_CALL = 8;
/** 单批失败后的最多尝试次数（首试 + 1 次重试）；仍失败则本篇余下块回退确定性上下文。 */
export const CONTEXT_MAX_ATTEMPTS_PER_BATCH = 2;
/** 单次上下文生成调用超时（毫秒）。 */
export const CONTEXT_CALL_TIMEOUT_MS = 120_000;
/** 单次上下文生成输出 token 上限（8 块 × ≤60 字，含 JSON 包装余量）。 */
export const CONTEXT_MAX_OUTPUT_TOKENS = 2048;
/** 单次重建的模型上下文调用与产出字符总预算。 */
export const CONTEXT_MAX_TOTAL_CALLS = 60;
export const CONTEXT_MAX_TOTAL_CHARS = 12_000;

export interface ContextBudgetState {
  calls: number;
  maxCalls: number;
  chars: number;
  maxChars: number;
}

/** 预算内返回 true：已用调用数与已产出字符数都必须低于上限。 */
export function withinContextBudget(state: ContextBudgetState): boolean {
  return state.calls < state.maxCalls && state.chars < state.maxChars;
}

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function truncateChars(text: string, maxChars: number): string {
  const chars = Array.from(text);
  return chars.length <= maxChars ? text : chars.slice(0, maxChars).join('');
}

/** 从 Markdown 取首个可读段落作为文档导语（跳过标题、代码围栏、引用与分隔线）。 */
export function extractDocLead(markdown: string, maxChars = DOC_LEAD_MAX_CHARS): string {
  let inFence = false;
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('```') || line.startsWith('~~~')) {
      inFence = !inFence;
      continue;
    }
    if (inFence || line === '') continue;
    if (
      line.startsWith('#') ||
      line.startsWith('>') ||
      line.startsWith('---') ||
      line.startsWith('===') ||
      line.startsWith('<')
    ) {
      continue;
    }
    const cleaned = collapseWhitespace(
      line
        .replace(/^[-*+]\s+/, '')
        .replace(/^\d+[.)]\s+/, '')
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1'),
    );
    if (cleaned !== '') return truncateChars(cleaned, maxChars);
  }
  return '';
}

/** 确定性文档上下文行：`《标题》：导语`，总长不超过 60 字。 */
export function buildDocContextLine(title: string, lead: string): string {
  const safeTitle = collapseWhitespace(title) || '未命名文档';
  const safeLead = collapseWhitespace(lead);
  const line = safeLead === '' ? `《${safeTitle}》` : `《${safeTitle}》：${safeLead}`;
  return truncateChars(line, CONTEXT_MAX_CHARS);
}

/**
 * 上下文缓存键：块哈希 + 文档上下文行哈希 + 模板版本。
 * 模板或文档导语变化时键随之变化，旧上下文不会被误复用。
 */
export function buildContextCacheKey(
  chunkHash: string,
  docContextHash: string,
  templateVersion = CONTEXTUAL_TEMPLATE_VERSION,
): string {
  return fnv1a64([templateVersion, chunkHash, docContextHash].join('|'));
}

/** 把上下文行拼到索引文本前；空上下文时原样返回。 */
export function withContext(indexText: string, context: string): string {
  const line = collapseWhitespace(context);
  return line === '' ? indexText : `${line}\n${indexText}`;
}

/** 模型生成上下文的规范化：单行、≤60 字；空串视为无效。 */
export function normalizeGeneratedContext(raw: string): string {
  return truncateChars(collapseWhitespace(raw), CONTEXT_MAX_CHARS);
}

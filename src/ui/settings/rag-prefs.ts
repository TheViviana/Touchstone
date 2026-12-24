/** RAG 检索偏好：默认召回条数，界面层本地持久化；知识库检索每次读取它。 */
const KEY = 'touchstone.rag.topn';
export const DEFAULT_RAG_TOPK = 8;
export const MIN_RAG_TOPK = 1;
export const MAX_RAG_TOPK = 20;

export function loadRagTopK(storage?: Storage | null): number {
  try {
    const target = storage ?? (typeof localStorage === 'undefined' ? null : localStorage);
    const raw = target?.getItem(KEY);
    if (raw === null || raw === undefined || raw.trim() === '') return DEFAULT_RAG_TOPK;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_RAG_TOPK;
    return Math.min(MAX_RAG_TOPK, Math.max(MIN_RAG_TOPK, Math.trunc(parsed)));
  } catch {
    return DEFAULT_RAG_TOPK;
  }
}

export function saveRagTopK(value: number, storage?: Storage | null): number {
  const clamped = Math.min(MAX_RAG_TOPK, Math.max(MIN_RAG_TOPK, Math.trunc(value)));
  try {
    const target = storage ?? (typeof localStorage === 'undefined' ? null : localStorage);
    target?.setItem(KEY, String(clamped));
  } catch {
    // 本地存储不可用时仅本次会话内使用（由调用方状态保持）。
  }
  return clamped;
}

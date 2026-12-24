/** RAG 检索与知识库展示偏好：界面层本地持久化；知识库检索/分组每次读取它。 */
const KEY = 'touchstone.rag.topn';
const DIRECTORY_TAG_KEY = 'touchstone.rag.directoryTagMode';
export const RAG_PREFS_CHANGED = 'touchstone:rag-prefs-changed';
export type DirectoryTagMode = 'leaf' | 'full';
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

export function loadDirectoryTagMode(storage?: Storage | null): DirectoryTagMode {
  try {
    const target = storage ?? (typeof localStorage === 'undefined' ? null : localStorage);
    return target?.getItem(DIRECTORY_TAG_KEY) === 'full' ? 'full' : 'leaf';
  } catch {
    return 'leaf';
  }
}

export function saveDirectoryTagMode(
  value: DirectoryTagMode,
  storage?: Storage | null,
): DirectoryTagMode {
  const mode: DirectoryTagMode = value === 'full' ? 'full' : 'leaf';
  try {
    const target = storage ?? (typeof localStorage === 'undefined' ? null : localStorage);
    target?.setItem(DIRECTORY_TAG_KEY, mode);
  } catch {
    // 本地存储不可用时仅本次会话内使用。
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(RAG_PREFS_CHANGED));
  }
  return mode;
}

/** 订阅知识库展示偏好变化（设置窗口改动后知识库无需重新加载即可重算分组）。 */
export function subscribeRagPrefs(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(RAG_PREFS_CHANGED, listener);
  return () => window.removeEventListener(RAG_PREFS_CHANGED, listener);
}

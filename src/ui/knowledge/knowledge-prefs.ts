/** 知识库已索引文档的展示偏好：分组视角与折叠状态，仅界面本地持久化。 */
import type { KnowledgeGroupView } from './doc-tags';

const VIEW_KEY = 'touchstone.knowledge.view';
const GROUP_OPEN_KEY = 'touchstone.knowledge.groups.v1';

export function loadKnowledgeView(storage?: Storage | null): KnowledgeGroupView {
  try {
    const target = storage ?? (typeof localStorage === 'undefined' ? null : localStorage);
    return target?.getItem(VIEW_KEY) === 'all' ? 'all' : 'primary';
  } catch {
    return 'primary';
  }
}

export function saveKnowledgeView(view: KnowledgeGroupView, storage?: Storage | null): void {
  try {
    const target = storage ?? (typeof localStorage === 'undefined' ? null : localStorage);
    target?.setItem(VIEW_KEY, view === 'all' ? 'all' : 'primary');
  } catch {
    // 本地存储不可用时仅本次会话内使用。
  }
}

export type KnowledgeGroupOpenMap = Record<string, boolean>;

export function loadKnowledgeGroupState(storage?: Storage | null): KnowledgeGroupOpenMap {
  try {
    const target = storage ?? (typeof localStorage === 'undefined' ? null : localStorage);
    const raw = target?.getItem(GROUP_OPEN_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: KnowledgeGroupOpenMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'boolean') result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

export function saveKnowledgeGroupState(
  state: KnowledgeGroupOpenMap,
  storage?: Storage | null,
): void {
  try {
    const target = storage ?? (typeof localStorage === 'undefined' ? null : localStorage);
    target?.setItem(GROUP_OPEN_KEY, JSON.stringify(state));
  } catch {
    // 本地存储不可用时仅本次会话内使用。
  }
}

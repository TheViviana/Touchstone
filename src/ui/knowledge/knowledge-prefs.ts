/** 知识库已索引文档的展示偏好：分组视角与折叠状态，仅界面本地持久化。 */
import type { KnowledgeGroupView } from './doc-tags';
import { readJsonPref, readPref, writeJsonPref, writePref } from '../settings/prefs';
import type { PrefStorage } from '../settings/prefs';

const VIEW_KEY = 'touchstone.knowledge.view';
const GROUP_OPEN_KEY = 'touchstone.knowledge.groups.v1';

export function loadKnowledgeView(storage?: PrefStorage | null): KnowledgeGroupView {
  return readPref(VIEW_KEY, storage) === 'all' ? 'all' : 'primary';
}

export function saveKnowledgeView(view: KnowledgeGroupView, storage?: PrefStorage | null): void {
  writePref(VIEW_KEY, view === 'all' ? 'all' : 'primary', storage);
}

export type KnowledgeGroupOpenMap = Record<string, boolean>;

export function loadKnowledgeGroupState(storage?: PrefStorage | null): KnowledgeGroupOpenMap {
  return (
    readJsonPref(
      GROUP_OPEN_KEY,
      (value) => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
        const result: KnowledgeGroupOpenMap = {};
        for (const [key, item] of Object.entries(value)) {
          if (typeof item === 'boolean') result[key] = item;
        }
        return result;
      },
      storage,
    ) ?? {}
  );
}

export function saveKnowledgeGroupState(
  state: KnowledgeGroupOpenMap,
  storage?: PrefStorage | null,
): void {
  writeJsonPref(GROUP_OPEN_KEY, state, storage);
}

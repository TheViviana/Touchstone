import {
  parseConceptNotes,
  parseLegacyConceptNotes,
  serializeConceptNotes,
  type ConceptNotesState,
} from '@kernel';
import type { ConceptRecordStore, KeyValueStore } from '@ports';

/** UI 只需两个动作：按笔记读取与整份写回（ADR 0048）。 */
export interface ConceptNotesService {
  load(noteId: string): Promise<ConceptNotesState>;
  save(noteId: string, state: ConceptNotesState): Promise<void>;
  /** 笔记删除时一并清掉概念记录（移入回收站，幂等）。 */
  remove(noteId: string): Promise<void>;
}

const LEGACY_V2_PREFIX = 'touchstone.concepts.v2.';
const LEGACY_V1_PREFIX = 'touchstone.concepts.v1.';

interface LegacyHit {
  state: ConceptNotesState;
  keys: string[];
}

function readLegacy(legacy: KeyValueStore, noteId: string): LegacyHit | null {
  for (const key of [`${LEGACY_V2_PREFIX}${noteId}`, `${LEGACY_V1_PREFIX}${noteId}`]) {
    let raw: string | null;
    try {
      raw = legacy.get(key);
    } catch {
      continue; // 隐私模式下读取会抛错：跳过这个键，继续尝试下一个。
    }
    if (!raw) continue;
    const state = parseLegacyConceptNotes(raw);
    if (state.terms.length === 0) continue;
    // v1 只有解释、没有术语表，迁移后整键语义已变化，两个键都删。
    return { state, keys: [`${LEGACY_V2_PREFIX}${noteId}`, `${LEGACY_V1_PREFIX}${noteId}`] };
  }
  return null;
}

/**
 * 概念解释的读写与一次性迁移：文件优先，缺失时把旧 localStorage 记录搬进工作区，
 * 写盘成功后才删旧键；写盘失败保留旧键，下次打开笔记再试。
 */
export function createConceptNotesService(deps: {
  store: ConceptRecordStore;
  legacy?: KeyValueStore;
}): ConceptNotesService {
  return {
    async load(noteId) {
      let raw: string | null;
      try {
        raw = await deps.store.load(noteId);
      } catch {
        raw = null;
      }
      if (raw !== null) return parseConceptNotes(raw);

      const { legacy } = deps;
      if (!legacy) return parseConceptNotes(null);
      const hit = readLegacy(legacy, noteId);
      if (!hit) return parseConceptNotes(null);
      try {
        await deps.store.save(noteId, serializeConceptNotes(hit.state));
      } catch {
        return hit.state; // 迁移写入失败：本次仍按旧数据展示，旧键保留。
      }
      for (const key of hit.keys) {
        try {
          legacy.remove(key);
        } catch {
          // 删旧键失败不影响已落盘的新文件。
        }
      }
      return hit.state;
    },

    async save(noteId, state) {
      await deps.store.save(noteId, serializeConceptNotes(state));
    },

    async remove(noteId) {
      await deps.store.remove(noteId);
    },
  };
}

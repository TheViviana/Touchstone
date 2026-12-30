import { conceptFilePath } from '@kernel';
import type {
  ChatHistoryStore,
  ConceptRecordStore,
  KeyValueStore,
  MemoryRecordStore,
  VerdictRecordStore,
} from '@ports';

/**
 * 浏览器预览用的概念存储：把 `concepts/<note-id>.json` 映射到 localStorage 键。
 * 预览没有工作区文件系统，但仍要让刷新后概念还在；异常由 services 兜住。
 */
export function createKeyValueConceptRecordStore(keyValue: KeyValueStore): ConceptRecordStore {
  const key = (noteId: string) => `touchstone.records.${conceptFilePath(noteId).replace('/', '.')}`;
  return {
    async load(noteId) {
      return keyValue.get(key(noteId));
    },
    async save(noteId, text) {
      keyValue.set(key(noteId), text);
    },
    async remove(noteId) {
      keyValue.remove(key(noteId));
    },
  };
}

/** 浏览器预览用的对话历史：同样落在 localStorage，单键保存整份快照。 */
export function createKeyValueChatHistoryStore(keyValue: KeyValueStore): ChatHistoryStore {
  const key = 'touchstone.records.chat';
  return {
    async load() {
      return keyValue.get(key);
    },
    async save(text) {
      keyValue.set(key, text);
    },
  };
}

/** 浏览器预览用的长期回忆：映射到 localStorage 单键（对应工作区 `assistant/memories.json`）。 */
export function createKeyValueMemoryRecordStore(keyValue: KeyValueStore): MemoryRecordStore {
  const key = 'touchstone.records.assistant.memories';
  return {
    async load() {
      return keyValue.get(key);
    },
    async save(text) {
      keyValue.set(key, text);
    },
  };
}

/** 浏览器预览用的结论记录：整份映射到 localStorage 单键（对应工作区 `.touchstone/verdicts/records.json`）。 */
export function createKeyValueVerdictRecordStore(keyValue: KeyValueStore): VerdictRecordStore {
  const key = 'touchstone.records.verdicts';
  return {
    async load() {
      return keyValue.get(key);
    },
    async save(text) {
      keyValue.set(key, text);
    },
  };
}

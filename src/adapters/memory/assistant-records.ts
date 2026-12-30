import type {
  ChatHistoryStore,
  ConceptRecordStore,
  MemoryRecordStore,
  VerdictRecordStore,
} from '@ports';

/** 浏览器预览与测试用的概念存储：按笔记 id 存在内存里，不触碰磁盘。 */
export function createMemoryConceptRecordStore(): ConceptRecordStore {
  const saved = new Map<string, string>();
  return {
    async load(noteId) {
      return saved.get(noteId) ?? null;
    },
    async save(noteId, text) {
      saved.set(noteId, text);
    },
    async remove(noteId) {
      saved.delete(noteId);
    },
  };
}

/** 浏览器预览与测试用的对话历史：整份快照保存在内存里。 */
export function createMemoryChatHistoryStore(): ChatHistoryStore {
  let saved: string | null = null;
  return {
    async load() {
      return saved;
    },
    async save(text) {
      saved = text;
    },
  };
}

/** 浏览器预览与测试用的长期回忆：整份快照保存在内存里，进程结束即丢。 */
export function createMemoryMemoryRecordStore(): MemoryRecordStore {
  let saved: string | null = null;
  return {
    async load() {
      return saved;
    },
    async save(text) {
      saved = text;
    },
  };
}

/** 浏览器预览与测试用的结论记录：整份映射保存在内存里，进程结束即丢。 */
export function createMemoryVerdictRecordStore(): VerdictRecordStore {
  let saved: string | null = null;
  return {
    async load() {
      return saved;
    },
    async save(text) {
      saved = text;
    },
  };
}

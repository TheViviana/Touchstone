import {
  CHAT_HISTORY_PATH,
  MEMORY_FILE_PATH,
  VERDICT_RECORDS_PATH,
  conceptFilePath,
} from '@kernel';
import type {
  ChatHistoryStore,
  ConceptRecordStore,
  MemoryRecordStore,
  VerdictRecordStore,
} from '@ports';
import type { FsPort } from './fs';

/** 桌面端概念解释：读 `concepts/<note-id>.json`，写原子文件，删除走回收站（ADR 0048）。 */
export function createTauriConceptRecordStore(
  fs: Pick<FsPort, 'readText' | 'writeAtomic' | 'moveToTrash'>,
): ConceptRecordStore {
  return {
    async load(noteId) {
      try {
        return await fs.readText(conceptFilePath(noteId));
      } catch {
        return null;
      }
    },
    async save(noteId, text) {
      await fs.writeAtomic(conceptFilePath(noteId), text);
    },
    async remove(noteId) {
      try {
        await fs.moveToTrash(conceptFilePath(noteId));
      } catch {
        // 文件本来就不存在时无需处理：删除概念是幂等操作。
      }
    },
  };
}

/** 桌面端对话历史：读 `.touchstone/chat/sessions.json`，原子写整份快照。 */
export function createTauriChatHistoryStore(
  fs: Pick<FsPort, 'readText' | 'writeAtomic'>,
): ChatHistoryStore {
  return {
    async load() {
      try {
        return await fs.readText(CHAT_HISTORY_PATH);
      } catch {
        return null;
      }
    },
    async save(text) {
      await fs.writeAtomic(CHAT_HISTORY_PATH, text);
    },
  };
}

/** 桌面端长期回忆：读 `assistant/memories.json`，原子写整份快照；读不到返回 null。 */
export function createTauriMemoryRecordStore(
  fs: Pick<FsPort, 'readText' | 'writeAtomic'>,
): MemoryRecordStore {
  return {
    async load() {
      try {
        return await fs.readText(MEMORY_FILE_PATH);
      } catch {
        return null;
      }
    },
    async save(text) {
      await fs.writeAtomic(MEMORY_FILE_PATH, text);
    },
  };
}

/** 桌面端结论记录：读 `.touchstone/verdicts/records.json`，原子写整份映射；读不到返回 null。 */
export function createTauriVerdictRecordStore(
  fs: Pick<FsPort, 'readText' | 'writeAtomic'>,
): VerdictRecordStore {
  return {
    async load() {
      try {
        return await fs.readText(VERDICT_RECORDS_PATH);
      } catch {
        return null;
      }
    },
    async save(text) {
      await fs.writeAtomic(VERDICT_RECORDS_PATH, text);
    },
  };
}

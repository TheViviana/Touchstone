import {
  generationRecordPath,
  parseGenerationRecord,
  promptPackPath,
  serializeGenerationRecord,
} from '@kernel';
import type { GenerationRecord } from '@kernel';
import type { GenerationStore, PromptPackStore } from '@ports';

/** 浏览器预览与测试用提示词包存储：键与 Tauri 版同为 `prompts/<id>.yaml`。 */
export function createMemoryPromptPackStore(
  initial: Readonly<Record<string, string>> = {},
): PromptPackStore {
  const files = new Map<string, string>(
    Object.entries(initial).map(([id, yaml]) => [promptPackPath(id), yaml]),
  );
  return {
    async listIds() {
      return [...files.keys()].map((path) => path.slice('prompts/'.length, -'.yaml'.length)).sort();
    },
    async load(id) {
      return files.get(promptPackPath(id)) ?? null;
    },
    async save(id, yaml) {
      files.set(promptPackPath(id), yaml);
    },
  };
}

export interface MemoryGenerationStore extends GenerationStore {
  /** 测试断言用：按写入顺序返回全部记录文本。 */
  snapshot(): Record<string, string>;
}

/** 浏览器预览与测试用生成记录存储（`.touchstone/generations/<id>.json`）。 */
export function createMemoryGenerationStore(
  initial: Readonly<Record<string, string>> = {},
): MemoryGenerationStore {
  const files = new Map<string, string>(Object.entries(initial));
  return {
    async save(record) {
      const path = generationRecordPath(record.id);
      files.set(path, serializeGenerationRecord(record));
      return path;
    },
    async list() {
      return [...files.values()]
        .map(parseGenerationRecord)
        .filter((record): record is GenerationRecord => record !== null)
        .sort((left, right) =>
          left.createdAt === right.createdAt
            ? right.id.localeCompare(left.id)
            : right.createdAt.localeCompare(left.createdAt),
        );
    },
    snapshot() {
      return Object.fromEntries(files);
    },
  };
}

import {
  generationRecordPath,
  parseGenerationRecord,
  promptPackPath,
  serializeGenerationRecord,
} from '@kernel';
import type { GenerationRecord } from '@kernel';
import type { GenerationStore, PromptPackStore } from '@ports';
import type { FsPort } from './fs';

const GENERATIONS_DIR = '.touchstone/generations';

/** Tauri 侧提示词包存储：`prompts/<pack-id>.yaml`；写入复用原子写（Rust 自动建父目录）。 */
export function createTauriPromptPackStore(fs: FsPort): PromptPackStore {
  return {
    async listIds() {
      const entries = await fs.list('prompts');
      return entries
        .filter((entry) => entry.kind === 'file' && entry.name.endsWith('.yaml'))
        .map((entry) => entry.name.slice(0, -'.yaml'.length))
        .sort();
    },

    async load(id) {
      const path = promptPackPath(id);
      const info = await fs.stat(path);
      if (!info.exists || !info.isFile) return null;
      return fs.readText(path);
    },

    async save(id, yaml) {
      await fs.writeAtomic(promptPackPath(id), yaml);
    },
  };
}

/** Tauri 侧生成记录存储：`.touchstone/generations/<id>.json`，损坏文件在列表时跳过。 */
export function createTauriGenerationStore(fs: FsPort): GenerationStore {
  return {
    async save(record) {
      const path = generationRecordPath(record.id);
      await fs.writeAtomic(path, serializeGenerationRecord(record));
      return path;
    },

    async list() {
      const info = await fs.stat(GENERATIONS_DIR);
      if (!info.exists || !info.isDir) return [];
      const entries = await fs.list(GENERATIONS_DIR);
      const records: GenerationRecord[] = [];
      for (const entry of entries) {
        if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue;
        try {
          const parsed = parseGenerationRecord(
            await fs.readText(`${GENERATIONS_DIR}/${entry.name}`),
          );
          if (parsed !== null) records.push(parsed);
        } catch {
          // 单个记录读失败不影响其它记录与当前生成流程。
        }
      }
      return records.sort((left, right) =>
        left.createdAt === right.createdAt
          ? right.id.localeCompare(left.id)
          : right.createdAt.localeCompare(left.createdAt),
      );
    },
  };
}

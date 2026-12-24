import {
  parseTranslationAlignment,
  serializeTranslationAlignment,
  translationFilePaths,
} from '@kernel';
import type {
  StoredTranslation,
  TranslationPaths,
  TranslationSaveInput,
  TranslationStore,
} from '@ports';
import type { FsPort } from './fs';

/**
 * Tauri 侧的译文落盘（ADR 0032）：`translations/<note-id>/<lang>.md` 与同目录 `<lang>.json`。
 * 写入复用 `FsPort.writeAtomic`（Rust 侧负责建目录、备份旧版进回收站与原子替换）；
 * 读取时映射缺失或损坏都按未命中返回 null。
 */
export function createTauriTranslationStore(fs: FsPort): TranslationStore {
  return {
    async save(input: TranslationSaveInput): Promise<TranslationPaths> {
      const paths = translationFilePaths(input.alignment.noteId, input.alignment.lang);
      await fs.writeAtomic(paths.markdown, input.markdown);
      await fs.writeAtomic(paths.mapping, serializeTranslationAlignment(input.alignment));
      return paths;
    },

    async load(noteId: string, lang: string): Promise<StoredTranslation | null> {
      const paths = translationFilePaths(noteId, lang);
      const info = await fs.stat(paths.mapping);
      if (!info.exists || !info.isFile) return null;
      const alignment = parseTranslationAlignment(await fs.readText(paths.mapping));
      if (alignment === null) return null;
      const markdown = await fs.readText(paths.markdown);
      return { alignment, markdown };
    },
  };
}

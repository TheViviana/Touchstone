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

/** 浏览器预览与测试用的内存译文存储：键与 Tauri 版保持同一相对路径（ADR 0032）。 */
export function createMemoryTranslationStore(
  initialFiles: Readonly<Record<string, string>> = {},
): TranslationStore {
  const files = new Map<string, string>(Object.entries(initialFiles));
  return {
    async save(input: TranslationSaveInput): Promise<TranslationPaths> {
      const paths = translationFilePaths(input.alignment.noteId, input.alignment.lang);
      files.set(paths.markdown, input.markdown);
      files.set(paths.mapping, serializeTranslationAlignment(input.alignment));
      return paths;
    },

    async load(noteId: string, lang: string): Promise<StoredTranslation | null> {
      const paths = translationFilePaths(noteId, lang);
      const raw = files.get(paths.mapping);
      if (raw === undefined) return null;
      const alignment = parseTranslationAlignment(raw);
      if (alignment === null) return null;
      const markdown = files.get(paths.markdown);
      return markdown === undefined ? null : { alignment, markdown };
    },
  };
}

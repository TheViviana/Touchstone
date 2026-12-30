import { editorMemoryText } from '@services';
import { useEffect } from 'react';
import { useLocale } from '../i18n/locale-context';
import { useServices } from '../shell/services-context';

/** 笔记打开或保存后，把当前笔记的标题、字数、章节、标签与摘要写入自动回忆。 */
export function useEditorMemory(
  noteId: string | null,
  title: string,
  body: string,
  tags: readonly string[],
): void {
  const { memoryStore } = useServices().assistant;
  const locale = useLocale();
  const tagsKey = tags.join('\u0001');
  useEffect(() => {
    if (!noteId || body.trim() === '') return;
    const labels = tagsKey === '' ? [] : tagsKey.split('\u0001');
    memoryStore.setAuto('editor', editorMemoryText({ title, body, tags: labels }, locale));
  }, [memoryStore, noteId, title, body, tagsKey, locale]);
}

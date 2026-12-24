import { editorMemoryText, memoryStore } from '@services';
import { useEffect } from 'react';

/** 笔记打开或保存后，把当前笔记的标题、字数、章节、标签与摘要写入自动回忆。 */
export function useEditorMemory(
  noteId: string | null,
  title: string,
  body: string,
  tags: readonly string[],
): void {
  const tagsKey = tags.join('\u0001');
  useEffect(() => {
    if (!noteId || body.trim() === '') return;
    const labels = tagsKey === '' ? [] : tagsKey.split('\u0001');
    memoryStore.setAuto('editor', editorMemoryText({ title, body, tags: labels }));
  }, [noteId, title, body, tagsKey]);
}

import type { Note } from '@kernel';

/**
 * 引用回跳只需要读笔记：`NoteRepository` 天然满足，不额外索要写权限。
 * 单独成口是为了让 ask 服务不去依赖整个仓库面（列表、移动、删除都不该有）。
 */
export interface CitationNoteReader {
  read(id: string): Promise<Note>;
}

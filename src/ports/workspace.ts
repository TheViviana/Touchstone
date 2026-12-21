import type { Note, NoteMeta, NoteStatus } from '@kernel';

export interface Clock {
  now(): string;
}

export interface IdGenerator {
  next(prefix: string): string;
}

export interface Workspace {
  root(): string;
  ensureLayout(): Promise<void>;
}

/** 无法解析的笔记：路径与原因原样暴露给 UI，不静默丢弃。 */
export interface NoteIssue {
  path: string;
  message: string;
}

export interface NoteRepository {
  list(): Promise<NoteMeta[]>;
  listInvalid(): Promise<NoteIssue[]>;
  read(id: string): Promise<Note>;
  write(note: Note, options?: { expectedHash?: string }): Promise<{ hash: string }>;
  move(id: string, to: NoteStatus): Promise<void>;
  hash(id: string): Promise<string>;
}

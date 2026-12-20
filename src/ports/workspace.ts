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

export interface NoteRepository {
  list(): Promise<NoteMeta[]>;
  read(id: string): Promise<Note>;
  write(note: Note, options?: { expectedHash?: string }): Promise<{ hash: string }>;
  move(id: string, to: NoteStatus): Promise<void>;
  hash(id: string): Promise<string>;
}

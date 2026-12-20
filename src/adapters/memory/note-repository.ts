import type { Note, NoteMeta } from '@kernel';
import { TouchstoneError } from '@kernel';
import type { Clock, NoteRepository } from '@ports';

async function sha256(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
}

export function createMemoryNoteRepository(
  initial: Note[] = [],
  clock: Clock = { now: () => new Date().toISOString() },
): NoteRepository {
  const store = new Map(initial.map((note) => [note.id, note]));

  return {
    async list() {
      return [...store.values()].map(
        (note) =>
          Object.fromEntries(Object.entries(note).filter(([key]) => key !== 'body')) as NoteMeta,
      );
    },

    async read(id) {
      const note = store.get(id);
      if (!note) throw new TouchstoneError('FILE_NOT_FOUND', `笔记不存在：${id}`);
      return note;
    },

    async write(note, options) {
      const current = store.get(note.id);
      if (options?.expectedHash) {
        const currentHash = current ? await sha256(current.body) : undefined;
        if (currentHash !== options.expectedHash) {
          throw new TouchstoneError('STATE_INVALID', `笔记已被外部修改：${note.id}`);
        }
      }
      const next = { ...note, updatedAt: clock.now() };
      store.set(note.id, next);
      return { hash: await sha256(next.body) };
    },

    async move(id, to) {
      const note = store.get(id);
      if (!note) throw new TouchstoneError('FILE_NOT_FOUND', `笔记不存在：${id}`);
      store.set(id, { ...note, status: to, updatedAt: clock.now() });
    },

    async hash(id) {
      const note = store.get(id);
      if (!note) throw new TouchstoneError('FILE_NOT_FOUND', `笔记不存在：${id}`);
      return sha256(note.body);
    },
  };
}

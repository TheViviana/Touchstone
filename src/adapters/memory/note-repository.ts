import type { Note } from '@kernel';
import { TouchstoneError, toNoteMeta } from '@kernel';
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
      return [...store.values()].map(toNoteMeta);
    },

    async listInvalid() {
      return [];
    },

    async read(id) {
      const note = store.get(id);
      if (!note) throw new TouchstoneError('STATE_INVALID', `Note not found: ${id}`);
      return note;
    },

    async write(note, options) {
      const current = store.get(note.id);
      if (options?.expectedHash) {
        const currentHash = current ? await sha256(current.body) : undefined;
        if (currentHash !== options.expectedHash) {
          throw new TouchstoneError('STATE_INVALID', `Note was modified externally: ${note.id}`);
        }
      }
      const next = { ...note, updatedAt: clock.now() };
      store.set(note.id, next);
      return { hash: await sha256(next.body) };
    },

    async move(id, to) {
      const note = store.get(id);
      if (!note) throw new TouchstoneError('STATE_INVALID', `Note not found: ${id}`);
      store.set(id, { ...note, status: to, updatedAt: clock.now() });
    },

    async remove(id) {
      if (!store.has(id)) throw new TouchstoneError('STATE_INVALID', `Note not found: ${id}`);
      store.delete(id);
      return `.touchstone/trash/${clock.now().replace(/[:.]/g, '-')}/${id}.md`;
    },

    async hash(id) {
      const note = store.get(id);
      if (!note) throw new TouchstoneError('STATE_INVALID', `Note not found: ${id}`);
      return sha256(note.body);
    },
  };
}

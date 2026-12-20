import type { Note, NoteMeta } from '@kernel';
import { TouchstoneError } from '@kernel';
import type { Clock, NoteRepository } from '@ports';
import type { FsPort } from './fs';

function notePath(id: string): string {
  if (!/^[A-Za-z0-9._-]+$/.test(id)) {
    throw new TouchstoneError('FILE_ESCAPE', `非法笔记 id：${id}`);
  }
  return `library/${id}.md`;
}

export function serializeNote(note: Note): string {
  const { body, ...meta } = note;
  return `---\n${JSON.stringify(meta, null, 2)}\n---\n${body}`;
}

export function parseNote(raw: string): Note {
  if (!raw.startsWith('---\n')) {
    throw new TouchstoneError('STATE_INVALID', '笔记缺少 frontmatter');
  }
  const end = raw.indexOf('\n---', 4);
  if (end === -1) {
    throw new TouchstoneError('STATE_INVALID', '笔记 frontmatter 未闭合');
  }
  let meta: NoteMeta;
  try {
    meta = JSON.parse(raw.slice(4, end)) as NoteMeta;
  } catch {
    throw new TouchstoneError('STATE_INVALID', '笔记 frontmatter 不是合法 JSON');
  }
  const bodyStart = raw.indexOf('\n', end + 4);
  return { ...meta, body: bodyStart === -1 ? '' : raw.slice(bodyStart + 1) };
}

export function createTauriNoteRepository(deps: { fs: FsPort; clock: Clock }): NoteRepository {
  const { fs, clock } = deps;

  async function readNote(id: string): Promise<Note> {
    return parseNote(await fs.readText(notePath(id)));
  }

  async function writeNote(note: Note, options?: { expectedHash?: string }) {
    const path = notePath(note.id);
    let currentHash: string | undefined;
    try {
      currentHash = await fs.hashFile(path);
    } catch (error) {
      if (!(error instanceof TouchstoneError) || error.code !== 'FILE_NOT_FOUND') throw error;
    }
    if (options?.expectedHash !== undefined && options.expectedHash !== currentHash) {
      throw new TouchstoneError('STATE_INVALID', `笔记已被外部修改：${note.id}`);
    }
    const result = await fs.writeAtomic(path, serializeNote({ ...note, updatedAt: clock.now() }));
    return { hash: result.hash };
  }

  return {
    async list() {
      const entries = await fs.list('library');
      const notes: NoteMeta[] = [];
      for (const entry of entries) {
        if (entry.kind !== 'file' || !entry.name.endsWith('.md')) continue;
        try {
          const note = parseNote(await fs.readText(entry.path));
          notes.push(
            Object.fromEntries(Object.entries(note).filter(([key]) => key !== 'body')) as NoteMeta,
          );
        } catch {
          // 损坏的笔记不阻塞列表。
        }
      }
      return notes;
    },

    read: readNote,

    write: writeNote,

    async move(id, to) {
      const note = await readNote(id);
      const expectedHash = await fs.hashFile(notePath(id));
      await writeNote({ ...note, status: to }, { expectedHash });
    },

    async hash(id) {
      return fs.hashFile(notePath(id));
    },
  };
}

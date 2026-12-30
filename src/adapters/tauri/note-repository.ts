import type { Note, NoteMeta } from '@kernel';
import { TouchstoneError, parseNoteMeta, toNoteMeta, toTouchstoneError } from '@kernel';
import type { Clock, NoteIssue, NoteRepository } from '@ports';
import type { FsPort } from './fs';

function notePath(id: string): string {
  if (!/^[A-Za-z0-9._-]+$/.test(id)) {
    throw new TouchstoneError('FILE_ESCAPE', `Invalid note id: ${id}`);
  }
  return `library/${id}.md`;
}

export function serializeNote(note: Note): string {
  const { body, ...meta } = note;
  return `---\n${JSON.stringify(meta, null, 2)}\n---\n${body}`;
}

export function parseNote(raw: string): Note {
  if (!raw.startsWith('---\n')) {
    throw new TouchstoneError('STATE_INVALID', 'Note is missing frontmatter');
  }
  const end = raw.indexOf('\n---', 4);
  if (end === -1) {
    throw new TouchstoneError('STATE_INVALID', 'Note frontmatter is not closed');
  }
  let value: unknown;
  try {
    value = JSON.parse(raw.slice(4, end));
  } catch {
    throw new TouchstoneError('STATE_INVALID', 'Note frontmatter is not valid JSON');
  }
  const meta = parseNoteMeta(value);
  const bodyStart = raw.indexOf('\n', end + 4);
  return { ...meta, body: bodyStart === -1 ? '' : raw.slice(bodyStart + 1) };
}

export function createTauriNoteRepository(deps: { fs: FsPort; clock: Clock }): NoteRepository {
  const { fs, clock } = deps;

  async function scanLibrary(): Promise<{ notes: NoteMeta[]; issues: NoteIssue[] }> {
    const entries = await fs.list('library');
    const notes: NoteMeta[] = [];
    const issues: NoteIssue[] = [];
    for (const entry of entries) {
      if (entry.kind !== 'file' || !entry.name.endsWith('.md')) continue;
      try {
        notes.push(toNoteMeta(parseNote(await fs.readText(entry.path))));
      } catch (error) {
        issues.push({ path: entry.path, message: toTouchstoneError(error).message });
      }
    }
    return { notes, issues };
  }

  async function readNote(id: string): Promise<Note> {
    return parseNote(await fs.readText(notePath(id)));
  }

  async function writeNote(note: Note, options?: { expectedHash?: string }) {
    const path = notePath(note.id);
    const stat = await fs.stat(path);
    const currentHash = stat.exists ? await fs.hashFile(path) : undefined;
    if (options?.expectedHash !== undefined && options.expectedHash !== currentHash) {
      throw new TouchstoneError('STATE_INVALID', `Note was modified externally: ${note.id}`);
    }
    const result = await fs.writeAtomic(path, serializeNote({ ...note, updatedAt: clock.now() }));
    return { hash: result.hash };
  }

  return {
    async list() {
      return (await scanLibrary()).notes;
    },

    async listInvalid() {
      return (await scanLibrary()).issues;
    },

    read: readNote,

    write: writeNote,

    async move(id, to) {
      const note = await readNote(id);
      const expectedHash = await fs.hashFile(notePath(id));
      await writeNote({ ...note, status: to }, { expectedHash });
    },

    async remove(id) {
      const path = notePath(id);
      const stat = await fs.stat(path);
      if (!stat.exists) throw new TouchstoneError('STATE_INVALID', `Note not found: ${id}`);
      // 删除只移动笔记文件；原件、导入记录与覆盖报告留在工作区，便于追查。
      return fs.moveToTrash(path);
    },

    async hash(id) {
      return fs.hashFile(notePath(id));
    },
  };
}

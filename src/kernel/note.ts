import type { NoteMeta, Verdict } from './note-meta';

export interface Note extends NoteMeta {
  body: string;
}

/** frontmatter 字段清单的唯一来源：`Note` 去掉正文即 `NoteMeta`。 */
export function toNoteMeta(note: Note): NoteMeta {
  return {
    id: note.id,
    title: note.title,
    status: note.status,
    verdict: note.verdict,
    tags: note.tags,
    source: note.source,
    cleaning: note.cleaning,
    rag: note.rag,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}

export function stripFrontmatter(raw: string): string {
  if (!raw.startsWith('---')) return raw;
  const end = raw.indexOf('\n---', 3);
  if (end === -1) return raw;
  const bodyStart = raw.indexOf('\n', end + 4);
  return bodyStart === -1 ? '' : raw.slice(bodyStart + 1);
}

export function searchNotes(notes: Note[], query: string): Note[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...notes];
  return notes.filter((note) => {
    const haystack = [note.title, note.body, ...note.tags].join('\n').toLowerCase();
    return haystack.includes(needle);
  });
}

export function excerpt(body: string, query: string, length = 96): string {
  const needle = query.trim().toLowerCase();
  const index = needle ? body.toLowerCase().indexOf(needle) : -1;
  if (index === -1) return body.slice(0, length);

  const before = Math.floor((length * 2) / 3);
  const after = Math.ceil(length / 3);
  const start = Math.max(0, index - before);
  const end = Math.min(body.length, index + after);
  return `${start > 0 ? '…' : ''}${body.slice(start, end)}${end < body.length ? '…' : ''}`;
}

export function verdictLabel(verdict: Verdict): '支持' | '证伪' | '待验证' {
  if (verdict === 'supported') return '支持';
  if (verdict === 'refuted') return '证伪';
  return '待验证';
}

export function noteStats(notes: Note[]): {
  notes: number;
  tags: number;
  verified: number;
  open: number;
} {
  return {
    notes: notes.length,
    tags: new Set(notes.flatMap((note) => note.tags)).size,
    verified: notes.filter((note) => note.verdict !== 'open').length,
    open: notes.filter((note) => note.verdict === 'open').length,
  };
}

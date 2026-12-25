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
    ...(note.summary !== undefined ? { summary: note.summary } : {}),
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

function queryTerms(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((term) => term.length > 0);
}

function scoreNote(note: Note, terms: string[]): number {
  const title = note.title.toLowerCase();
  const tags = note.tags.join(' ').toLowerCase();
  const body = note.body.toLowerCase();
  let score = 0;
  for (const term of terms) {
    if (title.includes(term)) score += 8;
    if (tags.includes(term)) score += 4;
    if (body.includes(term)) score += 1;
    if (!title.includes(term) && !tags.includes(term) && !body.includes(term)) return 0;
  }
  return score;
}

/** 多词按 AND 过滤，标题命中权重高于标签与正文；空查询保持原顺序。 */
export function searchNotes(notes: Note[], query: string): Note[] {
  const terms = queryTerms(query);
  if (terms.length === 0) return [...notes];
  return notes
    .map((note) => ({ note, score: scoreNote(note, terms) }))
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score)
    .map((item) => item.note);
}

export function excerpt(body: string, query: string, length = 96): string {
  const needles = [query.trim(), ...queryTerms(query)].filter((needle) => needle.length > 0);
  const lower = body.toLowerCase();
  const hit = needles
    .map((needle) => lower.indexOf(needle.toLowerCase()))
    .find((index) => index >= 0);
  const index = hit ?? -1;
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

import type { Note } from '@kernel';
import type { Clock, IdGenerator, NoteRepository, PublishStorage } from '@ports';

/**
 * 把工作区 `custom-documents/*.json` 中已经进入索引、但在笔记库还没有对应文件的
 * 历史文档同步成可编辑笔记。已经存在（按发布标题 / docId / 标题匹配）的不覆盖，
 * 避免把用户改过的正文重新冲掉。
 */
export interface IndexedDocSyncDeps {
  readonly storage: Pick<PublishStorage, 'list' | 'read'>;
  readonly repository: NoteRepository;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly workspace?: string;
}

export interface IndexedDocSyncResult {
  created: number;
  skipped: number;
  failed: number;
}

interface CustomDocument {
  title?: unknown;
  pageContent?: unknown;
  published?: unknown;
  url?: unknown;
}

function noteIdOfUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^touchstone:\/\/note\/(.+)$/.exec(value.trim());
  return match ? match[1]! : null;
}

function normalizeTitle(value: string): string {
  return value.trim().replace(/\.md$/i, '').replace(/\\/g, '/');
}

function keysOf(title: string): string[] {
  return [title.trim(), normalizeTitle(title)].filter((item) => item !== '');
}

export async function syncIndexedDocuments(
  deps: IndexedDocSyncDeps,
): Promise<IndexedDocSyncResult> {
  const result: IndexedDocSyncResult = { created: 0, skipped: 0, failed: 0 };
  let files: string[];
  try {
    files = (await deps.storage.list('custom-documents')).filter((file) =>
      file.toLowerCase().endsWith('.json'),
    );
  } catch {
    return result;
  }
  if (files.length === 0) return result;

  const existing = await deps.repository.list();
  const existingNotes = await Promise.all(
    existing.map((meta) => deps.repository.read(meta.id).catch(() => null)),
  );
  const known = new Set<string>();
  const knownIds = new Set<string>(existing.map((meta) => meta.id));
  for (const note of existingNotes) {
    if (!note) continue;
    for (const key of keysOf(note.title)) known.add(key);
    if (note.rag.publishedTitle) {
      for (const key of keysOf(note.rag.publishedTitle)) known.add(key);
    }
    if (note.rag.docId) known.add(note.rag.docId);
  }

  const now = deps.clock.now();
  for (const file of files) {
    const stem = file.replace(/\.json$/i, '');
    if (known.has(stem) || knownIds.has(stem)) {
      result.skipped += 1;
      continue;
    }
    try {
      const raw = await deps.storage.read(`custom-documents/${file}`);
      if (!raw) {
        result.skipped += 1;
        continue;
      }
      const parsed = JSON.parse(raw) as CustomDocument;
      const title = typeof parsed.title === 'string' ? parsed.title.trim() : '';
      const body = typeof parsed.pageContent === 'string' ? parsed.pageContent : '';
      if (!title || !body.trim()) {
        result.failed += 1;
        continue;
      }
      // 历史发布文档带 `url: touchstone://note/<noteId>`：对应笔记还在就跳过，
      // 避免笔记改过标题后因路径前缀不同被误判成缺失而生成重复笔记。
      const linkedNoteId = noteIdOfUrl(parsed.url);
      if (linkedNoteId && knownIds.has(linkedNoteId)) {
        result.skipped += 1;
        continue;
      }
      if (keysOf(title).some((key) => known.has(key))) {
        result.skipped += 1;
        continue;
      }
      const note: Note = {
        id: deps.ids.next('note'),
        title: normalizeTitle(title),
        status: 'published',
        verdict: 'open',
        tags: [],
        source: {
          kind: 'markdown',
          path: `custom-documents/${file}`,
          sha256: '',
          importedAt: now,
        },
        cleaning: { mode: 'fidelity', report: null, coverage: null },
        rag: {
          docId: stem,
          publishedTitle: title,
          publishedAt: now,
          contentHash: null,
          workspace: deps.workspace ?? 'rag2',
        },
        createdAt: now,
        updatedAt: now,
        body,
      };
      await deps.repository.write(note);
      knownIds.add(note.id);
      for (const key of keysOf(title)) known.add(key);
      known.add(stem);
      result.created += 1;
    } catch {
      result.failed += 1;
    }
  }
  return result;
}

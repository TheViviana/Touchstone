import { extractInlineTags, extractWikiLinks, normalizeTitle } from './markdown/links';
import type { WikiLinkRef } from './markdown/types';

export interface KnowledgeNote {
  id: string;
  title: string;
  body: string;
  tags: string[];
}

export interface Backlink {
  sourceId: string;
  sourceTitle: string;
  target: string;
  heading: string | null;
  line: number;
  snippet: string;
}

export interface TagCount {
  tag: string;
  count: number;
}

export interface UnresolvedLink extends WikiLinkRef {
  sourceId: string;
  sourceTitle: string;
}

export interface KnowledgeIndex {
  byId: Map<string, KnowledgeNote>;
  backlinks: Map<string, Backlink[]>;
  tags: TagCount[];
  unresolved: UnresolvedLink[];
}

export function resolveWikiNote(
  index: Pick<KnowledgeIndex, 'byId'>,
  target: string,
): KnowledgeNote | null {
  const direct = index.byId.get(target);
  if (direct) return direct;
  const wanted = normalizeTitle(target);
  if (!wanted) return null;
  for (const note of index.byId.values()) {
    if (normalizeTitle(note.title) === wanted) return note;
  }
  // 中日韩标题常被写成「恢复 演练」与「恢复演练」两种形态，去掉空白后再匹配一次。
  const compact = wanted.replace(/\s+/g, '');
  for (const note of index.byId.values()) {
    if (normalizeTitle(note.title).replace(/\s+/g, '') === compact) return note;
  }
  return null;
}

function snippetFor(body: string, line: number): string {
  const text = (body.split('\n')[line - 1] ?? '').trim();
  return text.length <= 96 ? text : `${text.slice(0, 95)}…`;
}

/**
 * 反向链接索引：只读派生数据，不落盘；每次笔记集合变化时重建即可。
 * 链接指向不存在的笔记时进入 `unresolved`，界面提示而不是静默丢弃。
 */
export function buildKnowledgeIndex(notes: KnowledgeNote[]): KnowledgeIndex {
  const byId = new Map<string, KnowledgeNote>();
  const backlinks = new Map<string, Backlink[]>();
  const unresolved: UnresolvedLink[] = [];
  const tagCounts = new Map<string, number>();

  for (const note of notes) {
    byId.set(note.id, note);
    for (const tag of new Set([...note.tags, ...extractInlineTags(note.body)])) {
      if (tag) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }

  for (const note of notes) {
    for (const link of extractWikiLinks(note.body)) {
      const target = resolveWikiNote({ byId }, link.target);
      if (!target) {
        unresolved.push({ ...link, sourceId: note.id, sourceTitle: note.title });
        continue;
      }
      if (target.id === note.id) continue;
      const list = backlinks.get(target.id) ?? [];
      list.push({
        sourceId: note.id,
        sourceTitle: note.title,
        target: link.target,
        heading: link.heading,
        line: link.line,
        snippet: snippetFor(note.body, link.line),
      });
      backlinks.set(target.id, list);
    }
  }

  const tags = [...tagCounts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((left, right) => right.count - left.count || left.tag.localeCompare(right.tag));

  return { byId, backlinks, tags, unresolved };
}

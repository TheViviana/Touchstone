import type { Note } from '@kernel';
import { extractInlineTags, translate } from '@kernel';

export type DirectoryTagMode = 'leaf' | 'full';
export type KnowledgeTagSource = 'explicit' | 'directory' | 'none';
export type KnowledgeGroupView = 'primary' | 'all';

export interface KnowledgeTag {
  name: string;
  source: KnowledgeTagSource;
}

export interface KnowledgeDocEntry {
  doc: string;
  mainTag: KnowledgeTag;
  otherTags: KnowledgeTag[];
  allTags: KnowledgeTag[];
  searchText: string;
}

export interface KnowledgeDocGroup {
  group: string;
  source: KnowledgeTagSource;
  docs: string[];
}

const UNTAGGED: KnowledgeTag = {
  name: translate('zh-Hans', 'knowledge.untagged'),
  source: 'none',
};
const SOURCE_RANK: Record<KnowledgeTagSource, number> = { explicit: 0, directory: 1, none: 2 };

function normalizeDocKey(value: string): string {
  return value.trim().replace(/\\/g, '/').replace(/\.md$/i, '');
}

function tagKey(value: string): string {
  return value.toLocaleLowerCase();
}

/** 去掉开头 #、首尾与连续空白，保留第一个出现的显示大小写。 */
export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').trim();
}

function uniqueTags(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const value of values) {
    const tag = normalizeTag(value);
    if (tag === '') continue;
    const key = tagKey(tag);
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return tags;
}

/** 按标题 / 历史发布标题 / docId 找到索引文档对应的工作区笔记。 */
export function findNoteForDocument(notes: readonly Note[], doc: string): Note | undefined {
  const normalized = normalizeDocKey(doc);
  const raw = doc.trim();
  if (normalized === '' && raw === '') return undefined;
  return notes.find((note) => {
    const titles = [note.title, note.rag.publishedTitle ?? ''].map(normalizeDocKey);
    return titles.includes(normalized) || (note.rag.docId ?? '') === raw;
  });
}

/** 优先取笔记标签与正文内联标签；没有显式标签时返回空数组，由知识库按目录自动补标签。 */
export function tagsForIndexedDocument(notes: readonly Note[], doc: string): string[] {
  const note = findNoteForDocument(notes, doc);
  if (!note) return [];
  return uniqueTags([...note.tags, ...extractInlineTags(note.body)]);
}

/** 无显式标签时取目录：leaf 只取末级目录（默认），full 取完整目录路径。 */
export function directoryTagForDocument(
  doc: string,
  mode: DirectoryTagMode = 'leaf',
): string | null {
  const normalized = doc.trim().replace(/\\/g, '/').replace(/\.md$/i, '');
  const parts = normalized.split('/').filter((part) => part.trim() !== '');
  parts.pop();
  if (parts.length === 0) return null;
  const picked = mode === 'full' ? parts.join('/') : (parts[parts.length - 1] ?? '');
  const tag = normalizeTag(picked);
  return tag === '' ? null : tag;
}

export function buildKnowledgeDocEntries(
  docs: readonly string[],
  tagsForDocument?: (doc: string) => readonly string[],
  directoryMode: DirectoryTagMode = 'leaf',
): KnowledgeDocEntry[] {
  return docs.map((doc) => {
    const explicit = uniqueTags(tagsForDocument?.(doc) ?? []).map((name): KnowledgeTag => ({
      name,
      source: 'explicit',
    }));
    let mainTag: KnowledgeTag;
    let otherTags: KnowledgeTag[] = [];
    if (explicit.length > 0) {
      mainTag = explicit[0]!;
      otherTags = explicit.slice(1);
    } else {
      const directory = directoryTagForDocument(doc, directoryMode);
      mainTag = directory ? { name: directory, source: 'directory' } : { ...UNTAGGED };
    }
    const allTags = [mainTag, ...otherTags];
    return {
      doc,
      mainTag,
      otherTags,
      allTags,
      searchText: [doc, ...allTags.map((tag) => tag.name)].join('\n').toLocaleLowerCase(),
    };
  });
}

export function filterKnowledgeDocEntries(
  entries: readonly KnowledgeDocEntry[],
  query: string,
  tagFilter: string | null,
): KnowledgeDocEntry[] {
  const needle = query.trim().toLocaleLowerCase();
  const activeTag = tagFilter ? tagKey(normalizeTag(tagFilter)) : '';
  return entries.filter((entry) => {
    if (needle !== '' && !entry.searchText.includes(needle)) return false;
    if (activeTag !== '' && !entry.allTags.some((tag) => tagKey(tag.name) === activeTag)) {
      return false;
    }
    return true;
  });
}

/**
 * 已索引文档分组：
 * - primary（默认）：每篇只进入一个主分组，显式首标签 > 末级目录 > 未标记；
 * - all：保留多标签浏览，同一篇按全部显式标签重复出现（无显式标签时只按目录或未标记）。
 * 分组按篇数降序，同篇数时显式标签优先，再按名称排序；未标记排最后。
 */
export function groupKnowledgeDocEntries(
  entries: readonly KnowledgeDocEntry[],
  view: KnowledgeGroupView = 'primary',
): KnowledgeDocGroup[] {
  const groups = new Map<string, KnowledgeDocGroup>();
  for (const entry of entries) {
    const tags = view === 'primary' ? [entry.mainTag] : entry.allTags;
    for (const tag of tags) {
      const existing = groups.get(tag.name);
      if (existing) {
        existing.docs.push(entry.doc);
        if (SOURCE_RANK[tag.source] < SOURCE_RANK[existing.source]) {
          existing.source = tag.source;
        }
      } else {
        groups.set(tag.name, { group: tag.name, source: tag.source, docs: [entry.doc] });
      }
    }
  }
  return [...groups.values()].sort(
    (left, right) =>
      right.docs.length - left.docs.length ||
      SOURCE_RANK[left.source] - SOURCE_RANK[right.source] ||
      left.group.localeCompare(right.group, 'zh-CN'),
  );
}

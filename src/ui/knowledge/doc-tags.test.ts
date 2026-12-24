import type { Note } from '@kernel';
import { expect, test } from 'vitest';
import {
  buildKnowledgeDocEntries,
  directoryTagForDocument,
  filterKnowledgeDocEntries,
  findNoteForDocument,
  groupKnowledgeDocEntries,
  normalizeTag,
  tagsForIndexedDocument,
} from './doc-tags';

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'n1',
    title: '03-MIT/06-Dotfiles.md',
    status: 'published',
    verdict: 'open',
    tags: ['Git', '运维'],
    source: { kind: 'markdown', path: '', sha256: '', importedAt: 't' },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: 'kb-1',
      publishedTitle: '03-MIT/06-Dotfiles.md',
      publishedAt: 't',
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: 't',
    updatedAt: 't',
    body: '正文提到 #Shell 与 `#代码`。',
    ...overrides,
  };
}

test('按标题/发布标题/docId 定位笔记并合并显式标签与正文内联标签', () => {
  const notes = [note()];
  expect(findNoteForDocument(notes, '03-MIT/06-Dotfiles.md')?.id).toBe('n1');
  expect(findNoteForDocument(notes, '03-MIT\\06-Dotfiles')?.id).toBe('n1');
  expect(findNoteForDocument(notes, 'kb-1')?.id).toBe('n1');
  expect(findNoteForDocument(notes, '缺失.md')).toBeUndefined();
  expect(findNoteForDocument(notes, '   ')).toBeUndefined();
  expect(tagsForIndexedDocument(notes, '03-MIT/06-Dotfiles.md')).toEqual(['Git', '运维', 'Shell']);
  expect(tagsForIndexedDocument(notes, '缺失.md')).toEqual([]);
  expect(tagsForIndexedDocument([note({ tags: ['  '], body: '无标签' })], 'kb-1')).toEqual([]);
});

test('标签规范化：去掉开头 # 与多余空白，按大小写不敏感去重并保留首个写法', () => {
  expect(normalizeTag('  #运维   备份 ')).toBe('运维 备份');
  expect(normalizeTag('###')).toBe('');
  const notes = [note({ tags: [' #Git ', 'git', '运维'], body: '正文 #Shell #shell' })];
  expect(tagsForIndexedDocument(notes, 'kb-1')).toEqual(['Git', '运维', 'Shell']);
});

test('目录自动标签默认只取末级目录，完整路径模式保留目录层级', () => {
  expect(directoryTagForDocument('课程/计算机网络/传输层.md')).toBe('计算机网络');
  expect(directoryTagForDocument('课程/计算机网络/传输层.md', 'full')).toBe('课程/计算机网络');
  expect(directoryTagForDocument('课程\\网络.md')).toBe('课程');
  expect(directoryTagForDocument('零散.md')).toBeNull();
  expect(directoryTagForDocument('   ')).toBeNull();
});

test('构建条目：显式首标签作为主标签，其余显式标签作为可筛选角标，无显式时退回目录或未标记', () => {
  const docs = ['git.md', '运维/备份.md', '运维/数据库/恢复.md', '零散.md'];
  const tagsForDocument = (doc: string) => (doc === 'git.md' ? ['#Git', '运维', 'git'] : []);
  const entries = buildKnowledgeDocEntries(docs, tagsForDocument);

  expect(entries[0]).toMatchObject({
    doc: 'git.md',
    mainTag: { name: 'Git', source: 'explicit' },
    otherTags: [{ name: '运维', source: 'explicit' }],
  });
  expect(entries[1]?.mainTag).toEqual({ name: '运维', source: 'directory' });
  expect(entries[1]?.otherTags).toEqual([]);
  expect(entries[2]?.mainTag).toEqual({ name: '数据库', source: 'directory' });
  expect(entries[3]?.mainTag).toEqual({ name: '未标记', source: 'none' });

  const fullEntries = buildKnowledgeDocEntries(docs, tagsForDocument, 'full');
  expect(fullEntries[2]?.mainTag).toEqual({ name: '运维/数据库', source: 'directory' });
});

test('过滤支持文档名/标签搜索与标签筛选，大小写和 # 前缀不敏感', () => {
  const docs = ['git.md', '运维/备份.md', '运维/数据库/恢复.md', '零散.md'];
  const tagsForDocument = (doc: string) => (doc === 'git.md' ? ['Git', '运维'] : []);
  const entries = buildKnowledgeDocEntries(docs, tagsForDocument);

  expect(filterKnowledgeDocEntries(entries, 'GIT', null).map((entry) => entry.doc)).toEqual([
    'git.md',
  ]);
  expect(filterKnowledgeDocEntries(entries, '运维', null).map((entry) => entry.doc)).toEqual([
    'git.md',
    '运维/备份.md',
    '运维/数据库/恢复.md',
  ]);
  expect(filterKnowledgeDocEntries(entries, '数据库', null).map((entry) => entry.doc)).toEqual([
    '运维/数据库/恢复.md',
  ]);
  expect(filterKnowledgeDocEntries(entries, '', '运维').map((entry) => entry.doc)).toEqual([
    'git.md',
    '运维/备份.md',
  ]);
  expect(filterKnowledgeDocEntries(entries, '', '#git').map((entry) => entry.doc)).toEqual([
    'git.md',
  ]);
  expect(filterKnowledgeDocEntries(entries, '不存在', null)).toEqual([]);
  expect(filterKnowledgeDocEntries(entries, '', '不存在')).toEqual([]);
});

test('主标签分组：每篇只进一个组，按篇数降序、同数显式优先，未标记最后', () => {
  const docs = ['课程/1.md', '课程/2.md', 'Git/3.md', 'B/4.md', 'C/5.md'];
  const tagsForDocument = (doc: string) => (doc === 'Git/3.md' ? ['Git', '运维'] : []);
  const entries = buildKnowledgeDocEntries(docs, tagsForDocument);
  const groups = groupKnowledgeDocEntries(entries, 'primary');

  expect(groups.map((group) => [group.group, group.source, group.docs.length])).toEqual([
    ['课程', 'directory', 2],
    ['Git', 'explicit', 1],
    ['B', 'directory', 1],
    ['C', 'directory', 1],
  ]);
  expect(groups.flatMap((group) => group.docs)).toEqual(docs);
});

test('全部标签分组：同一篇按全部显式标签重复，显式与目录同名时合并并标记为显式', () => {
  const docs = ['git.md', '运维/备份.md', '零散.md'];
  const tagsForDocument = (doc: string) => (doc === 'git.md' ? ['Git', '运维'] : []);
  const entries = buildKnowledgeDocEntries(docs, tagsForDocument);
  const groups = groupKnowledgeDocEntries(entries, 'all');

  expect(groups.map((group) => [group.group, group.source, group.docs])).toEqual([
    ['运维', 'explicit', ['git.md', '运维/备份.md']],
    ['Git', 'explicit', ['git.md']],
    ['未标记', 'none', ['零散.md']],
  ]);
});

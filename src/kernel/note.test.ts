import { expect, test } from 'vitest';
import type { Note } from './note';
import type { Verdict } from './note-meta';
import { excerpt, noteStats, searchNotes, stripFrontmatter, verdictLabel } from './note';

function note(id: string, title: string, verdict: Verdict = 'open'): Note {
  return {
    id,
    title,
    status: 'draft',
    verdict,
    tags: [title],
    source: { kind: 'manual', path: '', sha256: '', importedAt: '2026-12-20T00:00:00Z' },
    cleaning: { mode: 'fidelity', report: '', coverage: 1 },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
    body: `${title} 正文`,
  };
}

test('verdict 中文标签固定', () => {
  expect([verdictLabel('supported'), verdictLabel('refuted'), verdictLabel('open')]).toEqual([
    '支持',
    '证伪',
    '待验证',
  ]);
});

test('空查询保持原顺序', () => {
  const notes = [note('a', '备份'), note('b', '恢复')];
  expect(searchNotes(notes, '').map((item) => item.id)).toEqual(['a', 'b']);
});

test('搜索匹配标题、正文与标签', () => {
  const notes = [note('a', '备份'), note('b', '恢复')];
  expect(searchNotes(notes, '恢复').map((item) => item.id)).toEqual(['b']);
});

test('摘录在命中点前推三分之一开窗', () => {
  expect(excerpt('0123456789备份abcdef', '备份', 6)).toBe('…6789备份…');
});

test('统计等于逐篇汇总', () => {
  expect(
    noteStats([note('a', 'x', 'supported'), note('b', 'y', 'open'), note('c', 'z', 'refuted')]),
  ).toEqual({ notes: 3, tags: 3, verified: 2, open: 1 });
});

test('剥离 frontmatter 保留正文', () => {
  expect(stripFrontmatter('---\ntitle: 测试\n---\n正文\n第二行')).toBe('正文\n第二行');
  expect(stripFrontmatter('正文')).toBe('正文');
  expect(stripFrontmatter('---\ntitle: 未闭合')).toBe('---\ntitle: 未闭合');
  expect(stripFrontmatter('---\ntitle: 测试\n---')).toBe('');
});

test('摘录默认窗口长度为 96', () => {
  expect(excerpt('正'.repeat(200), '')).toHaveLength(96);
});

test('无命中或空查询时摘录不越界', () => {
  expect(excerpt('abcdef', '不存在', 3)).toBe('abc');
  expect(excerpt('abcdef', '', 3)).toBe('abc');
});

test('空知识库统计为零', () => {
  expect(noteStats([])).toEqual({ notes: 0, tags: 0, verified: 0, open: 0 });
});

import { expect, test } from 'vitest';
import { buildKnowledgeIndex, resolveWikiNote } from './knowledge';

const notes = [
  {
    id: 'n1',
    title: '备份策略',
    body: '参见 [[恢复演练]] 与 [[不存在的笔记]]\n\n#运维',
    tags: ['备份'],
  },
  {
    id: 'n2',
    title: '恢复 演练',
    body: '回到 [[备份策略#每日全量]]',
    tags: [],
  },
];

test('按标题与 id 解析双链目标', () => {
  const index = buildKnowledgeIndex(notes);
  expect(resolveWikiNote(index, '备份策略')?.id).toBe('n1');
  expect(resolveWikiNote(index, '  恢复   演练 ')?.id).toBe('n2');
  expect(resolveWikiNote(index, 'n2')?.id).toBe('n2');
  expect(resolveWikiNote(index, '不存在')).toBeNull();
});

test('反向链接记录来源、行号与摘要', () => {
  const index = buildKnowledgeIndex(notes);
  const back = index.backlinks.get('n2') ?? [];
  expect(back).toHaveLength(1);
  expect(back[0]).toMatchObject({ sourceId: 'n1', sourceTitle: '备份策略', line: 1 });
  expect(back[0]?.snippet).toContain('[[恢复演练]]');
});

test('指向缺失笔记的双链进入 unresolved 而不是被丢弃', () => {
  const index = buildKnowledgeIndex(notes);
  expect(index.unresolved.map((link) => link.target)).toEqual(['不存在的笔记']);
  expect(index.unresolved[0]?.sourceTitle).toBe('备份策略');
});

test('标签统计合并 frontmatter 与正文内联标签', () => {
  const index = buildKnowledgeIndex(notes);
  expect(index.tags).toEqual([
    { tag: '备份', count: 1 },
    { tag: '运维', count: 1 },
  ]);
});

test('自引用不产生反向链接', () => {
  const index = buildKnowledgeIndex([{ id: 'a', title: 'A', body: '[[A]]', tags: [] }]);
  expect(index.backlinks.get('a')).toBeUndefined();
});

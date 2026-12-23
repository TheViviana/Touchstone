import { expect, test } from 'vitest';
import {
  articleSummary,
  buildArticleInsights,
  buildLocalGraph,
  extractConcepts,
  secondDegreeNotes,
  unlinkedMentions,
} from './article-insights';
import type { KnowledgeIndex } from './knowledge';
import { buildKnowledgeIndex } from './knowledge';

const notes = [
  {
    id: 'a',
    title: '中心笔记',
    body: '[[乙篇#配置]] 与 [[丙篇]]\n\n部署手册里讲过步骤。部署手册再讲一次，步骤很重要。',
    tags: ['运维'],
  },
  { id: 'b', title: '乙篇', body: '继续看 [[丁篇]] 与 [[丙篇]]', tags: [] },
  { id: 'c', title: '丙篇', body: '继续看 [[丁篇]] 与 [[戊篇]]', tags: [] },
  { id: 'd', title: '丁篇', body: '终点', tags: [] },
  { id: 'e', title: '戊篇', body: '终点', tags: [] },
  { id: 'f', title: '部署手册', body: '没有被链接到。', tags: [] },
  { id: 'g', title: '反向笔记', body: '[[中心笔记]]', tags: [] },
  { id: 'h', title: '步骤', body: '终点', tags: [] },
  { id: 'i', title: '一次', body: '终点', tags: [] },
];

test('文章简介跳过标题、分隔线、表格与代码，只取第一段可读文本', () => {
  const body = [
    '# 备份策略',
    '',
    '---',
    '',
    '## 每日全量',
    '',
    '| 项目 | 频率 |',
    '| --- | --- |',
    '',
    '**每日**全量备份到 [[归档盘]]，保留 30 天。',
    '',
    '第二段不进入简介。',
  ].join('\n');

  expect(articleSummary(body)).toBe('每日全量备份到 归档盘，保留 30 天。');
  expect(articleSummary('# 只有标题')).toBe('');
  expect(articleSummary('很长的段落', 4)).toBe('很长的…');
  // 别名、嵌入与 Markdown 链接都只保留可读文字。
  expect(articleSummary('看 [[目标|别名]]、![[图.png]] 与 [文档](https://x) 的说明。')).toBe(
    '看 别名、图.png 与 文档 的说明。',
  );
});

test('主要概念按小标题、加粗词、高频词的顺序去重排序', () => {
  const body = [
    '# 备份策略',
    '',
    '## 每日全量',
    '',
    '用 **rsync** 同步到归档盘，rsync 每晚跑一次，rsync 失败会重试。',
    '',
    '## 每周校验',
  ].join('\n');

  const concepts = extractConcepts(body);
  expect(concepts.map((item) => item.term)).toEqual(['备份策略', '每日全量', '每周校验', 'rsync']);
  expect(concepts[3]).toMatchObject({ source: 'emphasis' });
  expect(concepts.filter((item) => item.term.toLowerCase() === 'rsync')).toHaveLength(1);
  // 高频词默认至少出现三次；提高阈值后只剩标题与加粗词。
  expect(extractConcepts('alpha alpha alpha beta beta').map((item) => item.term)).toEqual([
    'alpha',
  ]);
  expect(extractConcepts('alpha alpha alpha', { minFrequency: 4 })).toEqual([]);
});

test('概念跳过代码围栏、无字母词与停用词，并清理链接外壳', () => {
  const body = [
    '```',
    '# 代码里的假标题',
    '```',
    '',
    '# 真标题',
    '',
    '## !!!',
    '',
    `## ${'很长的标题'.repeat(9)}`,
    '',
    '**!!!** the the the the',
    '',
    '# [[目标|别名]] 与 [文档](https://x) 与 ![[图.png]]',
  ].join('\n');

  const terms = extractConcepts(body).map((item) => item.term);
  expect(terms).toContain('真标题');
  expect(terms).toContain('别名 与 文档 与 图.png');
  expect(terms).not.toContain('代码里的假标题');
  expect(terms).not.toContain('!!!');
  expect(terms.some((term) => term.startsWith('很长的标题'))).toBe(false);
  expect(terms).not.toContain('the');
});

test('出链按正文顺序进入 index.outgoing，自引用与缺失目标不进入', () => {
  const index = buildKnowledgeIndex([
    ...notes,
    { id: 'z', title: '自引用', body: '[[自引用]] 与 [[不存在]]', tags: [] },
  ]);

  expect(index.outgoing.get('a')?.map((edge) => edge.targetId)).toEqual(['b', 'c']);
  expect(index.edges).toHaveLength(7);
  expect(index.outgoing.get('z')).toBeUndefined();
});

test('二度关联只返回相隔两跳且非直接邻居的笔记，并带中间节点', () => {
  const index = buildKnowledgeIndex(notes);
  const related = secondDegreeNotes(index, 'a');
  expect(related.map((item) => item.id)).toEqual(['d', 'e']);
  expect(related[0]).toMatchObject({ via: '乙篇' });
});

test('未链接提及按出现次数排序，次数相同按标题排序', () => {
  const index = buildKnowledgeIndex(notes);
  const mentions = unlinkedMentions(index, 'a');
  expect(mentions.map((item) => item.noteId).sort()).toEqual(['f', 'h', 'i']);
  expect(
    mentions
      .filter((item) => item.count === 2)
      .map((item) => item.noteId)
      .sort(),
  ).toEqual(['f', 'h']);
  expect(mentions[2]).toMatchObject({ noteId: 'i', count: 1 });

  const linked = unlinkedMentions(index, 'b');
  expect(linked.map((item) => item.noteId)).not.toContain('d');
});

test('局部图谱：当前笔记居中，直接内环，二度外环，边只连真实关系', () => {
  const index = buildKnowledgeIndex(notes);
  const graph = buildLocalGraph(index, 'a');

  expect(graph.nodes).toHaveLength(6);
  expect(graph.nodes[0]).toMatchObject({ id: 'a', ring: 0, x: 50, y: 50 });
  expect(
    graph.nodes
      .filter((node) => node.ring === 1)
      .map((node) => node.id)
      .sort(),
  ).toEqual(['b', 'c', 'g']);
  expect(
    graph.nodes
      .filter((node) => node.ring === 2)
      .map((node) => node.id)
      .sort(),
  ).toEqual(['d', 'e']);
  // 两个直接邻居之间的真实双链也要画出来。
  expect(graph.edges).toEqual(
    expect.arrayContaining([
      { from: 'a', to: 'b' },
      { from: 'a', to: 'c' },
      { from: 'b', to: 'c' },
      { from: 'b', to: 'd' },
      { from: 'c', to: 'e' },
    ]),
  );
});

test('缺失笔记与空标题都有兜底，不会让图谱出现空洞标题', () => {
  const index = buildKnowledgeIndex(notes);
  const ghostEdge = { sourceId: 'a', targetId: 'ghost', alias: null, heading: null, line: 90 };
  const ghostIndex: KnowledgeIndex = {
    ...index,
    edges: [
      ...index.edges,
      ghostEdge,
      { sourceId: 'ghost', targetId: 'phantom', alias: null, heading: null, line: 91 },
    ],
    outgoing: new Map([...index.outgoing, ['a', [...(index.outgoing.get('a') ?? []), ghostEdge]]]),
  };

  const insights = buildArticleInsights(ghostIndex, 'a');
  expect(insights.outgoing.map((item) => item.title)).toContain('未命名笔记');
  expect(insights.secondDegree.map((item) => item.title)).toContain('未命名笔记');
  expect(insights.graph.nodes.map((node) => node.title)).toContain('未命名笔记');

  const untitled = buildKnowledgeIndex([{ id: 'u', title: '', body: '', tags: [] }]);
  expect(buildLocalGraph(untitled, 'u').nodes[0]?.title).toBe('未命名笔记');
});

test('右栏一次取全：出链、反链、二度、提及与图谱', () => {
  const index = buildKnowledgeIndex(notes);
  const insights = buildArticleInsights(index, 'a');
  expect(insights.outgoing.map((item) => item.title)).toEqual(['乙篇', '丙篇']);
  expect(insights.backlinks.map((item) => item.sourceTitle)).toEqual(['反向笔记']);
  expect(insights.secondDegree.map((item) => item.id).sort()).toEqual(['d', 'e']);
  expect(insights.mentions.map((item) => item.noteId).sort()).toEqual(['f', 'h', 'i']);
  expect(insights.graph.nodes).toHaveLength(6);

  expect(buildArticleInsights(index, '不存在')).toEqual({
    outgoing: [],
    backlinks: [],
    secondDegree: [],
    mentions: [],
    graph: { nodes: [], edges: [] },
  });
});

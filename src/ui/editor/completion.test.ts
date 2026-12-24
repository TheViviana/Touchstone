import { expect, test } from 'vitest';
import { filterWikiNotes, wikiCompletionSource } from './completion';

const notes = [
  { id: 'n1', title: '备份策略' },
  { id: 'n2', title: '恢复演练' },
  { id: 'n3', title: '备份恢复手册' },
];

test('标题前缀命中优先，其次包含命中', () => {
  expect(filterWikiNotes(notes, '备份').map((note) => note.id)).toEqual(['n1', 'n3']);
  expect(filterWikiNotes(notes, '恢复').map((note) => note.id)).toEqual(['n2', 'n3']);
  expect(filterWikiNotes(notes, 'n2').map((note) => note.id)).toEqual(['n2']);
});

test('空查询返回上限内的全部笔记', () => {
  expect(filterWikiNotes(notes, '', 2)).toHaveLength(2);
});

test('仅标题中段或编号命中时不按前缀优先，无命中时补全返回空', () => {
  expect(filterWikiNotes(notes, '手册').map((note) => note.id)).toEqual(['n3']);
  expect(filterWikiNotes(notes, 'n').map((note) => note.id)).toEqual(['n1', 'n2', 'n3']);

  const source = wikiCompletionSource(notes);
  const none = source({
    matchBefore: () => ({ from: 0, to: 4, text: '[[不存在' }),
    explicit: false,
  } as unknown as Parameters<typeof source>[0]);
  expect(none).toBeNull();
});

test('[[ 之后给出补全，输入别名或章节后停止', () => {
  const source = wikiCompletionSource(notes);
  const found = source({
    matchBefore: () => ({ from: 0, to: 4, text: '[[备份' }),
    explicit: false,
  } as unknown as Parameters<typeof source>[0]);
  expect(found?.from).toBe(2);
  expect(found?.options.map((option) => option.label)).toEqual(['备份策略', '备份恢复手册']);

  const none = source({
    matchBefore: () => null,
    explicit: false,
  } as unknown as Parameters<typeof source>[0]);
  expect(none).toBeNull();
});

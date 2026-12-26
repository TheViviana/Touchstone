import { expect, test } from 'vitest';
import {
  MEMORY_CONTEXT_CHARS,
  MEMORY_FILE_PATH,
  memoryQueryTerms,
  memoryTextHash,
  memoryVectorKey,
  parseMemoryVectors,
  pruneMemoryVectors,
  rankMemories,
  rankMemoriesByKeyword,
  truncateContext,
} from './assistant-memory';

test('回忆路径、文本哈希与向量键稳定且随文本变化', () => {
  expect(MEMORY_FILE_PATH).toBe('assistant/memories.json');
  const first = memoryTextHash('偏好先结论后证据');
  expect(first).toHaveLength(16);
  expect(memoryTextHash('偏好先结论后证据')).toBe(first);
  expect(memoryTextHash('偏好先结论后证据。')).not.toBe(first);
  expect(memoryVectorKey('mem-1', first)).toBe(`mem-1:${first}`);
});

test('rankMemories 按余弦相似度取 top-k，缺向量排末尾并保持原顺序', () => {
  const entries = [
    { id: 'a', text: '苹果' },
    { id: 'b', text: '香蕉' },
    { id: 'c', text: '没向量' },
  ];
  const vectors = {
    [memoryVectorKey('a', memoryTextHash('苹果'))]: [1, 0],
    [memoryVectorKey('b', memoryTextHash('香蕉'))]: [0, 1],
  };
  expect(rankMemories(entries, [1, 0.1], vectors, 2).map((item) => item.id)).toEqual(['a', 'b']);
  expect(rankMemories(entries, [1, 0], vectors, 3).map((item) => item.id)).toEqual(['a', 'b', 'c']);
  expect(rankMemories(entries, [1, 0], vectors, 0)).toEqual([]);
  expect(rankMemories([], [1, 0], vectors, 3)).toEqual([]);
  // 维度不一致或零向量不给分
  expect(
    rankMemories(
      [{ id: 'x', text: 'x' }],
      [1, 0],
      { [memoryVectorKey('x', memoryTextHash('x'))]: [1, 0, 0] },
      1,
    ),
  ).toHaveLength(1);
  expect(
    rankMemories(
      [{ id: 'z', text: 'z' }],
      [0, 0],
      {
        [memoryVectorKey('z', memoryTextHash('z'))]: [1, 0],
      },
      1,
    ),
  ).toHaveLength(1);
});

test('关键词排序：中文二元组与拉丁词命中优先，同分保持原顺序', () => {
  expect(memoryQueryTerms('Hi 偏好结论 a')).toEqual(['hi', '偏好', '好结', '结论']);
  expect(memoryQueryTerms('')).toEqual([]);
  const entries = [
    { id: '1', text: '我喜欢短答案' },
    { id: '2', text: '我偏好先结论后证据' },
    { id: '3', text: '其他偏好' },
  ];
  expect(rankMemoriesByKeyword(entries, '结论证据').map((item) => item.id)).toEqual([
    '2',
    '1',
    '3',
  ]);
  expect(rankMemoriesByKeyword(entries, '  ').map((item) => item.id)).toEqual(['1', '2', '3']);
  expect(rankMemoriesByKeyword(entries, '完全无关').map((item) => item.id)).toEqual([
    '1',
    '2',
    '3',
  ]);
});

test('truncateContext 按预算截断，非正预算返回空串', () => {
  const entries = [
    { id: 'a', text: '第一条' },
    { id: 'b', text: '第二条' },
  ];
  expect(truncateContext(entries, MEMORY_CONTEXT_CHARS)).toBe('- 第一条\n- 第二条');
  expect(truncateContext(entries, 6)).toBe('- 第一条\n');
  expect(truncateContext(entries, 0)).toBe('');
});

test('向量缓存解析与剪枝：坏数据忽略，只保留当前文本哈希命中的键', () => {
  expect(parseMemoryVectors(null)).toEqual({});
  expect(parseMemoryVectors('{bad')).toEqual({});
  expect(parseMemoryVectors('[]')).toEqual({});
  expect(
    parseMemoryVectors(
      JSON.stringify({
        ok: [1, 2],
        bad: [1, 'x'],
        nan: null,
        empty: [],
      }),
    ),
  ).toEqual({ ok: [1, 2], empty: [] });
  const entries = [{ id: 'a', text: '新文本' }];
  const validKey = memoryVectorKey('a', memoryTextHash('新文本'));
  const oldKey = memoryVectorKey('a', memoryTextHash('旧文本'));
  expect(pruneMemoryVectors({ [validKey]: [1], [oldKey]: [2] }, entries)).toEqual({
    [validKey]: [1],
  });
});

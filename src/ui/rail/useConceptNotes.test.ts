import { act, renderHook } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import type { ConceptStorage } from './useConceptNotes';
import { readConceptNotes, useConceptNotes, writeConceptNotes } from './useConceptNotes';

function memoryStorage(): ConceptStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

test('非法 JSON 与写入失败都退回空状态而不抛错', () => {
  const broken = { getItem: () => '{oops', setItem: () => undefined };
  expect(readConceptNotes(broken, 'n1')).toEqual({ terms: [], notes: {} });

  const failing = {
    getItem: () => null,
    setItem: () => {
      throw new Error('quota');
    },
  };
  expect(() =>
    writeConceptNotes(failing, 'n1', { terms: ['A'], notes: { A: '解释' } }),
  ).not.toThrow();
  expect(readConceptNotes({ getItem: () => 'null' }, 'n1')).toEqual({ terms: [], notes: {} });
});

test('往返只保留去重后的手动概念与非空解释', () => {
  const storage = memoryStorage();
  writeConceptNotes(storage, 'n1', {
    terms: ['备份', '备份', '空'],
    notes: { 备份: '每周全量', 空: '   ' },
  });

  expect(readConceptNotes(storage, 'n1')).toEqual({
    terms: ['备份', '空'],
    notes: { 备份: '每周全量' },
  });
});

test('旧版手写解释迁移为手动概念，不恢复已删除列表', () => {
  const storage = memoryStorage();
  storage.data.set(
    'touchstone.concepts.v1.n1',
    JSON.stringify({ notes: { 备份: '每周全量' }, removed: ['噪音'] }),
  );
  expect(readConceptNotes(storage, 'n1')).toEqual({
    terms: ['备份'],
    notes: { 备份: '每周全量' },
  });
});

test('hook 添加、去重、写解释、清空解释与删除都落到同一条存储', () => {
  const storage = memoryStorage();
  const { result } = renderHook(() => useConceptNotes('n1', storage));

  act(() => result.current.add(' 备份 '));
  act(() => result.current.add('备份'));
  act(() => result.current.add('   '));
  expect(result.current.terms).toEqual(['备份']);

  act(() => result.current.setNote('备份', '每周全量'));
  expect(result.current.notes['备份']).toBe('每周全量');
  act(() => result.current.setNote('备份', '   '));
  expect(result.current.notes['备份']).toBeUndefined();

  act(() => result.current.add('返回栈'));
  act(() => result.current.setNote('返回栈', '解释'));
  act(() => result.current.remove('返回栈'));
  act(() => result.current.remove('不存在'));
  expect(result.current.terms).toEqual(['备份']);
  expect(result.current.notes['返回栈']).toBeUndefined();
});

test('本地存储访问被拒绝时退回内存态', () => {
  const spy = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new Error('denied');
  });
  const { result } = renderHook(() => useConceptNotes('n1'));
  expect(result.current.terms).toEqual([]);
  act(() => result.current.add('A'));
  expect(result.current.terms).toEqual(['A']);
  spy.mockRestore();
});

test('没有可用存储时 hook 仍可读写内存态，切换笔记重新读取', () => {
  const { result } = renderHook(() => useConceptNotes('n1', null));
  act(() => result.current.add('备份'));
  expect(result.current.terms).toEqual(['备份']);

  const storage = memoryStorage();
  writeConceptNotes(storage, 'n2', { terms: ['乙'], notes: { 乙: '第二篇的解释' } });
  const changed = renderHook(({ id }: { id: string }) => useConceptNotes(id, storage), {
    initialProps: { id: 'n1' },
  });
  expect(changed.result.current.terms).toEqual([]);
  changed.rerender({ id: 'n2' });
  expect(changed.result.current.terms).toEqual(['乙']);
});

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
  expect(readConceptNotes(broken, 'n1')).toEqual({ notes: {}, removed: [] });

  const failing = {
    getItem: () => null,
    setItem: () => {
      throw new Error('quota');
    },
  };
  expect(() =>
    writeConceptNotes(failing, 'n1', { notes: { A: '解释' }, removed: [] }),
  ).not.toThrow();
  expect(readConceptNotes({ getItem: () => 'null' }, 'n1')).toEqual({ notes: {}, removed: [] });
});

test('往返只保留非空解释与字符串删除项', () => {
  const storage = memoryStorage();
  writeConceptNotes(storage, 'n1', {
    notes: { 备份: '每周全量', 空: '   ' },
    removed: ['噪音'],
  });

  const parsed = JSON.parse(storage.data.get('touchstone.concepts.v1.n1') ?? '{}');
  expect(readConceptNotes(storage, 'n1')).toEqual({
    notes: { 备份: '每周全量' },
    removed: ['噪音'],
  });
  expect(parsed.notes).toBeDefined();
});

test('hook 写解释、清空解释、删除与恢复都落到同一条存储', () => {
  const storage = memoryStorage();
  const { result } = renderHook(() => useConceptNotes('n1', storage));

  act(() => result.current.setNote('备份', '每周全量'));
  expect(result.current.notes['备份']).toBe('每周全量');

  act(() => result.current.setNote('备份', '   '));
  expect(result.current.notes['备份']).toBeUndefined();

  act(() => result.current.remove('返回栈'));
  act(() => result.current.remove('返回栈'));
  expect(result.current.removed).toEqual(['返回栈']);

  act(() => result.current.restore());
  expect(result.current.removed).toEqual([]);
  expect(readConceptNotes(storage, 'n1')).toEqual({ notes: {}, removed: [] });
});

test('本地存储访问被拒绝时退回内存态', () => {
  const spy = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new Error('denied');
  });
  const { result } = renderHook(() => useConceptNotes('n1'));
  expect(result.current.notes).toEqual({});
  act(() => result.current.setNote('A', '解释'));
  expect(result.current.notes['A']).toBe('解释');
  spy.mockRestore();
});

test('没有可用存储时 hook 仍可读写内存态', () => {
  const { result } = renderHook(() => useConceptNotes('n1', null));
  act(() => result.current.setNote('备份', '解释'));
  expect(result.current.notes['备份']).toBe('解释');
});

test('切换笔记 id 会重新读取该笔记的解释', () => {
  const storage = memoryStorage();
  writeConceptNotes(storage, 'n2', { notes: { 乙: '第二篇的解释' }, removed: [] });
  const { result, rerender } = renderHook(
    ({ id }: { id: string }) => useConceptNotes(id, storage),
    { initialProps: { id: 'n1' } },
  );
  expect(result.current.notes).toEqual({});

  rerender({ id: 'n2' });
  expect(result.current.notes['乙']).toBe('第二篇的解释');
});

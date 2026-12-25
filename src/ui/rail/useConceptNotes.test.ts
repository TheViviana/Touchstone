import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import type { ConceptNotesState } from '@kernel';
import type { ConceptNotesService } from '@services';
import { useConceptNotes } from './useConceptNotes';

function empty(): ConceptNotesState {
  return { terms: [], notes: {} };
}

function memoryService(initial: Record<string, ConceptNotesState> = {}) {
  const data = new Map(Object.entries(initial));
  const service: ConceptNotesService = {
    load: vi.fn(async (noteId: string) => data.get(noteId) ?? empty()),
    save: vi.fn(async (noteId: string, state: ConceptNotesState) => {
      data.set(noteId, state);
    }),
    remove: vi.fn(async (noteId: string) => {
      data.delete(noteId);
    }),
  };
  return { service, data };
}

test('载入后展示落盘的概念与解释', async () => {
  const { service } = memoryService({
    n1: { terms: ['备份'], notes: { 备份: '每周全量' } },
  });
  const { result } = renderHook(() => useConceptNotes('n1', service));

  await waitFor(() => expect(result.current.terms).toEqual(['备份']));
  expect(result.current.notes['备份']).toBe('每周全量');
});

test('添加去重、去空白、截断超长概念，并在达到上限后停止添加', async () => {
  const full = Array.from({ length: 100 }, (_, index) => `概念${index}`);
  const { service } = memoryService({ n1: { terms: full, notes: {} } });
  const { result } = renderHook(() => useConceptNotes('n1', service));
  await waitFor(() => expect(result.current.terms).toHaveLength(100));

  act(() => result.current.add('新概念'));
  expect(result.current.terms).toHaveLength(100);

  const small = memoryService();
  const { result: limited } = renderHook(() => useConceptNotes('n1', small.service));
  await waitFor(() => expect(limited.current.terms).toEqual([]));
  act(() => limited.current.add('   '));
  expect(limited.current.terms).toEqual([]);
  act(() => limited.current.add(` ${'长'.repeat(120)} `));
  expect(limited.current.terms).toEqual(['长'.repeat(80)]);
  act(() => limited.current.add('长'.repeat(80)));
  expect(limited.current.terms).toHaveLength(1);
  expect(small.service.save).toHaveBeenCalledTimes(1);
});

test('写解释、清空解释与删除都写回同一篇笔记', async () => {
  const { service, data } = memoryService({ n1: { terms: ['备份'], notes: {} } });
  const { result } = renderHook(() => useConceptNotes('n1', service));
  await waitFor(() => expect(result.current.terms).toEqual(['备份']));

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
  expect(data.get('n1')).toEqual({ notes: {}, terms: ['备份'] });
});

test('写盘失败不改本地状态也不抛错', async () => {
  const service: ConceptNotesService = {
    load: vi.fn(async () => empty()),
    save: vi.fn(async () => {
      throw new Error('磁盘只读');
    }),
    remove: vi.fn(async () => undefined),
  };
  const { result } = renderHook(() => useConceptNotes('n1', service));
  await waitFor(() => expect(service.load).toHaveBeenCalled());

  act(() => result.current.add('备份'));
  expect(result.current.terms).toEqual(['备份']);
});

test('载入失败退回空状态；载入期间已编辑则不被旧快照覆盖', async () => {
  const failing: ConceptNotesService = {
    load: vi.fn(async () => {
      throw new Error('读取失败');
    }),
    save: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
  };
  const broken = renderHook(() => useConceptNotes('n1', failing));
  await waitFor(() => expect(failing.load).toHaveBeenCalled());
  expect(broken.result.current.terms).toEqual([]);

  let resolveLoad: (state: ConceptNotesState) => void = () => undefined;
  const slow: ConceptNotesService = {
    load: vi.fn(
      () =>
        new Promise<ConceptNotesState>((resolve) => {
          resolveLoad = resolve;
        }),
    ),
    save: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
  };
  const { result: edited } = renderHook(() => useConceptNotes('n1', slow));
  act(() => edited.current.add('A'));
  act(() => resolveLoad({ terms: ['旧'], notes: {} }));
  await waitFor(() => expect(slow.load).toHaveBeenCalled());
  expect(edited.current.terms).toEqual(['A']);
});

test('切换笔记重新读取；没有注入服务时只写内存', async () => {
  const { service } = memoryService({
    n1: empty(),
    n2: { terms: ['乙'], notes: { 乙: '第二篇的解释' } },
  });
  const changed = renderHook(({ id }: { id: string }) => useConceptNotes(id, service), {
    initialProps: { id: 'n1' },
  });
  await waitFor(() => expect(service.load).toHaveBeenCalledWith('n1'));
  changed.rerender({ id: 'n2' });
  await waitFor(() => expect(changed.result.current.terms).toEqual(['乙']));

  const { result } = renderHook(() => useConceptNotes('n1', null));
  act(() => result.current.add('备份'));
  expect(result.current.terms).toEqual(['备份']);
});

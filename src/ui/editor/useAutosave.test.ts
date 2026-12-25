import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { autosaveSignature, useAutosave } from './useAutosave';

afterEach(() => {
  vi.useRealTimers();
});

test('autosaveSignature 把标题/状态/结论变化纳入保存比较', () => {
  const base = { title: 'A', body: 'B', status: 'draft', verdict: 'open', tags: ['运维'] };
  expect(autosaveSignature({ ...base })).toBe(autosaveSignature({ ...base }));
  expect(autosaveSignature({ ...base, title: 'C' })).not.toBe(autosaveSignature(base));
  expect(autosaveSignature({ ...base, status: 'cleaned' })).not.toBe(autosaveSignature(base));
  expect(autosaveSignature({ ...base, verdict: 'supported' })).not.toBe(autosaveSignature(base));
  expect(autosaveSignature({ ...base, tags: ['运维', '备份'] })).not.toBe(autosaveSignature(base));
});

test('正文变化后去抖自动保存', async () => {
  vi.useFakeTimers();
  const save = vi.fn().mockResolvedValue(true);
  const { result, rerender } = renderHook((props) => useAutosave(props), {
    initialProps: { value: 'A', savedValue: 'A', save, delayMs: 100 },
  });

  expect(result.current.status).toBe('idle');
  rerender({ value: 'B', savedValue: 'A', save, delayMs: 100 });
  expect(result.current.status).toBe('dirty');

  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(result.current.status).toBe('idle');
});

test('REG-016 默认去抖为 1200ms', async () => {
  vi.useFakeTimers();
  const save = vi.fn().mockResolvedValue(true);
  renderHook(() => useAutosave({ value: 'B', savedValue: 'A', save }));

  await act(async () => {
    await vi.advanceTimersByTimeAsync(1199);
  });
  expect(save).not.toHaveBeenCalled();

  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(save).toHaveBeenCalledTimes(1);
});

test('保存冲突时返回 conflict', async () => {
  vi.useFakeTimers();
  const save = vi.fn().mockResolvedValue(false);
  const { result } = renderHook(() =>
    useAutosave({ value: 'B', savedValue: 'A', save, delayMs: 50 }),
  );

  await act(async () => {
    await vi.advanceTimersByTimeAsync(50);
  });
  expect(result.current.status).toBe('conflict');
});

test('保存失败但不是冲突时返回 error', async () => {
  vi.useFakeTimers();
  const save = vi.fn().mockResolvedValue(false);
  const { result } = renderHook(() =>
    useAutosave({ value: 'B', savedValue: 'A', save, isConflict: () => false, delayMs: 50 }),
  );

  await act(async () => {
    await vi.advanceTimersByTimeAsync(50);
  });
  expect(result.current.status).toBe('error');
});

test('保存抛错时返回 error', async () => {
  vi.useFakeTimers();
  const save = vi.fn().mockRejectedValue(new Error('boom'));
  const { result } = renderHook(() =>
    useAutosave({ value: 'B', savedValue: 'A', save, delayMs: 50 }),
  );

  await act(async () => {
    await vi.advanceTimersByTimeAsync(50);
  });
  expect(result.current.status).toBe('error');
});

test('未变化时不触发保存', async () => {
  vi.useFakeTimers();
  const save = vi.fn().mockResolvedValue(true);
  renderHook(() => useAutosave({ value: 'A', savedValue: 'A', save, delayMs: 50 }));

  await act(async () => {
    await vi.advanceTimersByTimeAsync(200);
  });
  expect(save).not.toHaveBeenCalled();
});

test('saveNow 立即保存并返回结果', async () => {
  const save = vi.fn().mockResolvedValue(true);
  const { result } = renderHook(() => useAutosave({ value: 'B', savedValue: 'A', save }));

  let outcome = false;
  await act(async () => {
    outcome = await result.current.saveNow();
  });
  expect(outcome).toBe(true);
  expect(save).toHaveBeenCalledTimes(1);
  expect(result.current.status).toBe('idle');
});

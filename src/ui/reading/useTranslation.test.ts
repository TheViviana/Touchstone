import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { TouchstoneError } from '@kernel';
import type { TranslateHandlers, TranslateService } from '@services';
import { useTranslation } from './useTranslation';

beforeEach(() => {
  window.localStorage.clear();
});

interface Rig {
  service: TranslateService;
  handlers(): TranslateHandlers;
  resolve(): void;
  reject(error: unknown): void;
  start: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
}

function rig(): Rig {
  let current: TranslateHandlers | null = null;
  let settle: { resolve(): void; reject(error: unknown): void } | null = null;
  const start = vi.fn(
    (args: Parameters<TranslateService['start']>[0]) =>
      new Promise<void>((resolve, reject) => {
        current = args.handlers;
        settle = { resolve, reject };
      }),
  );
  const cancel = vi.fn();
  return {
    service: { start, cancel } as unknown as TranslateService,
    handlers() {
      if (current === null) throw new Error('尚未开始翻译');
      return current;
    },
    resolve() {
      settle?.resolve();
    },
    reject(error) {
      settle?.reject(error);
    },
    start,
    cancel,
  };
}

test('开始翻译后逐段累积，完成时标记 done', async () => {
  const fixture = rig();
  const { result } = renderHook(() =>
    useTranslation({ service: fixture.service, text: '甲。\n\n乙。', noteId: 'n1' }),
  );

  act(() => result.current.start());
  expect(result.current.state?.status).toBe('streaming');
  expect(fixture.start).toHaveBeenCalledWith(
    expect.objectContaining({ text: '甲。\n\n乙。', mode: 'ai', targetLang: '中文' }),
  );

  act(() => {
    fixture.handlers().onProgress?.({ done: 0, total: 2 });
    fixture.handlers().onSegment({ index: 0, source: '甲。', text: 'A' });
    fixture.handlers().onProgress?.({ done: 1, total: 2 });
  });
  expect(result.current.state?.segments).toEqual([{ index: 0, source: '甲。', text: 'A' }]);
  expect(result.current.state?.progress).toEqual({ done: 1, total: 2 });

  await act(async () => fixture.resolve());
  expect(result.current.state?.status).toBe('done');
});

test('取消立即标记 cancelled，旧请求晚返回也不再改状态', async () => {
  const fixture = rig();
  const { result } = renderHook(() =>
    useTranslation({ service: fixture.service, text: '甲。', noteId: 'n1' }),
  );

  act(() => result.current.start());
  act(() => result.current.cancel());
  expect(fixture.cancel).toHaveBeenCalled();
  expect(result.current.state?.status).toBe('cancelled');

  await act(async () => {
    fixture.reject(new TouchstoneError('CANCELLED', '已取消翻译'));
  });
  expect(result.current.state?.status).toBe('cancelled');
});

test('失败保留错误并在点击处提示', async () => {
  const fixture = rig();
  const onNotice = vi.fn();
  const { result } = renderHook(() =>
    useTranslation({ service: fixture.service, text: '甲。', noteId: 'n1', onNotice }),
  );

  act(() => result.current.start());
  await act(async () => fixture.reject(new Error('端点不可用')));
  expect(result.current.state?.status).toBe('error');
  expect(result.current.state?.error).toBe('翻译失败');
  expect(result.current.state?.errorDetail).toBe('端点不可用');
  expect(onNotice).toHaveBeenCalledWith('翻译失败');
});

test('非 Error 的失败给出可读兜底文案', async () => {
  const fixture = rig();
  const { result } = renderHook(() =>
    useTranslation({ service: fixture.service, text: '甲。', noteId: 'n1' }),
  );
  act(() => result.current.start());
  await act(async () => fixture.reject('boom'));
  expect(result.current.state?.status).toBe('error');
  expect(result.current.state?.error).toBe('翻译失败');
  expect(result.current.state?.errorDetail).toBe('boom');
});

test('关闭后旧请求的晚归结果被忽略', async () => {
  const fixture = rig();
  const { result } = renderHook(() =>
    useTranslation({ service: fixture.service, text: '甲。', noteId: 'n1' }),
  );
  act(() => result.current.start());
  const handlers = fixture.handlers();
  act(() => result.current.dismiss());
  act(() => {
    handlers.onSegment({ index: 0, source: '甲。', text: 'A' });
    handlers.onProgress?.({ done: 1, total: 1 });
  });
  await act(async () => fixture.resolve());
  expect(result.current.state).toBeNull();
});

test('切换笔记清空译文并中止旧请求', async () => {
  const fixture = rig();
  const { result, rerender } = renderHook(
    ({ noteId }) => useTranslation({ service: fixture.service, text: '甲。', noteId }),
    { initialProps: { noteId: 'n1' } },
  );

  act(() => result.current.start());
  act(() => {
    fixture.handlers().onSegment({ index: 0, source: '甲。', text: 'A' });
  });
  expect(result.current.state?.segments).toHaveLength(1);

  rerender({ noteId: 'n2' });
  expect(result.current.state).toBeNull();
  expect(fixture.cancel).toHaveBeenCalled();
});

test('未开始即取消与收到服务端错误码时状态处理正确', async () => {
  const fixture = rig();
  const onNotice = vi.fn();
  const { result } = renderHook(() =>
    useTranslation({ service: fixture.service, text: '甲。', noteId: 'n1', onNotice }),
  );

  act(() => result.current.cancel());
  expect(result.current.state).toBeNull();

  act(() => result.current.start());
  await act(async () => fixture.reject(new TouchstoneError('STATE_INVALID', '服务异常')));
  expect(result.current.state?.status).toBe('error');
  expect(result.current.state?.error).toBe('操作状态已变化，请刷新后重试');
  expect(result.current.state?.errorDetail).toBe('服务异常');
  expect(onNotice).toHaveBeenCalledWith('操作状态已变化，请刷新后重试');
});

test('未接入翻译服务时只提示，不进入翻译态', () => {
  const onNotice = vi.fn();
  const { result } = renderHook(() =>
    useTranslation({ service: undefined, text: '甲。', noteId: 'n1', onNotice }),
  );
  act(() => result.current.start());
  expect(onNotice).toHaveBeenCalledWith('翻译服务未接入');
  expect(result.current.state).toBeNull();
});

test('关闭译文立即清空并中止', () => {
  const fixture = rig();
  const { result } = renderHook(() =>
    useTranslation({ service: fixture.service, text: '甲。', noteId: 'n1' }),
  );
  act(() => result.current.start());
  act(() => result.current.dismiss());
  expect(result.current.state).toBeNull();
  expect(fixture.cancel).toHaveBeenCalled();
});

test('开始翻译时传入当前笔记 id，落盘完成后提示已保存', async () => {
  const fixture = rig();
  const onNotice = vi.fn();
  const { result } = renderHook(() =>
    useTranslation({ service: fixture.service, text: '甲。', noteId: 'n1', onNotice }),
  );

  act(() => result.current.start());
  expect(fixture.start).toHaveBeenCalledWith(expect.objectContaining({ noteId: 'n1' }));
  act(() => {
    fixture.handlers().onSaved?.({
      markdown: 'translations/n1/中文.md',
      mapping: 'translations/n1/中文.json',
    });
  });
  expect(onNotice).toHaveBeenCalledWith('译文已保存');

  await act(async () => fixture.resolve());
  expect(result.current.state?.status).toBe('done');
});

test('关闭译文后旧请求的保存完成提示被忽略', () => {
  const fixture = rig();
  const onNotice = vi.fn();
  const { result } = renderHook(() =>
    useTranslation({ service: fixture.service, text: '甲。', noteId: null, onNotice }),
  );

  act(() => result.current.start());
  const handlers = fixture.handlers();
  act(() => result.current.dismiss());
  act(() => {
    handlers.onSaved?.({
      markdown: 'translations/n1/中文.md',
      mapping: 'translations/n1/中文.json',
    });
  });
  expect(onNotice).not.toHaveBeenCalled();
});

test('命中缓存时提示复用的段数，取消后已完成段落仍保留', () => {
  const fixture = rig();
  const onNotice = vi.fn();
  const { result } = renderHook(() =>
    useTranslation({ service: fixture.service, text: '甲。\n\n乙。', noteId: 'n1', onNotice }),
  );

  act(() => result.current.start());
  act(() => {
    fixture.handlers().onCacheHit?.(2);
  });
  expect(onNotice).toHaveBeenCalledWith('已复用 2 段缓存译文');

  act(() => {
    fixture.handlers().onSegment({ index: 2, source: '丙。', text: 'C.' });
    result.current.cancel();
  });
  expect(result.current.state?.status).toBe('cancelled');
  expect(result.current.state?.segments).toEqual([{ index: 2, source: '丙。', text: 'C.' }]);
});

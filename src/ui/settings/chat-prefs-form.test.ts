import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import { useChatPrefsForm } from './chat-prefs-form';

beforeEach(() => localStorage.clear());

test('生成参数表单可逐项修改、保存并恢复推荐默认值', () => {
  const { result } = renderHook(() => useChatPrefsForm());
  expect(result.current.dirty).toBe(false);

  act(() => result.current.setMaxTokens(2048));
  act(() => result.current.setTopK(12));
  act(() => result.current.setSimilarityThreshold(0.4));
  act(() => result.current.setHistoryTurns(10));
  act(() => result.current.setRefusalResponse('资料不足'));
  expect(result.current.dirty).toBe(true);
  expect(result.current.draft.maxTokens).toBe(2048);
  expect(result.current.draft.topK).toBe(12);

  act(() => result.current.save());
  expect(result.current.savedAt).not.toBeNull();
  expect(result.current.dirty).toBe(false);

  act(() => result.current.reset());
  expect(result.current.draft.temperature).toBe(0.3);
  expect(result.current.draft.maxTokens).toBe(1024);
  expect(result.current.draft.topK).toBe(8);
  expect(result.current.draft.similarityThreshold).toBe(0.25);
  expect(result.current.draft.historyTurns).toBe(20);
  expect(result.current.draft.refusalResponse).toBe('资料中未提及该问题的确切依据。');
});

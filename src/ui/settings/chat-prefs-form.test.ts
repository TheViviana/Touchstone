import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import { useChatPrefsForm } from './chat-prefs-form';

beforeEach(() => localStorage.clear());

test('生成参数表单可逐项修改、保存并恢复推荐默认值', () => {
  const { result } = renderHook(() => useChatPrefsForm());
  expect(result.current.dirty).toBe(false);

  act(() => result.current.setMaxTokens(2048));
  act(() => result.current.setTopK(12));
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
});

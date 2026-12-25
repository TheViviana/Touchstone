import { act, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { beforeEach, expect, test } from 'vitest';
import { createTestServices } from '../../test/services';
import { AppServicesProvider } from '../shell/services-context';
import { useChatPrefsForm } from './chat-prefs-form';

const services = createTestServices();
const wrapper = ({ children }: { children?: ReactNode }) =>
  createElement(AppServicesProvider, { services, children });

beforeEach(() => localStorage.clear());

test('生成参数表单可逐项修改、保存并恢复推荐默认值', () => {
  const { result } = renderHook(() => useChatPrefsForm(), { wrapper });
  expect(result.current.dirty).toBe(false);

  act(() => result.current.setChatMode('chat'));
  act(() => result.current.setMaxContextChars(8000));
  act(() => result.current.setHistoryCharLimit(500));
  act(() => result.current.setQueryModePrompt('只依据资料'));
  expect(result.current.draft).toMatchObject({
    chatMode: 'chat',
    maxContextChars: 8000,
    historyCharLimit: 500,
    queryModePrompt: '只依据资料',
  });
  expect(result.current.dirty).toBe(true);

  act(() => result.current.save());
  expect(result.current.dirty).toBe(false);
  expect(result.current.savedAt).not.toBeNull();
  expect(services.chatPreferences.load()).toMatchObject({
    chatMode: 'chat',
    maxContextChars: 8000,
  });

  act(() => result.current.reset());
  expect(result.current.draft.chatMode).toBe('query');
  expect(services.chatPreferences.load().maxContextChars).toBe(6000);
});

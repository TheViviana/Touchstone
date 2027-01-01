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

test('生成参数表单可逐项修改、保存并恢复推荐默认值，且不覆盖系统提示词', () => {
  const { result } = renderHook(() => useChatPrefsForm(), { wrapper });
  expect(result.current.dirty).toBe(false);

  act(() => result.current.setChatMode('chat'));
  act(() => result.current.setMaxContextChars(8000));
  act(() => result.current.setHistoryCharLimit(500));
  expect(result.current.draft).toMatchObject({
    chatMode: 'chat',
    maxContextChars: 8000,
    historyCharLimit: 500,
  });
  expect(result.current.dirty).toBe(true);

  act(() => {
    result.current.save();
  });
  expect(result.current.dirty).toBe(false);
  expect(result.current.savedAt).not.toBeNull();
  expect(services.chatPreferences.load()).toMatchObject({
    chatMode: 'chat',
    maxContextChars: 8000,
  });

  act(() => result.current.reset());
  expect(result.current.draft.chatMode).toBe('query');
  expect(result.current.draft.maxContextChars).toBe(6000);
  expect(result.current.draft.systemPrompt).toBe(services.chatPreferences.load().systemPrompt);
  expect(result.current.dirty).toBe(true);
  expect(services.chatPreferences.load().maxContextChars).toBe(8000);
  act(() => {
    result.current.save();
  });
  expect(services.chatPreferences.load().maxContextChars).toBe(6000);
});

test('生成参数与系统提示词使用独立草稿和脏状态，保存互不覆盖', () => {
  services.chatPreferences.save({ ...services.chatPreferences.load(), systemPrompt: '先看资料' });
  const generation = renderHook(() => useChatPrefsForm(), { wrapper });
  const system = renderHook(() => useChatPrefsForm(undefined, 'system'), { wrapper });

  act(() => generation.result.current.setTemperature(0.9));
  expect(generation.result.current.dirty).toBe(true);
  expect(system.result.current.dirty).toBe(false);
  act(() => {
    generation.result.current.save();
  });
  expect(services.chatPreferences.load().systemPrompt).toBe('先看资料');

  act(() => system.result.current.setSystemPrompt('先结论'));
  expect(system.result.current.dirty).toBe(true);
  expect(generation.result.current.dirty).toBe(false);
  act(() => {
    system.result.current.save();
  });
  expect(services.chatPreferences.load()).toMatchObject({
    temperature: 0.9,
    systemPrompt: '先结论',
  });

  act(() => system.result.current.reset());
  expect(system.result.current.draft.systemPrompt).toBe('');
  expect(system.result.current.dirty).toBe(true);
  expect(generation.result.current.dirty).toBe(false);
});

test('放弃更改恢复上次保存值并清空已保存时间', () => {
  const { result } = renderHook(() => useChatPrefsForm(), { wrapper });
  act(() => result.current.setTemperature(0.9));
  act(() => {
    result.current.save();
  });
  act(() => result.current.setTemperature(1.2));
  expect(result.current.dirty).toBe(true);
  act(() => result.current.discard());
  expect(result.current.draft.temperature).toBe(0.9);
  expect(result.current.dirty).toBe(false);
  expect(result.current.savedAt).toBeNull();
});

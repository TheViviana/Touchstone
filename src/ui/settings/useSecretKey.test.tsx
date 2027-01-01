import { createMemoryKeyValueStore } from '@adapters';
import { createLocaleStore } from '@services';
import type { SettingsService } from '@services';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { LocaleProvider } from '../i18n/locale-context';
import { keyStatusLabel, useSecretKey } from './useSecretKey';
import type { SecretKeyKind } from './useSecretKey';

function makeSettings(overrides: Partial<Record<string, unknown>> = {}): SettingsService {
  const settings = {
    llmKeyStatus: vi.fn(async () => 'missing' as const),
    mineruKeyStatus: vi.fn(async () => 'missing' as const),
    imageKeyStatus: vi.fn(async () => 'configured' as const),
    ttsKeyStatus: vi.fn(async () => 'missing' as const),
    sttKeyStatus: vi.fn(async () => 'missing' as const),
    saveLlmKey: vi.fn(async () => undefined),
    saveMineruKey: vi.fn(async () => undefined),
    saveImageKey: vi.fn(async () => undefined),
    saveTtsKey: vi.fn(async () => undefined),
    saveSttKey: vi.fn(async () => undefined),
    clearLlmKey: vi.fn(async () => undefined),
    clearMineruKey: vi.fn(async () => undefined),
    clearImageKey: vi.fn(async () => undefined),
    clearTtsKey: vi.fn(async () => undefined),
    clearSttKey: vi.fn(async () => undefined),
    ...overrides,
  };
  return settings as unknown as SettingsService;
}

describe('keyStatusLabel', () => {
  test('四态映射与默认简体回落', () => {
    expect(keyStatusLabel('checking')).toBe('检查中');
    expect(keyStatusLabel('configured')).toBe('已配置');
    expect(keyStatusLabel('missing')).toBe('未配置');
    expect(keyStatusLabel('error')).toBe('读取失败');
    expect(keyStatusLabel('configured', (key) => key)).toBe('common.keyStatus.configured');
  });
});

describe('useSecretKey', () => {
  test('image / tts / stt 的保存与清除分别调用对应服务方法', async () => {
    const cases: Array<[SecretKeyKind, string, string, string]> = [
      ['image', 'imageKeyStatus', 'saveImageKey', 'clearImageKey'],
      ['tts', 'ttsKeyStatus', 'saveTtsKey', 'clearTtsKey'],
      ['stt', 'sttKeyStatus', 'saveSttKey', 'clearSttKey'],
    ];
    for (const [kind, statusMethod, saveMethod, clearMethod] of cases) {
      const settings = makeSettings();
      const { result } = renderHook(() => useSecretKey(settings, kind));
      await waitFor(() => expect(result.current.status).not.toBe('checking'));
      act(() => result.current.setDraft('sk-test'));
      await act(async () => {
        await result.current.save();
      });
      expect(settings[saveMethod as keyof SettingsService]).toHaveBeenCalledWith('sk-test');
      expect(result.current.status).toBe('configured');
      expect(result.current.message).toBe('API Key 已保存到本地凭据文件');
      await act(async () => {
        await result.current.clear();
      });
      expect(settings[clearMethod as keyof SettingsService]).toHaveBeenCalled();
      expect(result.current.status).toBe('missing');
      expect(result.current.message).toBe('已清除本地保存的 API Key');
      expect(settings[statusMethod as keyof SettingsService]).toHaveBeenCalled();
    }
  });

  test('读取/保存/清除异常落到本地化主文案与 detail', async () => {
    const settings = makeSettings({
      imageKeyStatus: vi.fn(async () => {
        throw new Error('read broken');
      }),
      saveTtsKey: vi.fn(async () => {
        throw new Error('boom');
      }),
      clearSttKey: vi.fn(async () => {
        throw new Error('nope');
      }),
    });
    const read = renderHook(() => useSecretKey(settings, 'image'));
    await waitFor(() => expect(read.result.current.status).toBe('error'));

    const save = renderHook(() => useSecretKey(settings, 'tts'));
    await waitFor(() => expect(save.result.current.status).toBe('missing'));
    await act(async () => {
      await save.result.current.save();
    });
    expect(save.result.current.message).toBe('保存 语音合成 API Key 失败');
    expect(save.result.current.detail).toBe('boom');

    const clear = renderHook(() => useSecretKey(settings, 'stt'));
    await waitFor(() => expect(clear.result.current.status).toBe('missing'));
    await act(async () => {
      await clear.result.current.clear();
    });
    expect(clear.result.current.message).toBe('清除 语音转写 API Key 失败');
    expect(clear.result.current.detail).toBe('nope');
  });

  test('未注入设置服务或正在保存时安全返回，不发起请求', async () => {
    const missing = renderHook(() => useSecretKey(undefined, 'llm'));
    await act(async () => {
      await missing.result.current.save();
      await missing.result.current.clear();
    });
    expect(missing.result.current.status).toBe('checking');

    let finish: () => void = () => {};
    const settings = makeSettings({
      saveLlmKey: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      ),
    });
    const { result } = renderHook(() => useSecretKey(settings, 'llm'));
    await waitFor(() => expect(result.current.status).toBe('missing'));
    act(() => result.current.setDraft('sk-busy'));
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.save();
    });
    await act(async () => {
      await result.current.save();
      finish();
      await pending;
    });
    expect(settings.saveLlmKey).toHaveBeenCalledTimes(1);
  });

  test('组件卸载后完成的保存不再广播给其他区块', async () => {
    let finish: () => void = () => {};
    const settings = makeSettings({
      saveLlmKey: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      ),
    });
    const { result, unmount } = renderHook(() => useSecretKey(settings, 'llm'));
    await waitFor(() => expect(result.current.status).toBe('missing'));
    act(() => result.current.setDraft('sk-late'));
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.save();
    });
    unmount();
    await act(async () => {
      finish();
      await pending;
    });
    expect(settings.saveLlmKey).toHaveBeenCalledTimes(1);
  });

  test('英文 locale 下标签与提示为英文', async () => {
    const settings = makeSettings();
    const store = createLocaleStore(createMemoryKeyValueStore());
    store.set('en');
    const wrapper = ({ children }: { children: ReactNode }) => (
      <LocaleProvider store={store}>{children}</LocaleProvider>
    );
    const { result } = renderHook(() => useSecretKey(settings, 'image'), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('configured'));
    expect(result.current.label).toBe('Image generation API Key');
    await act(async () => {
      await result.current.save();
    });
    expect(result.current.message).toBe('API Key saved to the local credentials file');
    await act(async () => {
      await result.current.clear();
    });
    expect(result.current.message).toBe('Removed the locally saved API Key');
  });
});

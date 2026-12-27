import type { AppConfigValues, DiagnosticsService, SettingsService } from '@services';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import type { PrefStorage } from '../settings/prefs';
import { OnboardingWizard } from './OnboardingWizard';

function fakeStorage(initial: Record<string, string> = {}): PrefStorage & {
  items: Map<string, string>;
} {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
  };
}

function configWith(patch: Partial<AppConfigValues> = {}): AppConfigValues {
  return {
    llmUrl: 'http://127.0.0.1:8000',
    llmModel: '',
    workspace: '',
    ...patch,
  } as unknown as AppConfigValues;
}

function fakeSettings(overrides: Partial<SettingsService> = {}): SettingsService {
  return {
    llmKeyStatus: vi.fn(async () => 'missing' as const),
    saveLlmKey: vi.fn(async () => undefined),
    clearLlmKey: vi.fn(async () => undefined),
    mineruKeyStatus: vi.fn(async () => 'missing' as const),
    saveMineruKey: vi.fn(async () => undefined),
    clearMineruKey: vi.fn(async () => undefined),
    imageKeyStatus: vi.fn(async () => 'missing' as const),
    saveImageKey: vi.fn(async () => undefined),
    clearImageKey: vi.fn(async () => undefined),
    ttsKeyStatus: vi.fn(async () => 'missing' as const),
    saveTtsKey: vi.fn(async () => undefined),
    clearTtsKey: vi.fn(async () => undefined),
    sttKeyStatus: vi.fn(async () => 'missing' as const),
    saveSttKey: vi.fn(async () => undefined),
    clearSttKey: vi.fn(async () => undefined),
    loadConfig: vi.fn(async () => configWith()),
    saveConfig: vi.fn(async (values) => ({ ...values })),
    listLlmModels: vi.fn(async () => ['e2e-chat']),
    ...overrides,
  };
}

function fakeDiagnostics(llmStatus: 'ok' | 'warn'): DiagnosticsService {
  return {
    supportsIntegrity: false,
    snapshot: vi.fn(async () => ({
      services: [
        {
          id: 'llm' as const,
          name: 'oMLX',
          status: llmStatus,
          detail: llmStatus === 'ok' ? '可用' : '连接被拒绝',
        },
      ],
      index: { chunks: 0, drift: false, detail: '空索引' },
      workspacePath: '/tmp/ws',
      logsPath: '/tmp/ws/.touchstone/jobs',
      modules: [],
      checkedAt: '2026-12-27T10:00:00+08:00',
    })),
    rebuildDatabase: vi.fn(async () => ({ notes: 0, versions: 0, skipped: [] })),
    exportBundle: vi.fn(async () => '/tmp/diag.md'),
    checkIntegrity: vi.fn(async () => ({
      notesInDb: 0,
      filesOnDisk: 0,
      chunksInIndex: 0,
      missingFiles: [],
      unindexedFiles: [],
      staleChunks: [],
      truncated: false,
    })),
  };
}

test('默认展示 oMLX 默认地址与三步进度，首焦点在标题', () => {
  render(
    <OnboardingWizard
      initialConfig={configWith({ llmUrl: '' })}
      storage={fakeStorage()}
      onClose={vi.fn()}
    />,
  );
  expect(screen.getByTestId('onboarding')).toHaveAttribute('aria-modal', 'true');
  expect(screen.getByRole('heading', { name: '首次使用引导' })).toHaveFocus();
  expect(screen.getByTestId('onboarding-llm-url')).toHaveValue('http://127.0.0.1:8000');
  expect(screen.getByText(/第 1 \/ 3 步/)).toBeInTheDocument();
});

test('跳过路径：按钮、Esc、点空白与关闭按钮都标记 skipped 并关闭', async () => {
  const storage = fakeStorage();
  const onClose = vi.fn();
  const view = render(
    <OnboardingWizard initialConfig={configWith()} storage={storage} onClose={onClose} />,
  );
  await userEvent.click(screen.getByTestId('onboarding-skip'));
  expect(storage.items.get('touchstone.onboarding')).toBe('skipped');
  expect(onClose).toHaveBeenLastCalledWith('skipped');
  view.unmount();

  const escapeStorage = fakeStorage();
  const escapeClose = vi.fn();
  const second = render(
    <OnboardingWizard initialConfig={configWith()} storage={escapeStorage} onClose={escapeClose} />,
  );
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(escapeStorage.items.get('touchstone.onboarding')).toBe('skipped');
  expect(escapeClose).toHaveBeenLastCalledWith('skipped');
  second.unmount();

  const outsideStorage = fakeStorage();
  const outsideClose = vi.fn();
  render(
    <OnboardingWizard
      initialConfig={configWith()}
      storage={outsideStorage}
      onClose={outsideClose}
    />,
  );
  fireEvent.pointerDown(document.body);
  expect(outsideStorage.items.get('touchstone.onboarding')).toBe('skipped');
  expect(outsideClose).toHaveBeenLastCalledWith('skipped');
  cleanup();
});

test('完成路径：保存改过的地址、检测连接成功、走完三步并标记 done', async () => {
  const storage = fakeStorage();
  const onClose = vi.fn();
  const settings = fakeSettings();
  render(
    <OnboardingWizard
      initialConfig={configWith()}
      settings={settings}
      diagnostics={fakeDiagnostics('ok')}
      storage={storage}
      onClose={onClose}
    />,
  );

  const urlInput = screen.getByTestId('onboarding-llm-url');
  await userEvent.clear(urlInput);
  await userEvent.type(urlInput, 'http://127.0.0.1:8001');
  await userEvent.click(screen.getByTestId('onboarding-probe-button'));
  expect(await screen.findByTestId('onboarding-probe-result')).toHaveTextContent('连接成功');
  expect(settings.saveConfig).toHaveBeenCalledWith(
    expect.objectContaining({ llmUrl: 'http://127.0.0.1:8001' }),
  );
  expect(await screen.findByTestId('onboarding-saved-note')).toHaveTextContent('服务地址已保存');

  await userEvent.click(screen.getByTestId('onboarding-next'));
  expect(await screen.findByTestId('onboarding-step-2')).toHaveTextContent('只保存在本地工作区');
  expect(screen.getByTestId('onboarding-workspace')).toHaveTextContent('默认工作区');
  await userEvent.click(screen.getByTestId('onboarding-next'));
  expect(await screen.findByTestId('onboarding-step-3')).toBeInTheDocument();
  expect(screen.getByTestId('onboarding-summary-url')).toHaveTextContent('http://127.0.0.1:8001');
  await userEvent.click(screen.getByTestId('onboarding-finish'));
  expect(storage.items.get('touchstone.onboarding')).toBe('done');
  expect(onClose).toHaveBeenLastCalledWith('done');
});

test('稍后配置跳过保存直接到第二步；保存失败只提示并可继续下一步', async () => {
  const settings = fakeSettings({
    saveConfig: vi.fn(async () => {
      throw Object.assign(new Error('只读'), { code: 'FILE_READ_ONLY' });
    }),
  });
  const onClose = vi.fn();
  render(
    <OnboardingWizard
      initialConfig={configWith()}
      settings={settings}
      storage={fakeStorage()}
      onClose={onClose}
    />,
  );
  await userEvent.type(screen.getByTestId('onboarding-llm-url'), '/v1');
  await userEvent.click(screen.getByTestId('onboarding-next'));
  expect(await screen.findByTestId('onboarding-save-error')).toHaveTextContent('服务地址保存失败');
  expect(await screen.findByTestId('onboarding-step-2')).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('onboarding-prev'));
  expect(await screen.findByTestId('onboarding-step-1')).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('onboarding-later'));
  expect(await screen.findByTestId('onboarding-step-2')).toBeInTheDocument();
});

test('检测连接：不可用展示失败原因；保存地址失败只提示；模型列表回退与无检测能力', async () => {
  const settings = fakeSettings();
  const view = render(
    <OnboardingWizard
      initialConfig={configWith()}
      settings={settings}
      diagnostics={fakeDiagnostics('warn')}
      storage={fakeStorage()}
      onClose={vi.fn()}
    />,
  );
  await userEvent.clear(screen.getByTestId('onboarding-llm-url'));
  await userEvent.type(screen.getByTestId('onboarding-llm-url'), 'http://127.0.0.1:8001');
  await userEvent.click(screen.getByTestId('onboarding-probe-button'));
  expect(await screen.findByTestId('onboarding-probe-result')).toHaveTextContent('连接失败');
  expect(screen.getByTestId('onboarding-probe-result')).toHaveTextContent('连接被拒绝');
  view.unmount();

  const failingSave = fakeSettings({
    saveConfig: vi.fn(async () => {
      throw Object.assign(new Error('只读'), { code: 'FILE_READ_ONLY' });
    }),
  });
  const second = render(
    <OnboardingWizard
      initialConfig={configWith()}
      settings={failingSave}
      diagnostics={fakeDiagnostics('ok')}
      storage={fakeStorage()}
      onClose={vi.fn()}
    />,
  );
  await userEvent.clear(screen.getByTestId('onboarding-llm-url'));
  await userEvent.type(screen.getByTestId('onboarding-llm-url'), 'http://127.0.0.1:8002');
  await userEvent.click(screen.getByTestId('onboarding-probe-button'));
  expect(await screen.findByTestId('onboarding-probe-result')).toHaveTextContent('保存地址失败');
  second.unmount();

  const modelsOnly = render(
    <OnboardingWizard
      initialConfig={configWith()}
      settings={fakeSettings()}
      storage={fakeStorage()}
      onClose={vi.fn()}
    />,
  );
  await userEvent.click(screen.getByTestId('onboarding-probe-button'));
  expect(await screen.findByTestId('onboarding-probe-result')).toHaveTextContent(
    '连接成功：发现 1 个模型',
  );
  modelsOnly.unmount();

  const noAbility = render(
    <OnboardingWizard initialConfig={configWith()} storage={fakeStorage()} onClose={vi.fn()} />,
  );
  await userEvent.click(screen.getByTestId('onboarding-probe-button'));
  expect(await screen.findByTestId('onboarding-probe-result')).toHaveTextContent(
    '当前环境未提供连接检测',
  );
  expect(screen.getByTestId('onboarding-settings-hint')).toBeInTheDocument();
  noAbility.unmount();
});

test('API Key 走既有 secret 链路保存并刷新状态', async () => {
  const settings = fakeSettings({
    saveLlmKey: vi.fn(async () => undefined),
    llmKeyStatus: vi.fn(async () => 'missing' as const),
  });
  render(
    <OnboardingWizard
      initialConfig={configWith()}
      settings={settings}
      storage={fakeStorage()}
      onClose={vi.fn()}
    />,
  );
  await waitFor(() =>
    expect(screen.getByTestId('onboarding-key-status')).toHaveTextContent('未配置'),
  );
  await userEvent.type(screen.getByTestId('onboarding-api-key'), 'sk-local');
  await userEvent.click(screen.getByTestId('onboarding-save-key'));
  await waitFor(() => expect(settings.saveLlmKey).toHaveBeenCalledWith('sk-local'));
  expect(screen.getByTestId('onboarding-key-status')).toHaveTextContent('已配置');
  expect(screen.getByTestId('onboarding-key-status')).toHaveTextContent(
    'API Key 已保存到本地凭据文件',
  );
});

test('检测连接异常：诊断抛错、缺少模型服务条目或模型列表失败都只提示不阻断', async () => {
  const throwing = render(
    <OnboardingWizard
      initialConfig={configWith()}
      settings={fakeSettings()}
      diagnostics={
        {
          ...fakeDiagnostics('ok'),
          snapshot: vi.fn(async () => {
            throw Object.assign(new Error('x'), { code: 'HTTP_TRANSPORT' });
          }),
        } as DiagnosticsService
      }
      storage={fakeStorage()}
      onClose={vi.fn()}
    />,
  );
  await userEvent.click(screen.getByTestId('onboarding-probe-button'));
  expect(await screen.findByTestId('onboarding-probe-result')).toHaveTextContent(
    '连接失败：网络连接失败',
  );
  throwing.unmount();

  const empty = render(
    <OnboardingWizard
      initialConfig={configWith()}
      settings={fakeSettings()}
      diagnostics={
        {
          ...fakeDiagnostics('ok'),
          snapshot: vi.fn(async () => ({
            ...(await fakeDiagnostics('ok').snapshot()),
            services: [],
          })),
        } as DiagnosticsService
      }
      storage={fakeStorage()}
      onClose={vi.fn()}
    />,
  );
  await userEvent.click(screen.getByTestId('onboarding-probe-button'));
  expect(await screen.findByTestId('onboarding-probe-result')).toHaveTextContent(
    '连接失败：未返回模型服务状态',
  );
  empty.unmount();

  render(
    <OnboardingWizard
      initialConfig={configWith()}
      settings={fakeSettings({
        listLlmModels: vi.fn(async () => {
          throw Object.assign(new Error('y'), { code: 'LLM_UNAVAILABLE' });
        }),
      })}
      storage={fakeStorage()}
      onClose={vi.fn()}
    />,
  );
  await userEvent.click(screen.getByTestId('onboarding-probe-button'));
  expect(await screen.findByTestId('onboarding-probe-result')).toHaveTextContent(
    '连接失败：模型服务暂不可用',
  );
});

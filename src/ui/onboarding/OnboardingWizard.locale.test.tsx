import type { AppConfigValues, DiagnosticsService, SettingsService } from '@services';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import type { PrefStorage } from '../settings/prefs';
import { OnboardingWizard } from './OnboardingWizard';

function englishServices() {
  window.localStorage.clear();
  const services = createTestServices();
  services.locale.set('en');
  return services;
}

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

function fakeDiagnostics(status: 'ok' | 'warn', detail: string): DiagnosticsService {
  return {
    supportsIntegrity: false,
    snapshot: vi.fn(async () => ({
      services: [
        {
          id: 'llm' as const,
          name: 'oMLX',
          status,
          detail,
        },
      ],
      index: { chunks: 0, drift: false, detail: 'empty' },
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

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = '';
  delete document.documentElement.dataset.locale;
});

test('English：三步文案、按钮、检测连接与完成交互', async () => {
  const onClose = vi.fn();
  renderWithServices(
    <OnboardingWizard
      initialConfig={configWith({ llmUrl: '' })}
      settings={fakeSettings()}
      diagnostics={fakeDiagnostics('ok', 'ready')}
      storage={fakeStorage()}
      onClose={onClose}
    />,
    englishServices(),
  );

  expect(screen.getByRole('dialog', { name: 'Getting started' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Getting started' })).toBeVisible();
  expect(screen.getByText('Step 1 of 3 · Model service')).toBeVisible();
  expect(screen.getByLabelText('Model service URL')).toHaveValue('http://127.0.0.1:8000');
  expect(screen.getByLabelText('API Key')).toHaveAttribute(
    'placeholder',
    'Enter it and click Save on the right',
  );
  expect(
    screen.getByText('API Key (optional, if the service requires authentication)'),
  ).toBeVisible();
  await waitFor(() =>
    expect(screen.getByTestId('onboarding-key-status')).toHaveTextContent(
      'API Key: Not configured',
    ),
  );
  expect(screen.getByRole('button', { name: 'Save API Key' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Configure later' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Skip and start writing' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Close guide' })).toBeVisible();

  await userEvent.click(screen.getByRole('button', { name: 'Test connection' }));
  expect(await screen.findByTestId('onboarding-probe-result')).toHaveTextContent(
    'Connected: ready',
  );

  await userEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByTestId('onboarding-step-2')).toBeVisible();
  expect(screen.getByText('Step 2 of 3 · Workspace and storage')).toBeVisible();
  expect(
    screen.getByText(
      'Everything is stored only in your local workspace (on your computer) and is never uploaded to the cloud; Q&A, translation, and writing only access the model service you configure.',
    ),
  ).toBeVisible();
  expect(screen.getByText('Current workspace:')).toBeVisible();
  expect(screen.getByTestId('onboarding-workspace')).toHaveTextContent(
    'Default workspace (determined by app configuration)',
  );
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled();

  await userEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByTestId('onboarding-step-3')).toBeVisible();
  expect(screen.getByText('Step 3 of 3 · Get started')).toBeVisible();
  expect(screen.getByText('You are ready to start writing notes:')).toBeVisible();
  expect(screen.getByTestId('onboarding-summary-url')).toHaveTextContent(
    'Model service URL: http://127.0.0.1:8000',
  );
  expect(screen.getByTestId('onboarding-summary-key')).toHaveTextContent('API Key: Not configured');
  expect(screen.getByText('Local workspace:')).toBeVisible();
  expect(
    screen.getByText(
      'The model URL, key, and workspace can be changed anytime in Settings; this guide does not create notes or write any user data.',
    ),
  ).toBeVisible();

  await userEvent.click(screen.getByRole('button', { name: 'Get started' }));
  expect(onClose).toHaveBeenLastCalledWith('done');
});

test('English：保存失败以错误码主文案展示，原始信息只进详情', async () => {
  const settings = fakeSettings({
    saveConfig: vi.fn(async () => {
      throw Object.assign(new Error('EACCES: read-only'), { code: 'FILE_READ_ONLY' });
    }),
  });
  renderWithServices(
    <OnboardingWizard
      initialConfig={configWith()}
      settings={settings}
      storage={fakeStorage()}
      onClose={vi.fn()}
    />,
    englishServices(),
  );

  await userEvent.type(screen.getByLabelText('Model service URL'), '/v1');
  await userEvent.click(screen.getByRole('button', { name: 'Next' }));

  const alert = await screen.findByTestId('onboarding-save-error');
  expect(alert).toHaveTextContent('The file or directory is read-only.');
  expect(alert).toHaveTextContent('EACCES: read-only');
  expect(await screen.findByTestId('onboarding-step-2')).toBeVisible();
});

test('English：检测连接失败、无检测能力与模型列表回退', async () => {
  const view = renderWithServices(
    <OnboardingWizard
      initialConfig={configWith()}
      settings={fakeSettings()}
      diagnostics={fakeDiagnostics('warn', 'connection refused')}
      storage={fakeStorage()}
      onClose={vi.fn()}
    />,
    englishServices(),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Test connection' }));
  expect(await screen.findByTestId('onboarding-probe-result')).toHaveTextContent(
    'Connection failed: connection refused',
  );
  view.unmount();

  const models = renderWithServices(
    <OnboardingWizard
      initialConfig={configWith()}
      settings={fakeSettings({ listLlmModels: vi.fn(async () => ['m1', 'm2']) })}
      storage={fakeStorage()}
      onClose={vi.fn()}
    />,
    englishServices(),
  );
  await userEvent.click(screen.getByRole('button', { name: 'Test connection' }));
  expect(await screen.findByTestId('onboarding-probe-result')).toHaveTextContent(
    'Connected: 2 models',
  );
  models.unmount();

  renderWithServices(
    <OnboardingWizard initialConfig={configWith()} storage={fakeStorage()} onClose={vi.fn()} />,
    englishServices(),
  );
  expect(screen.getByTestId('onboarding-settings-hint')).toHaveTextContent(
    'No settings service is available in this environment, so nothing is written; you can skip to the next step.',
  );
  expect(screen.getByTestId('onboarding-key-status')).toHaveTextContent('API Key: Checking');
  expect(screen.getByRole('button', { name: 'Skip and start writing' })).toBeVisible();
});

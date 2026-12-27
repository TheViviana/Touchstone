import { createMemoryNoteRepository } from '@adapters';
import type { Note } from '@kernel';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { createWorkspaceStore, noPublishedRecords } from '@services';
import type { SettingsService } from '@services';
import { createTestServices } from '../test/services';
import { App } from './App';

const services = createTestServices();

vi.mock('./editor/MarkdownEditor', () => ({
  default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <textarea
      aria-label="Markdown 正文"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

const clock = { now: () => '2026-12-20T00:00:00.000Z' };
const ids = { next: (prefix: string) => `${prefix}-1` };

function makeStore(repository: Parameters<typeof createWorkspaceStore>[0]['repository']) {
  return createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: noPublishedRecords,
  });
}

function sample(overrides: Partial<Note> = {}): Note {
  return {
    id: 'n1',
    title: '备份策略',
    status: 'draft',
    verdict: 'open',
    tags: ['备份'],
    source: { kind: 'manual', path: '', sha256: '', importedAt: clock.now() },
    cleaning: { mode: 'fidelity', report: '', coverage: 1 },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body: '| 项目 | 频率 |\n| --- | --- |\n| 全量 | 每周 |',
    ...overrides,
  };
}

function onboardingSettings(overrides: Partial<SettingsService> = {}): SettingsService {
  return {
    loadConfig: vi.fn(async () => ({
      llmUrl: 'http://127.0.0.1:8000',
      llmModel: '',
      workspace: '',
    })),
    saveConfig: vi.fn(async (values) => values),
    llmKeyStatus: vi.fn(async () => 'missing' as const),
    saveLlmKey: vi.fn(async () => undefined),
    clearLlmKey: vi.fn(async () => undefined),
    ...overrides,
  } as unknown as SettingsService;
}

test('首次配置向导：无可用模型配置时显示，跳过写入偏好后关闭，重新打开引导事件再次显示', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = makeStore(repository);
  await store.load();
  window.localStorage.removeItem('touchstone.onboarding');

  render(<App services={services} store={store} settings={onboardingSettings()} />);
  expect(await screen.findByTestId('onboarding')).toBeInTheDocument();

  await userEvent.click(screen.getByTestId('onboarding-skip'));
  expect(screen.queryByTestId('onboarding')).not.toBeInTheDocument();
  expect(window.localStorage.getItem('touchstone.onboarding')).toBe('skipped');

  act(() => {
    window.dispatchEvent(new Event('touchstone:restart-onboarding'));
  });
  expect(await screen.findByTestId('onboarding')).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('onboarding-close'));
  expect(screen.queryByTestId('onboarding')).not.toBeInTheDocument();
});

test('首次配置向导：已完成偏好或读取配置失败时不显示；未注入设置服务时仅重开事件显示本地向导', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = makeStore(repository);
  await store.load();
  window.localStorage.setItem('touchstone.onboarding', 'done');

  const view = render(<App services={services} store={store} settings={onboardingSettings()} />);
  await waitFor(() => expect(view.queryByTestId('onboarding')).not.toBeInTheDocument());
  view.unmount();

  window.localStorage.removeItem('touchstone.onboarding');
  const failing = render(
    <App
      services={services}
      store={store}
      settings={onboardingSettings({
        loadConfig: vi.fn(async () => {
          throw new Error('配置读取失败');
        }),
      })}
    />,
  );
  await waitFor(() => expect(failing.queryByTestId('onboarding')).not.toBeInTheDocument());
  failing.unmount();

  const preview = render(<App services={services} store={store} />);
  act(() => {
    window.dispatchEvent(new Event('touchstone:restart-onboarding'));
  });
  expect(await screen.findByTestId('onboarding')).toBeInTheDocument();
  expect(screen.getByTestId('onboarding-settings-hint')).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('onboarding-skip'));
  window.localStorage.removeItem('touchstone.onboarding');
  preview.unmount();
});

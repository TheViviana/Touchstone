import { createMemoryNoteRepository, createMemoryUpdater } from '@adapters';
import type { Note } from '@kernel';
import { render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { createUpdaterService, createWorkspaceStore, noPublishedRecords } from '@services';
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

function sample(): Note {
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
    body: '正文',
  };
}

async function readyStore() {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: noPublishedRecords,
  });
  await store.load();
  return store;
}

test('注入更新器：启动写就绪标记，开启启动检查时只提示新版本、不自动下载或重启', async () => {
  const store = await readyStore();
  const port = createMemoryUpdater({
    currentVersion: '0.5.0',
    update: { available: true, version: '0.6.0' },
  });
  const updater = createUpdaterService({ port, startupCheck: { get: () => true } });
  render(<App services={services} store={store} updater={updater} />);
  await waitFor(() => expect(screen.getByText(/发现新版本 0\.6\.0/)).toBeInTheDocument());
  expect(port.calls).toContain('markReady');
  expect(port.calls).toContain('check');
  expect(port.calls).not.toContain('downloadAndInstall');
  expect(port.calls).not.toContain('relaunch');
});

test('注入更新器但启动检查关闭时不访问网络，也不提示更新', async () => {
  const store = await readyStore();
  const port = createMemoryUpdater({
    currentVersion: '0.5.0',
    update: { available: true, version: '0.6.0' },
  });
  const updater = createUpdaterService({ port, startupCheck: { get: () => false } });
  render(<App services={services} store={store} updater={updater} />);
  await waitFor(() => expect(port.calls).toContain('markReady'));
  expect(port.calls).not.toContain('check');
  expect(screen.queryByText(/发现新版本/)).not.toBeInTheDocument();
});

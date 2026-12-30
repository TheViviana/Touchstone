import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { buildPanoramaSnapshot } from '@kernel';
import type { PanoramaService } from '@services';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { PanoramaPanel } from './PanoramaPanel';

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = '';
  delete document.documentElement.dataset.locale;
});

function englishServices() {
  const services = createTestServices();
  services.locale.set('en');
  return services;
}

const SNAPSHOT = buildPanoramaSnapshot({
  projectId: 'default',
  generatedAt: '2026-12-24T12:00:00+08:00',
  notes: [{ noteId: 'note-a', title: 'Alpha', tags: ['git'], body: 'Alpha 正文。' }],
  modelUsed: false,
  warnings: [],
});

const FIRST_DIFF = {
  initial: true,
  addedNodes: SNAPSHOT.nodes.map((node) => node.id),
  removedNodes: [],
  changedNodes: [],
  addedEdges: [],
  removedEdges: [],
  changedEdges: [],
  addedInferences: [],
  removedInferences: [],
  empty: false,
};

function service(overrides: Partial<PanoramaService> = {}): PanoramaService {
  return {
    load: vi.fn(async () => null),
    run: vi.fn(async () => ({ snapshot: SNAPSHOT, markdown: '', diff: FIRST_DIFF })),
    saveAsNote: vi.fn(async () => ({ title: 'Project panorama: default' }) as never),
    ...overrides,
  };
}

test('English：空态、生成按钮、首次差异与状态文案为英文，UI 传入当前 locale', async () => {
  const services = englishServices();
  const panorama = service();
  renderWithServices(<PanoramaPanel panorama={panorama} />, services);

  expect(await screen.findByTestId('panorama-empty')).toHaveTextContent(
    'No panorama yet: click "Generate panorama"',
  );
  expect(screen.getByRole('button', { name: 'Generate panorama' })).toBeInTheDocument();

  await userEvent.click(screen.getByTestId('panorama-run'));
  await waitFor(() => {
    expect(screen.getByTestId('panorama-meta')).toHaveTextContent('Model inference Disabled');
  });
  expect(screen.getByTestId('panorama-diff')).toHaveTextContent(
    'First generation: 1 nodes, 0 relations, 0 inferences',
  );
  expect(screen.getByTestId('panorama-message')).toHaveTextContent('Panorama generated and saved');
  expect(panorama.run).toHaveBeenCalledWith(undefined, 'en');
  expect(screen.getByTestId('panorama-save')).toHaveTextContent('Save as note');
});

test('English：加载失败展示英文主文案，原始 message 只作为 detail', async () => {
  const services = englishServices();
  const panorama = service({
    load: vi.fn(async () => {
      throw new Error('读取失败');
    }),
  });
  renderWithServices(<PanoramaPanel panorama={panorama} />, services);

  const banner = await screen.findByTestId('panorama-error');
  expect(banner).toHaveTextContent('Failed to load panorama');
  expect(banner).toHaveTextContent('读取失败');
});

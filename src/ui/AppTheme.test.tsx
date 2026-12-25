import { createMemoryNoteRepository } from '@adapters';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { createWorkspaceStore, noPublishedRecords } from '@services';
import { createTestServices } from '../test/services';
import { App } from './App';

const services = createTestServices();

const clock = { now: () => '2026-12-20T00:00:00.000Z' };
const ids = { next: (prefix: string) => `${prefix}-1` };

async function emptyStore() {
  const repository = createMemoryNoteRepository([], clock);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: noPublishedRecords,
  });
  await store.load();
  return store;
}

test('顶栏可切换主题并落到根节点属性', async () => {
  const store = await emptyStore();
  render(<App services={services} store={store} />);

  const toggle = screen.getByRole('button', { name: '切换主题' });
  const before = document.documentElement.dataset.theme;
  await userEvent.click(toggle);

  expect(document.documentElement.dataset.theme).not.toBe(before);
  expect(window.localStorage.getItem('touchstone.theme')).toBe(
    document.documentElement.dataset.theme,
  );
});

test('命令面板切换主题与顶栏保持同一份状态', async () => {
  window.localStorage.setItem('touchstone.theme', 'light');
  const store = await emptyStore();
  render(<App services={services} store={store} />);

  expect(screen.getByRole('button', { name: '切换主题' })).toHaveAttribute('title', '切换到深色');
  await userEvent.click(screen.getByTestId('open-palette'));
  await userEvent.keyboard('主题');
  await userEvent.keyboard('{Enter}');

  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(screen.getByRole('button', { name: '切换主题' })).toHaveAttribute('title', '切换到浅色');
});

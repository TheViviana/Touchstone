import { createMemoryNoteRepository } from '@adapters';
import type { Note } from '@kernel';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';
import type { KnowledgeService } from '@services';
import { createWorkspaceStore, noPublishedRecords } from '@services';
import { createTestServices } from '../test/services';
import { App } from './App';

const services = createTestServices();

beforeEach(() => {
  window.localStorage.clear();
});

const clock = { now: () => '2026-12-24T00:00:00.000Z' };
const ids = { next: (prefix: string) => `${prefix}-1` };

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'n1',
    title: '02-ProGit/01-起步.md',
    status: 'published',
    verdict: 'supported',
    tags: ['Git', '运维'],
    source: { kind: 'markdown', path: '', sha256: '', importedAt: clock.now() },
    cleaning: { mode: 'fidelity', report: '', coverage: 1 },
    rag: {
      docId: '01-起步.md',
      publishedTitle: '02-ProGit/01-起步.md',
      publishedAt: clock.now(),
      contentHash: 'hash-1',
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body: '# 起步\n\ngit init 初始化仓库。',
    ...overrides,
  };
}

const knowledge: KnowledgeService = {
  status: async () => ({
    chunks: 2440,
    drift: false,
    strategy: 'bm25_first+vector_fallback',
    chunksFingerprint: 'fp-1',
    loadedFingerprint: 'fp-1',
  }),
  documents: async () => ['02-ProGit/01-起步.md', '缺失/不存在.md'],
  search: async () => [],
  verify: async () => {
    throw new Error('未使用');
  },
};

test('点击知识库已索引文档跳到工作台对应笔记，缺失文档给出提示', async () => {
  const repository = createMemoryNoteRepository([note()], clock);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: noPublishedRecords,
  });
  await store.load();
  window.location.hash = '#/knowledge';

  render(<App services={services} store={store} knowledge={knowledge} />);

  expect(await screen.findByText('Git')).toBeInTheDocument();
  // 默认按主标签分组：笔记只出现一次，第二个标签作为可筛选角标。
  expect(screen.getAllByText('02-ProGit/01-起步.md')).toHaveLength(1);
  expect(screen.getByTestId('knowledge-doc-tag-chip')).toHaveTextContent('#运维');
  const target = await screen.findByRole('button', { name: '02-ProGit/01-起步.md' });
  await userEvent.click(target);

  await waitFor(() =>
    expect(screen.getByLabelText('笔记标题')).toHaveValue('02-ProGit/01-起步.md'),
  );
  expect(store.getSnapshot().active?.id).toBe('n1');
  expect(window.location.hash).toBe('#/workspace');

  window.location.hash = '#/knowledge';
  await userEvent.click(await screen.findByRole('button', { name: '缺失/不存在.md' }));
  expect(
    await screen.findByText(/未找到已索引文档「缺失\/不存在\.md」对应的笔记/),
  ).toBeInTheDocument();
});

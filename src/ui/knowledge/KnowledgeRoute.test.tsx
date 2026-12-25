import { createMemoryNoteRepository } from '@adapters';
import { createWorkspaceStore, noPublishedRecords } from '@services';
import type { KnowledgeService } from '@services';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { createTestServices } from '../../test/services';
import { App } from '../App';

const services = createTestServices();

test('知识库导航接入只读服务后展示索引健康与文档', async () => {
  const clock = { now: () => '2026-12-24T00:00:00.000Z' };
  const store = createWorkspaceStore({
    repository: createMemoryNoteRepository([], clock),
    clock,
    ids: { next: (prefix: string) => `${prefix}-1` },
    publishRecords: noPublishedRecords,
  });
  await store.load();
  const knowledge: KnowledgeService = {
    status: async () => ({
      chunks: 2440,
      drift: false,
      strategy: 'bm25_first+vector_fallback',
      chunksFingerprint: 'fp',
      loadedFingerprint: 'fp',
    }),
    documents: async () => ['kb-git'],
    search: async () => [{ doc: 'kb-git', chunkId: 'c1', text: 'rebase 说明', score: 0.9 }],
    verify: async () => ({
      query: 'rebase',
      answer_len: 10,
      source_mode: 'search',
      hits_used: 1,
      mode: 'balanced',
      min_token_recall: 0.6,
      sentences: [],
      total_sentences: 0,
      traceable_count: 0,
      abstain_count: 0,
      skipped_boilerplate: 0,
      untraceable: [],
      coverage: 0,
      coverage_pct: 0,
      all_traceable: false,
      any_traceable: false,
      verdict: 'refuse',
      refuse: true,
      refuse_reason: 'empty_answer',
      refuse_suggested_answer: '',
      message: '',
    }),
  };

  render(<App services={services} store={store} knowledge={knowledge} />);
  await userEvent.click(screen.getByTestId('nav-knowledge'));

  expect(await screen.findByTestId('knowledge-view')).toBeVisible();
  expect(await screen.findByTestId('knowledge-status')).toHaveTextContent('2440');
  expect(screen.getByTestId('knowledge-docs')).toHaveTextContent('kb-git');
});

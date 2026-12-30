import type { ErrorCode, Note } from '@kernel';
import { TouchstoneError } from '@kernel';
import type { PublishRecord } from '@ports';
import type { PublishOutcome, PublishPipeline } from '@services';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { PublishPanel } from './PublishPanel';

const TITLE = 'Backup policy';

function englishServices() {
  window.localStorage.clear();
  const services = createTestServices();
  services.locale.set('en');
  return services;
}

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-01J8',
    title: 'Backup policy',
    status: 'reviewed',
    verdict: 'open',
    tags: ['method'],
    source: { kind: 'manual', path: '', sha256: '', importedAt: '2026-12-23T08:59:00+08:00' },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: '2026-12-23T08:59:00+08:00',
    updatedAt: '2026-12-23T09:00:00+08:00',
    body: '# Backup policy\n\nWeekly full backup.\n',
    ...overrides,
  };
}

function record(status: PublishRecord['status'] = 'published'): PublishRecord {
  return {
    noteId: 'note-01J8',
    docId: 'note-01j8',
    docUuid: 'uuid-1',
    docPath: 'custom-documents/note-01j8.json',
    publishedTitle: TITLE,
    previousPublishedTitles: [],
    contentHash: 'hash',
    publishedAt: '2026-12-23T09:00:00+08:00',
    status,
    previousDocPath: null,
  };
}

function outcome(
  action: PublishOutcome['action'],
  status: PublishRecord['status'],
): PublishOutcome {
  return {
    action,
    record: record(status),
    steps: {
      rebuild: { exitCode: 0 },
      reload: { reloaded: true, loadedFp: 'fp-loaded' },
      verify: { drift: false, chunks: 3 },
    },
  };
}

function pipelineStub(overrides: Partial<PublishPipeline> = {}): PublishPipeline {
  return {
    publish: vi.fn().mockResolvedValue(outcome('publish', 'published')),
    withdraw: vi.fn().mockResolvedValue(outcome('withdraw', 'withdrawn')),
    records: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
}

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = '';
  delete document.documentElement.dataset.locale;
});

test('English：未发布状态、发布按钮与审核提示', () => {
  const pipeline = pipelineStub();
  renderWithServices(
    <PublishPanel pipeline={pipeline} note={note({ status: 'draft' })} />,
    englishServices(),
  );

  expect(screen.getByRole('region', { name: 'Publish to knowledge base' })).toBeVisible();
  expect(screen.getByTestId('publish-status')).toHaveTextContent('RAG Not published');
  expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled();
  expect(screen.getByText('Review approval is required before publishing')).toBeVisible();
});

test('English：发布与撤回进度、成功摘要与状态标签', async () => {
  let resolvePublish!: (value: PublishOutcome) => void;
  let resolveWithdraw!: (value: PublishOutcome) => void;
  const pipeline = pipelineStub({
    publish: vi.fn(
      () =>
        new Promise<PublishOutcome>((resolve) => {
          resolvePublish = resolve;
        }),
    ),
    withdraw: vi.fn(
      () =>
        new Promise<PublishOutcome>((resolve) => {
          resolveWithdraw = resolve;
        }),
    ),
  });
  renderWithServices(<PublishPanel pipeline={pipeline} note={note()} />, englishServices());

  await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
  expect(screen.getByTestId('publish-progress')).toHaveTextContent(
    'Publishing: preflight → write → rebuild → reload → verify…',
  );
  expect(pipeline.publish).toHaveBeenCalledWith(expect.objectContaining({ id: 'note-01J8' }), 'en');

  await act(async () => {
    resolvePublish(outcome('publish', 'published'));
  });
  expect(await screen.findByTestId('publish-success')).toHaveTextContent(
    'Published: Rebuild completed (exit code 0) · Reload completed, fingerprint fp-loaded · drift=false · Document present in /docs',
  );
  expect(screen.getByTestId('publish-status')).toHaveTextContent('RAG Published (Backup policy)');

  await userEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
  expect(screen.getByTestId('publish-progress')).toHaveTextContent(
    'Withdrawing: remove document → rebuild → reload → verify…',
  );
  expect(pipeline.withdraw).toHaveBeenCalledWith('note-01J8', 'en');

  await act(async () => {
    resolveWithdraw(outcome('withdraw', 'withdrawn'));
  });
  expect(await screen.findByTestId('publish-success')).toHaveTextContent(
    'Withdrawn: Rebuild completed (exit code 0) · Reload completed, fingerprint fp-loaded · drift=false · Confirmed removed from /docs',
  );
  expect(screen.getByTestId('publish-status')).toHaveTextContent('RAG Withdrawn (Backup policy)');
});

test('English：失败码对应的可操作阻断文案，原始信息只进详情', async () => {
  const cases: Array<{ code: string; cause?: unknown; expected: string }> = [
    {
      code: 'RAG_PUBLISH_FAILED',
      cause: 'LLM_UNAVAILABLE',
      expected: 'oMLX is temporarily unavailable',
    },
    { code: 'LLM_AUTH_FAILED', expected: 'oMLX authentication failed' },
    {
      code: 'RAG_ROLLBACK_FAILED',
      expected: 'Rollback failed and the knowledge base is marked inconsistent',
    },
    { code: 'RAG_VERIFY_FAILED', expected: 'Publish verification failed' },
    {
      code: 'RAG_PUBLISH_FAILED',
      expected: 'The RAG bridge is unavailable or index rebuild/reload failed',
    },
    { code: 'STATE_INVALID', expected: 'The operation was rejected' },
  ];

  for (const item of cases) {
    const pipeline = pipelineStub({
      publish: vi.fn().mockRejectedValue(
        new TouchstoneError(item.code as ErrorCode, 'raw failure detail', {
          ...(item.cause !== undefined ? { cause: item.cause } : {}),
        }),
      ),
    });
    const view = renderWithServices(
      <PublishPanel pipeline={pipeline} note={note()} />,
      englishServices(),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    const alert = await screen.findByTestId('publish-error');
    expect(alert).toHaveTextContent(item.code);
    expect(alert).toHaveTextContent(item.expected);
    expect(alert).toHaveTextContent('raw failure detail');
    view.unmount();
  }
});

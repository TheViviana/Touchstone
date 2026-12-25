import type { JobQueue, JobRecord } from '@services';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { JobLogPanel } from './JobLogPanel';

function record(overrides: Partial<JobRecord> = {}): JobRecord {
  return {
    id: 'job-1',
    kind: 'import',
    status: 'succeeded',
    input: { sourcePath: '/Users/reader/Downloads/note.md' },
    output: { noteIds: ['note-1'], deduped: false },
    error: null,
    startedAt: '2026-12-21T10:00:00+08:00',
    finishedAt: '2026-12-21T10:00:01+08:00',
    ...overrides,
  };
}

function fakeQueue(records: JobRecord[]) {
  const list = vi.fn(async () => records);
  const queue: JobQueue = {
    enqueue: async () => {
      throw new Error('未使用');
    },
    finish: async () => {
      throw new Error('未使用');
    },
    status: async () => null,
    list,
    clear: vi.fn(async () => 0),
  };
  return { queue, list, clear: vi.mocked(queue.clear) };
}

test('加载后按列表展示任务的时间、类型与状态', async () => {
  const { queue, list } = fakeQueue([record()]);

  render(<JobLogPanel jobs={queue} />);

  expect(await screen.findByTestId('job-row')).toHaveTextContent('2026-12-21T10:00:00+08:00');
  expect(screen.getByTestId('job-row')).toHaveTextContent('import');
  expect(screen.getByTestId('job-row')).toHaveTextContent('已完成');
  expect(list).toHaveBeenCalledWith(10);
});

test('没有任务时给出空态而不是空白区域', async () => {
  const { queue } = fakeQueue([]);

  render(<JobLogPanel jobs={queue} />);

  expect(await screen.findByText('还没有任务记录。')).toBeInTheDocument();
  expect(screen.queryByTestId('job-row')).not.toBeInTheDocument();
});

test('点刷新重新拉取任务', async () => {
  const { queue, list } = fakeQueue([record()]);

  render(<JobLogPanel jobs={queue} />);
  await screen.findByTestId('job-row');
  expect(list).toHaveBeenCalledTimes(1);

  await userEvent.click(screen.getByRole('button', { name: '刷新' }));

  await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
});

test('失败任务展示错误信息，running 不展示错误', async () => {
  const { queue } = fakeQueue([
    record({ id: 'job-2', status: 'failed', error: '扫描件没有文本层' }),
    record({ id: 'job-3', status: 'running', finishedAt: null }),
  ]);

  render(<JobLogPanel jobs={queue} />);

  const rows = await screen.findAllByTestId('job-row');
  expect(rows[0]).toHaveTextContent('失败');
  expect(rows[0]).toHaveTextContent('扫描件没有文本层');
  expect(rows[1]).toHaveTextContent('进行中');
  expect(screen.getAllByTestId('job-row')).toHaveLength(2);
});

test('只存在进行中任务时清空记录按钮禁用；有已收尾任务时可清空并刷新', async () => {
  const runningOnly = fakeQueue([record({ id: 'job-r', status: 'running', finishedAt: null })]);
  const first = render(<JobLogPanel jobs={runningOnly.queue} />);
  await screen.findByTestId('job-row');
  expect(screen.getByRole('button', { name: '清空记录' })).toBeDisabled();
  first.unmount();

  const { queue, list, clear } = fakeQueue([record()]);
  render(<JobLogPanel jobs={queue} />);
  await screen.findByTestId('job-row');
  await userEvent.click(screen.getByRole('button', { name: '清空记录' }));
  expect(clear).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
});

import { createMemoryJobQueue } from '@adapters';
import type { JobQueue } from '@services';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { TaskMenu } from './TaskMenu';

beforeEach(() => {
  window.localStorage.clear();
});

const clock = { now: () => '2026-12-20T00:00:00.000Z' };
const ids = (() => {
  let seq = 0;
  return { next: (prefix: string) => `${prefix}-${++seq}` };
})();

test('任务图标打开最近任务浮层，点击外部后收起', async () => {
  const jobs = createMemoryJobQueue({ clock, ids });
  const job = await jobs.enqueue({ kind: 'import', input: { sourcePath: 'a.docx' } });
  await jobs.finish({ id: job.id, status: 'failed', error: '不支持的文件类型' });

  render(<TaskMenu jobs={jobs} />);
  await userEvent.click(screen.getByRole('button', { name: '最近任务' }));

  expect(await screen.findByTestId('job-row')).toHaveTextContent('不支持的文件类型');

  fireEvent.pointerDown(document.body);
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: '最近任务' })).not.toBeInTheDocument(),
  );
});

test('浮层按 Esc 关闭', async () => {
  const jobs = createMemoryJobQueue({ clock, ids });
  render(<TaskMenu jobs={jobs} />);
  await userEvent.click(screen.getByRole('button', { name: '最近任务' }));
  expect(screen.getByRole('dialog', { name: '最近任务' })).toBeInTheDocument();

  fireEvent.keyDown(document, { key: 'Escape' });
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: '最近任务' })).not.toBeInTheDocument(),
  );
});

test('角标显示任务数量，并在 refreshToken 变化后重新回读', async () => {
  const jobs = createMemoryJobQueue({ clock, ids });
  await jobs.enqueue({ kind: 'import', input: { sourcePath: 'a.docx' } });
  const { container, rerender } = render(<TaskMenu jobs={jobs} />);

  await waitFor(() => expect(container.querySelector('.task-badge')).toHaveTextContent('1'));

  await jobs.enqueue({ kind: 'import', input: { sourcePath: 'b.docx' } });
  rerender(<TaskMenu jobs={jobs} jobsRefresh={1} />);
  await waitFor(() => expect(container.querySelector('.task-badge')).toHaveTextContent('2'));
});

test('打开一次后角标清零，新任务到达才重新出现', async () => {
  const jobs = createMemoryJobQueue({ clock, ids });
  await jobs.enqueue({ kind: 'import', input: { sourcePath: 'a.docx' } });
  const { container, rerender } = render(<TaskMenu jobs={jobs} />);
  await waitFor(() => expect(container.querySelector('.task-badge')).toHaveTextContent('1'));

  await userEvent.click(screen.getByRole('button', { name: '最近任务' }));
  await waitFor(() => expect(container.querySelector('.task-badge')).not.toBeInTheDocument());

  fireEvent.pointerDown(document.body);
  await jobs.enqueue({ kind: 'import', input: { sourcePath: 'b.docx' } });
  rerender(<TaskMenu jobs={jobs} jobsRefresh={1} />);
  await waitFor(() => expect(container.querySelector('.task-badge')).toHaveTextContent('1'));
});

test('列表在卸载后才返回或失败时不更新状态', async () => {
  let resolveList: (value: never[]) => void = () => {};
  const pending = {
    list: vi.fn(() => new Promise<never[]>((resolve) => (resolveList = resolve))),
  } as unknown as JobQueue;
  const first = render(<TaskMenu jobs={pending} />);
  first.unmount();
  resolveList([]);
  await Promise.resolve();

  let rejectList: (error: Error) => void = () => {};
  const failing = {
    list: vi.fn(() => new Promise<never[]>((_resolve, reject) => (rejectList = reject))),
  } as unknown as JobQueue;
  const second = render(<TaskMenu jobs={failing} />);
  second.unmount();
  rejectList(new Error('late failure'));
  await Promise.resolve();
  await Promise.resolve();
  expect(failing.list).toHaveBeenCalled();
});

test('浮层内点击与非 Esc 按键不关闭，Esc 才关闭', async () => {
  const jobs = createMemoryJobQueue({ clock, ids });
  render(<TaskMenu jobs={jobs} />);
  await userEvent.click(screen.getByRole('button', { name: '最近任务' }));
  const dialog = screen.getByRole('dialog', { name: '最近任务' });

  fireEvent.pointerDown(dialog);
  fireEvent.keyDown(document, { key: 'Enter' });
  expect(dialog).toBeInTheDocument();

  fireEvent.keyDown(document, { key: 'Escape' });
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { name: '最近任务' })).not.toBeInTheDocument(),
  );
});

test('任务队列读取失败时角标为 0，入口仍可打开', async () => {
  const jobs = {
    list: vi.fn().mockRejectedValue(new Error('db locked')),
  } as unknown as JobQueue;
  const { container } = render(<TaskMenu jobs={jobs} />);

  await waitFor(() => expect(jobs.list).toHaveBeenCalled());
  expect(container.querySelector('.task-badge')).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '最近任务' }));
  expect(screen.getByRole('dialog', { name: '最近任务' })).toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent('db locked');
});

test('已读状态持久化：重挂载不重复提示，只有新任务才重新出现角标', async () => {
  const jobs = createMemoryJobQueue({ clock, ids });
  await jobs.enqueue({ kind: 'import', input: { sourcePath: 'a.docx' } });
  const first = render(<TaskMenu jobs={jobs} />);
  await waitFor(() => expect(first.container.querySelector('.task-badge')).toHaveTextContent('1'));

  await userEvent.click(screen.getByRole('button', { name: '最近任务' }));
  await waitFor(() => expect(first.container.querySelector('.task-badge')).not.toBeInTheDocument());
  first.unmount();

  const second = render(<TaskMenu jobs={jobs} />);
  await waitFor(() =>
    expect(second.container.querySelector('.task-badge')).not.toBeInTheDocument(),
  );

  await jobs.enqueue({ kind: 'import', input: { sourcePath: 'b.docx' } });
  second.rerender(<TaskMenu jobs={jobs} jobsRefresh={1} />);
  await waitFor(() => expect(second.container.querySelector('.task-badge')).toHaveTextContent('1'));
});

test('本地已读记录损坏时回落为空并仍可正常打开浮层', async () => {
  window.localStorage.setItem('touchstone.tasks.seen.v1', '{bad json');
  const jobs = createMemoryJobQueue({ clock, ids });
  await jobs.enqueue({ kind: 'import', input: { sourcePath: 'a.docx' } });
  const view = render(<TaskMenu jobs={jobs} />);
  await waitFor(() => expect(view.container.querySelector('.task-badge')).toHaveTextContent('1'));
  await userEvent.click(screen.getByRole('button', { name: '最近任务' }));
  await waitFor(() => expect(view.container.querySelector('.task-badge')).not.toBeInTheDocument());
});

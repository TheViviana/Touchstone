import { expect, test } from 'vitest';
import { createMemoryJobQueue } from './jobs';

function setup() {
  let tick = 0;
  let seq = 0;
  return createMemoryJobQueue({
    clock: { now: () => new Date(Date.UTC(2026, 11, 21, 0, 0, tick++)).toISOString() },
    ids: { next: (prefix: string) => `${prefix}-${++seq}` },
  });
}

test('enqueue 立刻进 running，并带上输入与开始时间', async () => {
  const jobs = setup();

  const record = await jobs.enqueue({ kind: 'import', input: { sourcePath: '/tmp/a.md' } });

  expect(record).toEqual({
    id: 'job-1',
    kind: 'import',
    status: 'running',
    input: { sourcePath: '/tmp/a.md' },
    output: null,
    error: null,
    startedAt: '2026-12-21T00:00:00.000Z',
    finishedAt: null,
  });
  expect(await jobs.status('job-1')).toMatchObject({ status: 'running' });
});

test('finish 成功写入 output 与收尾时间', async () => {
  const jobs = setup();
  const record = await jobs.enqueue({ kind: 'import', input: {} });

  const finished = await jobs.finish({
    id: record.id,
    status: 'succeeded',
    output: { noteIds: ['note-1'], deduped: false },
  });

  expect(finished).toMatchObject({
    status: 'succeeded',
    output: { noteIds: ['note-1'], deduped: false },
    error: null,
    startedAt: '2026-12-21T00:00:00.000Z',
    finishedAt: '2026-12-21T00:00:01.000Z',
  });
  expect(await jobs.status(record.id)).toEqual(finished);
});

test('finish 失败保留错误信息且不带 output', async () => {
  const jobs = setup();
  const record = await jobs.enqueue({ kind: 'import', input: {} });

  const finished = await jobs.finish({ id: record.id, status: 'failed', error: '扫描件无文本' });

  expect(finished).toMatchObject({ status: 'failed', output: null, error: '扫描件无文本' });
});

test('未知任务收尾抛 STATE_INVALID', async () => {
  const jobs = setup();

  await expect(
    jobs.finish({ id: 'job-missing', status: 'succeeded', output: {} }),
  ).rejects.toMatchObject({ code: 'STATE_INVALID' });
  expect(await jobs.status('job-missing')).toBeNull();
});

test('重复收尾抛 STATE_INVALID，原记录不被覆盖', async () => {
  const jobs = setup();
  const record = await jobs.enqueue({ kind: 'import', input: {} });
  await jobs.finish({ id: record.id, status: 'succeeded', output: { noteIds: [] } });

  await expect(
    jobs.finish({ id: record.id, status: 'failed', error: '再来一次' }),
  ).rejects.toMatchObject({ code: 'STATE_INVALID' });
  expect(await jobs.status(record.id)).toMatchObject({ status: 'succeeded' });
});

test('succeeded 缺 output、failed 缺 error 都拒绝收尾', async () => {
  const jobs = setup();
  const first = await jobs.enqueue({ kind: 'import', input: {} });
  const second = await jobs.enqueue({ kind: 'publish', input: {} });

  await expect(jobs.finish({ id: first.id, status: 'succeeded' })).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
  await expect(jobs.finish({ id: second.id, status: 'failed' })).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
  expect(await jobs.status(first.id)).toMatchObject({ status: 'running' });
});

test('list 按 startedAt 倒序并截断到 limit', async () => {
  const jobs = setup();
  await jobs.enqueue({ kind: 'import', input: { index: 1 } });
  await jobs.enqueue({ kind: 'rebuild', input: { index: 2 } });
  await jobs.enqueue({ kind: 'publish', input: { index: 3 } });

  expect((await jobs.list()).map((item) => item.input.index)).toEqual([3, 2, 1]);
  expect((await jobs.list(2)).map((item) => item.input.index)).toEqual([3, 2]);
  expect(await jobs.list(0)).toHaveLength(1);
});

test('clear 只清掉已收尾任务，进行中的任务保留', async () => {
  const jobs = setup();
  const done = await jobs.enqueue({ kind: 'import', input: {} });
  await jobs.finish({ id: done.id, status: 'succeeded', output: { noteIds: [] } });
  const running = await jobs.enqueue({ kind: 'publish', input: {} });

  expect(await jobs.clear()).toBe(1);
  expect(await jobs.status(done.id)).toBeNull();
  expect(await jobs.status(running.id)).toMatchObject({ status: 'running' });
  expect(await jobs.clear()).toBe(0);
});

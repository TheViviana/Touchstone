import { expect, test } from 'vitest';
import { createTauriJobQueue } from './jobs';

type Call = { command: string; args?: Record<string, unknown> };

function setup(result: unknown = null) {
  const calls: Call[] = [];
  const queue = createTauriJobQueue(async (command, args) => {
    calls.push({ command, args });
    return result;
  });
  return { calls, queue };
}

test('enqueue 调 job_enqueue，输入序列化成 inputJson', async () => {
  const { calls, queue } = setup({ id: 'job-1', status: 'running' });

  await queue.enqueue({ kind: 'import', input: { sourcePath: '/tmp/a.md' } });

  expect(calls).toEqual([
    { command: 'job_enqueue', args: { kind: 'import', inputJson: '{"sourcePath":"/tmp/a.md"}' } },
  ]);
});

test('finish 调 job_finish，没给 output 时显式传 null', async () => {
  const { calls, queue } = setup({ id: 'job-1', status: 'failed' });

  await queue.finish({ id: 'job-1', status: 'failed', error: '解析失败' });

  expect(calls).toEqual([
    {
      command: 'job_finish',
      args: { id: 'job-1', status: 'failed', outputJson: null, error: '解析失败' },
    },
  ]);
});

test('finish 成功时 output 序列化成 outputJson', async () => {
  const { calls, queue } = setup({ id: 'job-1', status: 'succeeded' });

  await queue.finish({ id: 'job-1', status: 'succeeded', output: { noteIds: ['note-1'] } });

  expect(calls[0]).toEqual({
    command: 'job_finish',
    args: { id: 'job-1', status: 'succeeded', outputJson: '{"noteIds":["note-1"]}', error: null },
  });
});

test('status 与 list 透传返回值，list 默认 20 条', async () => {
  const calls: Call[] = [];
  const record = { id: 'job-1', status: 'running' };
  const queue = createTauriJobQueue(async (command, args) => {
    calls.push({ command, args });
    return command === 'job_list' ? [record] : record;
  });

  expect(await queue.status('job-1')).toEqual(record);
  expect(await queue.list()).toEqual([record]);
  await queue.list(5);

  expect(calls.map((call) => call.command)).toEqual(['job_status', 'job_list', 'job_list']);
  expect(calls[1]?.args).toEqual({ limit: 20 });
  expect(calls[2]?.args).toEqual({ limit: 5 });
});

test('IPC 错误按错误码透传为 TouchstoneError', async () => {
  const queue = createTauriJobQueue(async () => {
    throw { code: 'STATE_INVALID', message: '任务已收尾：job-1' };
  });

  await expect(
    queue.finish({ id: 'job-1', status: 'succeeded', output: {} }),
  ).rejects.toMatchObject({ code: 'STATE_INVALID', message: '任务已收尾：job-1' });
});

import { expect, test, vi } from 'vitest';
import { createTauriProgramRunner } from './program-runner';

test('维护进程统一走 run_job，参数原样过桥', async () => {
  const invoke = vi.fn().mockResolvedValue({ exitCode: 0, stdout: 'ok', stderr: '' });
  const runner = createTauriProgramRunner(invoke);

  await expect(
    runner.run({
      command: 'python3',
      args: ['index_build.py', '--out', 'chunks.jsonl'],
      timeoutMs: 180000,
    }),
  ).resolves.toEqual({ exitCode: 0, stdout: 'ok', stderr: '' });
  expect(invoke).toHaveBeenCalledWith('run_job', {
    command: 'python3',
    args: ['index_build.py', '--out', 'chunks.jsonl'],
    timeoutMs: 180000,
  });
});

test('进程启动失败映射为 TouchstoneError', async () => {
  const runner = createTauriProgramRunner(async () => {
    throw { code: 'STATE_INVALID', message: 'spawn failed' };
  });

  await expect(runner.run({ command: 'python3', args: [], timeoutMs: 1000 })).rejects.toMatchObject(
    { code: 'STATE_INVALID' },
  );
});

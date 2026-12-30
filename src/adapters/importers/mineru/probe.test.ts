import { expect, test, vi } from 'vitest';
import {
  MINERU_BIN_ENV,
  MINERU_PROBE_TIMEOUT_MS,
  mineruVersionSupported,
  parseMineruVersion,
  probeMineru,
} from './probe';

const available = (paths: readonly string[]) => async (path: string) => paths.includes(path);

test('显式配置的 bin 优先探测，固定 argv 且带超时', async () => {
  const run = vi.fn(async () => ({ code: 0, stdout: 'mineru-kit 2.1.0', stderr: '' }));

  const result = await probeMineru({
    configuredBin: '/opt/mineru-kit',
    env: { PATH: '/usr/bin' },
    exists: available(['/opt/mineru-kit', '/usr/bin/mineru']),
    run,
  });

  expect(result).toEqual({ available: true, bin: '/opt/mineru-kit', version: '2.1.0' });
  expect(run).toHaveBeenCalledWith({
    bin: '/opt/mineru-kit',
    args: ['--version'],
    timeoutMs: MINERU_PROBE_TIMEOUT_MS,
  });
});

test('没有配置时按环境变量找，再按 PATH 里的候选名找', async () => {
  const run = vi.fn(async () => ({ code: 0, stdout: 'MinerU 版本: 4.4.6', stderr: '' }));

  const fromEnv = await probeMineru({
    env: { [MINERU_BIN_ENV]: '/opt/bin/mineru-kit' },
    exists: available(['/opt/bin/mineru-kit']),
    run,
  });
  expect(fromEnv).toMatchObject({ available: true, bin: '/opt/bin/mineru-kit', version: '4.4.6' });

  const fromPath = await probeMineru({
    env: { PATH: '/usr/local/bin:/opt/homebrew/bin' },
    exists: available(['/opt/homebrew/bin/mineru-kit']),
    run,
  });
  expect(fromPath).toMatchObject({
    available: true,
    bin: '/opt/homebrew/bin/mineru-kit',
    version: '4.4.6',
  });
});

test('版本超出支持区间视为不可用，并给出可操作原因', async () => {
  const run = vi.fn(async () => ({ code: 0, stdout: 'mineru-kit 5.0.0', stderr: '' }));

  const result = await probeMineru({
    configuredBin: '/opt/mineru-kit',
    exists: available(['/opt/mineru-kit']),
    run,
  });

  expect(result.available).toBe(false);
  expect(result.reason).toContain('超出支持区间');
});

test('第一个候选版本超窗时继续找下一个候选', async () => {
  const run = vi.fn(async ({ bin }: { bin: string }) =>
    bin.startsWith('/opt/old')
      ? { code: 0, stdout: 'mineru-kit 5.1.0', stderr: '' }
      : { code: 0, stdout: 'MinerU 版本: 4.4.6', stderr: '' },
  );

  const result = await probeMineru({
    env: { PATH: '/usr/local/bin', [MINERU_BIN_ENV]: '/opt/old/mineru-kit' },
    exists: available(['/opt/old/mineru-kit', '/usr/local/bin/mineru-kit']),
    run,
  });

  expect(result).toMatchObject({
    available: true,
    bin: '/usr/local/bin/mineru-kit',
    version: '4.4.6',
  });
});

test('没装引擎时提示用环境变量指定路径，不假装可用', async () => {
  const result = await probeMineru({
    env: { PATH: '/usr/bin' },
    exists: async () => false,
    run: async () => ({ code: 0, stdout: '', stderr: '' }),
  });

  expect(result.available).toBe(false);
  expect(result.reason).toContain(MINERU_BIN_ENV);
});

test('未接入进程执行器时明确说明缺进程桥', async () => {
  const result = await probeMineru({ env: { PATH: '/usr/bin' }, exists: async () => true });

  expect(result.available).toBe(false);
  expect(result.reason).toContain('process bridge');
});

test('探测命令失败或退出码非零都给不可用原因', async () => {
  const throwing = await probeMineru({
    configuredBin: '/opt/mineru',
    exists: available(['/opt/mineru']),
    run: async () => {
      throw new Error('超时');
    },
  });
  expect(throwing).toMatchObject({ available: false });
  expect(throwing.reason).toContain('超时');

  const failed = await probeMineru({
    configuredBin: '/opt/mineru',
    exists: available(['/opt/mineru']),
    run: async () => ({ code: 2, stdout: '', stderr: 'boom' }),
  });
  expect(failed.reason).toContain('exit code 2');
});

test('版本号解析与窗口判断覆盖两段式与三段式', () => {
  expect(parseMineruVersion('mineru-kit 2.1')).toBe('2.1.0');
  expect(parseMineruVersion('MinerU 1.3.12 (build)')).toBe('1.3.12');
  expect(parseMineruVersion('no version here')).toBeNull();
  expect(mineruVersionSupported('1.0.0')).toBe(true);
  expect(mineruVersionSupported('2.9.9')).toBe(true);
  expect(mineruVersionSupported('4.4.6')).toBe(true);
  expect(mineruVersionSupported('5.0.0')).toBe(false);
});

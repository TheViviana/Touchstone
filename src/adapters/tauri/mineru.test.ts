import { expect, test } from 'vitest';
import type { FsEntry, FsPort, FsStat, InvokeFn } from './fs';
import {
  MINERU_TMP_ROOT,
  createTauriMineruIo,
  createTauriMineruProbe,
  createTauriMineruRunner,
} from './mineru';

interface FakeNode {
  kind: 'file' | 'dir';
  text?: string;
  bytes?: Uint8Array;
}

function fakeFs(tree: Record<string, FakeNode>): FsPort {
  return {
    async readText(path) {
      const node = tree[path];
      if (node?.kind !== 'file') throw new Error(`没有文件：${path}`);
      return node.text ?? '';
    },
    async readBytes(path) {
      const node = tree[path];
      if (node?.kind !== 'file') throw new Error(`没有文件：${path}`);
      return node.bytes ?? new Uint8Array();
    },
    async writeAtomic() {
      return { hash: '', bytes: 0 };
    },
    async writeBytes() {
      return { hash: '', bytes: 0 };
    },
    async list(path) {
      const prefix = `${path}/`;
      return Object.entries(tree)
        .filter(([key]) => key.startsWith(prefix) && !key.slice(prefix.length).includes('/'))
        .map<FsEntry>(([key, node]) => ({
          name: key.slice(prefix.length),
          path: key,
          kind: node.kind,
          size: 0,
        }));
    },
    async stat(path): Promise<FsStat> {
      const node = tree[path];
      return {
        exists: node !== undefined,
        isFile: node?.kind === 'file',
        isDir: node?.kind === 'dir',
        size: 0,
        path,
      };
    },
    async moveFile() {
      return true;
    },
    async moveToTrash() {
      return '';
    },
    async hashFile() {
      return '';
    },
  };
}

interface Call {
  command: string;
  args: Record<string, unknown>;
}

function recorder(result: unknown = {}): { calls: Call[]; invoke: InvokeFn } {
  const calls: Call[] = [];
  return {
    calls,
    invoke: async (command, args) => {
      calls.push({ command, args: args ?? {} });
      return result;
    },
  };
}

const ARGS = [
  'parse',
  '--input',
  'inbox/originals/a.pdf',
  '--output',
  '.touchstone/tmp/mineru/job',
  '--format',
  'md',
];

test('执行器把固定 argv 交给原生侧，stdout/stderr 不回传', async () => {
  const { calls, invoke } = recorder({ code: 2 });
  const run = createTauriMineruRunner(invoke);

  const outcome = await run({
    bin: '/opt/mineru-kit',
    args: ARGS,
    cwd: '.touchstone/tmp/mineru/job',
    env: { MINERU_TELEMETRY_DISABLED: '1' },
    timeoutMs: 1_000,
  });

  expect(outcome).toEqual({ code: 2, stdout: '', stderr: '' });
  expect(calls).toEqual([
    {
      command: 'mineru_run',
      args: {
        request: {
          bin: '/opt/mineru-kit',
          args: ARGS,
          cwd: '.touchstone/tmp/mineru/job',
          timeoutMs: 1_000,
        },
      },
    },
  ]);
});

test('执行器默认 30 分钟超时，原生错误转成 TouchstoneError', async () => {
  const { calls, invoke } = recorder({ code: 0 });
  const run = createTauriMineruRunner(invoke);

  await run({ bin: '/opt/mineru-kit', args: ARGS });
  expect(calls[0]?.args).toMatchObject({ request: { timeoutMs: 1_800_000 } });

  const failing = createTauriMineruRunner(async () => {
    throw { code: 'IMPORT_PARSE_FAILED', message: 'MinerU 解析超时（600 秒），已终止子进程' };
  });
  await expect(failing({ bin: '/opt/mineru-kit', args: ARGS })).rejects.toMatchObject({
    code: 'IMPORT_PARSE_FAILED',
    message: expect.stringContaining('超时'),
  });
});

test('探测把配置路径传给原生侧，版本在窗口内即可用', async () => {
  const { calls, invoke } = recorder({
    found: true,
    bin: '/opt/mineru-kit',
    versionOutput: 'mineru-kit 2.1.0',
  });
  const probe = createTauriMineruProbe(invoke, () => '/opt/mineru-kit');

  expect(await probe()).toEqual({
    available: true,
    bin: '/opt/mineru-kit',
    version: '2.1.0',
  });
  expect(calls[0]).toEqual({
    command: 'mineru_probe',
    args: { request: { configuredBin: '/opt/mineru-kit' } },
  });
});

test('探测：未配置时传 null，未找到/版本超窗/版本读不出都给可操作原因', async () => {
  const empty = recorder({ found: false, reason: '未找到 mineru-kit / mineru' });
  const probeEmpty = createTauriMineruProbe(empty.invoke);
  expect(await probeEmpty()).toMatchObject({
    available: false,
    reason: '未找到 mineru-kit / mineru',
  });
  expect(empty.calls[0]?.args).toEqual({ request: { configuredBin: null } });

  const tooNew = createTauriMineruProbe(
    recorder({ found: true, bin: '/opt/mineru-kit', versionOutput: 'mineru-kit 5.0.0' }).invoke,
  );
  const result = await tooNew();
  expect(result.available).toBe(false);
  expect(result.reason).toContain('超出支持区间');

  const unparsable = createTauriMineruProbe(
    recorder({ found: true, bin: '/opt/mineru-kit', versionOutput: 'unknown' }).invoke,
  );
  expect((await unparsable()).reason).toContain('Could not detect the version');
});

test('临时目录 IO：建目录与清理走原生命令，列文件递归且能读回产物', async () => {
  const { calls, invoke } = recorder(true);
  const fs = fakeFs({
    '.touchstone/tmp/mineru/job': { kind: 'dir' },
    '.touchstone/tmp/mineru/job/a.md': { kind: 'file', text: '# 报告' },
    '.touchstone/tmp/mineru/job/a_middle.json': { kind: 'file', text: '{}' },
    '.touchstone/tmp/mineru/job/images': { kind: 'dir' },
    '.touchstone/tmp/mineru/job/images/x.png': { kind: 'file', bytes: new Uint8Array([1]) },
  });
  const io = createTauriMineruIo({ fs, invoke });

  await io.ensureDir('.touchstone/tmp/mineru/job');
  const files = await io.listFiles('.touchstone/tmp/mineru/job');
  expect(files.sort()).toEqual([
    '.touchstone/tmp/mineru/job/a.md',
    '.touchstone/tmp/mineru/job/a_middle.json',
    '.touchstone/tmp/mineru/job/images/x.png',
  ]);
  expect(await io.readText('.touchstone/tmp/mineru/job/a.md')).toBe('# 报告');
  expect([...(await io.readBytes('.touchstone/tmp/mineru/job/images/x.png'))]).toEqual([1]);

  await io.removeDir('.touchstone/tmp/mineru/job');
  await io.extractArchive(`${MINERU_TMP_ROOT}/job/a.zip`, `${MINERU_TMP_ROOT}/job/extracted`);
  expect(calls).toEqual([
    { command: 'fs_ensure_dir', args: { path: '.touchstone/tmp/mineru/job' } },
    { command: 'mineru_cleanup', args: { dir: '.touchstone/tmp/mineru/job' } },
    {
      command: 'mineru_extract',
      args: {
        archive: '.touchstone/tmp/mineru/job/a.zip',
        dest: '.touchstone/tmp/mineru/job/extracted',
      },
    },
  ]);
});

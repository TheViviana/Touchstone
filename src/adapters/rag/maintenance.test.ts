import type {
  MaintenanceDoc,
  MaintenanceHealth,
  ProgramInput,
  ProgramOutput,
  ProgramRunner,
  RebuildInput,
} from '@ports';
import { expect, test } from 'vitest';
import { createRagMaintenance } from './maintenance';

const REBUILD: RebuildInput = {
  docsDir: '/tmp/touchstone-smoke/docs',
  outFile: '/tmp/touchstone-smoke/chunks.jsonl',
  manifestFile: '/tmp/touchstone-smoke/chunks.jsonl.manifest.json',
  timeoutMs: 180000,
};

const HEALTH: MaintenanceHealth = {
  chunks: 3,
  drift: false,
  chunksFileFp: 'fp-1',
  loadedFp: 'fp-1',
};

const DOCS: MaintenanceDoc[] = [{ title: '砚/方法/备份策略.md', chunks: 3 }];

function runnerOf(result: ProgramOutput) {
  const calls: ProgramInput[] = [];
  const runner: ProgramRunner = {
    async run(input) {
      calls.push(input);
      return result;
    },
  };
  return { runner, calls };
}

function bridgeOf(options: { reloaded?: boolean } = {}) {
  const calls: string[] = [];
  return {
    calls,
    bridge: {
      async health() {
        calls.push('health');
        return HEALTH;
      },
      async reload() {
        calls.push('reload');
        return { reloaded: options.reloaded ?? true, loadedFp: 'fp-1' };
      },
      async docs() {
        calls.push('docs');
        return DOCS;
      },
    },
  };
}

test('rebuild 把 docsDir/outFile/manifestFile 拼成命令行参数并透传超时', async () => {
  const { runner, calls } = runnerOf({ exitCode: 0, stdout: 'ok', stderr: '' });
  const maintenance = createRagMaintenance({
    runner,
    build: { command: 'python3', args: ['/rag2/index_build.py'] },
    bridge: bridgeOf().bridge,
  });

  const result = await maintenance.rebuild(REBUILD);

  expect(result.exitCode).toBe(0);
  expect(calls).toEqual([
    {
      command: 'python3',
      args: [
        '/rag2/index_build.py',
        '--docs-dir',
        REBUILD.docsDir,
        '--out',
        REBUILD.outFile,
        '--manifest',
        REBUILD.manifestFile,
      ],
      timeoutMs: REBUILD.timeoutMs,
    },
  ]);
});

test('build.args 缺省时只拼三条路径参数', async () => {
  const { runner, calls } = runnerOf({ exitCode: 0, stdout: '', stderr: '' });
  const maintenance = createRagMaintenance({
    runner,
    build: { command: 'python3' },
    bridge: bridgeOf().bridge,
  });

  await maintenance.rebuild(REBUILD);

  expect(calls[0]?.args).toEqual([
    '--docs-dir',
    REBUILD.docsDir,
    '--out',
    REBUILD.outFile,
    '--manifest',
    REBUILD.manifestFile,
  ]);
});

test('rebuild 原样返回进程输出，不在适配器里判失败', async () => {
  const { runner } = runnerOf({ exitCode: 2, stdout: 'partial', stderr: 'boom' });
  const maintenance = createRagMaintenance({
    runner,
    build: { command: 'python3', args: ['/rag2/index_build.py'] },
    bridge: bridgeOf().bridge,
  });

  await expect(maintenance.rebuild(REBUILD)).resolves.toEqual({
    exitCode: 2,
    stdout: 'partial',
    stderr: 'boom',
  });
});

test('rebuild 把 JSON stdout 翻译成摘要，原始输出仍保留给失败诊断', async () => {
  const { runner } = runnerOf({
    exitCode: 0,
    stdout: JSON.stringify({ chunks: 9, docs: 2, dim: 4, rebuiltDocs: 1 }),
    stderr: '',
  });
  const maintenance = createRagMaintenance({
    runner,
    build: { command: 'python3', args: ['/rag2/index_build.py'] },
    bridge: bridgeOf().bridge,
  });

  const result = await maintenance.rebuild(REBUILD);

  expect(result.summary).toEqual({ chunks: 9, docs: 2, dim: 4, rebuiltDocs: 1 });
  expect(result.stdout).toContain('"chunks":9');
});

test('health、docs 与 reload 直接转发给桥，不自造顺序', async () => {
  const { runner } = runnerOf({ exitCode: 0, stdout: '', stderr: '' });
  const { bridge, calls } = bridgeOf();
  const maintenance = createRagMaintenance({
    runner,
    build: { command: 'python3', args: ['/rag2/index_build.py'] },
    bridge,
  });

  await expect(maintenance.health()).resolves.toEqual(HEALTH);
  await expect(maintenance.docs()).resolves.toEqual(DOCS);
  await expect(maintenance.reload()).resolves.toEqual({ reloaded: true, loadedFp: 'fp-1' });
  expect(calls).toEqual(['health', 'docs', 'reload']);
});

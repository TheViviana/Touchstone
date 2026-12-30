import { expect, test } from 'vitest';
import type { PdfParseEngine } from '@ports';
import type { FsPort, InvokeFn } from './fs';
import {
  createTauriPdfEngines,
  normalizeMineruMode,
  normalizeMineruOcrMode,
  normalizeMineruTier,
  normalizePdfEngineMode,
} from './pdf-engines';

const builtin: PdfParseEngine = {
  id: 'builtin',
  isAvailable: async () => ({ available: true, version: '2.0.0' }),
  parse: async () => {
    throw new Error('测试不解析');
  },
};

const fs: FsPort = {
  readText: async () => '',
  readBytes: async () => new Uint8Array(),
  writeAtomic: async () => ({ hash: '', bytes: 0 }),
  writeBytes: async () => ({ hash: '', bytes: 0 }),
  list: async () => [],
  stat: async (path) => ({ exists: false, isFile: false, isDir: false, size: 0, path }),
  moveFile: async () => true,
  moveToTrash: async () => '',
  hashFile: async () => '',
};

function configDriven(
  config: unknown,
  probe: Record<string, unknown> = {
    found: true,
    bin: '/opt/mineru-kit',
    versionOutput: 'mineru-kit 2.1.0',
  },
) {
  const calls: string[] = [];
  const probes: Record<string, unknown>[] = [];
  const invoke: InvokeFn = async (command, args) => {
    calls.push(command);
    if (command === 'config_load') {
      if (config instanceof Error) throw config;
      return config as Record<string, unknown>;
    }
    if (command === 'mineru_probe') {
      probes.push(args ?? {});
      return probe;
    }
    return {};
  };
  return { calls, probes, invoke };
}

test('配置 auto 且探测通过时，selection 切到 auto 并给出可用状态', async () => {
  const { invoke, calls, probes } = configDriven({
    pdf_engine: 'auto',
    mineru_bin: '/opt/mineru-kit',
  });
  const bootstrap = createTauriPdfEngines({ builtin, fs, invoke });

  // 配置读完之前不允许外部引擎生效。
  expect(bootstrap.selection.mode).toBe('builtin');

  const status = await bootstrap.ready;

  expect(status).toEqual({ mode: 'auto', mineruAvailable: true, mineruVersion: '2.1.0' });
  expect(bootstrap.selection.mode).toBe('auto');
  expect(bootstrap.selection.mineru).toBeDefined();
  expect(calls).toEqual(['config_load', 'mineru_probe']);
  expect(probes[0]).toEqual({ request: { configuredBin: '/opt/mineru-kit' } });
});

test('配置写了枚举外的值时退回 builtin，且不探测外部引擎', async () => {
  const { invoke, calls } = configDriven({ pdf_engine: 'cloud' });
  const bootstrap = createTauriPdfEngines({ builtin, fs, invoke });

  expect(await bootstrap.ready).toEqual({ mode: 'builtin', mineruAvailable: false });
  expect(bootstrap.selection.mode).toBe('builtin');
  expect(calls).toEqual(['config_load']);
});

test('配置读不到时保持 builtin，并把原因带到状态里', async () => {
  const { invoke } = configDriven(new Error('配置坏了'));
  const bootstrap = createTauriPdfEngines({ builtin, fs, invoke });

  const status = await bootstrap.ready;

  expect(status.mode).toBe('builtin');
  expect(status.mineruAvailable).toBe(false);
  expect(status.reason).toContain('配置坏了');
});

test('mineru 档探测不到引擎时如实报告不可用', async () => {
  const { invoke, probes } = configDriven(
    { pdf_engine: 'mineru', mineru_bin: '' },
    { found: false, reason: '未找到 mineru-kit / mineru' },
  );
  const bootstrap = createTauriPdfEngines({ builtin, fs, invoke });

  expect(await bootstrap.ready).toEqual({
    mode: 'mineru',
    mineruAvailable: false,
    reason: '未找到 mineru-kit / mineru',
  });
  expect(probes[0]).toEqual({ request: { configuredBin: null } });
});

test('档位枚举只认 builtin/mineru/auto', () => {
  expect(normalizePdfEngineMode('auto')).toBe('auto');
  expect(normalizePdfEngineMode('mineru')).toBe('mineru');
  expect(normalizePdfEngineMode('builtin')).toBe('builtin');
  expect(normalizePdfEngineMode(undefined)).toBe('builtin');
  expect(normalizePdfEngineMode('cloud')).toBe('builtin');
});

test('MinerU 档位与 OCR 模式归一化，坏配置回落默认值', () => {
  expect(normalizeMineruTier('advanced')).toBe('advanced');
  expect(normalizeMineruTier('flash')).toBe('flash');
  expect(normalizeMineruTier('ultra')).toBe('standard');
  expect(normalizeMineruTier(42)).toBe('standard');
  expect(normalizeMineruOcrMode('auto')).toBe('auto');
  expect(normalizeMineruOcrMode('txt')).toBe('txt');
  expect(normalizeMineruOcrMode('force')).toBe('ocr');
  expect(normalizeMineruOcrMode(null)).toBe('ocr');
});

test('MinerU 运行方式只认 official，坏值回落 local', () => {
  expect(normalizeMineruMode('official')).toBe('official');
  expect(normalizeMineruMode('local')).toBe('local');
  expect(normalizeMineruMode('cloud')).toBe('local');
  expect(normalizeMineruMode(undefined)).toBe('local');
});

test('官方模式未显式授权时不探测、不解析，直接提示需授权上传', async () => {
  const { invoke, calls, probes } = configDriven({
    pdf_engine: 'mineru',
    mineru_mode: 'official',
    mineru_upload_consent: false,
  });
  const bootstrap = createTauriPdfEngines({ builtin, fs, invoke });

  expect(await bootstrap.ready).toEqual({
    mode: 'mineru',
    mineruAvailable: false,
    reason: 'Official MinerU API requires explicit consent to upload documents to mineru.net',
  });
  expect(bootstrap.selection.mode).toBe('mineru');
  expect(calls).toEqual(['config_load']);
  expect(probes).toEqual([]);
});

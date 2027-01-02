import { expect, test, vi } from 'vitest';
import type { ImageEngineSelection, ImageParseEngine, ImportInput, ImportResult } from '@ports';
import { IMAGE_ENGINE_TIMEOUT_MS, parseImageWithEngine } from './image-engine-import';

function counts(chars: number) {
  return {
    chars,
    headings: 0,
    links: 0,
    images: 1,
    tables: 0,
    tableRows: 0,
    tableCells: 0,
    footnotes: 0,
  };
}

function result(markdown: string, parserId: 'image' | 'mineru' = 'image'): ImportResult {
  return {
    title: '标题',
    markdown,
    source: counts(markdown.length),
    assets: [],
    warnings: [],
    ocr: {
      engine: parserId === 'mineru' ? 'mineru' : 'vision',
      pages: 1,
      meanConfidence: 0.9,
      lowConfidenceCount: 0,
    },
    parser: { id: parserId, version: parserId === 'mineru' ? '2.1.0' : 'vision' },
  };
}

const pages: ImportInput[] = [
  { path: 'inbox/originals/a.png', sha256: 'sha', originalPath: '/tmp/a.png' },
];

function engine(
  id: 'vision' | 'mineru',
  parse: ImageParseEngine['parse'],
  available: { available: boolean; version?: string; reason?: string } = {
    available: true,
    version: '1',
  },
): ImageParseEngine {
  return { id, isAvailable: async () => available, parse };
}

test('builtin 档只走内置引擎，不探测外部引擎', async () => {
  const builtinParse = vi.fn(async () => result('原生正文'));
  const mineruProbe = vi.fn(async () => ({ available: true }));
  const selection: ImageEngineSelection = {
    mode: 'builtin',
    builtin: engine('vision', builtinParse),
    mineru: { id: 'mineru', isAvailable: mineruProbe, parse: vi.fn() },
  };

  const output = await parseImageWithEngine({ pages, selection });

  expect(output.markdown).toBe('原生正文');
  expect(builtinParse).toHaveBeenCalledWith({
    pages,
    timeoutMs: IMAGE_ENGINE_TIMEOUT_MS,
  });
  expect(mineruProbe).not.toHaveBeenCalled();
  expect(IMAGE_ENGINE_TIMEOUT_MS).toBe(60_000);
});

test('mineru 档探测通过时强制使用外部引擎', async () => {
  const selection: ImageEngineSelection = {
    mode: 'mineru',
    builtin: engine(
      'vision',
      vi.fn(async () => result('原生')),
    ),
    mineru: engine(
      'mineru',
      vi.fn(async () => result('外部', 'mineru')),
    ),
  };
  const output = await parseImageWithEngine({ pages, selection });
  expect(output.markdown).toBe('外部');
  expect(output.parser.id).toBe('mineru');
});

test('mineru 档不可用或解析失败时抛出 IMPORT_PARSE_FAILED', async () => {
  const unavailable: ImageEngineSelection = {
    mode: 'mineru',
    builtin: engine(
      'vision',
      vi.fn(async () => result('原生')),
    ),
    mineru: engine('mineru', vi.fn(), { available: false, reason: '未安装' }),
  };
  await expect(parseImageWithEngine({ pages, selection: unavailable })).rejects.toMatchObject({
    code: 'IMPORT_PARSE_FAILED',
    message: expect.stringContaining('未安装'),
  });

  const failed: ImageEngineSelection = {
    mode: 'mineru',
    builtin: engine(
      'vision',
      vi.fn(async () => result('原生')),
    ),
    mineru: engine(
      'mineru',
      vi.fn(async () => Promise.reject(new Error('崩了'))),
    ),
  };
  await expect(parseImageWithEngine({ pages, selection: failed })).rejects.toMatchObject({
    code: 'IMPORT_PARSE_FAILED',
  });

  const notConfigured: ImageEngineSelection = {
    mode: 'mineru',
    builtin: engine(
      'vision',
      vi.fn(async () => result('原生')),
    ),
  };
  await expect(parseImageWithEngine({ pages, selection: notConfigured })).rejects.toMatchObject({
    code: 'IMPORT_PARSE_FAILED',
    message: expect.stringContaining('未配置'),
  });
});

test('mineru 档不可用且没有原因时使用默认原因', async () => {
  const selection: ImageEngineSelection = {
    mode: 'mineru',
    builtin: engine(
      'vision',
      vi.fn(async () => result('原生')),
    ),
    mineru: engine('mineru', vi.fn(), { available: false }),
  };
  await expect(parseImageWithEngine({ pages, selection })).rejects.toMatchObject({
    message: expect.stringContaining('未检测到可用版本'),
  });
});

test('auto 档外部正文足够长时保留 MinerU', async () => {
  const long = '外'.repeat(120);
  const selection: ImageEngineSelection = {
    mode: 'auto',
    builtin: engine(
      'vision',
      vi.fn(async () => result('原'.repeat(100))),
    ),
    mineru: engine(
      'mineru',
      vi.fn(async () => result(long, 'mineru')),
    ),
  };
  const output = await parseImageWithEngine({ pages, selection });
  expect(output.markdown).toBe(long);
  expect(output.parser.id).toBe('mineru');
});

test('auto 档 MinerU 正文明显缩水时回退原生并写 warning', async () => {
  const reference = '原'.repeat(100);
  const candidate = '外'.repeat(50);
  const selection: ImageEngineSelection = {
    mode: 'auto',
    builtin: engine(
      'vision',
      vi.fn(async () => result(reference)),
    ),
    mineru: engine(
      'mineru',
      vi.fn(async () => result(candidate, 'mineru')),
    ),
  };
  const output = await parseImageWithEngine({ pages, selection });
  expect(output.markdown).toBe(reference);
  expect(output.parser.id).toBe('image');
  expect(output.warnings[0]).toContain('50 字');
  expect(output.warnings[0]).toContain('80%');
});

test('auto 档原生对照太短时不做质量回退', async () => {
  const candidate = '外'.repeat(10);
  const selection: ImageEngineSelection = {
    mode: 'auto',
    builtin: engine(
      'vision',
      vi.fn(async () => result('短')),
    ),
    mineru: engine(
      'mineru',
      vi.fn(async () => result(candidate, 'mineru')),
    ),
  };
  const output = await parseImageWithEngine({ pages, selection });
  expect(output.markdown).toBe(candidate);
  expect(output.warnings).toEqual([]);
});

test('auto 档原生对照失败时保留候选结果', async () => {
  const candidate = '外'.repeat(10);
  const selection: ImageEngineSelection = {
    mode: 'auto',
    builtin: engine(
      'vision',
      vi.fn(async () => Promise.reject(new Error('原生失败'))),
    ),
    mineru: engine(
      'mineru',
      vi.fn(async () => result(candidate, 'mineru')),
    ),
  };
  const output = await parseImageWithEngine({ pages, selection });
  expect(output.markdown).toBe(candidate);
});

test('auto 档 MinerU 不可用/解析失败/未配置/探测失败都回退原生并写 warning', async () => {
  const reference = result('原生正文');
  const builtin = engine(
    'vision',
    vi.fn(async () => reference),
  );

  const unavailable: ImageEngineSelection = {
    mode: 'auto',
    builtin,
    mineru: engine('mineru', vi.fn(), { available: false, reason: '没装' }),
  };
  const first = await parseImageWithEngine({ pages, selection: unavailable });
  expect(first.warnings[0]).toContain('没装');

  const unavailableNoReason: ImageEngineSelection = {
    mode: 'auto',
    builtin,
    mineru: engine('mineru', vi.fn(), { available: false }),
  };
  const noReason = await parseImageWithEngine({ pages, selection: unavailableNoReason });
  expect(noReason.warnings[0]).toContain('未检测到可用版本');

  const failed: ImageEngineSelection = {
    mode: 'auto',
    builtin,
    mineru: engine(
      'mineru',
      vi.fn(async () => Promise.reject(new Error('外部崩了'))),
    ),
  };
  const failedOutput = await parseImageWithEngine({ pages, selection: failed });
  expect(failedOutput.warnings[0]).toContain('外部崩了');

  const notConfigured: ImageEngineSelection = { mode: 'auto', builtin };
  const noEngine = await parseImageWithEngine({ pages, selection: notConfigured });
  expect(noEngine.warnings[0]).toContain('未配置');

  const probeFailed: ImageEngineSelection = {
    mode: 'auto',
    builtin,
    mineru: {
      id: 'mineru',
      isAvailable: async () => Promise.reject(new Error('探针炸了')),
      parse: vi.fn(),
    },
  };
  const probed = await parseImageWithEngine({ pages, selection: probeFailed });
  expect(probed.warnings[0]).toContain('探针炸了');
});

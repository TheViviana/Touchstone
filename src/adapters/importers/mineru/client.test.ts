import { expect, test, vi } from 'vitest';
import {
  MINERU_OCR_MAX_PAGES,
  MINERU_REMOTE_MAX_BYTES,
  MINERU_TIMEOUT_MS,
  assertOriginalsPath,
  countPdfPages,
  createMineruPdfEngine,
  mineruParseArgs,
} from './client';
import type { MineruRunner } from './probe';

const SHA = 'a'.repeat(64);
const DIR = `.touchstone/tmp/mineru/${'a'.repeat(16)}-1000`;
const SOURCE = 'inbox/originals/a.pdf';

const MIDDLE = JSON.stringify({
  pdf_info: [
    {
      page_idx: 0,
      para_blocks: [
        {
          type: 'title',
          bbox: [0, 0, 200, 40],
          level: 1,
          lines: [{ spans: [{ content: '报告' }] }],
        },
        { type: 'text', bbox: [0, 50, 200, 80], lines: [{ spans: [{ content: '正文' }] }] },
      ],
    },
  ],
});

function fakeIo(
  files: Record<string, string | Uint8Array>,
  extracted: Record<string, string | Uint8Array> = {},
) {
  const tree: Record<string, string | Uint8Array> = { ...files };
  const created: string[] = [];
  const removed: string[] = [];
  const archives: { archive: string; dest: string }[] = [];
  return {
    created,
    removed,
    archives,
    tree,
    io: {
      ensureDir: async (path: string) => {
        created.push(path);
      },
      removeDir: async (path: string) => {
        removed.push(path);
      },
      listFiles: async (dir: string) =>
        Object.keys(tree).filter((file) => file.startsWith(`${dir}/`)),
      readText: async (path: string) => String(tree[path] ?? ''),
      readBytes: async (path: string) => {
        const value = tree[path];
        return value instanceof Uint8Array ? value : new Uint8Array();
      },
      extractArchive: async (archive: string, dest: string) => {
        archives.push({ archive, dest });
        for (const [name, value] of Object.entries(extracted)) tree[`${dest}/${name}`] = value;
      },
    },
  };
}

function engineWith(
  files: Record<string, string | Uint8Array>,
  extracted: Record<string, string | Uint8Array> = {},
  run = vi.fn(async () => ({ code: 0, stdout: '', stderr: '' })),
) {
  const fake = fakeIo(files, extracted);
  const engine = createMineruPdfEngine({
    run,
    io: fake.io,
    probe: async () => ({ available: true, bin: '/opt/mineru-kit', version: '4.4.6' }),
    now: () => 1000,
  });
  return { engine, run, ...fake };
}

function zipOnly() {
  return { [`${DIR}/report.zip`]: new Uint8Array([1]) };
}

test('解析成功：固定 argv 产 zip、解包后取 Markdown 与 Middle JSON，源计数来自块', async () => {
  const { engine, run, created, removed, archives } = engineWith(zipOnly(), {
    'markdown.md': '# 报告\n\n正文\n',
    'middle_json.json': MIDDLE,
  });

  const result = await engine.parse({ path: SOURCE, sha256: SHA });

  expect(run).toHaveBeenCalledWith({
    bin: '/opt/mineru-kit',
    args: [
      'parse',
      SOURCE,
      '--output',
      DIR,
      '--format',
      'zip',
      '--tier',
      'standard',
      '--ocr-mode',
      'ocr',
    ],
    cwd: DIR,
    env: { MINERU_TELEMETRY_DISABLED: '1' },
    timeoutMs: MINERU_TIMEOUT_MS,
  });
  expect(archives).toEqual([{ archive: `${DIR}/report.zip`, dest: `${DIR}/extracted` }]);
  expect(created).toEqual([DIR, `${DIR}/extracted`]);
  expect(removed).toEqual([DIR]);
  expect(result).toMatchObject({
    markdown: '# 报告\n\n正文\n',
    source: { headings: 1, tables: 0, chars: 4 },
    engine: { id: 'mineru', version: '4.4.6', mode: 'standard/ocr' },
    warnings: [],
  });
  // 引擎不给链接目标：按"可能有但测不到"登记，不记 0。
  expect(result.unmeasured).toContainEqual({ metric: 'links', reason: 'unreachable' });
  expect(result.blocks.map((block) => block.type)).toEqual(['heading', 'text']);
});

test('引擎块与 Markdown 不一致时写 warning 与 limitation，不静默', async () => {
  const { engine } = engineWith(zipOnly(), {
    'markdown.md': '# 报告\n',
    'middle_json.json': JSON.stringify({
      pdf_info: [
        {
          page_idx: 0,
          para_blocks: [
            { type: 'title', lines: [{ spans: [{ content: '报告' }] }] },
            { type: 'table', html: '<table><tr><th>h</th></tr><tr><td>a</td></tr></table>' },
          ],
        },
      ],
    }),
  });

  const result = await engine.parse({ path: SOURCE, sha256: SHA });

  expect(result.warnings.join('\n')).toContain('引擎块统计与 Markdown 不一致');
  expect(result.limitations.map((item) => item.metric)).toContain('tables');
});

test('表格没有结构、图片块没资产时，对应指标登记 unreachable', async () => {
  const { engine } = engineWith(zipOnly(), {
    'markdown.md': '# 报告\n',
    'middle_json.json': JSON.stringify({
      pdf_info: [
        {
          page_idx: 0,
          para_blocks: [
            { type: 'title', lines: [{ spans: [{ content: '报告' }] }] },
            { type: 'table', bbox: [0, 0, 10, 10] },
            { type: 'image', bbox: [0, 20, 10, 30] },
          ],
        },
      ],
    }),
  });

  const result = await engine.parse({ path: SOURCE, sha256: SHA });
  const metrics = result.unmeasured.map((item) => `${item.metric}:${item.reason}`);

  expect(metrics).toEqual(
    expect.arrayContaining([
      'tables:unreachable',
      'tableRows:unreachable',
      'tableCells:unreachable',
      'images:unreachable',
    ]),
  );
  expect(result.limitations.map((item) => item.detail).join('\n')).toContain('图片资产');
});

test('图片资产按文件名落成 ImportAsset，媒体类型按扩展名', async () => {
  const { engine } = engineWith(zipOnly(), {
    'markdown.md': '# 报告\n\n正文\n',
    'middle_json.json': MIDDLE,
    'images/figure-1.png': new Uint8Array([1, 2, 3]),
  });

  const result = await engine.parse({ path: SOURCE, sha256: SHA });

  expect(result.assets).toHaveLength(1);
  expect(result.assets[0]).toMatchObject({ name: 'figure-1.png', mediaType: 'image/png' });
  expect([...(result.assets[0]?.bytes ?? [])]).toEqual([1, 2, 3]);
});

test('只允许读 inbox/originals 下的原件，绝对路径与穿越都拒绝', async () => {
  const { engine } = engineWith(zipOnly());

  await expect(engine.parse({ path: '/tmp/a.pdf', sha256: SHA })).rejects.toMatchObject({
    code: 'FILE_ESCAPE',
  });
  await expect(
    engine.parse({ path: 'inbox/originals/../../etc/passwd', sha256: SHA }),
  ).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
  await expect(engine.parse({ path: 'staging/a.pdf', sha256: SHA })).rejects.toMatchObject({
    code: 'FILE_ESCAPE',
  });
  expect(() => assertOriginalsPath(SOURCE)).not.toThrow();
});

test('退出码非零报 IMPORT_PARSE_FAILED，且清理临时目录', async () => {
  const { engine, removed } = engineWith(
    {},
    {},
    vi.fn(async () => ({ code: 2, stdout: '正文内容不外泄', stderr: 'boom' })),
  );

  await expect(engine.parse({ path: SOURCE, sha256: SHA })).rejects.toMatchObject({
    code: 'IMPORT_PARSE_FAILED',
    message: expect.stringContaining('exit code 2'),
  });
  // 错误信息里不能带 stdout（可能含正文）。
  expect(removed).toEqual([DIR]);
});

test('执行器抛错（超时/被杀）映射为 IMPORT_PARSE_FAILED 并清理', async () => {
  const { engine, removed } = engineWith(
    {},
    {},
    vi.fn(async () => {
      throw new Error('超时 600000ms');
    }),
  );

  await expect(engine.parse({ path: SOURCE, sha256: SHA })).rejects.toMatchObject({
    code: 'IMPORT_PARSE_FAILED',
    message: expect.stringContaining('超时'),
  });
  expect(removed).toEqual([DIR]);
});

test('没有 zip 或没有 Middle JSON 时不出结果：结构无法核对', async () => {
  const noZip = engineWith({ [`${DIR}/report.md`]: '# 报告\n' });
  await expect(noZip.engine.parse({ path: SOURCE, sha256: SHA })).rejects.toMatchObject({
    code: 'IMPORT_PARSE_FAILED',
    message: expect.stringContaining('zip'),
  });

  const noMiddle = engineWith(zipOnly(), { 'markdown.md': '# 报告\n' });
  await expect(noMiddle.engine.parse({ path: SOURCE, sha256: SHA })).rejects.toMatchObject({
    code: 'IMPORT_PARSE_FAILED',
    message: expect.stringContaining('Middle JSON'),
  });
});

test('parse 参数固定为 zip 一种形态', () => {
  const input = 'inbox/originals/a.pdf';
  const out = '.touchstone/tmp/mineru/j';

  expect(mineruParseArgs(input, out)).toEqual([
    'parse',
    input,
    '--output',
    out,
    '--format',
    'zip',
    '--tier',
    'standard',
    '--ocr-mode',
    'ocr',
  ]);
});

test('引擎不可用时 isAvailable 给原因，parse 直接失败', async () => {
  const engine = createMineruPdfEngine({
    run: vi.fn(async () => ({ code: 0, stdout: '', stderr: '' })),
    io: fakeIo({}).io,
    probe: async () => ({ available: false, reason: '未找到 mineru-kit' }),
  });

  expect(await engine.isAvailable()).toEqual({ available: false, reason: '未找到 mineru-kit' });
  await expect(engine.parse({ path: SOURCE, sha256: SHA })).rejects.toMatchObject({
    code: 'IMPORT_PARSE_FAILED',
  });
});

test('mineruParseArgs 显式传入档位与 OCR 模式，供设置覆盖', () => {
  expect(
    mineruParseArgs('inbox/originals/a.pdf', '/tmp/out', { tier: 'advanced', ocrMode: 'auto' }),
  ).toEqual([
    'parse',
    'inbox/originals/a.pdf',
    '--output',
    '/tmp/out',
    '--format',
    'zip',
    '--tier',
    'advanced',
    '--ocr-mode',
    'auto',
  ]);
});

test('官方 API 模式追加 --remote，模式记为 remote', async () => {
  const fake = fakeIo(zipOnly(), {
    'markdown.md': '# 报告\n\n正文\n',
    'middle_json.json': MIDDLE,
  });
  const run = vi.fn<MineruRunner>(async () => ({ code: 0, stdout: '', stderr: '' }));
  const engine = createMineruPdfEngine({
    run,
    io: { ...fake.io, statSize: async () => MINERU_REMOTE_MAX_BYTES },
    probe: async () => ({ available: true, bin: '/opt/mineru-kit', version: '4.4.6' }),
    remote: true,
    now: () => 1000,
  });

  const result = await engine.parse({ path: SOURCE, sha256: SHA });

  expect(run.mock.calls[0]?.[0].args).toContain('--remote');
  expect(result.engine.mode).toBe('standard/ocr/remote');
});

test('官方 API 模式超过 200MB 提前拒绝，不启动子进程也不留临时目录', async () => {
  const fake = fakeIo(zipOnly());
  const run = vi.fn(async () => ({ code: 0, stdout: '', stderr: '' }));
  const engine = createMineruPdfEngine({
    run,
    io: { ...fake.io, statSize: async () => MINERU_REMOTE_MAX_BYTES + 1 },
    probe: async () => ({ available: true, bin: '/opt/mineru-kit', version: '4.4.6' }),
    remote: true,
    now: () => 1000,
  });

  await expect(engine.parse({ path: SOURCE, sha256: SHA })).rejects.toMatchObject({
    code: 'IMPORT_PARSE_FAILED',
    message: expect.stringContaining('200MB'),
  });
  expect(run).not.toHaveBeenCalled();
  expect(fake.created).toEqual([]);
});

test('countPdfPages 只统计页对象并排除 /Pages，读不到时返回 null', () => {
  const bytes = new TextEncoder().encode('/Type /Pages\n/Type /Page\n/Type/Page\n<< /Foo 1 >>');
  expect(countPdfPages(bytes)).toBe(2);
  expect(countPdfPages(new Uint8Array())).toBeNull();
  expect(countPdfPages(new TextEncoder().encode('/Type /Pages'))).toBeNull();
});

test('超过页数上限的强制 OCR 在启动子进程前拒绝并给可操作提示', async () => {
  const pageObjects = Array.from(
    { length: MINERU_OCR_MAX_PAGES + 1 },
    (_, index) => `/Type /Page ${index}`,
  ).join('\n');
  const pdf = Uint8Array.from(new TextEncoder().encode(pageObjects));
  const { engine, run, created } = engineWith({ [SOURCE]: pdf, ...zipOnly() });

  await expect(engine.parse({ path: SOURCE, sha256: SHA })).rejects.toMatchObject({
    code: 'IMPORT_PARSE_FAILED',
    message: expect.stringContaining(`${MINERU_OCR_MAX_PAGES + 1} pages`),
  });
  await expect(engine.parse({ path: SOURCE, sha256: SHA })).rejects.toThrow(/OCR mode/);
  expect(run).not.toHaveBeenCalled();
  expect(created).toEqual([]);
});

test('大文件才读字节预检页数，小文件直接交给 MinerU', async () => {
  const fake = fakeIo(zipOnly(), {
    'markdown.md': '# 报告\n\n正文\n',
    'middle_json.json': MIDDLE,
  });
  const run = vi.fn(async () => ({ code: 0, stdout: '', stderr: '' }));
  const readBytes = vi.fn(async () => {
    throw new Error('不应读取');
  });
  const engine = createMineruPdfEngine({
    run,
    io: { ...fake.io, readBytes, statSize: async () => 1024 },
    probe: async () => ({ available: true, bin: '/opt/mineru-kit', version: '4.4.6' }),
    now: () => 1000,
  });

  await expect(engine.parse({ path: SOURCE, sha256: SHA })).resolves.toMatchObject({
    engine: { id: 'mineru' },
  });
  expect(readBytes).not.toHaveBeenCalled();
  expect(run).toHaveBeenCalledTimes(1);
});

test('页数未超上限或 OCR 为文本层时仍正常调用 MinerU', async () => {
  const pdf = Uint8Array.from(
    new TextEncoder().encode(
      Array.from({ length: MINERU_OCR_MAX_PAGES }, (_, index) => `/Type /Page ${index}`).join('\n'),
    ),
  );
  const ok = engineWith(
    { [SOURCE]: pdf, ...zipOnly() },
    {
      'markdown.md': '# 报告\n\n正文\n',
      'middle_json.json': MIDDLE,
    },
  );
  await expect(ok.engine.parse({ path: SOURCE, sha256: SHA })).resolves.toMatchObject({
    engine: { id: 'mineru' },
  });
  expect(ok.run).toHaveBeenCalledTimes(1);

  const many = engineWith(
    {
      [SOURCE]: Uint8Array.from(
        new TextEncoder().encode('/Type /Page '.repeat(MINERU_OCR_MAX_PAGES + 1)),
      ),
      ...zipOnly(),
    },
    { 'markdown.md': '# 报告\n\n正文\n', 'middle_json.json': MIDDLE },
  );
  const txtEngine = createMineruPdfEngine({
    run: many.run,
    io: many.io,
    probe: async () => ({ available: true, bin: '/opt/mineru-kit', version: '4.4.6' }),
    ocrMode: 'txt',
    now: () => 1000,
  });
  await expect(txtEngine.parse({ path: SOURCE, sha256: SHA })).resolves.toMatchObject({
    engine: { id: 'mineru' },
  });
});

test('MinerU 图片引用归一化到落盘资产文件名，缺失引用进 unresolvedRefs', async () => {
  const { engine } = engineWith(zipOnly(), {
    'markdown.md': '# 报告\n\n![图1](images/figure-1.png)\n\n![缺失](images/missing.png)\n',
    'middle_json.json': MIDDLE,
    'images/figure-1.png': new Uint8Array([1, 2, 3]),
  });

  const result = await engine.parse({ path: SOURCE, sha256: SHA });

  expect(result.assets.map((asset) => asset.name)).toEqual(['figure-1.png']);
  expect(result.markdown).toContain('![图1](figure-1.png)');
  expect(result.markdown).toContain('![缺失](images/missing.png)');
  expect(result.unresolvedRefs).toEqual(['images/missing.png']);
});

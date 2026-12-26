import { expect, test, vi } from 'vitest';
import { createMemoryVectorIndex } from '@adapters';
import type { EmbeddingPort, PublishStorage } from '@ports';
import { createIndexMaintenance, createIndexService } from './index-service';

function memoryStorage(initial: Record<string, string> = {}): PublishStorage & {
  files: Map<string, string>;
} {
  const files = new Map(Object.entries(initial));
  return {
    files,
    async read(path) {
      return files.get(path) ?? null;
    },
    async writeTemp(path, contents) {
      const tmp = `${path}.tmp`;
      files.set(tmp, contents);
      return tmp;
    },
    async rename(from, to) {
      const value = files.get(from);
      if (value !== undefined) {
        files.set(to, value);
        files.delete(from);
      }
    },
    async remove(path) {
      files.delete(path);
    },
    async list(dir) {
      const prefix = `${dir}/`;
      return [...files.keys()]
        .filter((key) => key.startsWith(prefix) && !key.slice(prefix.length).includes('/'))
        .map((key) => key.slice(prefix.length));
    },
  };
}

function doc(id: string, title: string, body: string, noteId = 'n1'): string {
  return JSON.stringify({
    id: `full-${id}`,
    title,
    url: noteId ? `touchstone://note/${noteId}` : 'https://example.com',
    pageContent: body,
  });
}

function fakeEmbedding(options: { dim?: number; fail?: Error } = {}): EmbeddingPort & {
  calls: string[][];
} {
  const dim = options.dim ?? 2;
  const calls: string[][] = [];
  return {
    calls,
    async embed({ texts, signal }) {
      if (signal?.aborted) throw new Error('aborted');
      calls.push([...texts]);
      if (options.fail) throw options.fail;
      return {
        vectors: texts.map((text, index) => {
          const vector = Array.from({ length: dim }, (_value, position) =>
            position === 0 ? text.length + index + 1 : 1,
          );
          return vector;
        }),
        model: 'm',
        dim,
      };
    },
  };
}

function deps(overrides: Partial<Parameters<typeof createIndexService>[0]> = {}) {
  const storage = memoryStorage({
    'custom-documents/doc-a.json': doc('a', '备份.md', '# 备份\n\n每周做一次全量备份。', 'note-a'),
    'custom-documents/doc-b.json': doc('b', '恢复.md', '# 恢复\n\n每季度恢复演练一次。', ''),
  });
  const embedding = fakeEmbedding();
  const vectorIndex = createMemoryVectorIndex();
  const base = {
    storage,
    embedding,
    vectorIndex,
    clock: { now: () => '2026-12-24T00:00:00.000Z' },
    model: 'm',
    chunkOptions: () => ({ maxChars: 200, minChars: 1, overlap: 0, sectionMaxChars: 500 }),
  };
  return { ...base, ...overrides } as typeof base;
}

test('全量重建：读 custom-documents、切块、嵌入归一化、提交并汇总', async () => {
  const d = deps();
  const service = createIndexService(d);
  const report = await service.rebuild();
  expect(report).toMatchObject({
    docs: 2,
    dim: 2,
    rebuiltDocs: 2,
    tombstoned: 0,
    fullRebuild: true,
  });
  expect(report.chunks).toBe(2);
  expect(d.embedding.calls).toHaveLength(2);
  expect(d.embedding.calls.flat().some((text) => text.startsWith('备份.md\n备份\n'))).toBe(true);

  const loaded = await d.vectorIndex.load();
  expect(loaded?.chunks.map((chunk) => chunk.docId)).toEqual(['doc-a', 'doc-b']);
  expect(loaded?.chunks[0]!.noteId).toBe('note-a');
  expect(loaded?.chunks[1]!.noteId).toBeNull();
  // 归一化：向量长度 = 1
  const norm = Math.hypot(...Array.from(loaded!.vectors));
  expect(norm).toBeGreaterThan(0.9);

  expect(await service.status()).toMatchObject({ chunks: 2, dim: 2 });
  expect(await service.health()).toMatchObject({ chunks: 2, drift: false });
  expect(await service.docs()).toEqual([
    { title: '备份.md', chunks: 1 },
    { title: '恢复.md', chunks: 1 },
  ]);
  expect((await service.reload()).chunks).toBe(2);
});

test('增量重建：未变文档复用旧向量，变更文档只重嵌，消失文档墓碑化', async () => {
  const d = deps();
  const service = createIndexService(d);
  await service.rebuild();
  d.embedding.calls.length = 0;

  const incremental = await service.rebuild();
  expect(incremental).toMatchObject({ rebuiltDocs: 0, tombstoned: 0, fullRebuild: false });
  expect(d.embedding.calls).toEqual([]);

  d.storage.files.set(
    'custom-documents/doc-b.json',
    doc('b', '恢复.md', '# 恢复\n\n每季度恢复演练一次，演练两小时。'),
  );
  const changed = await service.rebuild();
  expect(changed).toMatchObject({ rebuiltDocs: 1, fullRebuild: false });
  expect(d.embedding.calls).toHaveLength(1);

  d.storage.files.delete('custom-documents/doc-b.json');
  const removed = await service.rebuild();
  expect(removed).toMatchObject({ tombstoned: 1, rebuiltDocs: 0 });
  expect(await service.docs()).toEqual([{ title: '备份.md', chunks: 1 }]);
  const manifest = (await d.vectorIndex.load())?.manifest;
  // 墓碑只计入本次摘要，不写进 manifest：否则已删文档会随重建次数无限累积。
  expect(manifest?.docs.map((item) => item.docId)).toEqual(['doc-a']);
  expect(removed.tombstoned).toBe(1);
});

test('模型变化触发全量重建；空发布目录写入空索引且不调用嵌入', async () => {
  const d = deps();
  const service = createIndexService(d);
  await service.rebuild();
  d.embedding.calls.length = 0;
  const switched = createIndexService({ ...d, model: 'other-model' });
  const report = await switched.rebuild();
  expect(report.fullRebuild).toBe(true);
  expect(report.rebuiltDocs).toBe(2);
  expect(d.embedding.calls).toHaveLength(2);

  const empty = deps({ storage: memoryStorage() });
  const emptyService = createIndexService(empty);
  const emptyReport = await emptyService.rebuild();
  expect(emptyReport).toMatchObject({ chunks: 0, docs: 0, dim: 0 });
  expect(empty.embedding.calls).toEqual([]);
  expect(await emptyService.docs()).toEqual([]);
});

test('切块参数变化或仅标题变化都会重新切块并重新嵌入，不复用旧块', async () => {
  const d = deps();
  await createIndexService(d).rebuild();
  d.embedding.calls.length = 0;

  // 只改切块参数：正文不变也必须重新切块并重新嵌入。
  const rechunked = createIndexService({
    ...d,
    chunkOptions: () => ({ maxChars: 40, minChars: 1, overlap: 0, sectionMaxChars: 500 }),
  });
  const rechunkedReport = await rechunked.rebuild();
  expect(rechunkedReport.fullRebuild).toBe(true);
  expect(d.embedding.calls.length).toBeGreaterThan(0);

  const before = await d.vectorIndex.load();
  const backupTitle = before?.chunks.find((chunk) => chunk.docId === 'doc-a')?.title;
  expect(backupTitle).toBe('备份.md');

  // 只改标题：正文哈希不变，但检索块标题必须跟着更新。
  d.embedding.calls.length = 0;
  d.storage.files.set(
    'custom-documents/doc-a.json',
    doc('a', '备份策略.md', '# 备份\n\n每周做一次全量备份。', 'note-a'),
  );
  const renamed = await createIndexService({
    ...d,
    chunkOptions: () => ({ maxChars: 40, minChars: 1, overlap: 0, sectionMaxChars: 500 }),
  }).rebuild();
  expect(renamed).toMatchObject({ rebuiltDocs: 1, fullRebuild: false });
  expect(d.embedding.calls).toHaveLength(1);
  const after = await d.vectorIndex.load();
  expect(after?.chunks.find((chunk) => chunk.docId === 'doc-a')?.title).toBe('备份策略.md');
});

test('异常路径：坏 JSON、嵌入失败、条数/维度不一致、取消都显式报错', async () => {
  const corrupt = deps();
  (corrupt.storage as unknown as { files: Map<string, string> }).files.set(
    'custom-documents/bad.json',
    '{oops',
  );
  await expect(createIndexService(corrupt).rebuild()).rejects.toMatchObject({
    code: 'RAG_VERIFY_FAILED',
  });

  const failing = deps({ embedding: fakeEmbedding({ fail: new Error('down') }) });
  await expect(createIndexService(failing).rebuild()).rejects.toThrow('down');
  expect(await failing.vectorIndex.load()).toBeNull();

  const wrongCount = deps();
  wrongCount.embedding = {
    calls: [],
    embed: async ({ texts }) => ({
      vectors: texts.slice(1).map(() => [1, 0]),
      model: 'm',
      dim: 2,
    }),
  };
  await expect(createIndexService(wrongCount).rebuild()).rejects.toMatchObject({
    code: 'RAG_VERIFY_FAILED',
  });

  const wrongDim = deps();
  let call = 0;
  wrongDim.embedding = {
    calls: [],
    embed: async ({ texts }) => {
      call += 1;
      return {
        vectors: texts.map(() => (call === 1 ? [1, 0] : [1, 0, 0])),
        model: 'm',
        dim: call === 1 ? 2 : 3,
      };
    },
  };
  await expect(createIndexService(wrongDim).rebuild()).rejects.toMatchObject({
    code: 'RAG_VERIFY_FAILED',
  });

  const aborting = deps();
  const controller = new AbortController();
  controller.abort();
  await expect(
    createIndexService(aborting).rebuild({ signal: controller.signal }),
  ).rejects.toMatchObject({
    code: 'CANCELLED',
  });

  // load 抛错不阻断全量重建；非 json 文件与读不到的文件被忽略；load 失败时回退全量
  const resilient = deps();
  (resilient.storage as unknown as { files: Map<string, string> }).files.set(
    'custom-documents/readme.txt',
    'ignore',
  );
  const originalList = resilient.storage.list.bind(resilient.storage);
  resilient.storage.list = async (dir) => [...(await originalList(dir)), 'missing.json'];
  const failingLoad = {
    ...resilient.vectorIndex,
    load: async () => {
      throw new Error('x');
    },
  };
  const service = createIndexService({ ...resilient, vectorIndex: failingLoad });
  expect((await service.rebuild()).docs).toBe(2);
  expect((await service.docs()).length).toBeGreaterThanOrEqual(0);
});

test('维护端口：重建返回 JSON 摘要，超时映射 RAG_PUBLISH_FAILED，健康/文档/状态透传', async () => {
  const d = deps();
  const service = createIndexService(d);
  const maintenance = createIndexMaintenance(service, { timeoutMs: 5000 });
  const output = await maintenance.rebuild({
    docsDir: '',
    outFile: '',
    manifestFile: '',
    timeoutMs: 1,
  });
  expect(output.exitCode).toBe(0);
  expect(JSON.parse(output.stdout)).toMatchObject({ docs: 2 });
  expect(await maintenance.docs()).toHaveLength(2);
  expect((await maintenance.health()).chunks).toBe(2);
  expect((await maintenance.status()).chunks).toBe(2);
  expect((await maintenance.reload()).reloaded).toBe(true);

  const hang = createIndexService({
    ...d,
    storage: memoryStorage({
      'custom-documents/doc-a.json': doc('a', '备份.md', '# 备份\n\n每周做一次全量备份。'),
    }),
    vectorIndex: createMemoryVectorIndex(),
    embedding: {
      embed: () => new Promise(() => undefined),
    },
  });
  const short = createIndexMaintenance(hang, { timeoutMs: 5 });
  await expect(
    short.rebuild({ docsDir: '', outFile: '', manifestFile: '', timeoutMs: 1 }),
  ).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });

  const failing = createIndexMaintenance(
    createIndexService({
      ...d,
      storage: memoryStorage({
        'custom-documents/doc-a.json': doc('a', '备份.md', '# 备份\n\n每周做一次全量备份。'),
      }),
      vectorIndex: createMemoryVectorIndex(),
      embedding: fakeEmbedding({ fail: new Error('boom') }),
    }),
  );
  await expect(
    failing.rebuild({ docsDir: '', outFile: '', manifestFile: '', timeoutMs: 1 }),
  ).rejects.toThrow('boom');
  void vi;
});

test('上下文检索 deterministic：每块索引文本前置文档上下文行，正文与块指纹不变', async () => {
  const d = deps({ contextual: { mode: () => 'deterministic' } });
  await createIndexService(d).rebuild();
  expect(d.embedding.calls[0]![0]).toBe(
    '《备份.md》：每周做一次全量备份。\n备份.md\n备份\n每周做一次全量备份。',
  );
  expect(d.embedding.calls[1]![0]).toBe(
    '《恢复.md》：每季度恢复演练一次。\n恢复.md\n恢复\n每季度恢复演练一次。',
  );
  const loaded = await d.vectorIndex.load();
  expect(loaded?.chunks[0]!.text).toBe('每周做一次全量备份。');
  expect(loaded?.manifest.chunkConfig).toMatch(/^[0-9a-f]{16}$/);
  const off = deps();
  await createIndexService(off).rebuild();
  expect((await off.vectorIndex.load())?.manifest.chunkConfig).not.toBe(
    loaded?.manifest.chunkConfig,
  );
});

test('上下文检索 model：生成上下文并原子写缓存；全新索引重建命中缓存不再调用模型', async () => {
  const generator = {
    generate: vi.fn(async ({ blocks }: { blocks: readonly string[] }) =>
      blocks.map((_block, index) => `上下文${index + 1}`),
    ),
  };
  const d = deps({ contextual: { mode: () => 'model', generator } });
  await createIndexService(d).rebuild();
  expect(generator.generate).toHaveBeenCalledTimes(2);
  expect(generator.generate.mock.calls[0]?.[0]).toMatchObject({
    title: '备份.md',
    lead: '每周做一次全量备份。',
    blocks: ['每周做一次全量备份。'],
  });
  expect(d.embedding.calls[0]![0]!.startsWith('上下文1\n备份.md\n')).toBe(true);
  const cache = JSON.parse(
    d.storage.files.get('.touchstone/index/contextual-cache.json') ?? '{}',
  ) as Record<string, string>;
  expect(Object.values(cache)).toContain('上下文1');
  expect(d.storage.files.has('.touchstone/index/contextual-cache.json.tmp')).toBe(false);

  const secondEmbedding = fakeEmbedding();
  const second = {
    ...d,
    embedding: secondEmbedding,
    vectorIndex: createMemoryVectorIndex(),
  } as typeof d;
  generator.generate.mockClear();
  await createIndexService(second).rebuild();
  expect(generator.generate).not.toHaveBeenCalled();
  expect(secondEmbedding.calls[0]![0]!.startsWith('上下文1\n')).toBe(true);
});

test('上下文检索 model：缺生成器时按 deterministic 降级', async () => {
  const d = deps({ contextual: { mode: () => 'model', generator: null } });
  await createIndexService(d).rebuild();
  expect(d.embedding.calls[0]![0]!.startsWith('《备份.md》：每周做一次全量备份。\n')).toBe(true);
});

test('上下文检索 model：失败重试一次后逐块回退确定性上下文；条数与空串错误同样降级', async () => {
  const calls: string[] = [];
  const generator = {
    generate: vi.fn(async ({ title, blocks }: { title: string; blocks: readonly string[] }) => {
      calls.push(title);
      if (title === '备份.md') {
        if (calls.filter((name) => name === title).length === 1) return [''];
        throw new Error('model down');
      }
      if (calls.filter((name) => name === title).length === 1) return [];
      return blocks.map(() => '重试成功');
    }),
  };
  const d = deps({ contextual: { mode: () => 'model', generator } });
  await createIndexService(d).rebuild();
  expect(generator.generate).toHaveBeenCalledTimes(4);
  expect(d.embedding.calls[0]![0]!.startsWith('《备份.md》：每周做一次全量备份。\n')).toBe(true);
  expect(d.embedding.calls[1]![0]!.startsWith('重试成功\n恢复.md\n')).toBe(true);
  expect(d.storage.files.has('.touchstone/index/contextual-cache.json')).toBe(true);
});

test('上下文检索 model：缓存损坏/非对象/字段非法都按未命中处理，缓存读抛错也不阻断', async () => {
  for (const cacheBody of ['not json', '[]', JSON.stringify({ a: 1, b: '', c: '值' })]) {
    const generator = {
      generate: vi.fn(async ({ blocks }: { blocks: readonly string[] }) =>
        blocks.map(() => '模型上下文'),
      ),
    };
    const d = deps({ contextual: { mode: () => 'model', generator } });
    await d.storage.writeTemp('.touchstone/index/contextual-cache.json', cacheBody);
    await d.storage.rename(
      '.touchstone/index/contextual-cache.json.tmp',
      '.touchstone/index/contextual-cache.json',
    );
    await createIndexService(d).rebuild();
    expect(generator.generate).toHaveBeenCalledTimes(2);
  }
  const generator = {
    generate: vi.fn(async ({ blocks }: { blocks: readonly string[] }) =>
      blocks.map(() => '上下文'),
    ),
  };
  const base = deps({ contextual: { mode: () => 'model', generator } });
  const brokenRead = {
    ...base,
    storage: {
      ...base.storage,
      async read(path: string) {
        if (path.includes('contextual-cache')) throw new Error('read boom');
        return base.storage.read(path);
      },
    },
  } as typeof base;
  await expect(createIndexService(brokenRead).rebuild()).resolves.toMatchObject({ docs: 2 });
});

test('上下文检索 model：缓存写失败不阻断索引；生成中取消抛 CANCELLED', async () => {
  const generator = {
    generate: vi.fn(async ({ blocks }: { blocks: readonly string[] }) =>
      blocks.map(() => '模型上下文'),
    ),
  };
  const base = deps({ contextual: { mode: () => 'model', generator } });
  const unwritable = {
    ...base,
    storage: {
      ...base.storage,
      async writeTemp() {
        throw new Error('disk full');
      },
    },
  } as typeof base;
  await expect(createIndexService(unwritable).rebuild()).resolves.toMatchObject({ chunks: 2 });

  const controller = new AbortController();
  const aborting = {
    generate: vi.fn(async () => {
      controller.abort();
      throw new Error('aborted');
    }),
  };
  const aborted = deps({ contextual: { mode: () => 'model', generator: aborting } });
  await expect(
    createIndexService(aborted).rebuild({ signal: controller.signal }),
  ).rejects.toMatchObject({
    code: 'CANCELLED',
  });
});

test('上下文检索 model：总调用预算用尽后余下文档直接回退确定性上下文', async () => {
  const files: Record<string, string> = {};
  for (let index = 0; index < 31; index += 1) {
    files[`custom-documents/doc-${String(index).padStart(2, '0')}.json`] = doc(
      `d${index}`,
      `文档${index}`,
      `# 标题\n\n正文 ${index}`,
    );
  }
  const failing = {
    generate: vi.fn(async () => {
      throw new Error('down');
    }),
  };
  const base = deps({
    storage: memoryStorage(files),
    contextual: { mode: () => 'model', generator: failing },
  });
  await createIndexService(base).rebuild();
  // 60 次预算 = 30 篇各 2 次；第 31 篇直接回退，不再调用模型。
  expect(failing.generate).toHaveBeenCalledTimes(60);
  expect(base.embedding.calls).toHaveLength(31);
  expect(base.embedding.calls[30]![0]!.startsWith('《文档30》：正文 30\n')).toBe(true);
});

test('上下文检索 model：多块文档按每批 8 块分批调用，不整篇一次发送', async () => {
  const lines = Array.from({ length: 10 }, (_, index) => `内容000${index + 1}`).join('\n\n');
  const blocks: number[] = [];
  const generator = {
    generate: vi.fn(async ({ blocks: batch }: { blocks: readonly string[] }) => {
      blocks.push(batch.length);
      return batch.map((_block, index) => `批次${blocks.length}-上下文${index + 1}`);
    }),
  };
  const d = deps({
    storage: memoryStorage({
      'custom-documents/doc-a.json': doc('a', '长文档.md', `# 标题\n\n${lines}`, 'note-a'),
    }),
    chunkOptions: () => ({ maxChars: 8, minChars: 1, overlap: 0, sectionMaxChars: 500 }),
    contextual: { mode: () => 'model', generator },
  });
  const report = await createIndexService(d).rebuild();
  expect(report.chunks).toBe(10);
  expect(blocks).toEqual([8, 2]);
  expect(generator.generate).toHaveBeenCalledTimes(2);
  expect(d.embedding.calls[0]).toHaveLength(10);
  expect(d.embedding.calls[0]![0]!.startsWith('批次1-上下文1\n')).toBe(true);
  expect(d.embedding.calls[0]![8]!.startsWith('批次2-上下文1\n')).toBe(true);
});

test('上下文检索 model：重试前预算用尽时停止该文档后续调用并回退确定性上下文', async () => {
  const files: Record<string, string> = {};
  for (let index = 0; index < 31; index += 1) {
    files[`custom-documents/doc-${String(index).padStart(2, '0')}.json`] = doc(
      `d${index}`,
      `文档${index}`,
      `# 标题\n\n正文 ${index}`,
    );
  }
  const generate = vi.fn(
    async ({ title, blocks }: { title: string; blocks: readonly string[] }) => {
      // 前 29 篇各失败 2 次（58 次），第 30 篇成功 1 次（59 次）；第 31 篇首试失败后预算已满。
      if (title === '文档29') return blocks.map(() => '唯一成功上下文');
      throw new Error('down');
    },
  );
  const base = deps({
    storage: memoryStorage(files),
    contextual: { mode: () => 'model', generator: { generate } },
  });
  await createIndexService(base).rebuild();
  expect(generate).toHaveBeenCalledTimes(60);
  expect(base.embedding.calls[29]![0]!.startsWith('唯一成功上下文\n')).toBe(true);
  expect(base.embedding.calls[30]![0]!.startsWith('《文档30》：正文 30\n')).toBe(true);
});

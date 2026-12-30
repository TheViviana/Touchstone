import { expect, test, vi } from 'vitest';
import type { Note } from '@kernel';
import type { NoteRepository, PanoramaModelPort, PanoramaStore } from '@ports';
import { createPanoramaService, type PanoramaServiceDeps } from './panorama-service';

function note(id: string, title: string, body: string, extras: Partial<Note> = {}): Note {
  return {
    id,
    title,
    status: 'reviewed',
    verdict: 'open',
    tags: ['tag'],
    source: { kind: 'manual', path: '', sha256: '', importedAt: '2026-12-24T10:00:00+08:00' },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: '2026-12-24T10:00:00+08:00',
    updatedAt: '2026-12-24T10:00:00+08:00',
    body,
    ...extras,
  };
}

function memoryStore(): PanoramaStore & { saved: Array<{ markdown: string }> } {
  const saved: Array<{ snapshot: unknown; markdown: string }> = [];
  let current: Awaited<ReturnType<PanoramaStore['load']>> = null;
  return {
    saved,
    async load() {
      return current;
    },
    async save(snapshot, markdown) {
      current = snapshot;
      saved.push({ snapshot, markdown });
      return {
        jsonPath: `projects/${snapshot.projectId}/panorama.json`,
        markdownPath: `projects/${snapshot.projectId}/panorama.md`,
      };
    },
  };
}

function deps(overrides: Partial<PanoramaServiceDeps> = {}): PanoramaServiceDeps {
  const notes: Record<string, Note> = {
    'note-a': note('note-a', 'Alpha', 'Alpha 正文，链接 [[Beta]]。', { tags: ['git'] }),
    'note-b': note('note-b', 'Beta', 'Beta 正文。', { tags: ['rust'] }),
  };
  const repository: Pick<NoteRepository, 'read'> = {
    read: vi.fn(async (id: string) => {
      const found = notes[id];
      if (!found) throw new Error('不存在');
      return found;
    }),
  };
  return {
    notes: repository,
    publishLog: {
      list: vi.fn(async () => [
        { noteId: 'note-a', status: 'published' },
        { noteId: 'note-b', status: 'published' },
        { noteId: 'note-b', status: 'published' },
        { noteId: 'note-c', status: 'withdrawn' },
        { noteId: 'note-missing', status: 'published' },
      ]),
    },
    store: memoryStore(),
    staging: { writeStaging: vi.fn(async () => ({ hash: 'h' })) },
    baseline: {
      record: vi.fn(async () => ({ path: '.touchstone/coverage/note-x.json', coverage: 1 })),
    },
    ids: { next: (prefix: string) => `${prefix}-generated` },
    clock: { now: () => '2026-12-24T12:00:00+08:00' },
    ...overrides,
  };
}

test('只读已发布知识生成全景并落盘；重复/撤回记录不进全景，缺笔记记 warning', async () => {
  const store = memoryStore();
  const service = createPanoramaService(deps({ store }));
  const result = await service.run();

  expect(result.snapshot.nodes.map((node) => node.noteId)).toEqual(['note-a', 'note-b']);
  expect(result.snapshot.nodes.every((node) => node.noteId !== '')).toBe(true);
  expect(result.snapshot.edges).toHaveLength(1);
  expect(result.snapshot.edges[0]).toMatchObject({ origin: 'fact', kind: 'wiki-link' });
  expect(result.snapshot.warnings).toEqual(['已发布记录缺少笔记：note-missing']);
  expect(result.snapshot.modelUsed).toBe(false);
  expect(result.diff.initial).toBe(true);
  expect(store.saved).toHaveLength(1);
  expect(result.markdown).toContain('- note_id：`note-a`');
  expect(result.markdown).toContain('## 知识库事实');
});

test('重跑返回与上次快照的 diff；发布记录读取失败降级为空全景并记 warning', async () => {
  const store = memoryStore();
  const service = createPanoramaService(deps({ store }));
  const first = await service.run();
  const second = await service.run();
  expect(second.diff).toMatchObject({ initial: false, empty: true });

  const failing = createPanoramaService(
    deps({
      store: memoryStore(),
      publishLog: {
        list: vi.fn(async () => {
          throw new Error('磁盘损坏');
        }),
      },
    }),
  );
  const degraded = await failing.run('proj-1');
  expect(degraded.snapshot.nodes).toEqual([]);
  expect(degraded.snapshot.warnings).toEqual(['读取发布记录失败：磁盘损坏']);
  expect(first.snapshot.projectId).toBe('default');
});

test('模型推断标注为 inferred；输出非法或模型失败时保留事实并记 warning', async () => {
  const model: PanoramaModelPort = {
    infer: vi.fn(async () =>
      JSON.stringify({
        statements: [{ text: '两篇相关', noteIds: ['note-a', 'note-b'] }],
        relations: [{ fromNoteId: 'note-a', toNoteId: 'note-b', label: '补充' }],
      }),
    ),
  };
  const withModel = createPanoramaService(deps({ model }));
  const inferred = await withModel.run();
  expect(inferred.snapshot.modelUsed).toBe(true);
  expect(inferred.snapshot.inferences).toEqual([
    { text: '两篇相关', noteIds: ['note-a', 'note-b'], origin: 'inferred' },
  ]);
  expect(inferred.snapshot.edges.map((edge) => edge.origin)).toContain('inferred');
  expect(inferred.markdown).toContain('## 模型推断（非知识库事实）');

  const badJson = createPanoramaService(deps({ model: { infer: vi.fn(async () => '不是 JSON') } }));
  const degraded = await badJson.run();
  expect(degraded.snapshot.modelUsed).toBe(false);
  expect(degraded.snapshot.nodes).toHaveLength(2);
  expect(degraded.snapshot.warnings).toContain('模型推断不可用：Model output is not valid JSON');

  const failingModel = createPanoramaService(
    deps({
      model: {
        infer: vi.fn(async () => {
          throw new Error('oMLX 连接失败');
        }),
      },
    }),
  );
  const fallback = await failingModel.run();
  expect(fallback.snapshot.nodes).toHaveLength(2);
  expect(fallback.snapshot.warnings).toContain('模型推断不可用：oMLX 连接失败');
});

test('另存为笔记写入 staging 并记录保真基线，不直接进 library', async () => {
  const staging = { writeStaging: vi.fn(async () => ({ hash: 'h' })) };
  const baseline = {
    record: vi.fn(async () => ({ path: '.touchstone/coverage/note-generated.json', coverage: 1 })),
  };
  const service = createPanoramaService(deps({ staging, baseline }));
  await service.run();
  const saved = await service.saveAsNote();

  expect(saved).toMatchObject({
    id: 'note-generated',
    title: '项目全景：default',
    status: 'draft',
    verdict: 'open',
    tags: ['全景'],
    cleaning: { mode: 'fidelity', report: '.touchstone/coverage/note-generated.json', coverage: 1 },
  });
  expect(saved.body).toContain('## 知识库事实');
  expect(baseline.record).toHaveBeenCalledWith(expect.objectContaining({ id: 'note-generated' }));
  expect(staging.writeStaging).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'note-generated',
      cleaning: {
        mode: 'fidelity',
        report: '.touchstone/coverage/note-generated.json',
        coverage: 1,
      },
    }),
  );
});

test('尚未生成全景时不能另存；基线失败时不写 staging；非法项目 ID 拒绝', async () => {
  const staging = { writeStaging: vi.fn(async () => ({ hash: 'h' })) };
  const baseline = {
    record: vi.fn(async () => {
      throw new Error('磁盘只读');
    }),
  };
  const empty = createPanoramaService(deps({ staging }));
  await expect(empty.saveAsNote()).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: '请先生成项目全景，再另存为笔记',
  });

  const broken = createPanoramaService(deps({ staging, baseline }));
  await broken.run();
  await expect(broken.saveAsNote()).rejects.toThrow('磁盘只读');
  expect(staging.writeStaging).not.toHaveBeenCalled();

  await expect(broken.run('../escape')).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(broken.load('Bad ID')).rejects.toMatchObject({ code: 'STATE_INVALID' });
});

test('英文 locale：warnings 与另存标题/标签用英文，默认不传参仍是简体', async () => {
  const service = createPanoramaService(deps({ store: memoryStore() }));
  const enResult = await service.run(undefined, 'en');
  expect(enResult.snapshot.warnings).toEqual([
    'Published record references a missing note: note-missing',
  ]);
  const saved = await service.saveAsNote(undefined, 'en');
  expect(saved.title).toBe('Project panorama: default');
  expect(saved.tags).toEqual(['Panorama']);

  const failing = createPanoramaService(
    deps({
      store: memoryStore(),
      publishLog: {
        list: vi.fn(async () => {
          throw new Error('disk');
        }),
      },
    }),
  );
  const degraded = await failing.run('default', 'en');
  expect(degraded.snapshot.warnings).toEqual(['Failed to read publish log: disk']);

  const empty = createPanoramaService(
    deps({ staging: { writeStaging: vi.fn(async () => ({ hash: 'h' })) } }),
  );
  await expect(empty.saveAsNote('default', 'en')).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: 'Generate the project panorama before saving it as a note',
  });
});

test('load 在存储读取抛错时返回 null', async () => {
  const store: PanoramaStore = {
    load: vi.fn(async () => {
      throw new Error('坏文件');
    }),
    save: vi.fn(async () => ({ jsonPath: '', markdownPath: '' })),
  };
  const service = createPanoramaService(deps({ store }));
  await expect(service.load()).resolves.toBeNull();
});

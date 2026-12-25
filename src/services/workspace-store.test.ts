import { createMemoryNoteRepository } from '@adapters';
import type { Note } from '@kernel';
import { TouchstoneError } from '@kernel';
import { expect, test, vi } from 'vitest';
import { createWorkspaceStore, noPublishedRecords } from './workspace-store';

const clock = { now: () => '2026-12-20T00:00:00.000Z' };
const ids = { next: (prefix: string) => `${prefix}-1` };
const deps = { clock, ids, publishRecords: noPublishedRecords };

function sample(overrides: Partial<Note> = {}): Note {
  return {
    id: 'n1',
    title: '备份策略',
    status: 'draft',
    verdict: 'open',
    tags: ['备份'],
    source: { kind: 'manual', path: '', sha256: '', importedAt: clock.now() },
    cleaning: { mode: 'fidelity', report: '', coverage: 1 },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body: '每周做一次全量备份。',
    ...overrides,
  };
}

test('删除笔记移入回收站并从列表移除', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();
  await store.open('n1');

  await expect(store.remove('n1')).resolves.toBe(true);

  const snapshot = store.getSnapshot();
  expect(snapshot.notes).toEqual([]);
  expect(snapshot.active).toBeNull();
  expect(snapshot.message).toContain('移入');
  expect(await repository.list()).toEqual([]);
});

test('已发布笔记不能直接删除，给出可操作原因', async () => {
  // 发布状态来自 publish-log（不回写 frontmatter），rag 字段保持空白也必须被拦截。
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: async () => [{ noteId: 'n1', status: 'published' }],
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(false);

  expect(store.getSnapshot().error).toContain('先撤回发布');
  expect(await repository.list()).toHaveLength(1);
});

test('已发布笔记直接删除时先自动撤回再清理删除', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const order: string[] = [];
  const withdraw = vi.fn(async () => {
    order.push('withdraw');
  });
  const purge = vi.fn(async () => {
    order.push('purge');
  });
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: async () => [{ noteId: 'n1', status: 'published' }],
    lifecycle: () => ({ purge }),
    withdraw,
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(true);

  expect(withdraw).toHaveBeenCalledWith('n1');
  expect(purge).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }));
  expect(order).toEqual(['withdraw', 'purge']);
  expect(store.getSnapshot().message).toContain('已撤回发布并删除');
  expect(store.getSnapshot().error).toBeNull();
  expect(await repository.list()).toEqual([]);
});

test('删除时自动撤回失败会保留笔记并显示明确原因', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const purge = vi.fn(async () => undefined);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: async () => [{ noteId: 'n1', status: 'published' }],
    lifecycle: () => ({ purge }),
    withdraw: async () => {
      throw new TouchstoneError('RAG_PUBLISH_FAILED', '索引重建失败');
    },
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(false);

  expect(purge).not.toHaveBeenCalled();
  expect(store.getSnapshot().error).toContain('撤回发布失败，笔记未删除');
  expect(store.getSnapshot().error).toContain('索引重建失败');
  expect(await repository.list()).toHaveLength(1);
});

test('不一致发布记录即使注入了撤回能力也拒绝删除', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const withdraw = vi.fn(async () => undefined);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: async () => [{ noteId: 'n1', status: 'failed' }],
    withdraw,
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(false);
  expect(withdraw).not.toHaveBeenCalled();
  expect(store.getSnapshot().error).toContain('不一致');
  expect(await repository.list()).toHaveLength(1);
});

test('撤回发布后的笔记可以删除', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: async () => [{ noteId: 'n1', status: 'withdrawn' }],
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(true);
  expect(await repository.list()).toEqual([]);
});

test('读取发布记录失败时拒绝删除，避免产生孤儿文档', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: async () => {
      throw new TouchstoneError('STATE_INVALID', 'publish-log 损坏');
    },
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(false);
  expect(store.getSnapshot().error).toContain('无法确认发布状态');
  expect(await repository.list()).toHaveLength(1);
});

test('另存副本不继承原笔记的发布身份', async () => {
  const published = sample({
    rag: {
      docId: 'kb-1',
      publishedTitle: '砚/备份.md',
      publishedAt: clock.now(),
      contentHash: 'hash',
      workspace: 'rag2',
    },
  });
  const repository = createMemoryNoteRepository([published], clock);
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();
  await store.open('n1');

  await store.saveCopy();

  expect(store.getSnapshot().active?.rag).toEqual({
    docId: null,
    publishedTitle: null,
    publishedAt: null,
    contentHash: null,
    workspace: 'rag2',
  });
  expect((await repository.read('note-1')).rag.docId).toBeNull();
});

test('REG-001 新建笔记后可编辑并保存到仓库', async () => {
  const repository = createMemoryNoteRepository([], clock);
  const store = createWorkspaceStore({ repository, ...deps });

  await store.load();
  await store.create();
  store.updateTitle('新标题');
  store.updateBody('正文');
  await expect(store.save()).resolves.toBe(true);

  const saved = await repository.read('note-1');
  expect(saved.title).toBe('新标题');
  expect(saved.body).toBe('正文');
  expect(store.getSnapshot().dirty).toBe(false);
});

test('只改标题时左侧列表立即拿到新标题，不等保存落盘', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();
  await store.open('n1');

  store.updateTitle('新名字');

  expect(store.search().find((note) => note.id === 'n1')?.title).toBe('新名字');
  expect((await repository.read('n1')).title).toBe('备份策略');
});

test('REG-002 外部修改后保存进入冲突态，强制覆盖可恢复', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();
  await store.open('n1');

  store.updateBody('本地修改');
  await repository.write(sample({ body: '外部修改' }));
  await expect(store.save()).resolves.toBe(false);
  expect(store.getSnapshot().conflict).toBe(true);

  await store.overwrite();
  expect(store.getSnapshot().conflict).toBe(false);
  expect((await repository.read('n1')).body).toBe('本地修改');
});

test('REG-003 搜索匹配正文且保持当前打开笔记', async () => {
  const repository = createMemoryNoteRepository(
    [sample(), sample({ id: 'n2', title: '恢复演练', body: '每季度演练一次。', tags: ['恢复'] })],
    clock,
  );
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();
  await store.open('n1');
  store.setQuery('演练');

  expect(store.search().map((note) => note.id)).toEqual(['n2']);
  expect(store.getSnapshot().active?.id).toBe('n1');
});

test('REG-004 切换笔记前先保存未保存修改', async () => {
  const repository = createMemoryNoteRepository(
    [sample(), sample({ id: 'n2', title: '恢复演练' })],
    clock,
  );
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();
  await store.open('n1');
  store.updateBody('切换前保存');

  await store.open('n2');
  expect((await repository.read('n1')).body).toBe('切换前保存');
  expect(store.getSnapshot().active?.id).toBe('n2');
});

test('REG-005 重新加载磁盘版本并清除冲突', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();
  await store.open('n1');
  store.updateBody('本地修改');
  await repository.write(sample({ body: '外部修改' }));
  await store.save();

  await store.reloadActive();
  expect(store.getSnapshot().active?.body).toBe('外部修改');
  expect(store.getSnapshot().conflict).toBe(false);
  expect(store.getSnapshot().dirty).toBe(false);
});

test('侧栏手动添加标签：去除前缀井号、去重并随保存写入 frontmatter', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();
  await store.open('n1');
  store.addTag(' #机器学习 ');
  store.addTag('机器学习');
  expect(store.getSnapshot().active?.tags).toEqual(['备份', '机器学习']);
  await expect(store.save()).resolves.toBe(true);
  expect((await repository.read('n1')).tags).toEqual(['备份', '机器学习']);
});

test('REG-006 状态修改可保存', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();
  await store.open('n1');
  store.setStatus('reviewed');
  await store.save();

  expect((await repository.read('n1')).status).toBe('reviewed');
});

test('REG-007 读取失败进入错误态而不是伪造空列表', async () => {
  const repository = createMemoryNoteRepository([], clock);
  repository.list = async () => {
    throw new TouchstoneError('WORKSPACE_INVALID', '磁盘不可读');
  };
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();

  expect(store.getSnapshot().status).toBe('error');
  expect(store.getSnapshot().error).toBe('磁盘不可读');
});

test('REG-008 打开不存在的笔记不改变当前状态', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();
  await store.open('missing');

  expect(store.getSnapshot().active).toBeNull();
});

test('REG-009 创建或覆盖失败保留错误信息', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  repository.write = async () => {
    throw new TouchstoneError('WORKSPACE_INVALID', '磁盘已满');
  };
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();
  await store.create();
  expect(store.getSnapshot().error).toBe('磁盘已满');

  const second = createMemoryNoteRepository([sample()], clock);
  const secondStore = createWorkspaceStore({ repository: second, ...deps });
  await secondStore.load();
  await secondStore.open('n1');
  second.write = async () => {
    throw new TouchstoneError('WORKSPACE_INVALID', '只读');
  };
  await secondStore.overwrite();
  expect(secondStore.getSnapshot().error).toBe('只读');
});

test('REG-010 冲突时可另存副本并保留本地内容', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();
  await store.open('n1');
  store.updateBody('本地副本内容');
  await store.saveCopy();

  expect(store.getSnapshot().active?.title).toBe('备份策略（副本）');
  expect((await repository.read('note-1')).body).toBe('本地副本内容');
  expect(store.getSnapshot().conflict).toBe(false);
});

function createFakeWatcher() {
  const callbacks = new Map<string, () => void>();
  const stopped: string[] = [];
  return {
    watcher: {
      async watch(id: string, onChange: () => void) {
        callbacks.set(id, onChange);
        return () => {
          callbacks.delete(id);
          stopped.push(id);
        };
      },
    },
    trigger(id: string) {
      callbacks.get(id)?.();
    },
    stopped,
  };
}

test('REG-012 外部修改且无本地改动时自动重载', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const fake = createFakeWatcher();
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    watcher: fake.watcher,
    publishRecords: noPublishedRecords,
  });
  await store.load();
  await store.open('n1');

  await repository.write({ ...sample(), body: '外部内容' });
  fake.trigger('n1');

  await vi.waitFor(() => expect(store.getSnapshot().active?.body).toBe('外部内容'));
  expect(store.getSnapshot().dirty).toBe(false);
});

test('REG-013 外部修改且本地有改动时进入冲突并保留本地内容', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const fake = createFakeWatcher();
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    watcher: fake.watcher,
    publishRecords: noPublishedRecords,
  });
  await store.load();
  await store.open('n1');
  store.updateBody('本地内容');

  await repository.write({ ...sample(), body: '外部内容' });
  fake.trigger('n1');

  await vi.waitFor(() => expect(store.getSnapshot().conflict).toBe(true));
  expect(store.getSnapshot().active?.body).toBe('本地内容');
});

test('REG-014 自身保存不会触发外部冲突', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const fake = createFakeWatcher();
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    watcher: fake.watcher,
    publishRecords: noPublishedRecords,
  });
  await store.load();
  await store.open('n1');
  store.updateBody('保存内容');
  await expect(store.save()).resolves.toBe(true);

  fake.trigger('n1');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(store.getSnapshot().conflict).toBe(false);
  expect(store.getSnapshot().active?.body).toBe('保存内容');
});

test('REG-015 切换笔记时停止上一个监听', async () => {
  const repository = createMemoryNoteRepository(
    [sample(), sample({ id: 'n2', title: '第二篇' })],
    clock,
  );
  const fake = createFakeWatcher();
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    watcher: fake.watcher,
    publishRecords: noPublishedRecords,
  });
  await store.load();
  await store.open('n1');
  await store.open('n2');

  expect(fake.stopped).toContain('n1');
});

test('加载时把无法解析的笔记暴露为问题清单，不静默吞掉', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const withIssue = {
    ...repository,
    listInvalid: async () => [
      { path: 'library/bad.md', message: 'frontmatter 校验失败：title 必填' },
    ],
  };
  const store = createWorkspaceStore({ repository: withIssue, ...deps });

  await store.load();

  expect(store.getSnapshot().issues).toEqual([
    { path: 'library/bad.md', message: 'frontmatter 校验失败：title 必填' },
  ]);
  expect(store.getSnapshot().message).toContain('无法解析');
});

test('REG-011 保存后新建 store 重新加载内容一致', async () => {
  const repository = createMemoryNoteRepository([], clock);
  const first = createWorkspaceStore({ repository, ...deps });
  await first.load();
  await first.create();
  first.updateTitle('重开验证');
  first.updateBody('关闭前正文');
  await first.save();

  const second = createWorkspaceStore({ repository, ...deps });
  await second.load();
  await second.open('note-1');

  expect(second.getSnapshot().active?.title).toBe('重开验证');
  expect(second.getSnapshot().active?.body).toBe('关闭前正文');
});

test('REG-022 新建笔记生成手写保真基线并回填 cleaning', async () => {
  const repository = createMemoryNoteRepository([], clock);
  const record = vi.fn().mockResolvedValue({
    path: '.touchstone/coverage/note-1.json',
    coverage: 1,
  });
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    baseline: { record },
    publishRecords: noPublishedRecords,
  });

  await store.load();
  await store.create();

  expect(record).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'note-1', source: expect.objectContaining({ kind: 'manual' }) }),
  );
  expect((await repository.read('note-1')).cleaning).toEqual({
    mode: 'fidelity',
    report: '.touchstone/coverage/note-1.json',
    coverage: 1,
  });
  expect(store.getSnapshot().active?.cleaning.report).toBe('.touchstone/coverage/note-1.json');
});

test('无活动笔记时编辑、另存、覆盖与重新加载均安全空转', async () => {
  const repository = createMemoryNoteRepository([], clock);
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();

  store.updateTitle('标题');
  store.updateBody('正文');
  store.setVerdict('supported');
  store.setStatus('reviewed');
  await store.saveCopy();
  await store.overwrite();
  await store.reloadActive();
  await store.open('missing');

  expect(store.getSnapshot().active).toBeNull();
  expect(store.getSnapshot().dirty).toBe(false);
});

test('REG-023 基线生成失败时不新建笔记并给出原因', async () => {
  const repository = createMemoryNoteRepository([], clock);
  const record = vi.fn().mockRejectedValue(new TouchstoneError('WORKSPACE_INVALID', '磁盘只读'));
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    baseline: { record },
    publishRecords: noPublishedRecords,
  });

  await store.load();
  await store.create();

  expect(store.getSnapshot().error).toBe('磁盘只读');
  expect(store.getSnapshot().active).toBeNull();
  expect(await repository.list()).toEqual([]);
});

test('装配了删除清理时先清理 RAG/导入残留再移入回收站，并给出清理提示', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const purge = vi.fn(async () => undefined);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: async () => [{ noteId: 'n1', status: 'withdrawn' }],
    lifecycle: () => ({ purge }),
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(true);

  expect(purge).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }));
  expect(store.getSnapshot().message).toContain('清理 RAG');
  expect(await repository.list()).toEqual([]);
});

test('清理失败时保留笔记并展示错误，便于重试', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: noPublishedRecords,
    lifecycle: () => ({
      purge: async () => {
        throw new TouchstoneError('STATE_INVALID', 'publish-log 无法移除');
      },
    }),
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(false);
  expect(store.getSnapshot().error).toContain('publish-log 无法移除');
  expect(await repository.list()).toHaveLength(1);
});

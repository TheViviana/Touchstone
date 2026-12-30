import type { Note } from '@kernel';
import { expect, test, vi } from 'vitest';
import { deleteNote } from './note-delete';

function sample(id: string): Note {
  return {
    id,
    title: id,
    status: 'draft',
    verdict: 'open',
    tags: [],
    source: { kind: 'markdown', path: '', sha256: '', importedAt: 't' },
    cleaning: { mode: 'fidelity', report: '', coverage: 1 },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: 't',
    updatedAt: 't',
    body: '# 标题\n\n正文',
  };
}

test('未发布笔记直接删除：有生命周期清理时返回清理文案', async () => {
  const repository = { remove: vi.fn(async () => 'trash/n1.md') };
  const lifecycle = { purge: vi.fn(async () => undefined) };
  const result = await deleteNote(
    {
      repository,
      publishRecords: async () => [],
      lifecycle: () => lifecycle,
    },
    sample('n1'),
  );
  expect(result).toEqual({ ok: true, message: '已删除，并清理 RAG 记录、原件与导入残留' });
  expect(lifecycle.purge).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }));
  expect(repository.remove).toHaveBeenCalledWith('n1');

  const plain = await deleteNote(
    { repository: { remove: async () => 'trash/n3.md' }, publishRecords: async () => [] },
    sample('n3'),
  );
  expect(plain).toEqual({ ok: true, message: '已删除，移入 trash/n3.md' });
});

test('发布记录读取失败、failed 状态与缺少撤回能力都拒绝删除', async () => {
  const repository = { remove: vi.fn(async () => 'trash/n1.md') };
  const readFail = await deleteNote(
    {
      repository,
      publishRecords: async () => {
        throw new Error('磁盘只读');
      },
    },
    sample('n1'),
  );
  expect(readFail).toMatchObject({ ok: false, retryable: false });
  expect(readFail.ok === false && readFail.error).toContain('无法确认发布状态，已取消删除');

  const failed = await deleteNote(
    {
      repository,
      publishRecords: async () => [{ noteId: 'n1', status: 'failed' }],
    },
    sample('n1'),
  );
  expect(failed).toEqual({
    ok: false,
    error: '发布记录处于不一致状态，需先处置后再删除',
    retryable: false,
  });

  const noWithdraw = await deleteNote(
    {
      repository,
      publishRecords: async () => [{ noteId: 'n1', status: 'published' }],
    },
    sample('n1'),
  );
  expect(noWithdraw).toEqual({
    ok: false,
    error: '已发布笔记需先撤回发布再删除',
    retryable: false,
  });
  expect(repository.remove).not.toHaveBeenCalled();
});

test('已发布笔记先撤回再删除；撤回失败或清理失败返回可区分的结果', async () => {
  const repository = { remove: vi.fn(async () => 'trash/n1.md') };
  const withdrawOk = await deleteNote(
    {
      repository,
      publishRecords: async () => [{ noteId: 'n1', status: 'published' }],
      withdraw: async () => undefined,
    },
    sample('n1'),
  );
  expect(withdrawOk).toEqual({ ok: true, message: '已撤回发布并删除' });

  const withdrawFail = await deleteNote(
    {
      repository,
      publishRecords: async () => [{ noteId: 'n1', status: 'published' }],
      withdraw: async () => {
        throw new Error('索引不可用');
      },
    },
    sample('n1'),
  );
  expect(withdrawFail).toMatchObject({
    ok: false,
    error: '撤回发布失败，笔记未删除：索引不可用',
    retryable: false,
  });

  const purgeFail = await deleteNote(
    {
      repository,
      publishRecords: async () => [],
      lifecycle: () => ({
        purge: async () => {
          throw new Error('索引写失败');
        },
      }),
    },
    sample('n1'),
  );
  expect(purgeFail.ok).toBe(false);
  expect(purgeFail.ok === false && purgeFail.error).toContain('删除未完成，笔记仍保留：索引写失败');
  expect(purgeFail.ok === false && purgeFail.retryable).toBe(true);
});

import type { Note } from '@kernel';
import { TouchstoneError } from '@kernel';
import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import type { FsEntry, FsPort, FsStat, FsWriteResult } from './fs';
import { createTauriNoteRepository, parseNote, serializeNote } from './note-repository';

function hash(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function fakeFs(): FsPort {
  const files = new Map<string, string>();
  return {
    async readText(path) {
      const value = files.get(path);
      if (value === undefined) throw new TouchstoneError('STATE_INVALID', path);
      return value;
    },
    async readBytes(path) {
      const value = files.get(path);
      if (value === undefined) throw new TouchstoneError('STATE_INVALID', path);
      return new TextEncoder().encode(value);
    },
    async writeAtomic(path, contents): Promise<FsWriteResult> {
      files.set(path, contents);
      return { hash: hash(contents), bytes: contents.length };
    },
    async writeBytes(path, bytes): Promise<FsWriteResult> {
      const contents = new TextDecoder().decode(bytes);
      files.set(path, contents);
      return { hash: hash(contents), bytes: bytes.length };
    },
    async list(path): Promise<FsEntry[]> {
      return [...files.keys()]
        .filter((key) => key.startsWith(`${path}/`))
        .map((key) => ({
          name: key.split('/').pop() ?? key,
          path: key,
          kind: 'file',
          size: files.get(key)?.length ?? 0,
        }));
    },
    async stat(path): Promise<FsStat> {
      const value = files.get(path);
      return {
        exists: value !== undefined,
        isFile: value !== undefined,
        isDir: false,
        size: value?.length ?? 0,
        path,
      };
    },
    async moveFile(from, to) {
      const value = files.get(from);
      if (value === undefined) throw new TouchstoneError('STATE_INVALID', from);
      files.delete(from);
      files.set(to, value);
      return true;
    },
    async moveToTrash(path) {
      files.delete(path);
      return `.touchstone/trash/${path}`;
    },
    async hashFile(path) {
      const value = files.get(path);
      if (value === undefined) throw new TouchstoneError('STATE_INVALID', path);
      return hash(value);
    },
  };
}

function note(body: string): Note {
  return {
    id: 'n1',
    title: '测试',
    status: 'draft',
    verdict: 'open',
    tags: ['测试'],
    source: { kind: 'manual', path: '', sha256: '', importedAt: '2026-12-20T00:00:00Z' },
    cleaning: { mode: 'fidelity', report: '', coverage: 1 },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
    body,
  };
}

test('frontmatter 往返保持正文', () => {
  const roundTrip = parseNote(serializeNote(note('第一行\n第二行')));
  expect(roundTrip.body).toBe('第一行\n第二行');
  expect(roundTrip.title).toBe('测试');
});

test('期望哈希不匹配时拒绝覆盖', async () => {
  const repository = createTauriNoteRepository({
    fs: fakeFs(),
    clock: { now: () => '2026-12-20T00:00:00Z' },
  });
  await repository.write(note('A'));
  await expect(repository.write(note('B'), { expectedHash: 'deadbeef' })).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
});

test('删除笔记走回收站，缺失笔记报 STATE_INVALID', async () => {
  const repository = createTauriNoteRepository({
    fs: fakeFs(),
    clock: { now: () => '2026-12-20T02:00:00Z' },
  });
  await repository.write(note('A'));

  const trash = await repository.remove('n1');

  expect(trash).toBe('.touchstone/trash/library/n1.md');
  await expect(repository.read('n1')).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(repository.remove('n1')).rejects.toMatchObject({ code: 'STATE_INVALID' });
});

test('读取与移动笔记', async () => {
  const repository = createTauriNoteRepository({
    fs: fakeFs(),
    clock: { now: () => '2026-12-20T01:00:00Z' },
  });
  const { hash: written } = await repository.write(note('A'));
  expect(written).toMatch(/^[a-f0-9]{64}$/);
  expect((await repository.read('n1')).body).toBe('A');
  await repository.move('n1', 'reviewed');
  expect((await repository.read('n1')).status).toBe('reviewed');
  expect((await repository.list()).map((item) => item.id)).toEqual(['n1']);
});

test('删除 state.db 后仍能从 library 的 Markdown 重建列表', async () => {
  const fs = fakeFs();
  const clock = { now: () => '2026-12-20T00:00:00Z' };
  const repository = createTauriNoteRepository({ fs, clock });
  await repository.write(note('A'));
  await repository.write({ ...note('B'), id: 'n2', title: '恢复演练' });

  const restarted = createTauriNoteRepository({ fs, clock });
  const metas = await restarted.list();
  expect(metas.map((item) => item.id).sort()).toEqual(['n1', 'n2']);
  expect(metas.find((item) => item.id === 'n2')?.title).toBe('恢复演练');
});

test('损坏笔记不阻塞列表，但必须进入 listInvalid', async () => {
  const fs = fakeFs();
  const clock = { now: () => '2026-12-20T00:00:00Z' };
  const repository = createTauriNoteRepository({ fs, clock });
  await repository.write(note('A'));
  await fs.writeAtomic('library/bad.md', '---\n{"id":"bad"}\n---\n正文');

  expect((await repository.list()).map((item) => item.id)).toEqual(['n1']);
  const issues = await repository.listInvalid();
  expect(issues).toHaveLength(1);
  expect(issues[0]?.path).toBe('library/bad.md');
  expect(issues[0]?.message).toMatch(/title/);
});

test('笔记 id 不得逃逸目录', async () => {
  const repository = createTauriNoteRepository({
    fs: fakeFs(),
    clock: { now: () => '2026-12-20T00:00:00Z' },
  });
  await expect(repository.read('../etc/passwd')).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
});

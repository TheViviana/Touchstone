import { expect, test } from 'vitest';
import type { Note } from './note';
import {
  PUBLISH_NAMESPACE,
  contentHashOf,
  createPublishIdentity,
  docIdFor,
  docUuidFor,
  formatPublishedAt,
  publishedTitle,
  tokenCountEstimate,
  wordCount,
} from './publish';

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-01J8',
    title: '备份策略',
    status: 'reviewed',
    verdict: 'open',
    tags: ['方法'],
    source: { kind: 'manual', path: '', sha256: '', importedAt: '2026-12-20T09:59:00+08:00' },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: '2026-12-20T09:59:00+08:00',
    updatedAt: '2026-12-20T10:04:00+08:00',
    body: '# 备份策略\n\n正文',
    ...overrides,
  };
}

test('docId 只由笔记 ID 派生：同一 ID 两次相等，不同 ID 不等', () => {
  const first = docIdFor('note-01J8');
  expect(docIdFor('note-01J8')).toBe(first);
  expect(docIdFor('note-01J9')).not.toBe(first);
});

test('docUuid 是固定的 UUIDv5 全值，docId 取其前 8 位加 kb- 前缀', () => {
  expect(PUBLISH_NAMESPACE).toBe('df442ae9-0c6e-5849-8780-743ef99e913f');
  expect(docUuidFor('note-01J8')).toBe('d4d77680-21cd-532b-8c16-2a542fd884a0');
  expect(docUuidFor('note-01J9')).toBe('83e46614-1a7c-5f49-80da-3463803f6075');
  expect(docIdFor('note-01J8')).toBe('kb-d4d77680');
  expect(docIdFor('note-01J8')).toBe(`kb-${docUuidFor('note-01J8').slice(0, 8)}`);
});

test('正文、标题、标签都变化时 docId 不变（正文哈希不参与派生）', () => {
  const variants = [
    note(),
    note({ body: 'B' }),
    note({ title: '另一个标题' }),
    note({ tags: ['其它'] }),
  ];
  expect(new Set(variants.map((item) => docIdFor(item.id))).size).toBe(1);
});

test('publishedTitle 用首个标签与安全标题拼出 砚/<标签>/<标题>.md', () => {
  expect(publishedTitle(note())).toBe('砚/方法/备份策略.md');
});

test('没有标签回退未分类，标题的路径分隔与保留字符被替换、扩展名不重复', () => {
  expect(publishedTitle(note({ tags: [], title: '  备份/策略: v2.md  ' }))).toBe(
    '砚/未分类/备份-策略- v2.md',
  );
});

test('标题里的 .. 与分隔符不能逃出发布目录', () => {
  expect(publishedTitle(note({ title: '../../etc/passwd' }))).toBe('砚/方法/etc-passwd.md');
});

test('空标题回退未命名，空标签同样回退未分类', () => {
  expect(publishedTitle(note({ title: '   ', tags: ['   '] }))).toBe('砚/未分类/未命名.md');
});

test('标签里的分隔符按同一规则安全化', () => {
  expect(publishedTitle(note({ tags: ['a/b'], title: 'x' }))).toBe('砚/a-b/x.md');
});

test('createPublishIdentity 汇总 noteId、docId、docUuid 与冻结标题', () => {
  expect(createPublishIdentity(note())).toEqual({
    noteId: 'note-01J8',
    docId: 'kb-d4d77680',
    docUuid: 'd4d77680-21cd-532b-8c16-2a542fd884a0',
    publishedTitle: '砚/方法/备份策略.md',
  });
});

test('wordCount：CJK 字符逐字计数，非 CJK 按空白分词', () => {
  expect(wordCount('备份策略')).toBe(4);
  expect(wordCount('backup 策略 ok')).toBe(4);
  expect(wordCount('')).toBe(0);
});

test('tokenCountEstimate 按 wordCount × 1.4 向上取整（估算值）', () => {
  expect(tokenCountEstimate(0)).toBe(0);
  expect(tokenCountEstimate(4)).toBe(6);
  expect(tokenCountEstimate(10)).toBe(14);
});

test('formatPublishedAt 输出本地时区的 YYYY/MM/DD HH:mm:ss', () => {
  expect(formatPublishedAt('2026-12-20T10:05:00')).toBe('2026/12/20 10:05:00');
  expect(formatPublishedAt('2026-01-02T03:04:05')).toBe('2026/01/02 03:04:05');
});

test('formatPublishedAt 拒绝非法时间，不静默产出空串', () => {
  expect(() => formatPublishedAt('not-a-date')).toThrowError(/Invalid publish time/);
});

test('contentHashOf 只算正文：同一正文稳定，改一字即变', async () => {
  const first = await contentHashOf('A');
  expect(await contentHashOf('A')).toBe(first);
  expect(first).toBe('559aead08264d5795d3909718cdd05abd49572e84fe55590eef31a88a08fdffd');
  expect(await contentHashOf('B')).not.toBe(first);
});

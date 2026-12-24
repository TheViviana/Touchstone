import { expect, test, vi } from 'vitest';

const book = vi.hoisted(() => ({
  packaging: { metadata: {} as { title?: string } },
  spine: {
    spineItems: [{ href: undefined, url: undefined }] as { href?: string; url?: string }[],
  },
  opened: Promise.resolve(),
  archive: undefined as undefined | { request: () => Promise<unknown> },
  load: vi.fn(async () => ({ body: null }) as unknown as Document),
}));

vi.mock('@likecoin/epub-ts', () => ({
  Book: class {
    packaging = book.packaging;
    spine = book.spine;
    opened = book.opened;
    get archive() {
      return book.archive;
    }
    load = book.load;
  },
}));

import { openEpub } from './epub';

test('epub 适配层对缺失元数据与无归档体积做空值回落', async () => {
  const opened = await openEpub(new Uint8Array());

  expect(opened.title).toBe('');
  expect(opened.chapters).toEqual([{ href: '', url: '' }]);
  expect(await opened.readBinary('/a.png')).toBeNull();
  expect(await opened.load('/ch.xhtml')).toEqual({ body: null });
  expect(book.load).toHaveBeenCalledWith('/ch.xhtml');
});

test('归档 request 返回 Blob 时读出字节', async () => {
  book.packaging.metadata.title = '有书名';
  book.archive = {
    request: async () => new Blob([new Uint8Array([7, 8])]),
  };
  const opened = await openEpub(new Uint8Array());
  expect(opened.title).toBe('有书名');
  expect(await opened.readBinary('/b.png')).toEqual(new Uint8Array([7, 8]));

  book.archive = { request: async () => null };
  expect(await opened.readBinary('/c.png')).toBeNull();
});

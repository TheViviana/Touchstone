import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { attachmentPath } from './attachment';

const SHA = 'a'.repeat(64);

test('附件路径为 attachments/<sha256>.<ext>，扩展名取原名小写', () => {
  expect(attachmentPath({ sha256: SHA, name: 'image-1.png' })).toBe(`attachments/${SHA}.png`);
  expect(attachmentPath({ sha256: SHA, name: 'cover.JPEG' })).toBe(`attachments/${SHA}.jpg`);
  expect(attachmentPath({ sha256: SHA, name: '图.svg' })).toBe(`attachments/${SHA}.svg`);
});

test('没有扩展名时按 mediaType 推断，无法判断时用 bin', () => {
  expect(attachmentPath({ sha256: SHA, name: 'image-1', mediaType: 'image/jpeg' })).toBe(
    `attachments/${SHA}.jpg`,
  );
  expect(attachmentPath({ sha256: SHA, name: 'blob', mediaType: 'image/svg+xml' })).toBe(
    `attachments/${SHA}.svg`,
  );
  expect(attachmentPath({ sha256: SHA, name: 'blob' })).toBe(`attachments/${SHA}.bin`);
  expect(attachmentPath({ sha256: SHA, name: 'blob.dat', mediaType: 'unknown/type' })).toBe(
    `attachments/${SHA}.dat`,
  );
});

test('扩展名只保留字母数字，非法字符回退 bin', () => {
  expect(attachmentPath({ sha256: SHA, name: 'a.p n g' })).toBe(`attachments/${SHA}.bin`);
  expect(attachmentPath({ sha256: SHA, name: 'a.' })).toBe(`attachments/${SHA}.bin`);
});

test('哈希必须是十六进制摘要，避免路径注入', () => {
  expect(() => attachmentPath({ sha256: '../etc/passwd', name: 'a.png' })).toThrow();
  expect(() => attachmentPath({ sha256: '', name: 'a.png' })).toThrow();
  expect(() => attachmentPath({ sha256: SHA, name: '/abs/a.png' })).toThrow();
  expect(() => attachmentPath({ sha256: SHA, name: '../a.png' })).toThrow();
});

test('同一份字节得到同一路径，可据此去重', () => {
  const bytes = new Uint8Array([0, 1, 2, 3]);
  const sha = createHash('sha256').update(bytes).digest('hex');
  expect(attachmentPath({ sha256: sha, name: 'image-1.png' })).toBe(
    attachmentPath({ sha256: sha, name: 'image-2.png' }),
  );
});

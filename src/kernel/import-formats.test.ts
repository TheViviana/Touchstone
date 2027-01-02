import { expect, test } from 'vitest';
import {
  extensionOf,
  IMAGE_EXTENSIONS,
  IMPORT_EXTENSIONS,
  isImagePath,
  isSupportedImportPath,
} from './import-formats';

test('扩展名解析大小写与无扩展名', () => {
  expect(extensionOf('/tmp/note.TXT')).toBe('txt');
  expect(extensionOf('C:\\docs\\a.b.PDF')).toBe('pdf');
  expect(extensionOf('README')).toBe('');
  expect(extensionOf('.gitignore')).toBe('');
});

test('支持格式与图片格式分组判断', () => {
  for (const ext of IMPORT_EXTENSIONS) {
    expect(isSupportedImportPath(`/tmp/a.${ext}`)).toBe(true);
  }
  expect(isSupportedImportPath('/tmp/a.docx')).toBe(false);
  expect(isImagePath('/tmp/a.PNG')).toBe(true);
  expect(IMAGE_EXTENSIONS).toContain('webp');
  expect(IMAGE_EXTENSIONS).toContain('heif');
  expect(isSupportedImportPath('/tmp/a.heic')).toBe(true);
  expect(isImagePath('/tmp/a.pdf')).toBe(false);
});

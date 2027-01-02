import { IMPORT_EXTENSIONS } from '@kernel';
import { expect, test } from 'vitest';
import { createEpubImporter } from './epub';
import { createHtmlImporter } from './html';
import { createImageImporter } from './image';
import { createMarkdownImporter } from './markdown';
import { createPdfImporter } from './pdf';
import { createImporterRegistry } from './registry';

const registry = createImporterRegistry([
  createMarkdownImporter({ readText: async () => '' }),
  createHtmlImporter({ readText: async () => '' }),
  createEpubImporter({ readBytes: async () => new Uint8Array() }),
  createPdfImporter({ readBytes: async () => new Uint8Array() }),
  createImageImporter({
    readBytes: async () => new Uint8Array(),
    ocr: {
      id: 'fake',
      recognize: async () => ({ width: 10, height: 10, lines: [] }),
    },
  }),
]);

const CANDIDATES = [
  'pdf',
  'html',
  'htm',
  'epub',
  'md',
  'markdown',
  'txt',
  'png',
  'jpg',
  'heic',
  'gif',
  'docx',
];

test('导入入口扩展名清单与导入 registry 双向一致', () => {
  for (const ext of IMPORT_EXTENSIONS) {
    expect(registry.find(`/tmp/sample.${ext}`), `.${ext} 应可导入`).toBeDefined();
  }
  for (const ext of CANDIDATES) {
    const inList = (IMPORT_EXTENSIONS as readonly string[]).includes(ext);
    let accepted = true;
    try {
      registry.find(`/tmp/sample.${ext}`);
    } catch {
      accepted = false;
    }
    expect(accepted, `.${ext} 清单与 registry 不一致`).toBe(inList);
  }
});

test('不支持格式抛出 IMPORT_UNSUPPORTED 且错误包含扩展名', () => {
  expect(() => registry.find('/tmp/sample.docx')).toThrow(/sample\.docx/);
});

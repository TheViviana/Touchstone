import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

const ROOT = 'fixtures/import';
const manifest = JSON.parse(await readFile(join(ROOT, 'manifest.json'), 'utf8'));

test('夹具覆盖四个导入格式且哈希与清单一致', async () => {
  assert.equal(manifest.version, 1);
  const kinds = new Set(Object.values(manifest.files).map((item) => item.kind));
  assert.deepEqual([...kinds].sort(), ['epub', 'html', 'markdown', 'pdf']);

  for (const [relative, expected] of Object.entries(manifest.files)) {
    const data = await readFile(join(ROOT, relative));
    assert.equal(data.length, expected.bytes, `${relative} 字节数不一致`);
    assert.equal(
      createHash('sha256').update(data).digest('hex'),
      expected.sha256,
      `${relative} 哈希不一致`,
    );
  }
});

test('PDF 文本层与扫描件样本均存在且非空', async () => {
  const textLayer = await readFile(join(ROOT, 'pdf/text-layer.pdf'));
  const scanned = await readFile(join(ROOT, 'pdf/scanned.pdf'));
  assert.ok(textLayer.length > 0);
  assert.ok(scanned.length > 0);
  assert.notEqual(
    manifest.files['pdf/text-layer.pdf'].sha256,
    manifest.files['pdf/scanned.pdf'].sha256,
  );
});

test('夹具说明文件存在', async () => {
  const readme = await readFile(join(ROOT, 'README.md'), 'utf8');
  assert.match(readme, /expected\/\*\.md/);
});

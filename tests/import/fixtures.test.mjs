import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

const ROOT = 'fixtures/import';
const EXPECTED = join(ROOT, 'expected');
const manifest = JSON.parse(await readFile(join(ROOT, 'manifest.json'), 'utf8'));
const goldens = JSON.parse(await readFile(join(EXPECTED, 'manifest.json'), 'utf8'));

const readGolden = (name) => readFile(join(EXPECTED, name), 'utf8');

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

test('四个导入器金样齐备且哈希与清单一致', async () => {
  assert.equal(goldens.version, 1);
  assert.deepEqual(Object.keys(goldens.files).sort(), [
    'epub.md',
    'html.md',
    'markdown.md',
    'pdf.md',
  ]);

  for (const [name, expected] of Object.entries(goldens.files)) {
    const data = await readFile(join(EXPECTED, name));
    assert.ok(data.length > 0, `${name} 不得为空`);
    assert.equal(data.length, expected.bytes, `${name} 字节数不一致`);
    assert.equal(
      createHash('sha256').update(data).digest('hex'),
      expected.sha256,
      `${name} 哈希不一致`,
    );
  }
});

test('PDF 金样保留页锚点，标题按字号层级输出', async () => {
  const text = await readGolden('pdf.md');
  assert.match(text, /^<!-- page: 1 -->\n# Backup Strategy: Full and Incremental\n/);
  assert.match(text, /<!-- page: 2 -->\n## Restore Drill\n/);
});

test('HTML 金样不含脚本与导航，保留表格、代码块与绝对链接', async () => {
  const text = await readGolden('html.md');
  assert.equal(text.includes('<script'), false);
  assert.equal(text.includes('<nav'), false);
  assert.equal(text.includes('Home'), false);
  assert.match(text, /\| Type \| Frequency \|/);
  assert.match(text, /```\ntar -czf backup\.tgz \/data\n```/);
  assert.match(text, /\[Restore manual\]\(https:\/\/example\.com\/restore\)/);
});

test('EPUB 金样按 spine 顺序输出且章节标题为二级标题', async () => {
  const text = await readGolden('epub.md');
  assert.ok(text.startsWith('## Chapter 1: Backup Basics\n'));
  assert.ok(text.indexOf('## Chapter 1') < text.indexOf('## Chapter 2'));
  assert.match(text, /^- Pick a sample file\.$/m);
});

test('Markdown 金样只做规范化，正文逐字保留', async () => {
  const text = await readGolden('markdown.md');
  assert.ok(text.startsWith('# Backup Notes\n'));
  assert.match(text, /^- Full backup: weekly$/m);
  assert.match(text, /^- Incremental backup: daily$/m);
  assert.match(text, /```\ntar -czf backup\.tgz \/data\n```/);
  assert.equal(text.includes('============'), false);
  assert.equal(text.includes('* Full'), false);
});

test('夹具说明文件说明金样口径', async () => {
  const readme = await readFile(join(ROOT, 'README.md'), 'utf8');
  assert.match(readme, /expected\/\*\.md/);
  assert.match(readme, /列表符号/);
});

test('图片夹具清单哈希一致、金样含页锚点与整页原图、公开许可署名完整', async () => {
  const imageManifest = JSON.parse(await readFile(join(ROOT, 'image/manifest.json'), 'utf8'));
  const entries = Object.entries(imageManifest.files);
  assert.ok(entries.length >= 2, '至少两张图片样本');
  for (const [name, expected] of entries) {
    const data = await readFile(join(ROOT, 'image', name));
    assert.equal(data.length, expected.bytes, `${name} 字节数不一致`);
    assert.equal(
      createHash('sha256').update(data).digest('hex'),
      expected.sha256,
      `${name} 哈希不一致`,
    );
    assert.equal(expected.kind, 'image');
    assert.ok(expected.license, `${name} 缺少许可`);
  }
  const phone = imageManifest.files['phone-perspective-page.jpg'];
  assert.equal(phone.license, 'CC BY-SA 4.0');
  assert.match(phone.author, /TRẦN ĐỨC SÔNG/);

  const clearMd = await readFile(join(ROOT, 'image/expected/clear-zh-page.md'), 'utf8');
  assert.match(clearMd, /^<!-- page: 1 -->\n\n!\[第 1 页原图\]\(page-1\.png\)\n\n# 备份策略/);
  const clearJson = JSON.parse(
    await readFile(join(ROOT, 'image/expected/clear-zh-page.json'), 'utf8'),
  );
  assert.equal(clearJson.title, '备份策略');
  assert.equal(clearJson.source.headings, 1);
  assert.equal(clearJson.source.images, 1);
  const phoneMd = await readFile(join(ROOT, 'image/expected/phone-perspective-page.md'), 'utf8');
  assert.match(phoneMd, /^<!-- page: 1 -->\n\n!\[第 1 页原图\]\(page-1\.jpg\)/);
  for (const [asset, source] of [
    ['page-1.png', 'clear-zh-page.png'],
    ['page-1.jpg', 'phone-perspective-page.jpg'],
  ]) {
    const assetData = await readFile(join(ROOT, 'image/expected', asset));
    const sourceData = await readFile(join(ROOT, 'image', source));
    assert.deepEqual(assetData, sourceData, `${asset} 应为 ${source} 的整页原图副本`);
  }
  const readme = await readFile(join(ROOT, 'image/README.md'), 'utf8');
  assert.match(readme, /CC BY-SA 4\.0/);
  assert.match(readme, /TRẦN ĐỨC SÔNG/);
});

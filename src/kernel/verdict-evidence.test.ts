import { expect, test } from 'vitest';
import { parseEvidenceLine, parseEvidenceLines, sanitizeEvidenceList } from './verdict-evidence';

test('parseEvidenceLine 识别笔记引用、链接、页码、引文与手写说明', () => {
  expect(parseEvidenceLine('[[note-abc_1]] 相关讨论')).toEqual({
    kind: 'note',
    text: '[[note-abc_1]] 相关讨论',
    ref: 'note-abc_1',
  });
  expect(parseEvidenceLine('笔记: note-1 也有同样结论')).toEqual({
    kind: 'note',
    text: '笔记: note-1 也有同样结论',
    ref: 'note-1',
  });
  expect(parseEvidenceLine('Note：n2')).toEqual({ kind: 'note', text: 'Note：n2', ref: 'n2' });
  // 双链目标可以是中文标题，也支持 `#章节` 与 `|别名`，ref 只取标题主干。
  expect(parseEvidenceLine('[[另一篇]] 反例')).toEqual({
    kind: 'note',
    text: '[[另一篇]] 反例',
    ref: '另一篇',
  });
  expect(parseEvidenceLine('[[备份策略#恢复|恢复流程]]')).toEqual({
    kind: 'note',
    text: '[[备份策略#恢复|恢复流程]]',
    ref: '备份策略',
  });
  expect(parseEvidenceLine('笔记: 另一篇 也有同样结论')).toEqual({
    kind: 'note',
    text: '笔记: 另一篇 也有同样结论',
    ref: '另一篇',
  });
  expect(parseEvidenceLine('[[未闭合')).toEqual({ kind: 'manual', text: '[[未闭合' });
  // 不符合 `笔记: <id>` 的普通句子保持手动条目。
  expect(parseEvidenceLine('笔记里提到过这个问题')).toEqual({
    kind: 'manual',
    text: '笔记里提到过这个问题',
  });

  expect(parseEvidenceLine('见 https://example.org/ref，第 3 页。')).toEqual({
    kind: 'url',
    text: '见 https://example.org/ref，第 3 页。',
    ref: 'https://example.org/ref',
  });
  expect(parseEvidenceLine('  http://a.b/c.  ')).toEqual({
    kind: 'url',
    text: 'http://a.b/c.',
    ref: 'http://a.b/c',
  });

  expect(parseEvidenceLine('第 12 页原文写着……')).toEqual({
    kind: 'page',
    text: '第 12 页原文写着……',
    locator: '12',
  });
  expect(parseEvidenceLine('第 12 至 15 页')).toEqual({
    kind: 'page',
    text: '第 12 至 15 页',
    locator: '12-15',
  });
  expect(parseEvidenceLine('(p.7) 对照表格')).toEqual({
    kind: 'page',
    text: '(p.7) 对照表格',
    locator: '7',
  });
  expect(parseEvidenceLine('Page 3-4')).toEqual({ kind: 'page', text: 'Page 3-4', locator: '3-4' });

  expect(parseEvidenceLine('> 引用原文')).toEqual({ kind: 'quote', text: '> 引用原文' });
  expect(parseEvidenceLine('「被引用的原话」')).toEqual({
    kind: 'quote',
    text: '「被引用的原话」',
  });
  expect(parseEvidenceLine('“引文”')).toEqual({ kind: 'quote', text: '“引文”' });
  expect(parseEvidenceLine('"引文"')).toEqual({ kind: 'quote', text: '"引文"' });
  expect(parseEvidenceLine('『引文』')).toEqual({ kind: 'quote', text: '『引文』' });
  expect(parseEvidenceLine('「未闭合')).toEqual({ kind: 'manual', text: '「未闭合' });

  expect(parseEvidenceLine('   ')).toBeNull();
  expect(parseEvidenceLine('')).toBeNull();
});

test('parseEvidenceLines 跳过空行、裁剪超长文本并限制为 20 条', () => {
  const long = 'a'.repeat(400);
  expect(parseEvidenceLine(long)?.text).toHaveLength(300);
  const lines = [
    '',
    '  第一条  ',
    '  ',
    '第二条',
    ...Array.from({ length: 30 }, (_, i) => `第 ${i} 条`),
  ];
  const items = parseEvidenceLines(lines);
  expect(items).toHaveLength(20);
  expect(items[0]).toEqual({ kind: 'manual', text: '第一条' });
  expect(items[1]).toEqual({ kind: 'manual', text: '第二条' });
});

test('sanitizeEvidenceList 兼容旧版字符串数组与结构化对象数组，丢弃非法项', () => {
  expect(sanitizeEvidenceList(null)).toEqual([]);
  expect(sanitizeEvidenceList({})).toEqual([]);
  expect(
    sanitizeEvidenceList([
      '旧版纯文本证据',
      '',
      null,
      7,
      [],
      { text: '第 2 页' },
      { text: 42 },
      { kind: 'url', text: 'https://example.org/x', ref: 'https://example.org/x' },
    ]),
  ).toEqual([
    { kind: 'manual', text: '旧版纯文本证据' },
    { kind: 'page', text: '第 2 页', locator: '2' },
    { kind: 'url', text: 'https://example.org/x', ref: 'https://example.org/x' },
  ]);
  // 结构化对象里的 ref/kind 一律以文本重新解析为准，防止手改 JSON 写入不一致目标。
  expect(sanitizeEvidenceList([{ kind: 'note', text: '普通说明', ref: 'note-x' }])).toEqual([
    { kind: 'manual', text: '普通说明' },
  ]);
});

import { expect, test } from 'vitest';
import { splitFenceSegments, stripModelProtocolXml, stripProtocolXmlInText } from './protocol-xml';

test('剥离成对、未闭合尾部与散落的工具协议标签', () => {
  expect(
    stripProtocolXmlInText('前<function_calls><invoke name="x">参数</invoke></function_calls>后'),
  ).toBe('前后');
  expect(stripProtocolXmlInText('正常内容\n<tool_call name="edit">\n{"a":1}')).toBe('正常内容\n');
  expect(stripProtocolXmlInText('a <antml:parameter>x</invoke> b')).toBe('a ');
  expect(stripProtocolXmlInText('普通 <b>加粗</b> 保留')).toBe('普通 <b>加粗</b> 保留');
});

test('保留围栏代码块与行内反引号内的字面量', () => {
  const fenced = [
    '开头',
    '```xml',
    '<function_call name="x">keep</function_call>',
    '```',
    '结尾',
  ].join('\n');
  expect(stripModelProtocolXml(fenced)).toBe(fenced);

  const inline = '看 `<tool_call>` 与 <tool_call>泄漏</tool_call> 结束';
  expect(stripModelProtocolXml(inline)).toBe('看 `<tool_call>` 与  结束');
});

test('未闭合围栏之后的内容全部按代码保留，流式代码不误伤', () => {
  const streaming = '答案\n```ts\nconst a = "<invoke>";\n\n\n\nconst b = 1;';
  expect(stripModelProtocolXml(streaming)).toBe(streaming);
  expect(splitFenceSegments(streaming).some((segment) => segment.inFence)).toBe(true);
});

test('只有协议标签或空白时返回空串，并压缩多余空行', () => {
  expect(stripModelProtocolXml('<function_calls><invoke></invoke></function_calls>\n  ')).toBe('');
  expect(stripModelProtocolXml('第一段\n\n\n\n第二段')).toBe('第一段\n\n\n\n第二段');
  expect(stripModelProtocolXml('第一段<tool_call>x</tool_call>\n\n\n\n第二段')).toBe(
    '第一段\n\n第二段',
  );
  expect(stripModelProtocolXml('纯文本 < 号保留')).toBe('纯文本 < 号保留');
});

test('未闭合反引号与多反引号行内代码不破坏后续协议清理', () => {
  expect(stripModelProtocolXml('开头 ``a ` b`` <tool_call>x</tool_call> 结尾')).toBe(
    '开头 ``a ` b``  结尾',
  );
  expect(stripModelProtocolXml('孤立反引号 `<tool_call>x</tool_call>')).toBe('孤立反引号 `');
});

test('波浪线围栏只由同字符关闭，空输入返回空片段', () => {
  expect(splitFenceSegments('')).toEqual([{ text: '', inFence: false }]);
  const mixed = 'a\n~~~\n```\n<tool_call>y</tool_call>\n~~~\nb';
  expect(stripModelProtocolXml(mixed)).toBe(mixed);
  expect(stripModelProtocolXml('a\n~~~\n<invoke>x</invoke>\n~~~\nb')).toBe(
    'a\n~~~\n<invoke>x</invoke>\n~~~\nb',
  );
});

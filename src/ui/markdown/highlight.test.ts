import { expect, test } from 'vitest';
import { highlightCode, supportedLanguage } from './highlight';

test('别名归一化后判为支持，未登记的语言判为不支持', () => {
  expect(supportedLanguage('js')).toBe(true);
  expect(supportedLanguage('TS')).toBe(true);
  expect(supportedLanguage('sh')).toBe(true);
  expect(supportedLanguage('yml')).toBe(true);
  expect(supportedLanguage('h')).toBe(true);
  expect(supportedLanguage('vue')).toBe(true);
  expect(supportedLanguage(undefined)).toBe(false);
  expect(supportedLanguage('brainfuck')).toBe(false);
});

test('按原语言名也能判定支持', () => {
  expect(supportedLanguage('javascript')).toBe(true);
  expect(supportedLanguage('typescript')).toBe(true);
});

test('已知语言返回转义后的高亮片段', async () => {
  const html = await highlightCode('const a = 1;', 'ts');
  expect(html).toContain('hljs-keyword');
  expect(await highlightCode('<script>alert(1)</script>', 'html')).not.toContain('<script>');
});

test('未登记语言返回 null，界面回退为纯文本', async () => {
  expect(await highlightCode('x', 'brainfuck')).toBeNull();
});

test('内置语言包全部可按需加载', async () => {
  const languages = [
    'javascript',
    'typescript',
    'json',
    'bash',
    'python',
    'rust',
    'go',
    'css',
    'xml',
    'sql',
    'yaml',
    'markdown',
    'java',
    'c',
    'cpp',
    'diff',
  ];
  for (const language of languages) {
    expect(await highlightCode('key = 1', language)).toEqual(expect.any(String));
  }
});

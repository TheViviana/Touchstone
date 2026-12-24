import { expect, test } from 'vitest';
import { splitSpeechText } from './speech';

test('按句边界分块且不超过上限', () => {
  const chunks = splitSpeechText('第一句。第二句！第三句？', 6);
  expect(chunks).toEqual(['第一句。', '第二句！', '第三句？']);
});

test('纯空白返回空数组，换行归一后保持顺序', () => {
  expect(splitSpeechText('   \n\t ')).toEqual([]);
  const chunks = splitSpeechText('甲。\r\n乙。');
  expect(chunks).toEqual(['甲。\n乙。']);
  expect(chunks.join('').replace(/\s/g, '')).toBe('甲。乙。');
});

test('超长无标点句子硬切并在每段不超过上限', () => {
  const text = 'a'.repeat(25);
  const chunks = splitSpeechText(text, 10);
  expect(chunks).toEqual(['a'.repeat(10), 'a'.repeat(10), 'a'.repeat(5)]);
  expect(chunks.join('')).toBe(text);
});

test('长句接在短句后时单独起块，边界与非法 maxChars 兜底', () => {
  const chunks = splitSpeechText('短句。' + 'b'.repeat(12) + '尾。', 8);
  expect(chunks.every((chunk) => chunk.length <= 8)).toBe(true);
  expect(chunks.join('')).toBe('短句。' + 'b'.repeat(12) + '尾。');
  expect(splitSpeechText('abc', 0)).toEqual(['a', 'b', 'c']);
  expect(splitSpeechText('中'.repeat(7), 2)).toEqual(['中中', '中中', '中中', '中']);
});

test('短文本不拆分，混合标点与空格被保留为一段', () => {
  expect(splitSpeechText('你好，世界。', 100)).toEqual(['你好，世界。']);
  expect(splitSpeechText('  hello world  ')).toEqual(['hello world']);
});

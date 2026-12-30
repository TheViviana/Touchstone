import { expect, test } from 'vitest';
import { applyOutputLanguage, outputLanguageInstruction } from './output-language';

test('输出语言指令：简体为空，繁体与英文返回对应语种指令', () => {
  expect(outputLanguageInstruction('zh-Hans')).toBe('');
  expect(outputLanguageInstruction('zh-Hant')).toBe('請使用繁體中文回答。');
  expect(outputLanguageInstruction('en')).toBe('Respond in English.');
});

test('applyOutputLanguage：简体原样返回，非简体空行追加且不重复', () => {
  const prompt = '你是知识库助手。\n';
  expect(applyOutputLanguage(prompt, 'zh-Hans')).toBe(prompt);
  expect(applyOutputLanguage(prompt, 'zh-Hant')).toBe(
    `${prompt.trimEnd()}\n\n請使用繁體中文回答。`,
  );
  expect(applyOutputLanguage(prompt, 'en')).toBe(`${prompt.trimEnd()}\n\nRespond in English.`);

  const already = 'Custom prompt\n\nRespond in English.';
  expect(applyOutputLanguage(already, 'en')).toBe(already);
  expect(applyOutputLanguage('', 'en')).toBe('Respond in English.');
});

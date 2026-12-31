import { expect, test } from 'vitest';
import { systemPromptsRagMessages } from './system-prompts-rag';

/** 目录顺序：[zh-Hans, zh-Hant, en]。 */
const [hans, hant, en] = systemPromptsRagMessages['system.rag.defaultPrompt'];
const LOCK = 'never switch to Chinese or reply in Chinese only';

test('英文 RAG 提示词锁定英文输出：中文资料也必须英文作答', () => {
  expect(en).toContain(
    'For an English question the entire answer must be written in English even when every retrieved block is in Chinese',
  );
  expect(en).toContain(LOCK);
});

test('语言锁定只加在英文提示词，简体与繁体提示词不变', () => {
  expect(hans).not.toContain(LOCK);
  expect(hant).not.toContain(LOCK);
  // 中文提示词仍要求“外文资料先忠实翻译成提问语言”，逐字保留原有措辞
  expect(hans).toContain('外文资料先忠实翻译成提问语言再回答');
  expect(hant).toContain('外文資料先忠實翻譯成提問語言再回答');
});

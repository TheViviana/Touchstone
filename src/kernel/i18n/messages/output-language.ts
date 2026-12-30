import type { MessageCatalog } from '../types';

/** 输出语言末尾指令（界面语言 = 输出语言；简体不追加）。 */
export const outputLanguageMessages = {
  'outputLanguage.instruction': [
    '請使用繁體中文回答。',
    '請使用繁體中文回答。',
    'Respond in English.',
  ],
} as const satisfies MessageCatalog;

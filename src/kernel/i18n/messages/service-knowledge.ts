import type { MessageCatalog } from '../types';

/** 服务动态展示文案：知识库与概念笔记。 */
export const serviceKnowledgeMessages = {
  'service.knowledge.search.emptyQuery': [
    '检索词不能为空',
    '檢索詞不能為空',
    'Search query cannot be empty',
  ],
  'service.knowledge.verify.emptyAnswer': [
    '待校验答案不能为空',
    '待校驗答案不能為空',
    'Answer to verify cannot be empty',
  ],
} as const satisfies MessageCatalog;

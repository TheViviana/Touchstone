import type { MessageCatalog } from '../types';

/** 服务动态展示文案：对话/会话/工具/检索/问答/助手。 */
export const serviceChatMessages = {
  'service.chat.refusalResponse': [
    '资料中未提及该问题的确切依据。',
    '資料中未提及該問題的確切依據。',
    'The reference material does not contain a clear basis for this question.',
  ],
  'service.chat.listSeparator': ['、', '、', ', '],

  'service.chat.tool.searchHitsNone': ['检索命中 0 条', '檢索命中 0 條', 'No search hits'],
  'service.chat.tool.searchHits': [
    '检索命中 {count} 条',
    '檢索命中 {count} 條',
    '{count} search hit|{count} search hits',
  ],
  'service.chat.tool.searchHitsWithDocs': [
    '检索命中 {count} 条：{docs}',
    '檢索命中 {count} 條：{docs}',
    '{count} search hit: {docs}|{count} search hits: {docs}',
  ],
  'service.chat.tool.passageFound': [
    '读取《{title}》{length} 字（共 {total} 字）',
    '讀取《{title}》{length} 字（共 {total} 字）',
    'Read "{title}" ({length} of {total} characters)',
  ],
  'service.chat.tool.noteNotFound': [
    '未找到笔记：{id}',
    '找不到筆記：{id}',
    'Note not found: {id}',
  ],
  'service.chat.tool.publishedDocs': [
    '已发布文档 {count} 篇',
    '已發布文件 {count} 篇',
    '{count} published document|{count} published documents',
  ],
  'service.chat.tool.callLimit': [
    '超过单轮工具调用上限（{max} 次）',
    '超過單輪工具呼叫上限（{max} 次）',
    'Exceeded the per-turn tool call limit ({max})',
  ],
  'service.chat.tool.pendingConfirm': [
    '等待用户确认：草稿尚未写入；用户确认后只会写入待审核区（staging/）。',
    '等待使用者確認：草稿尚未寫入；使用者確認後只會寫入待審核區（staging/）。',
    'Awaiting user confirmation: the draft has not been written yet; after confirmation it only goes to the review queue (staging/).',
  ],
  'service.chat.tool.maxRounds': [
    '已达到最大工具调用轮次（{rounds} 轮），请缩小问题范围后重试。',
    '已達到最大工具呼叫輪次（{rounds} 輪），請縮小問題範圍後重試。',
    'Reached the maximum tool-call rounds ({rounds}). Narrow the question and try again.',
  ],
  'service.chat.tool.emptyAnswer': [
    '模型没有返回回答内容，请重试。',
    '模型沒有回傳回答內容，請重試。',
    'The model returned no answer. Please try again.',
  ],

  'service.chat.answerCheck.timeout': [
    '引用核验超时',
    '引用核驗逾時',
    'Citation verification timed out',
  ],
  'service.chat.answerCheck.modelMissing': [
    '引用核验模型未配置',
    '引用核驗模型未設定',
    'Citation verification model is not configured',
  ],
  'service.chat.answerCheck.missingVerdicts': [
    '引用核验结果缺少部分句子',
    '引用核驗結果缺少部分句子',
    'Citation verification results are missing some sentences',
  ],

  'service.chat.retrieval.rerankUnavailable': [
    '重排不可用，已回退 RRF 分数',
    '重排不可用，已回退 RRF 分數',
    'Rerank unavailable; fell back to RRF scores',
  ],
  'service.chat.retrieval.rerankFailed': [
    '重排失败，已回退 RRF 分数：{reason}',
    '重排失敗，已回退 RRF 分數：{reason}',
    'Rerank failed; fell back to RRF scores: {reason}',
  ],
  'service.chat.retrieval.sectionRerankFailed': [
    '章节补充重排失败，已忽略：{reason}',
    '章節補充重排失敗，已忽略：{reason}',
    'Section supplement rerank failed and was ignored: {reason}',
  ],
  'service.chat.retrieval.crossLingualFailed': [
    '跨语言中文子查询生成失败，已按原查询继续：{reason}',
    '跨語言中文子查詢生成失敗，已按原查詢繼續：{reason}',
    'Cross-lingual Chinese sub-query failed; continued with the original query: {reason}',
  ],
  'service.chat.retrieval.crossLingualEmpty': [
    '跨语言中文子查询未得到译文，已按原查询继续',
    '跨語言中文子查詢未取得譯文，已按原查詢繼續',
    'Cross-lingual Chinese sub-query returned no translation; continued with the original query',
  ],
} as const satisfies MessageCatalog;

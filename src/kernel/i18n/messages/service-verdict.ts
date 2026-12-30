import type { MessageCatalog } from '../types';

/** 服务动态展示文案：判定记录与写作。 */
export const serviceVerdictMessages = {
  'service.verdict.annotationEmpty': [
    '句级标注文本不能为空，请先在正文中选中一句话',
    '句級標註文字不能為空，請先在正文中選中一句話',
    'The annotation text cannot be empty. Select a sentence in the body first.',
  ],
  'service.verdict.annotationLimit': [
    '句级标注最多保留 {max} 条，请先删除不用的标注',
    '句級標註最多保留 {max} 條，請先刪除不用的標註',
    'At most {max} sentence annotations can be kept. Delete unused annotations first.',
  ],
  'service.verdict.annotationRecordMissing': [
    '未找到结论记录，无法删除句级标注',
    '找不到結論記錄，無法刪除句級標註',
    'No verdict record was found, so the sentence annotation cannot be deleted.',
  ],
  'service.verdict.annotationMissing': [
    '未找到要删除的句级标注',
    '找不到要刪除的句級標註',
    'The sentence annotation to delete was not found.',
  ],

  'service.verdict.write.packInvalid': [
    'YAML 校验未通过，请打开修正',
    'YAML 驗證未通過，請開啟修正',
    'YAML validation failed. Open the pack to fix it.',
  ],
  'service.verdict.write.keyMissing': [
    '尚未配置 oMLX API Key，请先在左下角「设置 → 模型与密钥」中保存',
    '尚未設定 oMLX API Key，請先在左下角「設定 → 模型與金鑰」中儲存',
    'oMLX API Key is not configured. Save it first in Settings → Models & Keys at the bottom left.',
  ],
  'service.verdict.write.authFailed': [
    'oMLX 鉴权失败：请检查设置中的 API Key 后重试',
    'oMLX 鑑權失敗：請檢查設定中的 API Key 後重試',
    'oMLX authentication failed. Check the API Key in settings and try again.',
  ],
  'service.verdict.write.missingNoteId': [
    '缺少笔记 id，无法记录本次生成',
    '缺少筆記 id，無法記錄本次產生',
    'Missing note id; this generation cannot be recorded.',
  ],
  'service.verdict.write.packMissing': [
    '提示词包不存在：{packId}',
    '提示詞包不存在：{packId}',
    'Prompt pack not found: {packId}',
  ],
  'service.verdict.write.emptyProposal': [
    'AI 未返回改写内容，请重试',
    'AI 未回傳改寫內容，請重試',
    'The AI returned no rewritten content. Please try again.',
  ],
  'service.verdict.write.missingNoteIdSuggestion': [
    '缺少笔记 id，无法生成结论建议',
    '缺少筆記 id，無法產生結論建議',
    'Missing note id; a verdict suggestion cannot be generated.',
  ],
  'service.verdict.write.extraPromptPrefix': [
    '本次提示词要求：\n',
    '本次提示詞要求：\n',
    'Additional prompt for this request:\n',
  ],
  'service.verdict.write.memoryPrefix': [
    '长期回忆（供参考）：\n',
    '長期回憶（供參考）：\n',
    'Long-term memory (for reference):\n',
  ],
} as const satisfies MessageCatalog;

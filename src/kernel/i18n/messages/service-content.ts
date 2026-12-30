import type { MessageCatalog } from '../types';

/** 服务动态展示文案：翻译、图谱/全景、图像生成。 */
export const serviceContentMessages = {
  'service.content.panorama.warning.publishLogFailed': [
    '读取发布记录失败：{reason}',
    '讀取發布記錄失敗：{reason}',
    'Failed to read publish log: {reason}',
  ],
  'service.content.panorama.warning.missingNote': [
    '已发布记录缺少笔记：{noteId}',
    '已發布記錄缺少筆記：{noteId}',
    'Published record references a missing note: {noteId}',
  ],
  'service.content.panorama.warning.modelUnavailable': [
    '模型推断不可用：{reason}',
    '模型推斷不可用：{reason}',
    'Model inference unavailable: {reason}',
  ],
  'service.content.panorama.notGenerated': [
    '请先生成项目全景，再另存为笔记',
    '請先生成專案全景，再另存為筆記',
    'Generate the project panorama before saving it as a note',
  ],
  'service.content.panorama.noteTitle': [
    '项目全景：{projectId}',
    '專案全景：{projectId}',
    'Project panorama: {projectId}',
  ],
  'service.content.panorama.defaultTag': ['全景', '全景', 'Panorama'],

  'service.content.translate.cancelled': ['已取消翻译', '已取消翻譯', 'Translation cancelled'],
  'service.content.translate.aiFailed': ['AI 翻译失败', 'AI 翻譯失敗', 'AI translation failed'],
  'service.content.translate.emptyContent': [
    '没有可翻译的内容',
    '沒有可翻譯的內容',
    'There is no content to translate',
  ],
  'service.content.translate.aiNotConnected': [
    'AI 翻译未接入，请先在设置中配置 AI 端点',
    'AI 翻譯未接入，請先在設定中設定 AI 端點',
    'AI translation is not connected. Configure an AI endpoint in settings first.',
  ],
  'service.content.translate.llmKeyMissing': [
    '尚未配置 oMLX API Key，请先在左下角「设置 → 模型与密钥」中保存',
    '尚未設定 oMLX API Key，請先在左下角「設定 → 模型與金鑰」中儲存',
    'oMLX API Key is not configured. Save it first in Settings → Models & Keys at the bottom left.',
  ],

  'service.content.image.promptRequired': [
    '请输入图像提示词',
    '請輸入圖像提示詞',
    'Enter an image prompt',
  ],
  'service.content.image.emptyBytes': [
    '图片内容为空，无法保存',
    '圖片內容為空，無法儲存',
    'Image data is empty and cannot be saved',
  ],
  'service.content.image.defaultAlt': ['配图', '配圖', 'Image'],
} as const satisfies MessageCatalog;

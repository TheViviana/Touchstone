import type { MessageCatalog } from '../types';

/** 跨页面复用 ≥2 处的通用词；仅当简体与现有文案逐字一致时使用。 */
export const commonMessages = {
  'common.save': ['保存', '儲存', 'Save'],
  'common.cancel': ['取消', '取消', 'Cancel'],
  'common.confirm': ['确认', '確認', 'Confirm'],
  'common.close': ['关闭', '關閉', 'Close'],
  'common.delete': ['删除', '刪除', 'Delete'],
  'common.reset': ['重置', '重設', 'Reset'],
  'common.refresh': ['刷新', '重新整理', 'Refresh'],
  'common.back': ['返回', '返回', 'Back'],
  'common.copy': ['复制', '複製', 'Copy'],
  'common.retry': ['重试', '重試', 'Retry'],
  'common.loading': ['加载中…', '載入中…', 'Loading…'],
  'common.unknown': ['未知', '未知', 'Unknown'],
  'common.default': ['默认', '預設', 'Default'],
  'common.configForm.loadFailed': ['读取配置失败', '讀取設定失敗', 'Failed to load configuration'],
  'common.configForm.saveFailed': ['保存配置失败', '儲存設定失敗', 'Failed to save configuration'],
  'common.configForm.saved': [
    '配置已保存到 config.toml；模型服务地址、默认模型与模型路由即时生效，解析引擎等其余项重启后生效',
    '設定已儲存到 config.toml；模型服務位址、預設模型與模型路由即時生效，解析引擎等其餘項目重新啟動後生效',
    'Configuration saved to config.toml. Model service URLs, default models, and model routing take effect immediately; other items such as the parsing engine take effect after restart.',
  ],
  'common.keyStatus.checking': ['检查中', '檢查中', 'Checking'],
  'common.keyStatus.configured': ['已配置', '已設定', 'Configured'],
  'common.keyStatus.missing': ['未配置', '未設定', 'Not configured'],
  'common.keyStatus.error': ['读取失败', '讀取失敗', 'Read failed'],
  'common.secretKey.llm': ['oMLX API Key', 'oMLX API Key', 'oMLX API Key'],
  'common.secretKey.mineru': ['MinerU API Key', 'MinerU API Key', 'MinerU API Key'],
  'common.secretKey.image': ['图像生成 API Key', '圖像生成 API Key', 'Image generation API Key'],
  'common.secretKey.tts': ['语音合成 API Key', '語音合成 API Key', 'Speech synthesis API Key'],
  'common.secretKey.stt': ['语音转写 API Key', '語音轉寫 API Key', 'Speech transcription API Key'],
  'common.secretKey.saved': [
    'API Key 已保存到本地凭据文件',
    'API Key 已儲存到本機憑證檔案',
    'API Key saved to the local credentials file',
  ],
  'common.secretKey.cleared': [
    '已清除本地保存的 API Key',
    '已清除本機儲存的 API Key',
    'Removed the locally saved API Key',
  ],
  'common.secretKey.saveFailed': [
    '保存 {label} 失败',
    '儲存 {label} 失敗',
    'Failed to save {label}',
  ],
  'common.secretKey.clearFailed': [
    '清除 {label} 失败',
    '清除 {label} 失敗',
    'Failed to clear {label}',
  ],
} as const satisfies MessageCatalog;

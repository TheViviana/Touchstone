import type { MessageCatalog } from '../types';

/** 图像生成面板。 */
export const settingsImageMessages = {
  'settings.image.title': ['图像生成服务', '圖像生成服務', 'Image generation service'],
  'settings.image.desc': [
    'OpenAI 兼容的本地或自定义图像服务；连接检测只查模型列表，不会自动生成图片。',
    '相容 OpenAI 的本機或自訂圖像服務；連線檢測只查模型清單，不會自動產生圖片。',
    'OpenAI-compatible local or custom image service; the connection check only lists models and never generates images.',
  ],
  'settings.image.urlLabel': [
    '服务地址（留空跟随模型服务地址）',
    '服務位址（留空跟隨模型服務位址）',
    'Service URL (leave empty to follow the model service URL)',
  ],
  'settings.image.urlAria': [
    '图像生成服务地址',
    '圖像生成服務位址',
    'Image generation service URL',
  ],
  'settings.image.urlPlaceholder': [
    '例如 http://127.0.0.1:8000',
    '例如 http://127.0.0.1:8000',
    'e.g. http://127.0.0.1:8000',
  ],
  'settings.image.modelLabel': [
    '图像模型（自动发现）',
    '圖像模型（自動發現）',
    'Image model (auto-discovered)',
  ],
  'settings.image.modelAria': ['图像生成模型', '圖像生成模型', 'Image generation model'],
  'settings.image.modelAuto': [
    '自动选择（首个可用图像模型）',
    '自動選擇（首個可用圖像模型）',
    'Auto (first available image model)',
  ],
  'settings.image.sizeLabel': ['默认尺寸 / 比例', '預設尺寸 / 比例', 'Default size / aspect ratio'],
  'settings.image.sizeAria': ['默认图像尺寸', '預設圖像尺寸', 'Default image size'],
  'settings.image.countLabel': [
    '每次生成数量（1–4）',
    '每次產生數量（1–4）',
    'Images per generation (1–4)',
  ],
  'settings.image.countAria': ['每次生成数量', '每次產生數量', 'Images per generation'],
  'settings.image.timeoutLabel': [
    '请求超时（秒，10–300）',
    '請求逾時（秒，10–300）',
    'Request timeout (seconds, 10–300)',
  ],
  'settings.image.timeoutAria': ['图像请求超时', '圖像請求逾時', 'Image request timeout'],
  'settings.image.redetect': ['重新检测', '重新檢測', 'Detect again'],
  'settings.image.probe': ['连接检测', '連線檢測', 'Test connection'],
  'settings.image.saving': ['保存中…', '儲存中…', 'Saving…'],
  'settings.image.saveConfig': ['保存配置', '儲存設定', 'Save configuration'],
  'settings.image.hint': [
    '连接检测与生成使用已保存配置；修改后请先保存。',
    '連線檢測與產生使用已儲存設定；修改後請先儲存。',
    'Connection checks and generation use the saved configuration; save changes first.',
  ],
  'settings.image.keyCardTitle': [
    '图像生成 API Key 与凭据',
    '圖像生成 API Key 與憑證',
    'Image generation API key & credentials',
  ],
  'settings.image.keyCardDesc': [
    '未配置时沿用模型服务的 API Key；专用 Key 只保存在本机凭据文件，不写入 config.toml 或日志。',
    '未設定時沿用模型服務的 API Key；專用 Key 只儲存在本機憑證檔案，不寫入 config.toml 或日誌。',
    'Falls back to the model service API key when unset; a dedicated key is stored only in the local credentials file, not in config.toml or logs.',
  ],
  'settings.image.keyStatus': [
    '图像生成 API Key：{status}（未配置时沿用模型服务 Key）',
    '圖像生成 API Key：{status}（未設定時沿用模型服務 Key）',
    'Image generation API Key: {status} (falls back to the model service key when unset)',
  ],
  'settings.image.keyAria': ['图像生成 API Key', '圖像生成 API Key', 'Image generation API Key'],
  'settings.image.keyPlaceholder': [
    '留空使用模型服务 API Key，或粘贴专用 Key',
    '留空使用模型服務 API Key，或貼上專用 Key',
    'Leave empty to use the model service API key, or paste a dedicated key',
  ],
  'settings.image.keyHint': [
    '保存后立即用于图像生成；清除后恢复沿用模型服务 Key。',
    '儲存後立即用於圖像產生；清除後恢復沿用模型服務 Key。',
    'Used for image generation immediately after saving; clearing falls back to the model service key again.',
  ],
  'settings.image.discoverFound': [
    '已发现 {count} 个图像模型（共 {total} 个模型）',
    '已發現 {count} 個圖像模型（共 {total} 個模型）',
    'Found {count} image model ({total} models in total)|Found {count} image models ({total} models in total)',
  ],
  'settings.image.discoverNone': [
    '服务返回了 {count} 个模型，但没有匹配到图像模型',
    '服務回傳了 {count} 個模型，但沒有符合的圖像模型',
    'The service returned {count} model, but none matched an image model|The service returned {count} models, but none matched an image model',
  ],
  'settings.image.discoverFailed': [
    '图像模型发现失败',
    '圖像模型發現失敗',
    'Failed to discover image models',
  ],
  'settings.image.probeOk': [
    '连接正常，将使用模型：{model}',
    '連線正常，將使用模型：{model}',
    'Connection OK. Using model: {model}',
  ],
  'settings.image.probeFailed': ['连接检测失败', '連線檢測失敗', 'Connection check failed'],
  'settings.image.loadingConfig': ['正在读取配置…', '正在讀取設定…', 'Loading configuration…'],
  'settings.image.noConfig': [
    '当前环境不支持读写 config.toml',
    '目前環境不支援讀寫 config.toml',
    'This environment cannot read or write config.toml',
  ],
} as const satisfies MessageCatalog;

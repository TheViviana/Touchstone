import type { MessageCatalog } from '../types';

/** 语音合成与语音输入面板。 */
export const settingsSpeechMessages = {
  'settings.speech.ttsTitle': [
    '语音合成（朗读）',
    '語音合成（朗讀）',
    'Speech synthesis (read aloud)',
  ],
  'settings.speech.ttsDesc': [
    'OpenAI 兼容的本地或自定义语音服务；点击试听才发送请求，不依赖系统语音。',
    '相容 OpenAI 的本機或自訂語音服務；點擊試聽才傳送請求，不依賴系統語音。',
    'OpenAI-compatible local or custom speech service; a preview sends a request only when clicked and does not rely on system voices.',
  ],
  'settings.speech.urlLabel': [
    '服务地址（留空跟随模型服务地址）',
    '服務位址（留空跟隨模型服務位址）',
    'Service URL (leave empty to follow the model service URL)',
  ],
  'settings.speech.urlAria': ['语音服务地址', '語音服務位址', 'Speech service URL'],
  'settings.speech.urlPlaceholder': [
    '例如 http://127.0.0.1:8000',
    '例如 http://127.0.0.1:8000',
    'e.g. http://127.0.0.1:8000',
  ],
  'settings.speech.modelLabel': [
    '语音合成模型（自动发现）',
    '語音合成模型（自動發現）',
    'Speech synthesis model (auto-discovered)',
  ],
  'settings.speech.modelAria': ['语音合成模型', '語音合成模型', 'Speech synthesis model'],
  'settings.speech.modelAuto': [
    '自动选择（首个可用语音模型）',
    '自動選擇（首個可用語音模型）',
    'Auto (first available speech model)',
  ],
  'settings.speech.voiceLabel': [
    '音色（可从下拉选择或自定义）',
    '音色（可從下拉選擇或自訂）',
    'Voice (pick from the list or enter a custom one)',
  ],
  'settings.speech.voiceAria': ['语音音色', '語音音色', 'Speech voice'],
  'settings.speech.speedLabel': [
    '语速（{min}–{max}）',
    '語速（{min}–{max}）',
    'Speed ({min}–{max})',
  ],
  'settings.speech.speedAria': ['语音语速', '語音語速', 'Speech speed'],
  'settings.speech.formatLabel': ['输出格式', '輸出格式', 'Output format'],
  'settings.speech.formatAria': ['语音输出格式', '語音輸出格式', 'Speech output format'],
  'settings.speech.redetect': ['重新检测', '重新檢測', 'Detect again'],
  'settings.speech.probe': ['连接检测', '連線檢測', 'Test connection'],
  'settings.speech.preview': ['试听', '試聽', 'Preview'],
  'settings.speech.saving': ['保存中…', '儲存中…', 'Saving…'],
  'settings.speech.saveConfig': ['保存配置', '儲存設定', 'Save configuration'],
  'settings.speech.hint': [
    '连接检测与试听使用已保存配置；修改后请先保存。',
    '連線檢測與試聽使用已儲存設定；修改後請先儲存。',
    'Connection checks and previews use the saved configuration; save changes first.',
  ],
  'settings.speech.readAloudHint': [
    '阅读与对话中的「朗读」只朗读清理协议标记后的正文，长文本会自动按句分段合成。',
    '閱讀與對話中的「朗讀」只朗讀清理協定標記後的正文，長文本會自動按句分段合成。',
    '"Read aloud" in reading and chat only reads the body after protocol markers are removed, and long text is split into sentences automatically.',
  ],
  'settings.speech.keyCardTitle': [
    '语音合成 API Key 与凭据',
    '語音合成 API Key 與憑證',
    'Speech synthesis API key & credentials',
  ],
  'settings.speech.keyCardDesc': [
    '未配置时沿用模型服务的 API Key；专用 Key 只保存在本机凭据文件，不写入 config.toml 或日志。',
    '未設定時沿用模型服務的 API Key；專用 Key 只儲存在本機憑證檔案，不寫入 config.toml 或日誌。',
    'Falls back to the model service API key when unset; a dedicated key is stored only in the local credentials file, not in config.toml or logs.',
  ],
  'settings.speech.keyStatus': [
    '语音合成 API Key：{status}（未配置时沿用模型服务 Key）',
    '語音合成 API Key：{status}（未設定時沿用模型服務 Key）',
    'Speech synthesis API Key: {status} (falls back to the model service key when unset)',
  ],
  'settings.speech.keyAria': ['语音合成 API Key', '語音合成 API Key', 'Speech synthesis API Key'],
  'settings.speech.keyPlaceholder': [
    '留空使用模型服务 API Key，或粘贴专用 Key',
    '留空使用模型服務 API Key，或貼上專用 Key',
    'Leave empty to use the model service API key, or paste a dedicated key',
  ],
  'settings.speech.keyHint': [
    '保存后立即用于语音合成；清除后恢复沿用模型服务 Key。',
    '儲存後立即用於語音合成；清除後恢復沿用模型服務 Key。',
    'Used for speech synthesis immediately after saving; clearing falls back to the model service key again.',
  ],
  'settings.speech.discoverFound': [
    '已发现 {count} 个语音模型（共 {total} 个模型）',
    '已發現 {count} 個語音模型（共 {total} 個模型）',
    'Found {count} speech model ({total} models in total)|Found {count} speech models ({total} models in total)',
  ],
  'settings.speech.discoverNone': [
    '服务返回了 {count} 个模型，但没有匹配到语音模型',
    '服務回傳了 {count} 個模型，但沒有符合的語音模型',
    'The service returned {count} model, but none matched a speech model|The service returned {count} models, but none matched a speech model',
  ],
  'settings.speech.discoverFailed': ['模型发现失败', '模型發現失敗', 'Failed to discover models'],
  'settings.speech.probeOk': [
    '连接正常，将使用模型：{model}',
    '連線正常，將使用模型：{model}',
    'Connection OK. Using model: {model}',
  ],
  'settings.speech.probeFailed': ['连接检测失败', '連線檢測失敗', 'Connection check failed'],
  'settings.speech.previewText': [
    '你好，这是砚的语音试听。',
    '你好，這是硯的語音試聽。',
    'Hello, this is a Touchstone speech preview.',
  ],
  'settings.speech.previewOk': [
    '试听已播放（{format}，{mediaType}）',
    '試聽已播放（{format}，{mediaType}）',
    'Preview played ({format}, {mediaType})',
  ],
  'settings.speech.previewFailed': ['试听失败', '試聽失敗', 'Preview failed'],
  'settings.speech.loadingConfig': ['正在读取配置…', '正在讀取設定…', 'Loading configuration…'],
  'settings.speech.noConfig': [
    '当前环境不支持读写 config.toml',
    '目前環境不支援讀寫 config.toml',
    'This environment cannot read or write config.toml',
  ],
  'settings.speech.sttTitle': [
    '语音输入（语音转文字）',
    '語音輸入（語音轉文字）',
    'Speech input (speech to text)',
  ],
  'settings.speech.sttDesc': [
    'OpenAI 兼容的本地或自定义语音转写服务；点击麦克风才开始录音，停止后上传转写，单次最长 120 秒 / 25 MB。',
    '相容 OpenAI 的本機或自訂語音轉寫服務；點擊麥克風才開始錄音，停止後上傳轉寫，單次最長 120 秒 / 25 MB。',
    'OpenAI-compatible local or custom transcription service; recording starts only after clicking the microphone and uploads when stopped, up to 120 seconds / 25 MB per request.',
  ],
  'settings.speech.sttUrlLabel': [
    '转写服务地址（留空依次跟随语音合成、模型服务地址）',
    '轉寫服務位址（留空依序跟隨語音合成、模型服務位址）',
    'Transcription service URL (leave empty to follow the speech, then model service URL)',
  ],
  'settings.speech.sttUrlAria': [
    '语音转写服务地址',
    '語音轉寫服務位址',
    'Speech transcription service URL',
  ],
  'settings.speech.sttUrlPlaceholder': [
    '例如 http://127.0.0.1:8000',
    '例如 http://127.0.0.1:8000',
    'e.g. http://127.0.0.1:8000',
  ],
  'settings.speech.sttModelLabel': [
    '语音转写模型（自动发现）',
    '語音轉寫模型（自動發現）',
    'Transcription model (auto-discovered)',
  ],
  'settings.speech.sttModelAria': ['语音转写模型', '語音轉寫模型', 'Speech transcription model'],
  'settings.speech.sttModelAuto': [
    '自动选择（首个可用转写模型）',
    '自動選擇（首個可用轉寫模型）',
    'Auto (first available transcription model)',
  ],
  'settings.speech.sttRedetect': ['重新检测', '重新檢測', 'Detect again'],
  'settings.speech.sttProbe': ['连接检测', '連線檢測', 'Test connection'],
  'settings.speech.sttSaving': ['保存中…', '儲存中…', 'Saving…'],
  'settings.speech.sttSaveConfig': ['保存配置', '儲存設定', 'Save configuration'],
  'settings.speech.sttHint': [
    '连接检测只读取模型列表，不发送音频、不消耗转写额度；修改后请先保存。录音入口在对话输入框左下角与笔记工具栏，首次点击会请求麦克风权限。',
    '連線檢測只讀取模型清單，不傳送音訊、不消耗轉寫額度；修改後請先儲存。錄音入口在對話輸入框左下角與筆記工具列，首次點擊會請求麥克風權限。',
    'The connection check only lists models; it sends no audio and uses no transcription quota. Save changes first. Recording is available at the bottom-left of the chat composer and in the note toolbar; the first click asks for microphone permission.',
  ],
  'settings.speech.sttKeyCardTitle': [
    '语音转写 API Key 与凭据',
    '語音轉寫 API Key 與憑證',
    'Transcription API key & credentials',
  ],
  'settings.speech.sttKeyCardDesc': [
    '未配置时沿用语音合成或模型服务的 API Key；专用 Key 只保存在本机凭据文件，不写入 config.toml 或日志。',
    '未設定時沿用語音合成或模型服務的 API Key；專用 Key 只儲存在本機憑證檔案，不寫入 config.toml 或日誌。',
    'Falls back to the speech or model service API key when unset; a dedicated key is stored only in the local credentials file, not in config.toml or logs.',
  ],
  'settings.speech.sttKeyHint': [
    '保存后立即用于语音转写；清除后恢复沿用语音合成或模型服务 Key。',
    '儲存後立即用於語音轉寫；清除後恢復沿用語音合成或模型服務 Key。',
    'Used for transcription immediately after saving; clearing falls back to the speech or model service key again.',
  ],
  'settings.speech.sttKeyStatus': [
    '语音转写 API Key：{status}（未配置时沿用语音合成/模型服务 Key）',
    '語音轉寫 API Key：{status}（未設定時沿用語音合成/模型服務 Key）',
    'Speech transcription API Key: {status} (falls back to the speech/model service key when unset)',
  ],
  'settings.speech.sttKeyAria': [
    '语音转写 API Key',
    '語音轉寫 API Key',
    'Speech transcription API Key',
  ],
  'settings.speech.sttKeyPlaceholder': [
    '留空沿用语音合成/模型服务 API Key，或粘贴专用 Key',
    '留空沿用語音合成/模型服務 API Key，或貼上專用 Key',
    'Leave empty to use the speech/model service API key, or paste a dedicated key',
  ],
  'settings.speech.sttDiscoverFound': [
    '已发现 {count} 个转写模型（共 {total} 个模型）',
    '已發現 {count} 個轉寫模型（共 {total} 個模型）',
    'Found {count} transcription model ({total} models in total)|Found {count} transcription models ({total} models in total)',
  ],
  'settings.speech.sttDiscoverNone': [
    '服务返回了 {count} 个模型，但没有匹配到转写模型（whisper/transcribe/asr 等）',
    '服務回傳了 {count} 個模型，但沒有符合的轉寫模型（whisper/transcribe/asr 等）',
    'The service returned {count} model, but none matched a transcription model (whisper/transcribe/asr, etc.)|The service returned {count} models, but none matched a transcription model (whisper/transcribe/asr, etc.)',
  ],
  'settings.speech.sttDiscoverFailed': [
    '转写模型发现失败',
    '轉寫模型發現失敗',
    'Failed to discover transcription models',
  ],
  'settings.speech.sttProbeOk': [
    '连接正常，将使用转写模型：{model}',
    '連線正常，將使用轉寫模型：{model}',
    'Connection OK. Using transcription model: {model}',
  ],
  'settings.speech.sttProbeFailed': [
    '转写连接检测失败',
    '轉寫連線檢測失敗',
    'Transcription connection check failed',
  ],
  'settings.speech.tabsAria': ['语音设置分类', '語音設定分類', 'Speech settings sections'],
  'settings.speech.tab.tts': ['朗读合成', '朗讀合成', 'Read aloud'],
  'settings.speech.tab.stt': ['语音输入', '語音輸入', 'Voice input'],
} as const satisfies MessageCatalog;

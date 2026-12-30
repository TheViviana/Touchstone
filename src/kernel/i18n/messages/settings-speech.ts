import type { MessageCatalog } from '../types';

/** 语音合成与语音输入面板。 */
export const settingsSpeechMessages = {
  'settings.speech.ttsTitle': [
    '语音合成（朗读）',
    '語音合成（朗讀）',
    'Speech synthesis (read aloud)',
  ],
  'settings.speech.ttsDesc': [
    '兼容 OpenAI 语音接口（/v1/models、/v1/audio/speech）的本地或自定义服务；试听只在点击按钮时发送请求，不依赖系统原生语音。',
    '相容 OpenAI 語音介面（/v1/models、/v1/audio/speech）的本機或自訂服務；試聽只在點擊按鈕時傳送請求，不依賴系統原生語音。',
    'Local or custom service compatible with the OpenAI speech API (/v1/models, /v1/audio/speech). The preview only sends a request when you click the button and does not rely on system voices.',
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
    '模型（从 /v1/models 自动发现）',
    '模型（從 /v1/models 自動發現）',
    'Model (auto-discovered from /v1/models)',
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
    '检测与试听使用已保存的配置；修改地址或模型后请先点「保存配置」。阅读与对话中的「朗读」只朗读清理协议标记后的正文，长文本会自动按句分段合成。',
    '檢測與試聽使用已儲存的設定；修改位址或模型後請先點「儲存設定」。閱讀與對話中的「朗讀」只朗讀清理協定標記後的正文，長文本會自動按句分段合成。',
    'Connection checks and previews use the saved configuration. After changing the URL or model, click "Save configuration" first. "Read aloud" in reading and chat only reads the body after protocol markers are removed, and long text is split into sentences automatically.',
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
    'Key 只保存在本机凭据文件中，不写入 config.toml、不进入日志、不回显。',
    'Key 只儲存在本機憑證檔案中，不寫入 config.toml、不進入日誌、不回顯。',
    'The key is stored only in the local credentials file; it is not written to config.toml, logged, or echoed.',
  ],
  'settings.speech.clear': ['清除', '清除', 'Clear'],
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
    '兼容 OpenAI 语音转写接口（/v1/models、/v1/audio/transcriptions）的本地或自定义服务；点击麦克风才开始录音，停止后上传转写，单次最长 120 秒 / 25 MB，不依赖系统听写。',
    '相容 OpenAI 語音轉寫介面（/v1/models、/v1/audio/transcriptions）的本機或自訂服務；點擊麥克風才開始錄音，停止後上傳轉寫，單次最長 120 秒 / 25 MB，不依賴系統聽寫。',
    'Local or custom service compatible with the OpenAI transcription API (/v1/models, /v1/audio/transcriptions). Recording starts only after you click the microphone, then uploads for transcription when stopped; up to 120 seconds / 25 MB per request, without relying on system dictation.',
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
    '转写模型（从 /v1/models 自动发现）',
    '轉寫模型（從 /v1/models 自動發現）',
    'Transcription model (auto-discovered from /v1/models)',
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
    '检测只读取 /v1/models，不发送音频、不消耗转写额度；修改地址或模型后请先点「保存配置」。录音入口在对话输入框左下角与笔记工具栏；首次点击会请求麦克风权限。',
    '檢測只讀取 /v1/models，不傳送音訊、不消耗轉寫額度；修改位址或模型後請先點「儲存設定」。錄音入口在對話輸入框左下角與筆記工具列；首次點擊會請求麥克風權限。',
    'The check only reads /v1/models; it sends no audio and uses no transcription quota. After changing the URL or model, click "Save configuration" first. Recording is available at the bottom-left of the chat composer and in the note toolbar; the first click asks for microphone permission.',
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
} as const satisfies MessageCatalog;

import type { MessageCatalog } from '../types';

/** dictation/*、speech/* 的界面/运行时文案（麦克风权限、录音、朗读状态、试听错误等）。 */
export const runtimeMessages = {
  'runtime.dictation.readFailed': [
    '读取录音数据失败',
    '讀取錄音資料失敗',
    'Failed to read the recording data',
  ],
  'runtime.dictation.mic.denied': [
    '麦克风权限被拒绝：请在系统「隐私与安全性 → 麦克风」中允许砚访问，然后重试',
    '麥克風權限被拒絕：請在系統「隱私與安全性 → 麥克風」中允許硯存取，然後重試',
    'Microphone permission denied: allow Touchstone access in System Settings → Privacy & Security → Microphone, then try again',
  ],
  'runtime.dictation.mic.notFound': [
    '未检测到可用的麦克风设备',
    '未偵測到可用的麥克風裝置',
    'No microphone device detected',
  ],
  'runtime.dictation.mic.busy': [
    '麦克风被其他应用占用或无法启动，请关闭占用后重试',
    '麥克風被其他應用程式佔用或無法啟動，請關閉佔用後重試',
    'The microphone is in use by another app or could not start. Free it and try again',
  ],
  'runtime.dictation.mic.unsupported': [
    '当前环境不支持麦克风录音',
    '目前環境不支援麥克風錄音',
    'Microphone recording is not supported in this environment',
  ],
  'runtime.dictation.mic.startFailed': [
    '无法开始录音',
    '無法開始錄音',
    'Unable to start recording',
  ],
  'runtime.dictation.unsupported.context': [
    '当前环境不支持麦克风录音（需要桌面 WebView 或安全上下文）',
    '目前環境不支援麥克風錄音（需要桌面 WebView 或安全上下文）',
    'Microphone recording is not supported in this environment (requires the desktop WebView or a secure context)',
  ],
  'runtime.dictation.unsupported.encoder': [
    '当前环境不支持录音编码（MediaRecorder 不可用）',
    '目前環境不支援錄音編碼（MediaRecorder 不可用）',
    'Recording encoding is not supported in this environment (MediaRecorder is unavailable)',
  ],
  'runtime.dictation.notConfigured': [
    '语音转写服务未接入：请在「设置 → 语音」中配置语音转写',
    '語音轉寫服務未接入：請在「設定 → 語音」中設定語音轉寫',
    'Speech transcription service is not connected: configure speech transcription in Settings → Speech',
  ],
  'runtime.dictation.status.starting': [
    '正在请求麦克风权限…',
    '正在請求麥克風權限…',
    'Requesting microphone permission…',
  ],
  'runtime.dictation.status.recording': ['正在录音…', '正在錄音…', 'Recording…'],
  'runtime.dictation.status.transcribing': ['正在转写…', '正在轉寫…', 'Transcribing…'],
  'runtime.dictation.status.requesting': [
    '请求麦克风权限…',
    '請求麥克風權限…',
    'Requesting microphone permission…',
  ],
  'runtime.dictation.failed': ['转写失败', '轉寫失敗', 'Transcription failed'],
  'runtime.dictation.errorFallback': ['语音输入失败', '語音輸入失敗', 'Speech input failed'],
  'runtime.dictation.stopAria': [
    '停止录音并转写',
    '停止錄音並轉寫',
    'Stop recording and transcribe',
  ],
  'runtime.dictation.recordingTitle': [
    '正在录音 {elapsed}，点击停止并转写',
    '正在錄音 {elapsed}，點擊停止並轉寫',
    'Recording {elapsed}; click to stop and transcribe',
  ],
  'runtime.dictation.stopAndTranscribe': ['停止并转写', '停止並轉寫', 'Stop and transcribe'],
  'runtime.dictation.cancelRecording': ['取消录音', '取消錄音', 'Cancel recording'],
  'runtime.dictation.cancelRecordingTitle': [
    '取消并丢弃这段录音',
    '取消並丟棄這段錄音',
    'Cancel and discard this recording',
  ],
  'runtime.dictation.cancel': ['取消', '取消', 'Cancel'],
  'runtime.dictation.inputAria': ['语音输入', '語音輸入', 'Voice input'],
  'runtime.dictation.inputTitle': [
    '语音输入：点击开始录音，再点停止并转写',
    '語音輸入：點擊開始錄音，再點停止並轉寫',
    'Voice input: click to start recording, then click stop and transcribe',
  ],
  'runtime.dictation.transcribe': ['语音转写', '語音轉寫', 'Speech transcription'],

  'runtime.speech.stopped': ['播放已停止', '播放已停止', 'Playback stopped'],
  'runtime.speech.unsupported': [
    '当前环境不支持音频播放',
    '目前環境不支援音訊播放',
    'Audio playback is not supported in this environment',
  ],
  'runtime.speech.formatError': [
    '音频播放失败：格式不受支持或输出格式不匹配',
    '音訊播放失敗：格式不受支援或輸出格式不符',
    'Audio playback failed: unsupported format or output format mismatch',
  ],
  'runtime.speech.playRejected': [
    '音频播放失败：浏览器拒绝了播放',
    '音訊播放失敗：瀏覽器拒絕了播放',
    'Audio playback failed: the browser blocked playback',
  ],
  'runtime.speech.empty': [
    '没有可朗读的内容',
    '沒有可朗讀的內容',
    'There is no content to read aloud',
  ],
  'runtime.speech.notConfigured': [
    '语音服务未接入：请在「设置 → 语音」中配置语音合成服务',
    '語音服務未接入：請在「設定 → 語音」中設定語音合成服務',
    'Speech service is not connected: configure a speech synthesis service in Settings → Speech',
  ],
  'runtime.speech.progress': [
    '（{index}/{total} 段）',
    '（{index}/{total} 段）',
    ' (segment {index}/{total})',
  ],
  'runtime.speech.synthesizing': [
    '正在合成语音{progress}…',
    '正在合成語音{progress}…',
    'Synthesizing speech{progress}…',
  ],
  'runtime.speech.playing': [
    '正在朗读{progress}…',
    '正在朗讀{progress}…',
    'Reading aloud{progress}…',
  ],
  'runtime.speech.failed': ['朗读失败', '朗讀失敗', 'Read-aloud failed'],
} as const satisfies MessageCatalog;

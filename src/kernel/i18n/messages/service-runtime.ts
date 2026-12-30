import type { MessageCatalog } from '../types';

/** 服务动态展示文案：语音合成/转写。 */
export const serviceRuntimeMessages = {
  'service.runtime.speech.textEmpty': ['朗读文本为空', '朗讀文本為空', 'Read-aloud text is empty'],
  'service.runtime.speech.textTooLong': [
    '单段朗读文本超过 {max} 字，请等待自动分块或缩短选中内容',
    '單段朗讀文本超過 {max} 字，請等待自動分塊或縮短選取內容',
    'A single speech segment exceeds {max} characters; wait for automatic chunking or shorten the selected text',
  ],
  'service.runtime.stt.audioEmpty': [
    '录音为空，无法转写',
    '錄音為空，無法轉寫',
    'The recording is empty and cannot be transcribed',
  ],
  'service.runtime.stt.audioTooLarge': [
    '录音超过单次转写上限 {max} MB，请缩短录音后重试',
    '錄音超過單次轉寫上限 {max} MB，請縮短錄音後重試',
    'The recording exceeds the per-request transcription limit of {max} MB; shorten the recording and try again',
  ],
} as const satisfies MessageCatalog;

/** 语音朗读文本处理：按句/段边界切块，避免单次 TTS 请求超过接口文本上限。 */
export const SPEECH_MAX_CHARS = 1200;

/** 把任意长度的文本切成不超过 maxChars 的块；纯空白返回空数组。 */
export function splitSpeechText(text: string, maxChars: number = SPEECH_MAX_CHARS): string[] {
  const limit = Math.max(1, Math.floor(maxChars));
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (normalized === '') return [];
  const chunks: string[] = [];
  let current = '';

  const pushCurrent = (): void => {
    const trimmed = current.trim();
    if (trimmed !== '') chunks.push(trimmed);
    current = '';
  };

  // 先按段落和句末标点切句，超长句再无标点硬切。
  const sentences = normalized.split(/(?<=[。！？!?；;.\n])/);
  for (const sentence of sentences) {
    const piece = sentence;
    if (piece.trim() === '') {
      if (current !== '' && current.length + piece.length <= limit) current += piece;
      continue;
    }
    if (current.length + piece.length <= limit) {
      current += piece;
      continue;
    }
    pushCurrent();
    if (piece.length <= limit) {
      current = piece;
      continue;
    }
    let start = 0;
    while (start < piece.length) {
      const slice = piece.slice(start, start + limit);
      if (current.length + slice.length <= limit) {
        current += slice;
      } else {
        pushCurrent();
        current = slice;
      }
      if (current.length >= limit) pushCurrent();
      start += limit;
    }
  }
  pushCurrent();
  return chunks;
}

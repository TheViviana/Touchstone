/** 媒体响应的字节工具：base64 解码、按魔数/响应头判断图片与音频类型。 */

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47];
const JPEG_SIG = [0xff, 0xd8, 0xff];
const GIF_SIG = [0x47, 0x49, 0x46];
const WEBP_SIG = [0x52, 0x49, 0x46, 0x46];
const AVIF_SIG = [0x66, 0x74, 0x79, 0x70];

export function decodeBase64(value: string): Uint8Array {
  const cleaned = value.replace(/^data:[^;,]+;base64,/i, '').replace(/\s+/g, '');
  if (cleaned === '') return new Uint8Array();
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** 标准 base64 编码：分块拼接二进制串后交给 btoa，避免大数组展开爆栈。 */
export function encodeBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  let binary = '';
  const chunk = 0x2000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    const slice = bytes.subarray(offset, Math.min(offset + chunk, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

/** 图片类型：优先可信的响应头，其次按文件魔数判断，最后回退 png。 */
export function detectImageType(
  bytes: Uint8Array,
  contentType?: string,
): { mediaType: string; extension: string } {
  const normalized = (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (normalized === 'image/png') return { mediaType: 'image/png', extension: 'png' };
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') {
    return { mediaType: 'image/jpeg', extension: 'jpg' };
  }
  if (normalized === 'image/webp') return { mediaType: 'image/webp', extension: 'webp' };
  if (normalized === 'image/gif') return { mediaType: 'image/gif', extension: 'gif' };
  if (normalized === 'image/avif') return { mediaType: 'image/avif', extension: 'avif' };
  if (normalized === 'image/svg+xml') return { mediaType: 'image/svg+xml', extension: 'svg' };
  if (startsWith(bytes, PNG_SIG)) return { mediaType: 'image/png', extension: 'png' };
  if (startsWith(bytes, JPEG_SIG)) return { mediaType: 'image/jpeg', extension: 'jpg' };
  if (startsWith(bytes, GIF_SIG)) return { mediaType: 'image/gif', extension: 'gif' };
  if (startsWith(bytes, AVIF_SIG, 4)) return { mediaType: 'image/avif', extension: 'avif' };
  if (startsWith(bytes, WEBP_SIG) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
    return { mediaType: 'image/webp', extension: 'webp' };
  }
  return { mediaType: 'image/png', extension: 'png' };
}

const AUDIO_BY_FORMAT: Record<string, { mediaType: string; extension: string }> = {
  mp3: { mediaType: 'audio/mpeg', extension: 'mp3' },
  wav: { mediaType: 'audio/wav', extension: 'wav' },
  opus: { mediaType: 'audio/ogg', extension: 'opus' },
  aac: { mediaType: 'audio/aac', extension: 'aac' },
  flac: { mediaType: 'audio/flac', extension: 'flac' },
  pcm: { mediaType: 'audio/pcm', extension: 'pcm' },
};

/** 音频类型：响应头带 audio/* 时采用，否则按请求的输出格式推断。 */
export function audioMediaType(format: string, contentType?: string): string {
  const header = (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (header.startsWith('audio/')) return header;
  return AUDIO_BY_FORMAT[format.toLowerCase()]?.mediaType ?? 'audio/mpeg';
}

import { expect, test } from 'vitest';
import { audioMediaType, decodeBase64, detectImageType, encodeBase64 } from './media-encode';

test('decodeBase64 支持 data URL 前缀、空白与空串', () => {
  expect([...decodeBase64('aGVsbG8=')]).toEqual([104, 101, 108, 108, 111]);
  expect([...decodeBase64('data:image/png;base64,aGk=\n')]).toEqual([104, 105]);
  expect(decodeBase64('   ')).toHaveLength(0);
});

test('detectImageType 优先响应头，其次按魔数，最后回退 png', () => {
  expect(detectImageType(new Uint8Array(), 'image/jpeg; charset=x')).toEqual({
    mediaType: 'image/jpeg',
    extension: 'jpg',
  });
  expect(detectImageType(new Uint8Array(), 'image/jpg')).toEqual({
    mediaType: 'image/jpeg',
    extension: 'jpg',
  });
  expect(detectImageType(new Uint8Array(), 'image/webp').extension).toBe('webp');
  expect(detectImageType(new Uint8Array(), 'image/gif').extension).toBe('gif');
  expect(detectImageType(new Uint8Array(), 'image/avif').extension).toBe('avif');
  expect(detectImageType(new Uint8Array(), 'image/svg+xml').extension).toBe('svg');
  expect(detectImageType(new Uint8Array(), 'image/png').extension).toBe('png');
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]);
  expect(detectImageType(png, 'application/octet-stream')).toEqual({
    mediaType: 'image/png',
    extension: 'png',
  });
  expect(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0]))).toEqual({
    mediaType: 'image/jpeg',
    extension: 'jpg',
  });
  expect(detectImageType(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toEqual({
    mediaType: 'image/gif',
    extension: 'gif',
  });
  const avif = new Uint8Array([0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70]);
  expect(detectImageType(avif).extension).toBe('avif');
  const webp = new Uint8Array(12);
  webp.set([0x52, 0x49, 0x46, 0x46], 0);
  webp.set([0x57, 0x45, 0x42, 0x50], 8);
  expect(detectImageType(webp)).toEqual({ mediaType: 'image/webp', extension: 'webp' });
  expect(detectImageType(new Uint8Array([1, 2, 3]), 'text/plain')).toEqual({
    mediaType: 'image/png',
    extension: 'png',
  });
});

test('audioMediaType 响应头为 audio/* 时采用响应头，否则按格式推断', () => {
  expect(audioMediaType('mp3', 'audio/mpeg; charset=binary')).toBe('audio/mpeg');
  expect(audioMediaType('wav', 'application/octet-stream')).toBe('audio/wav');
  expect(audioMediaType('opus')).toBe('audio/ogg');
  expect(audioMediaType('aac')).toBe('audio/aac');
  expect(audioMediaType('flac')).toBe('audio/flac');
  expect(audioMediaType('pcm')).toBe('audio/pcm');
  expect(audioMediaType('unknown')).toBe('audio/mpeg');
});

test('encodeBase64 支持空串、补齐与长数据分块', () => {
  expect(encodeBase64(new Uint8Array())).toBe('');
  expect(encodeBase64(new Uint8Array([102]))).toBe('Zg==');
  expect(encodeBase64(new Uint8Array([102, 111]))).toBe('Zm8=');
  expect(encodeBase64(new Uint8Array([102, 111, 111]))).toBe('Zm9v');
  expect(encodeBase64(new Uint8Array([255, 254, 253]))).toBe('//79');
  const long = new Uint8Array(9000).map((_, index) => index % 256);
  const encoded = encodeBase64(long);
  expect([...decodeBase64(encoded)]).toEqual([...long]);
});

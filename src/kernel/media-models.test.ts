import { expect, test } from 'vitest';
import {
  filterImageModels,
  filterSpeechModels,
  filterTranscribeModels,
  pickMediaModel,
} from './media-models';

test('图像模型过滤：保留图像模型并排除嵌入/重排/语音', () => {
  const models = [
    'gpt-4o',
    'dall-e-3',
    'flux-1-schnell',
    'stable-diffusion-xl',
    'tts-1',
    'text-embedding-3-large',
    'bge-reranker-v2-m3',
    'qwen-image',
    '  dall-e-3  ',
    '',
    'whisper-1',
    'seedream-3',
  ];
  expect(filterImageModels(models)).toEqual([
    'dall-e-3',
    'flux-1-schnell',
    'stable-diffusion-xl',
    'qwen-image',
    'seedream-3',
  ]);
});

test('语音模型过滤：保留 TTS 类并排除图像/嵌入', () => {
  const models = [
    'gpt-4o',
    'tts-1',
    'tts-1-hd',
    'cosyvoice-2',
    'gpt-4o-audio-preview',
    'whisper-1',
    'flux-1',
    'kokoro',
    'tts-1',
    ' ',
  ];
  expect(filterSpeechModels(models)).toEqual(['tts-1', 'tts-1-hd', 'cosyvoice-2', 'kokoro']);
});

test('模型选择：配置值优先，否则取过滤后的第一个', () => {
  expect(pickMediaModel(['dall-e-3', 'flux-1'], 'flux-1', 'image')).toBe('flux-1');
  expect(pickMediaModel(['dall-e-3', 'flux-1'], 'missing', 'image')).toBe('dall-e-3');
  expect(pickMediaModel(['gpt-4o'], '', 'image')).toBe('');
  // 服务列表只有一个自定义命名模型时，配置过的模型名仍可用。
  expect(pickMediaModel(['my-custom', 'gpt-4o'], 'my-custom', 'speech')).toBe('my-custom');
  expect(pickMediaModel(['my-custom', 'gpt-4o'], '', 'speech')).toBe('');
  expect(pickMediaModel(['tts-1'], undefined, 'speech')).toBe('tts-1');
});

test('转写模型过滤：保留 whisper/transcribe/asr，排除 TTS/图像/嵌入', () => {
  const models = [
    'gpt-4o',
    'whisper-1',
    'whisper-large-v3-turbo',
    'openai/whisper-small',
    'faster-whisper',
    'parakeet-tdt-0.6b',
    'sensevoice-small',
    'funasr-paraformer',
    'gpt-4o-transcribe',
    'speech-to-text-1',
    'asr-model',
    'stt-custom',
    'tts-1',
    'cosyvoice-2',
    'dall-e-3',
    'qwen-image',
    'text-embedding-3',
    'rerank-model',
    'ocr-v2',
    ' whisper-1 ',
    '',
  ];
  expect(filterTranscribeModels(models)).toEqual([
    'whisper-1',
    'whisper-large-v3-turbo',
    'openai/whisper-small',
    'faster-whisper',
    'parakeet-tdt-0.6b',
    'sensevoice-small',
    'funasr-paraformer',
    'gpt-4o-transcribe',
    'speech-to-text-1',
    'asr-model',
    'stt-custom',
  ]);
});

test('模型选择支持 transcribe 类型', () => {
  expect(pickMediaModel(['tts-1', 'whisper-1', 'whisper-2'], 'whisper-2', 'transcribe')).toBe(
    'whisper-2',
  );
  expect(pickMediaModel(['tts-1', 'whisper-1'], 'missing', 'transcribe')).toBe('whisper-1');
  expect(pickMediaModel(['gpt-4o'], 'my-stt', 'transcribe')).toBe('');
  expect(pickMediaModel(['my-stt', 'gpt-4o'], 'my-stt', 'transcribe')).toBe('my-stt');
});

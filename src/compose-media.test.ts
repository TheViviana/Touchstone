import { expect, test, vi } from 'vitest';
import { createMediaServices } from './compose-media';

test('浏览器预览分支装配图像与语音服务，走 fetch 传输', async () => {
  const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/v1/models')) {
      return new Response(JSON.stringify({ data: [{ id: 'dall-e-3' }, { id: 'tts-1' }] }), {
        status: 200,
      });
    }
    return new Response('{}', { status: 404 });
  });
  try {
    const { image, speech } = createMediaServices({
      isTauri: false,
      invoke: vi.fn(),
      llmUrl: 'http://127.0.0.1:8000',
      attachments: { save: vi.fn(async () => 'attachments/a.png') },
    });
    expect(await image.listModels()).toEqual(['dall-e-3', 'tts-1']);
    expect(await speech.listModels()).toEqual(['dall-e-3', 'tts-1']);
    await expect(image.probe()).resolves.toMatchObject({ model: 'dall-e-3' });
    await expect(speech.probe()).resolves.toMatchObject({ model: 'tts-1' });
  } finally {
    fetcher.mockRestore();
  }
});

test('Tauri 分支装配图像与语音服务，经 Rust 命令读取模型与生成', async () => {
  const invoke = vi.fn(async (command: string) => {
    if (command === 'image_models' || command === 'tts_models') {
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [{ id: 'dall-e-3' }, { id: 'tts-1' }] }),
      };
    }
    if (command === 'image_generate') {
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [{ b64_json: btoa('\x89PNG') }] }),
      };
    }
    if (command === 'tts_speech') {
      return { status: 200, contentType: 'audio/mpeg', body_base64: 'AQID' };
    }
    return null;
  });
  const save = vi.fn(async () => 'attachments/a.png');
  const { image, speech } = createMediaServices({
    isTauri: true,
    invoke: invoke as never,
    llmUrl: 'http://127.0.0.1:8000',
    attachments: { save },
    config: {
      load: vi.fn(
        async () =>
          ({
            imageSize: '512x512',
            imageCount: 1,
            imageModel: '',
            ttsModel: '',
            ttsVoice: 'alloy',
            ttsSpeed: 1,
            ttsFormat: 'mp3',
          }) as never,
      ),
      save: vi.fn(async (v) => v),
    },
  });
  const generated = await image.generate({ prompt: '猫' });
  expect(generated.images).toHaveLength(1);
  expect(await image.save(generated.images[0]!)).toBe('attachments/a.png');
  const audio = await speech.synthesize({ text: '嗨' });
  expect(audio.format).toBe('mp3');
  expect(invoke).toHaveBeenCalledWith(
    'image_generate',
    expect.objectContaining({ requestId: expect.any(String) }),
  );
});

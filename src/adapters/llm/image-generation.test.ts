import type { ImageTransport } from '@ports';
import { expect, test, vi } from 'vitest';
import { createOpenAiImageAdapter } from './image-generation';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const PNG_B64 = btoa(String.fromCharCode(...PNG_BYTES));

function transport(overrides: Partial<ImageTransport> = {}): ImageTransport {
  return {
    models: vi.fn(async () => ({
      status: 200,
      contentType: 'application/json',
      text: JSON.stringify({
        data: [{ id: 'gpt-4o' }, { id: 'dall-e-3' }, { id: 'image-gen-x' }],
      }),
    })),
    generate: vi.fn(async () => ({
      status: 200,
      contentType: 'application/json',
      text: JSON.stringify({ data: [{ b64_json: PNG_B64, revised_prompt: 'rev' }] }),
    })),
    fetchImage: vi.fn(async () => ({
      status: 200,
      contentType: 'image/jpeg',
      bytes: new Uint8Array([0xff, 0xd8, 0xff]),
    })),
    ...overrides,
  };
}

test('listModels 与 probe 从自动发现里挑图像模型，支持已验证的指定模型', async () => {
  const adapter = createOpenAiImageAdapter({ transport: transport() });
  expect(await adapter.listModels()).toEqual(['gpt-4o', 'dall-e-3', 'image-gen-x']);
  expect(await adapter.probe()).toEqual({
    model: 'dall-e-3',
    models: ['dall-e-3', 'image-gen-x'],
  });
  expect(await adapter.probe('image-gen-x')).toEqual({
    model: 'image-gen-x',
    models: ['gpt-4o', 'dall-e-3', 'image-gen-x'],
  });
  await expect(adapter.probe('missing')).rejects.toThrow('do not include "missing"');
});

test('probe 未发现图像模型时给出可操作错误', async () => {
  const adapter = createOpenAiImageAdapter({
    transport: transport({
      models: vi.fn(async () => ({
        status: 200,
        contentType: '',
        text: '{"data":[{"id":"llm-a"}]}',
      })),
    }),
  });
  await expect(adapter.probe()).rejects.toThrow('No image model found in the service model list');
  await expect(adapter.generate({ prompt: '猫' })).rejects.toThrow(
    'No image model found in the service model list',
  );
});

test('generate 支持 b64_json 返回，请求体带 model/prompt/n/size，数量裁剪到 1–4', async () => {
  const t = transport();
  const adapter = createOpenAiImageAdapter({ transport: t });
  const out = await adapter.generate({ prompt: '一只猫', size: '512x512', count: 9 });
  expect(out.model).toBe('dall-e-3');
  expect(out.images).toHaveLength(1);
  expect(out.images[0]!.mediaType).toBe('image/png');
  expect(out.images[0]!.revisedPrompt).toBe('rev');
  expect(JSON.parse((t.generate as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string)).toEqual({
    model: 'dall-e-3',
    prompt: '一只猫',
    n: 4,
    size: '512x512',
  });
});

test('generate 支持 URL 返回（带响应头类型）与混合返回', async () => {
  const t = transport({
    generate: vi.fn(async () => ({
      status: 200,
      contentType: 'application/json',
      text: JSON.stringify({
        data: [{ url: 'http://127.0.0.1:8000/files/a.png' }, { b64_json: PNG_B64 }, { url: '' }],
      }),
    })),
  });
  const adapter = createOpenAiImageAdapter({ transport: t });
  const out = await adapter.generate({ prompt: '猫', model: 'explicit-model' });
  expect(out.model).toBe('explicit-model');
  expect(out.images).toHaveLength(2);
  expect(out.images[0]).toMatchObject({ mediaType: 'image/jpeg', extension: 'jpg' });
  expect(t.fetchImage).toHaveBeenCalledWith('http://127.0.0.1:8000/files/a.png', undefined);
});

test('generate 处理 401/404/507/429/5xx、非 JSON、缺 data、空 data、下载失败与非法 base64', async () => {
  for (const [status, text] of [
    [401, 'authentication failed'],
    [404, '404'],
    [429, '429'],
    [507, '507'],
    [500, 'temporarily unavailable'],
  ] as const) {
    const adapter = createOpenAiImageAdapter({
      transport: transport({
        generate: vi.fn(async () => ({ status, contentType: '', text: '{}' })),
      }),
    });
    await expect(adapter.generate({ prompt: '猫', model: 'm' })).rejects.toThrow(text);
  }
  const nonJson = createOpenAiImageAdapter({
    transport: transport({
      generate: vi.fn(async () => ({ status: 200, contentType: '', text: '<html>' })),
    }),
  });
  await expect(nonJson.generate({ prompt: '猫' })).rejects.toThrow('unexpected response');

  const noData = createOpenAiImageAdapter({
    transport: transport({
      generate: vi.fn(async () => ({ status: 200, contentType: '', text: '{"data":{}}' })),
    }),
  });
  await expect(noData.generate({ prompt: '猫' })).rejects.toThrow('missing data array');

  const empty = createOpenAiImageAdapter({
    transport: transport({
      generate: vi.fn(async () => ({
        status: 200,
        contentType: '',
        text: JSON.stringify({ data: [{ b64_json: '   ' }, { url: '' }] }),
      })),
    }),
  });
  await expect(empty.generate({ prompt: '猫' })).rejects.toThrow('returned no image data');

  const badFetch = createOpenAiImageAdapter({
    transport: transport({
      generate: vi.fn(async () => ({
        status: 200,
        contentType: '',
        text: JSON.stringify({ data: [{ url: 'http://x/404' }] }),
      })),
      fetchImage: vi.fn(async () => ({ status: 404, contentType: '', bytes: new Uint8Array() })),
    }),
  });
  await expect(badFetch.generate({ prompt: '猫' })).rejects.toThrow(
    'Failed to download the generated image (404)',
  );

  const badB64 = createOpenAiImageAdapter({
    transport: transport({
      generate: vi.fn(async () => ({
        status: 200,
        contentType: '',
        text: JSON.stringify({ data: [{ b64_json: '***' }] }),
      })),
    }),
  });
  await expect(badB64.generate({ prompt: '猫' })).rejects.toThrow('could not be decoded');

  const emptyFetch = createOpenAiImageAdapter({
    transport: transport({
      generate: vi.fn(async () => ({
        status: 200,
        contentType: '',
        text: JSON.stringify({ data: [{ url: 'http://x/empty' }] }),
      })),
      fetchImage: vi.fn(async () => ({ status: 200, contentType: '', bytes: new Uint8Array() })),
    }),
  });
  await expect(emptyFetch.generate({ prompt: '猫' })).rejects.toThrow('returned no image data');
});

test('取消信号与超时被映射为明确错误', async () => {
  const controller = new AbortController();
  controller.abort();
  const adapter = createOpenAiImageAdapter({ transport: transport() });
  await expect(adapter.generate({ prompt: '猫', signal: controller.signal })).rejects.toThrow(
    'Cancelled',
  );
  const timeout = createOpenAiImageAdapter({
    transport: transport({
      models: vi.fn(async () => {
        const error = new Error('超时');
        error.name = 'HTTP_TIMEOUT';
        throw error;
      }),
    }),
  });
  await expect(timeout.listModels()).rejects.toThrow('request timed out');
  const modelsFail = createOpenAiImageAdapter({
    transport: transport({
      models: vi.fn(async () => ({ status: 401, contentType: '', text: '' })),
    }),
  });
  await expect(modelsFail.listModels()).rejects.toThrow('authentication failed');
});

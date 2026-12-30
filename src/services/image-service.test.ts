import type { AppConfigValues, ImageGenerationPort, ImageTransport } from '@ports';
import { expect, test, vi } from 'vitest';
import { createOpenAiImageAdapter } from '../adapters/llm/image-generation';
import { createImageService, IMAGE_SIZE_OPTIONS } from './image-service';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]);
const PNG_B64 = btoa(String.fromCharCode(...PNG));

function port(overrides: Partial<ImageGenerationPort> = {}): ImageGenerationPort {
  return {
    listModels: vi.fn(async () => ['dall-e-3', 'gpt-4o']),
    probe: vi.fn(async () => ({ model: 'dall-e-3', models: ['dall-e-3'] })),
    generate: vi.fn(async () => ({
      model: 'dall-e-3',
      images: [{ mediaType: 'image/png', extension: 'png', bytes: PNG, revisedPrompt: 'r' }],
    })),
    ...overrides,
  };
}

function configAccess(values: Partial<AppConfigValues> = {}, fail = false) {
  return {
    load: vi.fn(async () => {
      if (fail) throw new Error('bad config');
      return {
        imageSize: '1024x1536',
        imageCount: 2,
        imageModel: 'img-model',
        ...values,
      } as AppConfigValues;
    }),
  };
}

test('defaults 返回已保存尺寸/数量与可选尺寸列表；无配置用默认值', async () => {
  const service = createImageService({
    port: port(),
    attachments: { save: vi.fn() },
    config: configAccess(),
  });
  expect(await service.defaults()).toEqual({
    size: '1024x1536',
    count: 2,
    sizes: IMAGE_SIZE_OPTIONS,
  });
  const plain = createImageService({ port: port(), attachments: { save: vi.fn() } });
  expect(await plain.defaults()).toEqual({
    size: '1024x1024',
    count: 1,
    sizes: IMAGE_SIZE_OPTIONS,
  });
});

test('defaults 边界：数量裁剪到 1–4，非法值回落，配置读取失败抛 CONFIG_INVALID', async () => {
  const high = createImageService({
    port: port(),
    attachments: { save: vi.fn() },
    config: configAccess({ imageSize: '  ', imageCount: 99 }),
  });
  expect(await high.defaults()).toEqual({ size: '1024x1024', count: 4, sizes: IMAGE_SIZE_OPTIONS });
  const low = createImageService({
    port: port(),
    attachments: { save: vi.fn() },
    config: {
      load: vi.fn(
        async () => ({ imageSize: '', imageCount: Number.NaN }) as unknown as AppConfigValues,
      ),
    },
  });
  expect(await low.defaults()).toEqual({ size: '1024x1024', count: 1, sizes: IMAGE_SIZE_OPTIONS });
  const broken = createImageService({
    port: port(),
    attachments: { save: vi.fn() },
    config: configAccess({}, true),
  });
  await expect(broken.defaults()).rejects.toMatchObject({ code: 'CONFIG_INVALID' });
});

test('listModels 与 probe 透传端口，probe 使用配置的 imageModel（去空白）', async () => {
  const p = port();
  const service = createImageService({
    port: p,
    attachments: { save: vi.fn() },
    config: configAccess(),
  });
  expect(await service.listModels()).toEqual(['dall-e-3', 'gpt-4o']);
  expect(await service.probe()).toEqual({ model: 'dall-e-3', models: ['dall-e-3'] });
  expect(p.probe).toHaveBeenCalledWith('img-model');
  const blank = createImageService({
    port: p,
    attachments: { save: vi.fn() },
    config: configAccess({ imageModel: '   ' }),
  });
  await blank.probe();
  expect(p.probe).toHaveBeenLastCalledWith(undefined);
  const broken = createImageService({
    port: p,
    attachments: { save: vi.fn() },
    config: configAccess({}, true),
  });
  await expect(broken.probe()).rejects.toMatchObject({ code: 'CONFIG_INVALID' });
});

test('generate 校验空提示词、合并默认参数并裁剪数量，保留 signal', async () => {
  const p = port();
  const service = createImageService({
    port: p,
    attachments: { save: vi.fn() },
    config: configAccess(),
  });
  await expect(service.generate({ prompt: '   ' })).rejects.toThrow('请输入图像提示词');
  const controller = new AbortController();
  const out = await service.generate({ prompt: ' 一只猫 ', signal: controller.signal });
  expect(out.model).toBe('dall-e-3');
  expect(out.images[0]).toMatchObject({
    mediaType: 'image/png',
    extension: 'png',
    revisedPrompt: 'r',
  });
  expect(out.images[0]!.id).toMatch(/^img-/);
  expect(p.generate).toHaveBeenCalledWith({
    prompt: '一只猫',
    model: 'img-model',
    size: '1024x1536',
    count: 2,
    signal: controller.signal,
  });
  await service.generate({ prompt: '猫', size: '256x256', count: 0 });
  expect(p.generate).toHaveBeenLastCalledWith(
    expect.objectContaining({ size: '256x256', count: 1 }),
  );
  const plain = createImageService({ port: p, attachments: { save: vi.fn() } });
  vi.mocked(p.generate).mockResolvedValueOnce({
    model: 'm',
    images: [{ mediaType: 'image/jpeg', extension: 'jpg', bytes: PNG }],
  });
  await plain.generate({ prompt: '狗' });
  expect(p.generate).toHaveBeenLastCalledWith({ prompt: '狗', size: '1024x1024', count: 1 });
});

test('generate 透传端口错误，配置损坏时报 CONFIG_INVALID', async () => {
  const p = port({
    generate: vi.fn(async () => {
      throw new Error('image 507');
    }),
  });
  const service = createImageService({ port: p, attachments: { save: vi.fn() } });
  await expect(service.generate({ prompt: '猫' })).rejects.toThrow('image 507');
  const broken = createImageService({
    port: p,
    attachments: { save: vi.fn() },
    config: configAccess({}, true),
  });
  await expect(broken.generate({ prompt: '猫' })).rejects.toMatchObject({ code: 'CONFIG_INVALID' });
});

test('save 写入 attachments（generated.<ext>）并拒绝空内容；markdown 转义 alt', async () => {
  const save = vi.fn(async () => 'attachments/abc.png');
  const service = createImageService({ port: port(), attachments: { save } });
  const preview = { id: 'i1', bytes: PNG, mediaType: 'image/png', extension: 'png' };
  expect(await service.save(preview)).toBe('attachments/abc.png');
  expect(save).toHaveBeenCalledWith({ name: 'generated.png', mediaType: 'image/png', bytes: PNG });
  await expect(service.save({ ...preview, bytes: new Uint8Array() })).rejects.toThrow(
    '图片内容为空',
  );
  expect(service.markdown('attachments/a.png', 'a [b]\n[c]')).toBe('![a b c](attachments/a.png)');
  expect(service.markdown('attachments/a.png', '  ')).toBe('![配图](attachments/a.png)');
});

test('英文 locale：空提示词、空图片与 markdown 兜底 alt 用英文，不传参仍是简体', async () => {
  const service = createImageService({
    port: port(),
    attachments: { save: vi.fn(async () => 'attachments/x.png') },
  });
  await expect(service.generate({ prompt: '  ' }, 'en')).rejects.toThrow('Enter an image prompt');
  await expect(
    service.save(
      { id: 'i1', bytes: new Uint8Array(), mediaType: 'image/png', extension: 'png' },
      'en',
    ),
  ).rejects.toThrow('Image data is empty and cannot be saved');
  expect(service.markdown('attachments/a.png', '  ', 'en')).toBe('![Image](attachments/a.png)');
  expect(service.markdown('attachments/a.png', '  ')).toBe('![配图](attachments/a.png)');
});

test('与 OpenAI 图像适配器串成完整链路：base64 响应落盘前的字节与扩展名', async () => {
  const transport: ImageTransport = {
    models: vi.fn(async () => ({
      status: 200,
      contentType: 'application/json',
      text: '{"data":[{"id":"dall-e-3"}]}',
    })),
    generate: vi.fn(async () => ({
      status: 200,
      contentType: 'application/json',
      text: JSON.stringify({ data: [{ b64_json: PNG_B64 }] }),
    })),
    fetchImage: vi.fn(async () => ({ status: 200, contentType: '', bytes: PNG })),
  };
  const service = createImageService({
    port: createOpenAiImageAdapter({ transport }),
    attachments: { save: vi.fn(async () => 'attachments/x.png') },
  });
  const out = await service.generate({ prompt: '猫', count: 1 });
  expect(out.model).toBe('dall-e-3');
  expect(out.images[0]!.extension).toBe('png');
  expect([...out.images[0]!.bytes]).toEqual([...PNG]);
});

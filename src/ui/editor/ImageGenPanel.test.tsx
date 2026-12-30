import type { ImagePreview, ImageService, ImageGenerationView } from '@services';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { ImageGenPanel } from './ImageGenPanel';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2]);
const PREVIEW: ImagePreview = { id: 'img-1', bytes: PNG, mediaType: 'image/png', extension: 'png' };
const OUTCOME: ImageGenerationView = { model: 'dall-e-3', images: [PREVIEW] };

function image(overrides: Partial<ImageService> = {}): ImageService {
  return {
    listModels: vi.fn(async () => ['dall-e-3']),
    probe: vi.fn(async () => ({ model: 'dall-e-3', models: ['dall-e-3'] })),
    defaults: vi.fn(async () => ({ size: '1024x1024', count: 1, sizes: ['1024x1024', '512x512'] })),
    generate: vi.fn(async () => OUTCOME),
    save: vi.fn(async () => 'attachments/abc.png'),
    markdown: vi.fn((path: string, alt: string) => `![${alt}](${path})`),
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test('挂载时读取默认尺寸与数量；空提示词给出错误；关闭按钮可用', async () => {
  const svc = image({
    defaults: vi.fn(async () => ({ size: '512x512', count: 2, sizes: ['512x512', '256x256'] })),
  });
  const onClose = vi.fn();
  render(
    <ImageGenPanel
      image={svc}
      noteTitle="笔记"
      noteBody="正文"
      onInsert={vi.fn()}
      onClose={onClose}
    />,
  );
  await waitFor(() => expect(screen.getByTestId('image-gen-size')).toHaveValue('512x512'));
  expect(screen.getByTestId('image-gen-count')).toHaveValue('2');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  expect(screen.getByTestId('image-gen-error')).toHaveTextContent('请输入提示词');
  expect(svc.generate).not.toHaveBeenCalled();
  await userEvent.click(screen.getByLabelText('关闭生成配图'));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('生成成功显示预览，确认后保存到 attachments 并插入 Markdown（不偷偷写正文）', async () => {
  const svc = image();
  const onInsert = vi.fn();
  const onNotice = vi.fn();
  const onClose = vi.fn();
  render(
    <ImageGenPanel
      image={svc}
      noteTitle="笔记"
      noteBody="正文"
      onInsert={onInsert}
      onNotice={onNotice}
      onClose={onClose}
    />,
  );
  await userEvent.type(screen.getByTestId('image-gen-prompt'), '一只橘猫');
  await userEvent.type(screen.getByTestId('image-gen-alt'), '橘猫插画');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  const preview = await screen.findByTestId('image-gen-preview');
  expect(preview.getAttribute('src')).toBe(
    `data:image/png;base64,${btoa(String.fromCharCode(...PNG))}`,
  );
  expect(svc.generate).toHaveBeenCalledWith(
    {
      prompt: '一只橘猫',
      size: '1024x1024',
      count: 1,
      signal: expect.any(AbortSignal),
    },
    'zh-Hans',
  );
  expect(svc.save).toHaveBeenCalledWith(PREVIEW, 'zh-Hans');
  expect(onInsert).not.toHaveBeenCalled();
  expect(screen.getByTestId('image-gen-status')).toHaveTextContent('已生成 1 张');

  await userEvent.click(screen.getByTestId('image-gen-confirm'));
  expect(svc.markdown).toHaveBeenCalledWith('attachments/abc.png', '橘猫插画', 'zh-Hans');
  expect(onInsert).toHaveBeenCalledWith('![橘猫插画](attachments/abc.png)');
  expect(onNotice).toHaveBeenCalledWith('已保存 1 张配图到 attachments/ 并插入正文');
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('「参考当前笔记」明确标注将发送的标题与正文前 1500 字节选', async () => {
  const svc = image();
  const longBody = `${'前'.repeat(1500)}${'后'.repeat(200)}`;
  render(
    <ImageGenPanel
      image={svc}
      noteTitle="设计笔记"
      noteBody={longBody}
      onInsert={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await userEvent.type(screen.getByTestId('image-gen-prompt'), '画出主题图');
  await userEvent.click(screen.getByTestId('image-gen-include-note'));
  const context = screen.getByTestId('image-gen-context');
  expect(context).toHaveTextContent('将发送：标题《设计笔记》');
  expect(context).toHaveTextContent('正文前 1500 字（共 1700 字）');
  expect(context).toHaveTextContent('前前');
  expect(context.textContent).not.toContain('后后');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  await screen.findByTestId('image-gen-preview');
  const prompt = (svc.generate as ReturnType<typeof vi.fn>).mock.calls[0]![0].prompt as string;
  expect(prompt).toContain('画出主题图');
  expect(prompt).toContain('参考笔记《设计笔记》节选：');
  expect(prompt).toContain('前'.repeat(1500));
  expect(prompt).not.toContain('后');
});

test('笔记正文为空时只发送标题提示', async () => {
  render(
    <ImageGenPanel
      image={image()}
      noteTitle="空笔记"
      noteBody="   "
      onInsert={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await userEvent.click(screen.getByTestId('image-gen-include-note'));
  expect(screen.getByTestId('image-gen-context')).toHaveTextContent('将只发送标题《空笔记》');
});

test('丢弃预览不写入正文；保存失败展示错误且不插入', async () => {
  const svc = image();
  const onInsert = vi.fn();
  render(
    <ImageGenPanel
      image={svc}
      noteBody="正文"
      noteTitle="标题"
      onInsert={onInsert}
      onClose={vi.fn()}
    />,
  );
  await userEvent.type(screen.getByTestId('image-gen-prompt'), '一只猫');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  await screen.findByTestId('image-gen-preview');
  await userEvent.click(screen.getByTestId('image-gen-discard'));
  expect(screen.queryByTestId('image-gen-previews')).toBeNull();
  expect(onInsert).not.toHaveBeenCalled();

  svc.save = vi.fn(async () => {
    throw new Error('磁盘只读');
  });
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  expect(await screen.findByTestId('image-gen-error')).toHaveTextContent('磁盘只读');
  svc.markdown = vi.fn(() => {
    throw new Error('markdown 失败');
  });
  svc.save = vi.fn(async () => 'attachments/a.png');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  await screen.findByTestId('image-gen-preview');
  await userEvent.click(screen.getByTestId('image-gen-confirm'));
  expect(screen.getByTestId('image-gen-error')).toHaveTextContent('markdown 失败');
  expect(onInsert).not.toHaveBeenCalled();
});

test('生成失败展示原因并可重试；取消生成中断请求且不保留结果', async () => {
  const first = deferred<ImageGenerationView>();
  const generate = vi
    .fn<ImageService['generate']>()
    .mockReturnValueOnce(first.promise)
    .mockRejectedValueOnce(new Error('图像生成服务返回 507'))
    .mockResolvedValueOnce(OUTCOME);
  const svc = image({ generate });
  const onInsert = vi.fn();
  render(
    <ImageGenPanel
      image={svc}
      noteTitle="标题"
      noteBody="正文"
      onInsert={onInsert}
      onClose={vi.fn()}
    />,
  );
  await userEvent.type(screen.getByTestId('image-gen-prompt'), '一只猫');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  expect(screen.getByTestId('image-gen-status')).toHaveTextContent('正在请求图像生成服务…');
  const signal = generate.mock.calls[0]![0].signal as AbortSignal;
  await userEvent.click(screen.getByTestId('image-gen-cancel'));
  expect(signal.aborted).toBe(true);
  expect(screen.getByTestId('image-gen-status')).toHaveTextContent('生成结果先预览');
  first.resolve(OUTCOME);
  await Promise.resolve();
  expect(svc.save).not.toHaveBeenCalled();
  expect(screen.queryByTestId('image-gen-previews')).toBeNull();

  await userEvent.click(screen.getByTestId('image-gen-generate'));
  expect(await screen.findByTestId('image-gen-error')).toHaveTextContent('图像生成服务返回 507');
  expect(screen.getByTestId('image-gen-generate')).toHaveTextContent('重试生成');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  await screen.findByTestId('image-gen-preview');
  expect(screen.getByTestId('image-gen-generate')).toHaveTextContent('生成');
});

test('服务未返回图片数据时明确报错', async () => {
  const svc = image({ generate: vi.fn(async () => ({ model: 'm', images: [] })) });
  render(
    <ImageGenPanel image={svc} noteTitle="标题" noteBody="" onInsert={vi.fn()} onClose={vi.fn()} />,
  );
  await userEvent.type(screen.getByTestId('image-gen-prompt'), '猫');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  expect(await screen.findByTestId('image-gen-error')).toHaveTextContent('服务未返回任何图片');
});

test('尺寸与数量可手动选择，数量按 1–4 发给服务', async () => {
  const svc = image();
  render(
    <ImageGenPanel image={svc} noteTitle="标题" noteBody="" onInsert={vi.fn()} onClose={vi.fn()} />,
  );
  await userEvent.type(screen.getByTestId('image-gen-prompt'), '猫');
  fireEvent.change(screen.getByTestId('image-gen-size'), { target: { value: '512x512' } });
  fireEvent.change(screen.getByTestId('image-gen-count'), { target: { value: '4' } });
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  await screen.findByTestId('image-gen-preview');
  expect(svc.generate).toHaveBeenCalledWith(
    {
      prompt: '猫',
      size: '512x512',
      count: 4,
      signal: expect.any(AbortSignal),
    },
    'zh-Hans',
  );
});

test('默认值读取失败不影响生成；保存期间取消会中断并丢弃结果', async () => {
  const saveDeferred = deferred<string>();
  const svc = image({
    defaults: vi.fn(async () => {
      throw new Error('配置读取失败');
    }),
    save: vi.fn(async () => saveDeferred.promise),
  });
  const onInsert = vi.fn();
  render(
    <ImageGenPanel
      image={svc}
      noteTitle="标题"
      noteBody=""
      onInsert={onInsert}
      onClose={vi.fn()}
    />,
  );
  await waitFor(() => expect(svc.defaults).toHaveBeenCalled());
  await userEvent.type(screen.getByTestId('image-gen-prompt'), '山');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  await waitFor(() => expect(svc.save).toHaveBeenCalled());
  expect(screen.getByTestId('image-gen-cancel')).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('image-gen-cancel'));
  saveDeferred.resolve('attachments/late.png');
  await Promise.resolve();
  await Promise.resolve();
  expect(onInsert).not.toHaveBeenCalled();
  expect(screen.queryByTestId('image-gen-previews')).toBeNull();
});

test('卸载后迟到的默认值与生成结果被忽略；取消后迟到的失败不覆盖状态', async () => {
  const lateDefaults = deferred<{ size: string; count: number; sizes: string[] }>();
  const first = render(
    <ImageGenPanel
      image={image({ defaults: vi.fn(async () => lateDefaults.promise) })}
      noteTitle="标题"
      noteBody=""
      onInsert={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  first.unmount();
  lateDefaults.resolve({ size: '1024x1024', count: 1, sizes: ['1024x1024'] });
  await Promise.resolve();

  const pending = deferred<ImageGenerationView>();
  const unmounted = render(
    <ImageGenPanel
      image={image({ generate: vi.fn(async () => pending.promise) })}
      noteTitle="标题"
      noteBody=""
      onInsert={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await userEvent.type(screen.getByTestId('image-gen-prompt'), '海');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  unmounted.unmount();
  pending.reject(new Error('迟到失败'));
  await Promise.resolve();
  await Promise.resolve();

  const late = deferred<ImageGenerationView>();
  const active = render(
    <ImageGenPanel
      image={image({ generate: vi.fn(async () => late.promise) })}
      noteTitle="标题"
      noteBody=""
      onInsert={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await userEvent.type(screen.getByTestId('image-gen-prompt'), '河');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  await userEvent.click(screen.getByTestId('image-gen-cancel'));
  late.reject(new Error('取消后失败'));
  await Promise.resolve();
  await Promise.resolve();
  expect(screen.getByTestId('image-gen-status')).toHaveTextContent('生成结果先预览');
  active.unmount();
});

import { expect, test, vi } from 'vitest';
import { createAttachmentService } from './attachment-service';

test('粘贴图片写入附件并返回工作区相对路径', async () => {
  const writeAttachment = vi.fn(async () => ({
    path: 'attachments/abc.png',
    sha256: 'a'.repeat(64),
  }));
  const service = createAttachmentService({ store: { writeAttachment } });

  await expect(
    service.save({ name: '截图.png', mediaType: 'image/png', bytes: new Uint8Array([1]) }),
  ).resolves.toBe('attachments/abc.png');
  expect(writeAttachment).toHaveBeenCalledWith({
    name: '截图.png',
    mediaType: 'image/png',
    bytes: new Uint8Array([1]),
  });
});

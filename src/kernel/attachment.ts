import { TouchstoneError } from './errors';

const MEDIA_EXTENSION: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
};

const EXTENSION = /^[a-z0-9]{1,8}$/;
const SHA256 = /^[0-9a-f]{64}$/;

/**
 * 附件扩展名：优先取原始文件名后缀，其次按 mediaType 推断，最后回退 `bin`。
 * 只有 1–8 位小写字母数字才算合法后缀，`jpeg` 归一为 `jpg`。
 */
export function attachmentExtension(name: string, mediaType?: string): string {
  const dot = name.lastIndexOf('.');
  const candidate = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  if (EXTENSION.test(candidate)) {
    return candidate === 'jpeg' ? 'jpg' : candidate;
  }
  const byMedia = mediaType ? MEDIA_EXTENSION[mediaType.toLowerCase()] : undefined;
  return byMedia ?? 'bin';
}

/**
 * 附件的工作区相对路径：`attachments/<sha256>.<ext>`。
 * 内容寻址，同一份字节永远落到同一路径，可据此去重；非法哈希或越界名字直接拒绝。
 */
export function attachmentPath(input: {
  sha256: string;
  name: string;
  mediaType?: string;
}): string {
  const { sha256, name, mediaType } = input;
  if (!SHA256.test(sha256)) {
    throw new TouchstoneError('FILE_ESCAPE', `Invalid attachment hash: ${sha256}`);
  }
  if (
    !name.trim() ||
    name.startsWith('/') ||
    name.includes('\\') ||
    name.includes('\0') ||
    name.split('/').includes('..')
  ) {
    throw new TouchstoneError('FILE_ESCAPE', `Invalid attachment name: ${name}`);
  }
  return `attachments/${sha256}.${attachmentExtension(name, mediaType)}`;
}

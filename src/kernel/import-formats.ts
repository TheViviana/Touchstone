/** 图片扩展名（ADR 0083）：PNG/JPEG/WebP/HEIC/HEIF/TIFF/BMP/GIF 首帧。 */
export const IMAGE_EXTENSIONS = [
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'bmp',
  'tif',
  'tiff',
  'heic',
  'heif',
] as const;

/** 导入入口与文件选择框共享的扩展名清单；必须与导入 registry 实际支持的格式一致。 */
export const IMPORT_EXTENSIONS = [
  'pdf',
  'html',
  'htm',
  'epub',
  'md',
  'markdown',
  'txt',
  ...IMAGE_EXTENSIONS,
] as const;

export function extensionOf(path: string): string {
  const base = path.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

export function isSupportedImportPath(path: string): boolean {
  return (IMPORT_EXTENSIONS as readonly string[]).includes(extensionOf(path));
}

export function isImagePath(path: string): boolean {
  return (IMAGE_EXTENSIONS as readonly string[]).includes(extensionOf(path));
}

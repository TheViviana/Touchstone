import { attachmentExtension } from '@kernel';

const DATA_URI = /^data:([^,]*),([\s\S]*)$/;
const ABSOLUTE_URL = /^[a-z][a-z0-9+.-]*:/i;

const MEDIA_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
};

export function isAbsoluteUrl(value: string): boolean {
  return ABSOLUTE_URL.test(value) || value.startsWith('//');
}

/** 按路径后缀猜 mediaType；猜不出返回 undefined，由附件命名回退 `bin`。 */
export function mediaTypeOfPath(path: string): string | undefined {
  const extension = path.split('?')[0]?.split('#')[0]?.split('.').pop()?.toLowerCase() ?? '';
  return MEDIA_TYPES[extension];
}

/** 解码 `data:` 内联资源；非 data URI 或格式损坏返回 null。 */
export function decodeDataUri(uri: string): { bytes: Uint8Array; mediaType?: string } | null {
  const match = DATA_URI.exec(uri);
  if (!match) return null;
  const meta = match[1] ?? '';
  const payload = match[2] ?? '';
  const mediaType = meta.split(';')[0]?.trim() || undefined;

  if (/;\s*base64$/i.test(meta)) {
    try {
      const binary = atob(payload);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      return { bytes, mediaType };
    } catch {
      return null;
    }
  }

  try {
    return { bytes: new TextEncoder().encode(decodeURIComponent(payload)), mediaType };
  } catch {
    return null;
  }
}

/** 导入器内的资产命名：`image-<序号>.<ext>`，序号在同一份导入内唯一。 */
export function assetName(index: number, source: string, mediaType?: string): string {
  return `image-${index}.${attachmentExtension(source, mediaType)}`;
}

function firstCandidate(srcset: string | null): string {
  const first = (srcset ?? '')
    .split(',')
    .map((part) => part.trim())
    .find((part) => part !== '');
  return first?.split(/\s+/)[0] ?? '';
}

function closestPicture(node: Element): Element | null {
  let current: Element | null = node.parentElement;
  while (current) {
    if (current.tagName === 'PICTURE') return current;
    current = current.parentElement;
  }
  return null;
}

/**
 * 图片真实地址：`src` → `data-src` → `data-original` → `srcset` 首项 → `<picture><source>`。
 * 懒加载站点往往只在 `data-src`/`srcset` 里放地址，只认 `src` 会把图片数算成 0。
 */
export function resolveImageSource(image: Element): string {
  for (const name of ['src', 'data-src', 'data-original']) {
    const value = image.getAttribute(name)?.trim() ?? '';
    if (value !== '') return value;
  }
  const ownSrcset = firstCandidate(image.getAttribute('srcset'));
  if (ownSrcset !== '') return ownSrcset;
  const dataSrcset = firstCandidate(image.getAttribute('data-srcset'));
  if (dataSrcset !== '') return dataSrcset;
  const picture = closestPicture(image);
  for (const source of picture?.querySelectorAll('source') ?? []) {
    const candidate = firstCandidate(source.getAttribute('srcset'));
    if (candidate !== '') return candidate;
  }
  return '';
}

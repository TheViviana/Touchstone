const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  pdf: 'application/pdf',
};

export interface AssetResolver {
  /** 工作区相对路径 → 可直接放进 img[src] 的地址；读不到时返回 null，不抛错。 */
  resolve(path: string): Promise<string | null>;
  /** 释放全部 object URL；窗口关闭或切换工作区时调用。 */
  dispose(): void;
}

export interface AssetResolverDeps {
  readBytes(path: string): Promise<Uint8Array>;
  createObjectUrl?: (blob: Blob) => string;
  revokeObjectUrl?: (url: string) => void;
}

function safePath(raw: string): string | null {
  let path = raw.trim();
  if (!path) return null;
  try {
    path = decodeURIComponent(path);
  } catch {
    return null;
  }
  path = path.replace(/^\.\//, '');
  if (
    path.startsWith('/') ||
    path.startsWith('data:') ||
    /^[a-z]+:/i.test(path) ||
    path.includes('\\') ||
    path.includes('\0') ||
    path.split('/').includes('..')
  ) {
    return null;
  }
  return path;
}

function mimeOf(path: string): string {
  const extension = path.split('.').pop()?.toLowerCase() ?? '';
  return MIME[extension] ?? 'application/octet-stream';
}

/**
 * 图片地址解析：按工作区相对路径读取字节并生成 object URL，带缓存与去重。
 * 拒绝绝对路径、协议地址与 `..`，避免笔记正文把任意本地文件带进 WebView。
 */
export function createAssetResolver(deps: AssetResolverDeps): AssetResolver {
  const cache = new Map<string, Promise<string | null>>();
  const urls = new Set<string>();
  const createUrl = deps.createObjectUrl ?? ((blob: Blob) => URL.createObjectURL(blob));
  const revokeUrl = deps.revokeObjectUrl ?? ((url: string) => URL.revokeObjectURL(url));

  return {
    resolve(raw) {
      const path = safePath(raw);
      if (!path) return Promise.resolve(null);
      const cached = cache.get(path);
      if (cached) return cached;
      const task = (async () => {
        try {
          const bytes = await deps.readBytes(path);
          const blob = new Blob([Uint8Array.from(bytes)], { type: mimeOf(path) });
          const url = createUrl(blob);
          urls.add(url);
          return url;
        } catch {
          return null;
        }
      })();
      cache.set(path, task);
      return task;
    },

    dispose() {
      for (const url of urls) revokeUrl(url);
      urls.clear();
      cache.clear();
    },
  };
}

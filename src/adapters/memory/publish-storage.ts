import { TouchstoneError } from '@kernel';
import type { PublishStorage } from '@ports';

/**
 * 浏览器预览与测试用的内存发布存储：与 Tauri 适配器同一契约，
 * `custom-documents` 与 `publish-log` 都只是路径到文本的映射，不落盘、不碰生产目录。
 */
export function createMemoryPublishStorage(): PublishStorage {
  const files = new Map<string, string>();
  let tick = 0;

  return {
    async read(path) {
      return files.get(path) ?? null;
    },

    async writeTemp(path, contents) {
      const temp = `${path}.tmp-${(tick += 1)}`;
      files.set(temp, contents);
      return temp;
    },

    async rename(from, to) {
      const contents = files.get(from);
      if (contents === undefined) {
        throw new TouchstoneError('STATE_INVALID', `Temporary file not found: ${from}`);
      }
      files.delete(from);
      files.set(to, contents);
    },

    async remove(path) {
      files.delete(path);
    },

    async list(dir) {
      return [...files.keys()]
        .filter((path) => path.startsWith(`${dir}/`))
        .map((path) => path.slice(dir.length + 1))
        .sort();
    },
  };
}

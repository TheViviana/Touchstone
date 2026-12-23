import type { PublishStorage } from '@ports';
import type { FsPort } from './fs';

/**
 * Tauri 侧的发布文件存储：`custom-documents` 与 `publish-log` 都经 `FsPort` 落盘。
 * 契约要求 `read` 在文件缺失时返回 null（首次发布是正常态），因此先 stat 再读，
 * 不把"缺文件"当成错误码往上抛。
 */
export function createTauriPublishStorage(options: { fs: FsPort }): PublishStorage {
  const { fs } = options;
  let tick = 0;

  return {
    async read(path) {
      const info = await fs.stat(path);
      if (!info.exists || !info.isFile) return null;
      return fs.readText(path);
    },

    async writeTemp(path, contents) {
      const temp = `${path}.tmp-${Date.now().toString(36)}-${(tick += 1)}`;
      await fs.writeAtomic(temp, contents);
      return temp;
    },

    /** 无 rename 原语时用「读 → 原子写目标 → 源移入 trash」保持目标文件不出现半截内容。 */
    async rename(from, to) {
      const contents = await fs.readText(from);
      await fs.writeAtomic(to, contents);
      await fs.moveToTrash(from);
    },

    async remove(path) {
      const info = await fs.stat(path);
      if (!info.exists) return;
      await fs.moveToTrash(path);
    },

    async list(dir) {
      const info = await fs.stat(dir);
      if (!info.exists || !info.isDir) return [];
      return (await fs.list(dir))
        .filter((entry) => entry.kind === 'file')
        .map((entry) => entry.name)
        .sort();
    },
  };
}

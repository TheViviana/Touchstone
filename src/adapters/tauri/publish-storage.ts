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

    /** 原生原子移动：目标旧内容由 Rust 备份进 trash，临时文件直接成为正式文件，不再复制第三份。 */
    async rename(from, to) {
      await fs.moveFile(from, to);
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

import { panoramaPaths, type PanoramaSnapshot } from '@kernel';
import type { PanoramaStore } from '@ports';

/** 浏览器预览/测试用全景存储：按项目 ID 保存在内存中，不触碰磁盘。 */
export function createMemoryPanoramaStore(): PanoramaStore {
  const saved = new Map<string, { snapshot: PanoramaSnapshot; markdown: string }>();
  return {
    async load(projectId) {
      return saved.get(projectId)?.snapshot ?? null;
    },
    async save(snapshot, markdown) {
      saved.set(snapshot.projectId, { snapshot, markdown });
      const paths = panoramaPaths(snapshot.projectId);
      return { jsonPath: paths.json, markdownPath: paths.markdown };
    },
  };
}

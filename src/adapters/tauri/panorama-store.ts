import {
  panoramaPaths,
  parsePanoramaSnapshot,
  serializePanoramaSnapshot,
  type PanoramaSnapshot,
} from '@kernel';
import type { PanoramaStore } from '@ports';
import type { FsPort } from './fs';

/** 桌面端全景存储：读 `projects/<id>/panorama.json`，写 JSON 与 Markdown（原子写，Rust 建父目录）。 */
export function createTauriPanoramaStore(
  fs: Pick<FsPort, 'readText' | 'writeAtomic'>,
): PanoramaStore {
  return {
    async load(projectId) {
      const { json } = panoramaPaths(projectId);
      try {
        return parsePanoramaSnapshot(await fs.readText(json));
      } catch {
        return null;
      }
    },
    async save(snapshot: PanoramaSnapshot, markdown: string) {
      const paths = panoramaPaths(snapshot.projectId);
      await fs.writeAtomic(paths.json, serializePanoramaSnapshot(snapshot));
      await fs.writeAtomic(paths.markdown, markdown);
      return { jsonPath: paths.json, markdownPath: paths.markdown };
    },
  };
}

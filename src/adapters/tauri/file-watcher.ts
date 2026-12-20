import type { FileWatcher } from '@ports';
import type { FsPort } from './fs';

export interface TauriFileWatcherOptions {
  fs: FsPort;
  intervalMs?: number;
}

export function createTauriFileWatcher(options: TauriFileWatcherOptions): FileWatcher {
  const { fs, intervalMs = 1500 } = options;

  return {
    async watch(noteId, onChange) {
      const path = `library/${noteId}.md`;
      let baseline = await fs.hashFile(path).catch(() => null);
      let stopped = false;
      const timer = setInterval(() => {
        void (async () => {
          if (stopped) return;
          const next = await fs.hashFile(path).catch(() => null);
          if (next === null) return;
          if (baseline !== null && next !== baseline) onChange();
          baseline = next;
        })();
      }, intervalMs);

      return () => {
        stopped = true;
        clearInterval(timer);
      };
    },
  };
}

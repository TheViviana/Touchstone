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
      let inFlight = false;
      const timer = setInterval(() => {
        // 上一次哈希读取未收尾时跳过本轮，避免慢磁盘下回调堆积、重复触发冲突。
        if (stopped || inFlight) return;
        inFlight = true;
        void (async () => {
          try {
            const next = await fs.hashFile(path).catch(() => null);
            if (stopped || next === null) return;
            if (baseline !== null && next !== baseline) onChange();
            baseline = next;
          } finally {
            inFlight = false;
          }
        })();
      }, intervalMs);

      return () => {
        stopped = true;
        clearInterval(timer);
      };
    },
  };
}

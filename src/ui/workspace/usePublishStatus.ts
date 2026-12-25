import { useCallback, useEffect, useState } from 'react';
import type { PublishPipeline, PublishStatus } from '@services';

export interface PublishStatusState {
  status: Record<string, PublishStatus>;
  /** 面板完成一次发布/撤回后调用，重新拉取 publish-log。 */
  refresh(): void;
}

/**
 * 发布状态以 publish-log 为准：列表标记与撤回入口都读同一份记录，不改笔记 frontmatter。
 * 笔记数量变化（新建/删除）也会触发重读，避免删除后标记残留。
 */
export function usePublishStatus(
  publish: PublishPipeline | undefined,
  noteCount: number,
): PublishStatusState {
  const [tick, setTick] = useState(0);
  const [status, setStatus] = useState<Record<string, PublishStatus>>({});

  useEffect(() => {
    if (!publish) return;
    let cancelled = false;
    void publish
      .records()
      .then((records) => {
        if (cancelled) return;
        setStatus(Object.fromEntries(records.map((record) => [record.noteId, record.status])));
      })
      .catch(() => {
        if (!cancelled) setStatus({});
      });
    return () => {
      cancelled = true;
    };
  }, [publish, tick, noteCount]);

  const refresh = useCallback(() => setTick((value) => value + 1), []);
  return { status, refresh };
}

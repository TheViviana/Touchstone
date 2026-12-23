import { useEffect, useRef, useState } from 'react';
import type { JobQueue } from '@services';
import { JobLogPanel } from '../staging/JobLogPanel';
import { Icon } from './Icon';

export interface TaskMenuProps {
  jobs: JobQueue;
  /** 导入结束等事件递增该值，浮层打开或计数变化时重新拉取任务。 */
  jobsRefresh?: number;
}

/** 顶栏右侧的最近任务入口：28px 图标按钮 + 未读计数角标 + 向下浮层。 */
export function TaskMenu({ jobs, jobsRefresh = 0 }: TaskMenuProps) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  /** 已经看过一次的任务数：打开浮层即对齐，角标只留「之后的增量」。 */
  const [seen, setSeen] = useState(0);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const unread = Math.max(0, count - seen);

  // 角标只表达未读增量：打开浮层时把当前数量记为已读，新任务到达才重新出现。
  useEffect(() => {
    let cancelled = false;
    void jobs
      .list(10)
      .then((records) => {
        if (cancelled) return;
        setCount(records.length);
        if (open) setSeen(records.length);
      })
      .catch(() => {
        if (!cancelled) setCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [jobs, jobsRefresh, open]);

  // 浮层是临时视图：点击外部或按 Esc 收起，任务记录本身仍由服务层持有。
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="task-menu" ref={menuRef}>
      <button
        type="button"
        className="button button--ghost button--icon task-menu__button"
        aria-label="最近任务"
        title="最近任务"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          if (!open) setSeen(count);
          setOpen(!open);
        }}
      >
        <Icon name="clock" />
        {unread > 0 && (
          <span className="task-badge" aria-hidden="true">
            {unread}
          </span>
        )}
      </button>
      {open && (
        <div className="task-menu__popover" role="dialog" aria-label="最近任务">
          <JobLogPanel jobs={jobs} refreshToken={jobsRefresh} />
        </div>
      )}
    </div>
  );
}

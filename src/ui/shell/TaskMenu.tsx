import { useEffect, useRef, useState } from 'react';
import type { JobQueue } from '@services';
import { useT } from '../i18n/locale-context';
import { JobLogPanel } from '../staging/JobLogPanel';
import { readJsonPref, writeJsonPref } from '../settings/prefs';
import { Icon } from './Icon';

export interface TaskMenuProps {
  jobs: JobQueue;
  /** 导入结束等事件递增该值，浮层打开或计数变化时重新拉取任务。 */
  jobsRefresh?: number;
}

const SEEN_KEY = 'touchstone.tasks.seen.v1';
const MAX_SEEN = 100;

function readSeenIds(): string[] {
  return (
    readJsonPref(SEEN_KEY, (value) =>
      Array.isArray(value)
        ? value.filter((item): item is string => typeof item === 'string').slice(-MAX_SEEN)
        : null,
    ) ?? []
  );
}

function writeSeenIds(ids: string[]): void {
  // 本地存储不可写时只在本次会话内生效。
  writeJsonPref(SEEN_KEY, ids.slice(-MAX_SEEN));
}

/** 顶栏右侧的最近任务入口：28px 图标按钮 + 未读计数角标 + 向下浮层。 */
export function TaskMenu({ jobs, jobsRefresh = 0 }: TaskMenuProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Array<{ id: string }>>([]);
  const [seenIds, setSeenIds] = useState<string[]>(() => readSeenIds());
  const menuRef = useRef<HTMLDivElement | null>(null);
  const unread = rows.filter((row) => !seenIds.includes(row.id)).length;

  // 角标只表达“从未读过的任务”：打开一次即把当前任务 id 持久化记为已读，
  // 无新任务时重开应用也不再提示；新任务（新 id）出现才重新计数。
  useEffect(() => {
    let cancelled = false;
    void jobs
      .list(10)
      .then((records) => {
        if (cancelled) return;
        setRows(records.map((record) => ({ id: record.id })));
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [jobs, jobsRefresh]);

  const markSeen = (currentRows: Array<{ id: string }>): void => {
    if (currentRows.length === 0) return;
    setSeenIds((previous) => {
      const next = [...previous];
      for (const row of currentRows) {
        if (!next.includes(row.id)) next.push(row.id);
      }
      const trimmed = next.slice(-MAX_SEEN);
      writeSeenIds(trimmed);
      return trimmed;
    });
  };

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
        aria-label={t('shell.taskMenu.recentTasks')}
        title={t('shell.taskMenu.recentTasks')}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          if (!open) markSeen(rows);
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
        <div
          className="task-menu__popover"
          role="dialog"
          aria-label={t('shell.taskMenu.recentTasks')}
        >
          <JobLogPanel jobs={jobs} refreshToken={jobsRefresh} />
        </div>
      )}
    </div>
  );
}

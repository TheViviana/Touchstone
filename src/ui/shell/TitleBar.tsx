import type { PointerEvent } from 'react';
import type { JobQueue } from '@services';
import { useT } from '../i18n/locale-context';
import { Icon } from './Icon';
import { TaskMenu } from './TaskMenu';
import type { Theme } from './useTheme';

interface PanelToggle {
  collapsed: boolean;
  toggle(): void;
}

export interface TitleBarProps {
  theme: Theme;
  onToggleTheme: () => void;
  /** 组合根注入的任务队列；注入后右侧出现最近任务图标按钮。 */
  jobs?: JobQueue;
  /** 导入结束等事件递增该值，浮层重新拉取任务。 */
  jobsRefresh?: number;
  /** 拖拽区按下时调用 Tauri 原生 startDragging；浏览器预览留空。 */
  onDragStart?: () => Promise<void>;
  /** 工作台路由下才有左右侧栏；其它路由不渲染这两枚按钮。 */
  sidebar?: PanelToggle;
  rail?: PanelToggle;
  /** 打开命令面板；不传表示当前路由没有面板（例如对话、知识库）。 */
  onOpenPalette?: () => void;
}

/**
 * 36px 顶栏卡：窗口走 Overlay 标题栏（交通灯由系统画在 18/18 → 本行中线 21px），
 * 左侧让位区与右侧按钮区之间整段为拖拽区。拖拽走 data-drag-region + startDragging，
 * 禁止 -webkit-app-region；不在网页里画假交通灯，也不显示应用名。
 */
export function TitleBar({
  theme,
  onToggleTheme,
  jobs,
  jobsRefresh,
  onDragStart,
  sidebar,
  rail,
  onOpenPalette,
}: TitleBarProps) {
  const t = useT();
  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !onDragStart) return;
    void onDragStart();
  };

  return (
    <header className="app-titlebar" data-testid="titlebar">
      <div
        className="app-titlebar__drag"
        data-testid="titlebar-drag"
        data-drag-region="true"
        aria-hidden="true"
        onPointerDown={handlePointerDown}
      />
      <div className="app-titlebar__actions">
        {sidebar && (
          <button
            type="button"
            className="button button--ghost button--icon"
            aria-label={
              sidebar.collapsed
                ? t('shell.titleBar.expandKnowledge')
                : t('shell.titleBar.collapseKnowledge')
            }
            aria-pressed={!sidebar.collapsed}
            title={
              sidebar.collapsed
                ? t('shell.titleBar.expandKnowledge')
                : t('shell.titleBar.collapseKnowledge')
            }
            onClick={sidebar.toggle}
          >
            <Icon name={sidebar.collapsed ? 'panel-left' : 'panel-left-open'} />
          </button>
        )}
        {rail && (
          <button
            type="button"
            className="button button--ghost button--icon"
            aria-label={
              rail.collapsed ? t('shell.titleBar.expandReview') : t('shell.titleBar.collapseReview')
            }
            aria-pressed={!rail.collapsed}
            title={
              rail.collapsed ? t('shell.titleBar.expandReview') : t('shell.titleBar.collapseReview')
            }
            onClick={rail.toggle}
          >
            <Icon name={rail.collapsed ? 'panel-right' : 'panel-right-open'} />
          </button>
        )}
        <button
          type="button"
          className="button button--ghost button--icon"
          aria-label={t('shell.titleBar.toggleTheme')}
          title={theme === 'light' ? t('shell.titleBar.toDark') : t('shell.titleBar.toLight')}
          onClick={onToggleTheme}
        >
          <Icon name={theme === 'light' ? 'sun' : 'moon'} />
        </button>
        {jobs && <TaskMenu jobs={jobs} jobsRefresh={jobsRefresh} />}
        {onOpenPalette && (
          <button
            type="button"
            className="button button--ghost button--icon"
            data-testid="open-palette"
            aria-label={t('shell.titleBar.commandPalette')}
            title={t('shell.titleBar.commandPaletteHint')}
            onClick={onOpenPalette}
          >
            <Icon name="command" />
          </button>
        )}
      </div>
    </header>
  );
}

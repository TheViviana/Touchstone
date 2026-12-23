import { useEffect, useRef, useState } from 'react';
import type { FileDropSubscribe, FilePicker, StagingService } from '@services';
import type { ReadingPaneProps } from '../reading/ReadingPane';
import { ReadingPane } from '../reading/ReadingPane';
import type { CollapsiblePanel } from '../shell/useCollapsible';
import { StagingPanel } from '../staging/StagingPanel';

export interface ReviewRailProps {
  panel: CollapsiblePanel;
  /** 当前打开笔记的 id；变化时右栏回到阅读预览，关闭后回退待审核。 */
  activeNoteId: string | null;
  reading: ReadingPaneProps;
  staging?: StagingService;
  onPromoted(): void;
  onImported(): void;
  subscribe?: FileDropSubscribe;
  picker?: FilePicker;
}

type RailTab = 'review' | 'reading';

interface PendingItem {
  id: string;
  title: string;
}

/**
 * 右栏全高审核台：头部（文字切换 + 红色待审核数字）+ 占满剩余高度的滚动主体。
 * 「待审核」不再用带底色的分段控件；数字单独可点，弹出待审核标题列表。
 * 折叠按钮在顶栏；本卡片折叠时整体 hidden，两段内容常驻挂载。
 */
export function ReviewRail({
  panel,
  activeNoteId,
  reading,
  staging,
  onPromoted,
  onImported,
  subscribe,
  picker,
}: ReviewRailProps) {
  const [tab, setTab] = useState<RailTab>('review');
  const [pending, setPending] = useState<PendingItem[]>([]);
  const [pendingOpen, setPendingOpen] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  const pendingRef = useRef<HTMLDivElement | null>(null);
  const hasReading = activeNoteId !== null;

  useEffect(() => {
    setTab(activeNoteId ? 'reading' : 'review');
  }, [activeNoteId]);

  // 标题列表是临时视图：点外部或按 Esc 收起，条目本身仍由服务层持有。
  useEffect(() => {
    if (!pendingOpen) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!pendingRef.current?.contains(event.target as Node)) setPendingOpen(false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setPendingOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [pendingOpen]);

  return (
    <aside className="rail" aria-label="阅读与审核" hidden={panel.collapsed}>
      <div className="rail__content">
        <header className="rail__head">
          <h2 className="rail__title">审核台</h2>
          <div className="rail__switch" role="group" aria-label="右侧面板切换">
            <button
              type="button"
              className={`rail__tab${tab === 'review' ? ' rail__tab--active' : ''}`}
              aria-pressed={tab === 'review'}
              onClick={() => setTab('review')}
            >
              待审核
            </button>
            {pending.length > 0 && (
              <div className="rail__pending" ref={pendingRef}>
                <button
                  type="button"
                  className="rail__count"
                  aria-label={`待审核 ${pending.length} 篇，查看标题`}
                  aria-expanded={pendingOpen}
                  aria-haspopup="dialog"
                  title="查看待审核标题"
                  onClick={() => {
                    setTab('review');
                    setPendingOpen((value) => !value);
                  }}
                >
                  {pending.length}
                </button>
                {pendingOpen && (
                  <div className="rail__pending-pop" role="dialog" aria-label="待审核标题">
                    <p className="rail__pending-title">待审核 {pending.length} 篇</p>
                    <ul className="rail__pending-list">
                      {pending.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            className="rail__pending-item"
                            title={item.title}
                            onClick={() => {
                              setTab('review');
                              setFocusId(item.id);
                              setPendingOpen(false);
                            }}
                          >
                            {item.title}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
            {hasReading && (
              <button
                type="button"
                className={`rail__tab${tab === 'reading' ? ' rail__tab--active' : ''}`}
                aria-pressed={tab === 'reading'}
                onClick={() => setTab('reading')}
              >
                阅读预览
              </button>
            )}
          </div>
        </header>
        <div className="rail__body">
          <div className="rail__panel rail__panel--review" hidden={tab !== 'review'}>
            {staging ? (
              <StagingPanel
                staging={staging}
                onPromoted={onPromoted}
                onImported={() => {
                  setTab('review');
                  onImported();
                }}
                onPendingChange={setPending}
                focusId={focusId}
                subscribe={subscribe}
                picker={picker}
              />
            ) : (
              <p className="empty-hint">导入服务未接入，暂不能审核文件。</p>
            )}
          </div>
          <div
            className="rail__panel rail__panel--reading"
            hidden={tab !== 'reading' || !hasReading}
          >
            <ReadingPane {...reading} />
          </div>
        </div>
      </div>
    </aside>
  );
}

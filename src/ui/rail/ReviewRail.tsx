import { useEffect, useRef, useState } from 'react';
import type { FileDropSubscribe, FilePicker, StagingService } from '@services';
import { useT } from '../i18n/locale-context';
import type { CollapsiblePanel } from '../shell/useCollapsible';
import { StagingPanel } from '../staging/StagingPanel';
import type { ArticleRailProps } from './ArticleRail';
import { ArticleRail } from './ArticleRail';

export interface ReviewRailProps {
  panel: CollapsiblePanel;
  /** 当前打开笔记的 id；变化时右栏回到文章关联，关闭后回退待审核。 */
  activeNoteId: string | null;
  /** 打开笔记后的文章关联面板；没有打开笔记时为 null。 */
  article: ArticleRailProps | null;
  staging?: StagingService;
  onPromoted(): void;
  onImported(): void;
  subscribe?: FileDropSubscribe;
  picker?: FilePicker;
}

type RailTab = 'review' | 'article';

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
  article,
  staging,
  onPromoted,
  onImported,
  subscribe,
  picker,
}: ReviewRailProps) {
  const t = useT();
  const [tab, setTab] = useState<RailTab>('review');
  const [pending, setPending] = useState<PendingItem[]>([]);
  const [pendingOpen, setPendingOpen] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  const pendingRef = useRef<HTMLDivElement | null>(null);
  const hasArticle = article !== null;
  const reviewVisible = !panel.collapsed && tab === 'review';

  useEffect(() => {
    setTab(activeNoteId ? 'article' : 'review');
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
    <aside className="rail" aria-label={t('knowledge.rail.asideAria')} hidden={panel.collapsed}>
      <div className="rail__content">
        <header className="rail__head">
          <h2
            className="rail__title"
            title={
              tab === 'article' && article
                ? article.note.title || t('knowledge.article.untitledNote')
                : t('knowledge.rail.titleReview')
            }
          >
            {tab === 'article' && article
              ? article.note.title || t('knowledge.article.untitledNote')
              : t('knowledge.rail.titleReview')}
          </h2>
          <div
            className="rail__switch"
            role="group"
            aria-label={t('knowledge.rail.switchGroupAria')}
          >
            <button
              type="button"
              className={`rail__tab${tab === 'review' ? ' rail__tab--active' : ''}`}
              aria-pressed={tab === 'review'}
              onClick={() => setTab('review')}
            >
              {t('knowledge.rail.tabReview')}
            </button>
            {pending.length > 0 && (
              <div className="rail__pending" ref={pendingRef}>
                <button
                  type="button"
                  className="rail__count"
                  aria-label={t('knowledge.rail.pendingCountAria', { count: pending.length })}
                  aria-expanded={pendingOpen}
                  aria-haspopup="dialog"
                  title={t('knowledge.rail.viewPendingTitles')}
                  onClick={() => {
                    setTab('review');
                    setPendingOpen((value) => !value);
                  }}
                >
                  {pending.length}
                </button>
                {pendingOpen && (
                  <div
                    className="rail__pending-pop"
                    role="dialog"
                    aria-label={t('knowledge.rail.pendingDialogAria')}
                  >
                    <p className="rail__pending-title">
                      {t('knowledge.rail.pendingDialogTitle', { count: pending.length })}
                    </p>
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
            {hasArticle && (
              <button
                type="button"
                className={`rail__tab${tab === 'article' ? ' rail__tab--active' : ''}`}
                aria-pressed={tab === 'article'}
                onClick={() => setTab('article')}
              >
                {t('knowledge.article.region')}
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
                subscribe={reviewVisible ? subscribe : undefined}
                picker={picker}
              />
            ) : (
              <p className="empty-hint">{t('knowledge.rail.noStaging')}</p>
            )}
          </div>
          <div className="rail__panel rail__panel--article" hidden={tab !== 'article' || !article}>
            {article && <ArticleRail key={article.note.id} {...article} />}
          </div>
        </div>
      </div>
    </aside>
  );
}

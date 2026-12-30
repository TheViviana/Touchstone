import type { AskCitation } from '@services';
import { useEffect, useRef } from 'react';
import { useT } from '../i18n/locale-context';

export interface CitationInspectorProps {
  /** 兼容单条调用：未传 citations 时按一条引用处理。 */
  citation?: AskCitation | null;
  /** 当前回答的全部引用；回答完成后默认全部列出，无需先点选。 */
  citations?: AskCitation[];
  /** 高亮条目（0 起始），由回答里的引用序号点击定位。 */
  activeIndex?: number | null;
  onOpenNote(noteId: string): void;
  /** 顶栏右栏按钮折叠时整卡隐藏，不参与栅格。 */
  hidden?: boolean;
}

function field(label: string, value: string | number | null | undefined) {
  return (
    <div className="citation-inspector__field">
      <dt>{label}</dt>
      <dd>{value === null || value === undefined || value === '' ? '—' : value}</dd>
    </div>
  );
}

function noteTarget(citation: AskCitation): string | null {
  return citation.historical ? null : citation.noteId;
}

/** 引用检查器：默认展示当前回答的全部引用；点击卡片任意处或标题/章节可直接回跳原文。 */
export function CitationInspector({
  citation,
  citations,
  activeIndex = null,
  onOpenNote,
  hidden,
}: CitationInspectorProps) {
  const t = useT();
  const list = citations ?? (citation ? [citation] : []);
  const itemRefs = useRef<Array<HTMLLIElement | null>>([]);

  useEffect(() => {
    if (activeIndex === null) return;
    const node = itemRefs.current[activeIndex];
    node?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [activeIndex, list.length]);

  return (
    <aside
      className="citation-inspector"
      hidden={hidden}
      aria-label={t('chat.citation.inspectorAria')}
      data-testid="citation-inspector"
    >
      <h2 className="card-title">
        {t('chat.citation.title')}
        {list.length > 0 ? (
          <span className="citation-inspector__count">
            {t('chat.citation.count', { count: list.length })}
          </span>
        ) : null}
      </h2>
      {list.length === 0 ? (
        <p className="empty-hint">{t('chat.citation.empty')}</p>
      ) : (
        <ol className="citation-inspector__list">
          {list.map((item, index) => {
            const target = noteTarget(item);
            const active = activeIndex === index;
            return (
              <li
                key={`${item.doc}-${item.chunkId ?? ''}-${index}`}
                ref={(node) => {
                  itemRefs.current[index] = node;
                }}
                className={`citation-inspector__item${active ? ' citation-inspector__item--active' : ''}${
                  target ? ' citation-inspector__item--clickable' : ''
                }`}
                data-testid="citation-item"
                data-active={active ? 'true' : 'false'}
                aria-current={active ? 'true' : undefined}
                title={target ? t('chat.citation.clickToOpenTitle') : undefined}
                onClick={() => {
                  if (target) onOpenNote(target);
                }}
              >
                <div className="citation-inspector__item-head">
                  <span className="citation-badge citation-badge--static" aria-hidden="true">
                    {index + 1}
                  </span>
                  {target ? (
                    <button
                      type="button"
                      className="citation-inspector__title-button"
                      data-testid="citation-title-button"
                      title={t('chat.citation.openNoteTitle')}
                      onClick={(event) => {
                        event.stopPropagation();
                        onOpenNote(target);
                      }}
                    >
                      {item.doc}
                    </button>
                  ) : (
                    <span className="citation-inspector__title">{item.doc}</span>
                  )}
                </div>
                <dl className="citation-inspector__facts">
                  <div className="citation-inspector__field">
                    <dt>{t('chat.citation.section')}</dt>
                    <dd>
                      {item.section ? (
                        target ? (
                          <button
                            type="button"
                            className="citation-inspector__section-button"
                            data-testid="citation-section-button"
                            title={t('chat.citation.openNoteTitle')}
                            onClick={(event) => {
                              event.stopPropagation();
                              onOpenNote(target);
                            }}
                          >
                            {item.section}
                          </button>
                        ) : (
                          item.section
                        )
                      ) : (
                        '—'
                      )}
                    </dd>
                  </div>
                  {field(t('chat.citation.chunkId'), item.chunkId)}
                  {field(
                    t('chat.citation.rrScore'),
                    item.rrScore === undefined ? null : item.rrScore.toFixed(3),
                  )}
                </dl>
                {item.historical ? (
                  <p className="citation-inspector__notice">
                    {t('chat.citation.historicalNotice')}
                  </p>
                ) : (
                  <button
                    type="button"
                    className="button citation-inspector__open"
                    data-testid="citation-open"
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpenNote(item.noteId!);
                    }}
                  >
                    {t('chat.citation.openSource')}
                  </button>
                )}
                {item.stale && (
                  <p className="citation-inspector__notice">{t('chat.citation.staleNotice')}</p>
                )}
                <div className="citation-inspector__snippet">
                  <h3 className="citation-inspector__snippet-title">
                    {t('chat.citation.snippetTitle')}
                  </h3>
                  {item.snippet ? (
                    <pre className="citation-inspector__pre">{item.text ?? '—'}</pre>
                  ) : (
                    <p className="empty-hint">
                      {t('chat.citation.snippetMissing', {
                        text: item.text ?? t('chat.citation.snippetFallback'),
                      })}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}

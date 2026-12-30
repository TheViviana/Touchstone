import { createPortal } from 'react-dom';
import type { StagingOriginal } from '@services';
import { useT } from '../i18n/locale-context';
import { Icon } from '../shell/Icon';
import type { LineDiff } from './preview-diff';

export type DiffTone = 'ok' | 'warn' | 'fail';

export interface DiffSummaryItem {
  key: string;
  label: string;
  value: string;
  tone: DiffTone;
}

export interface StagingDiffPreviewProps {
  hasReport: boolean;
  summary: readonly DiffSummaryItem[];
  diff: LineDiff | null;
  original: StagingOriginal | null | undefined;
  draftText: string;
  busy: boolean;
  editorOpen: boolean;
  onDraftChange(value: string): void;
  onOpenEditor(): void;
  onCloseEditor(): void;
}

/** 待审核条目的差异对比、暂存正文入口与铺满式暂存正文编辑器浮窗。 */
export function StagingDiffPreview({
  hasReport,
  summary,
  diff,
  original,
  draftText,
  busy,
  editorOpen,
  onDraftChange,
  onOpenEditor,
  onCloseEditor,
}: StagingDiffPreviewProps) {
  const t = useT();
  return (
    <>
      <div className="staging-diff">
        <div className="staging-diff__head">
          <p className="column-title">{t('staging.diff.title')}</p>
          {diff && (
            <span className="staging-diff__stats" data-testid="staging-diff-stats">
              +{diff.additions} −{diff.removals}
            </span>
          )}
        </div>
        {hasReport && (
          <ul className="staging-diff__summary" data-testid="staging-diff-summary">
            {summary.length === 0 ? (
              <li className="diff-item diff-item--ok">{t('staging.diff.identical')}</li>
            ) : (
              summary.map((item) => (
                <li key={item.key} className={`diff-item diff-item--${item.tone}`}>
                  <span className="diff-item__label">{item.label}</span>
                  <span className="diff-item__value">{item.value}</span>
                </li>
              ))
            )}
          </ul>
        )}
        {original === undefined && (
          <p className="empty-hint">{t('staging.diff.loadingOriginal')}</p>
        )}
        {original === null && (
          <p className="empty-hint" data-testid="staging-diff-unavailable">
            {t('staging.diff.unavailable')}
          </p>
        )}
        {original && original.text === null && (
          <p className="empty-hint" data-testid="staging-diff-unavailable">
            {t('staging.diff.unavailableWithReason', {
              reason: original.reason ?? t('staging.diff.notReadable'),
            })}
          </p>
        )}
        {diff && diff.lines.length === 0 && (
          <p className="empty-hint" data-testid="staging-diff-empty">
            {t('staging.diff.noTextDiff')}
          </p>
        )}
        {diff && diff.lines.length > 0 && (
          <ol className="staging-diff__list" data-testid="staging-diff">
            {diff.lines.map((line, index) => (
              <li
                key={index}
                className={`staging-diff__line staging-diff__line--${line.kind}`}
                data-kind={line.kind}
              >
                <span className="staging-diff__mark" aria-hidden="true">
                  {line.kind === 'add'
                    ? '+'
                    : line.kind === 'remove'
                      ? '−'
                      : line.kind === 'gap'
                        ? '⋯'
                        : ' '}
                </span>
                <span className="staging-diff__text">{line.text || ' '}</span>
              </li>
            ))}
          </ol>
        )}
        {diff?.truncated && <p className="empty-hint">{t('staging.diff.truncated')}</p>}
        <div className="staging-draft">
          <span className="staging-draft__label">{t('staging.diff.draftLabel')}</span>
          <span className="staging-draft__hint">{t('staging.diff.draftHint')}</span>
          <span className="staging-draft__size">
            {t('staging.diff.charCount', { count: draftText.length })}
          </span>
          <button
            type="button"
            className="button button--soft"
            data-testid="open-draft-editor"
            disabled={busy}
            onClick={onOpenEditor}
          >
            {t('staging.diff.editDraft')}
          </button>
        </div>
      </div>
      {editorOpen
        ? createPortal(
            <div
              className="editor-modal"
              role="presentation"
              onPointerDown={(event) => {
                if (event.target === event.currentTarget) onCloseEditor();
              }}
            >
              <div
                className="editor-modal__panel"
                role="dialog"
                aria-modal="true"
                aria-label={t('staging.diff.editorTitle')}
              >
                <header className="editor-modal__head">
                  <span className="editor-modal__title">{t('staging.diff.editorTitle')}</span>
                  <button
                    type="button"
                    className="button button--ghost button--icon"
                    aria-label={t('staging.diff.closeEditorAria')}
                    onClick={onCloseEditor}
                  >
                    <Icon name="x" />
                  </button>
                </header>
                <textarea
                  className="input staging-editor editor-modal__body"
                  aria-label={t('staging.diff.draftLabel')}
                  autoFocus
                  disabled={busy}
                  value={draftText}
                  onChange={(event) => onDraftChange(event.target.value)}
                />
                <footer className="editor-modal__foot">
                  <span className="empty-hint">{t('staging.diff.editorHint')}</span>
                  <button
                    type="button"
                    className="button"
                    data-testid="close-draft-editor"
                    onClick={onCloseEditor}
                  >
                    {t('staging.diff.done')}
                  </button>
                </footer>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

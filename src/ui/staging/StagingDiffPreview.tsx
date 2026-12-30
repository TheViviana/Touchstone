import { createPortal } from 'react-dom';
import type { StagingOriginal } from '@services';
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
  return (
    <>
      <div className="staging-diff">
        <div className="staging-diff__head">
          <p className="column-title">差异 · 与原件对比</p>
          {diff && (
            <span className="staging-diff__stats" data-testid="staging-diff-stats">
              +{diff.additions} −{diff.removals}
            </span>
          )}
        </div>
        {hasReport && (
          <ul className="staging-diff__summary" data-testid="staging-diff-summary">
            {summary.length === 0 ? (
              <li className="diff-item diff-item--ok">指标与原件一致，无删除块与告警</li>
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
        {original === undefined && <p className="empty-hint">正在读取原件…</p>}
        {original === null && (
          <p className="empty-hint" data-testid="staging-diff-unavailable">
            没有可读的原件记录，无法逐行对比；请以上方覆盖报告为准。
          </p>
        )}
        {original && original.text === null && (
          <p className="empty-hint" data-testid="staging-diff-unavailable">
            {original.reason ?? '原件不是可读文本'}；请以上方覆盖报告与删除块为准。
          </p>
        )}
        {diff && diff.lines.length === 0 && (
          <p className="empty-hint" data-testid="staging-diff-empty">
            未发现文字差异，结构指标见上方覆盖报告。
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
        {diff?.truncated && (
          <p className="empty-hint">差异较多，仅展示前 240 行；完整内容见下方暂存正文。</p>
        )}
        <div className="staging-draft">
          <span className="staging-draft__label">暂存正文</span>
          <span className="staging-draft__hint">
            改完点上方「保存并重测」，覆盖报告会按新正文重新计算。
          </span>
          <span className="staging-draft__size">{draftText.length} 字符</span>
          <button
            type="button"
            className="button button--soft"
            data-testid="open-draft-editor"
            disabled={busy}
            onClick={onOpenEditor}
          >
            编辑正文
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
                aria-label="编辑暂存正文"
              >
                <header className="editor-modal__head">
                  <span className="editor-modal__title">编辑暂存正文</span>
                  <button
                    type="button"
                    className="button button--ghost button--icon"
                    aria-label="关闭编辑器"
                    onClick={onCloseEditor}
                  >
                    <Icon name="x" />
                  </button>
                </header>
                <textarea
                  className="input staging-editor editor-modal__body"
                  aria-label="暂存正文"
                  autoFocus
                  disabled={busy}
                  value={draftText}
                  onChange={(event) => onDraftChange(event.target.value)}
                />
                <footer className="editor-modal__foot">
                  <span className="empty-hint">浮窗里可以铺满屏幕高度，改完点「保存并重测」。</span>
                  <button
                    type="button"
                    className="button"
                    data-testid="close-draft-editor"
                    onClick={onCloseEditor}
                  >
                    完成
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

import { EditorView } from '@codemirror/view';
import { locateAnnotation } from '@kernel';
import type { Verdict, VerdictAnnotation } from '@kernel';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useServices } from '../shell/services-context';
import { useVerdictRecords } from '../assistant/useAssistantLibrary';
import { getActiveEditorView } from '../editor/active-editor';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { Popover } from '../shell/Popover';
import { verdictLabel } from '../workspace-meta';

const VERDICTS: readonly Verdict[] = ['supported', 'refuted', 'open'];
const NO_ANNOTATIONS: readonly VerdictAnnotation[] = [];

interface AnnotationDraft {
  quote: string;
  start: number;
  end: number;
  verdict: Verdict;
  reason: string;
}

export interface SentencePanelProps {
  noteId: string;
  body: string;
  verdict: Verdict;
}

function readEditorSelection(): AnnotationDraft | null {
  const view = getActiveEditorView();
  if (!view) return null;
  const { from, to } = view.state.selection.main;
  if (to <= from) return null;
  const raw = view.state.sliceDoc(from, to);
  const quote = raw.trim();
  if (quote === '') return null;
  const leading = raw.length - raw.trimStart().length;
  const start = Math.max(0, from + leading);
  return {
    quote: quote.slice(0, 2000),
    start,
    end: start + Math.min(quote.length, 2000),
    verdict: 'open',
    reason: '',
  };
}

/**
 * 句级标注（ADR 0088 方案 B）：在正文选中一句话或一段话，标记支持/证伪/待验证并附理由。
 * 数据挂在结论记录的 annotations 字段，随工作区保存和笔记删除联动清理。
 */
export function SentencePanel({ noteId, body, verdict }: SentencePanelProps) {
  const t = useT();
  const locale = useLocale();
  const { verdictRecords } = useServices().assistant;
  const records = useVerdictRecords();
  const record = records[noteId] ?? null;
  const annotations = record?.annotations ?? NO_ANNOTATIONS;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<ErrorDisplay | null>(null);
  const [draft, setDraft] = useState<AnnotationDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const anchorRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    setOpen(false);
    setError(null);
    setDraft(null);
    setSaving(false);
    setBusyId('');
  }, [noteId]);

  const located = useMemo(
    () =>
      annotations.map((annotation) => ({
        annotation,
        range: locateAnnotation(body, annotation.quote, annotation.start),
      })),
    [annotations, body],
  );

  function beginAnnotation(): void {
    setError(null);
    if (!getActiveEditorView()) {
      setError({ message: t('verdict.sentence.noEditor') });
      return;
    }
    const selection = readEditorSelection();
    if (!selection) {
      setError({ message: t('verdict.sentence.noSelection') });
      return;
    }
    setDraft({ ...selection, verdict });
  }

  async function saveDraft(): Promise<void> {
    if (!draft || saving) return;
    setSaving(true);
    setError(null);
    try {
      await verdictRecords.saveAnnotation(
        noteId,
        {
          quote: draft.quote,
          start: draft.start,
          end: draft.end,
          verdict: draft.verdict,
          reason: draft.reason,
        },
        verdict,
        locale,
      );
      setDraft(null);
    } catch (caught) {
      setError(errorDisplay(caught, t, 'verdict.sentence.saveFailed', locale));
    } finally {
      setSaving(false);
    }
  }

  function locateInEditor(annotation: VerdictAnnotation): void {
    const range = locateAnnotation(body, annotation.quote, annotation.start);
    if (!range) {
      setError({ message: t('verdict.sentence.staleCannotLocate') });
      return;
    }
    const view = getActiveEditorView();
    if (!view) {
      setError({ message: t('verdict.sentence.noEditorLocate') });
      return;
    }
    setError(null);
    view.dispatch({
      selection: { anchor: range.start, head: range.end },
      effects: EditorView.scrollIntoView(range.start),
    });
    view.focus();
    setOpen(false);
  }

  async function removeAnnotation(annotationId: string): Promise<void> {
    if (busyId !== '') return;
    setBusyId(annotationId);
    setError(null);
    try {
      await verdictRecords.removeAnnotation(noteId, annotationId, locale);
    } catch (caught) {
      setError(errorDisplay(caught, t, 'verdict.sentence.deleteFailed', locale));
    } finally {
      setBusyId('');
    }
  }

  return (
    <span className="popover-anchor sentence-panel-anchor" ref={anchorRef}>
      <button
        type="button"
        className="button button--ghost sentence-panel-toggle"
        data-testid="sentence-panel-trigger"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {t('verdict.sentence.title')}
        {annotations.length > 0 ? ` · ${annotations.length}` : ''}
      </button>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        label={t('verdict.sentence.title')}
        anchorRef={anchorRef}
        align="left"
        className="popover--sentence"
      >
        <section className="sentence-panel" data-testid="sentence-panel">
          <div className="sentence-panel__head">
            <span className="sentence-panel__title">
              {t('verdict.sentence.panelTitle', { count: annotations.length })}
            </span>
            <button
              type="button"
              className="button button--ghost"
              data-testid="sentence-begin"
              onClick={beginAnnotation}
            >
              {t('verdict.sentence.begin')}
            </button>
          </div>
          <p className="settings-hint">{t('verdict.sentence.hint')}</p>
          {error ? (
            <ErrorBanner
              message={error.message}
              detail={error.detail}
              code={error.code}
              testId="sentence-error"
            />
          ) : null}
          {draft ? (
            <div className="sentence-panel__draft" data-testid="sentence-draft">
              <blockquote className="sentence-panel__quote" data-testid="sentence-draft-quote">
                {draft.quote}
              </blockquote>
              <div
                className="sentence-panel__verdicts"
                role="group"
                aria-label={t('verdict.sentence.verdictGroupAria')}
              >
                {VERDICTS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="button button--ghost sentence-panel__verdict"
                    data-testid={`sentence-draft-verdict-${item}`}
                    aria-pressed={draft.verdict === item}
                    onClick={() => setDraft({ ...draft, verdict: item })}
                  >
                    {verdictLabel(item, locale)}
                  </button>
                ))}
              </div>
              <label className="settings-field">
                <span>{t('verdict.sentence.reasonLabel')}</span>
                <textarea
                  className="input"
                  rows={2}
                  maxLength={500}
                  aria-label={t('verdict.sentence.reasonAria')}
                  placeholder={t('verdict.sentence.reasonPlaceholder')}
                  value={draft.reason}
                  onChange={(event) => setDraft({ ...draft, reason: event.target.value })}
                />
              </label>
              <div className="sentence-panel__actions">
                <button
                  type="button"
                  className="button button--accent"
                  data-testid="sentence-save"
                  disabled={saving}
                  onClick={() => void saveDraft()}
                >
                  {saving ? t('verdict.sentence.saving') : t('verdict.sentence.save')}
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  data-testid="sentence-cancel"
                  disabled={saving}
                  onClick={() => {
                    setDraft(null);
                    setError(null);
                  }}
                >
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          ) : null}
          {located.length === 0 ? (
            <p className="settings-hint" data-testid="sentence-empty">
              {t('verdict.sentence.empty')}
            </p>
          ) : (
            <ul className="sentence-panel__list" data-testid="sentence-list">
              {located.map(({ annotation, range }) => (
                <li
                  key={annotation.id}
                  className="sentence-panel__item"
                  data-testid="sentence-item"
                  data-stale={range === null ? 'true' : 'false'}
                >
                  <div className="sentence-panel__item-head">
                    <span
                      className={`sentence-panel__badge sentence-panel__badge--${annotation.verdict}`}
                    >
                      {verdictLabel(annotation.verdict, locale)}
                    </span>
                    {range === null ? (
                      <span className="sentence-panel__stale" data-testid="sentence-stale">
                        {t('verdict.sentence.stale')}
                      </span>
                    ) : null}
                    <span className="sentence-panel__item-actions">
                      <button
                        type="button"
                        className="button button--ghost"
                        data-testid="sentence-locate"
                        disabled={range === null}
                        title={
                          range === null
                            ? t('verdict.sentence.locateTitleStale')
                            : t('verdict.sentence.locateTitle')
                        }
                        onClick={() => locateInEditor(annotation)}
                      >
                        {t('verdict.sentence.locate')}
                      </button>
                      <button
                        type="button"
                        className="button button--ghost"
                        data-testid="sentence-delete"
                        disabled={busyId !== ''}
                        onClick={() => void removeAnnotation(annotation.id)}
                      >
                        {busyId === annotation.id
                          ? t('verdict.sentence.deleting')
                          : t('common.delete')}
                      </button>
                    </span>
                  </div>
                  <blockquote className="sentence-panel__quote">{annotation.quote}</blockquote>
                  {annotation.reason !== '' ? (
                    <p className="sentence-panel__reason">
                      {t('verdict.reasonPrefix')}
                      {annotation.reason}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </Popover>
    </span>
  );
}

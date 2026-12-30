import { EditorView } from '@codemirror/view';
import { locateAnnotation } from '@kernel';
import type { Verdict, VerdictAnnotation } from '@kernel';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useServices } from '../shell/services-context';
import { useVerdictRecords } from '../assistant/useAssistantLibrary';
import { getActiveEditorView } from '../editor/active-editor';
import { Popover } from '../shell/Popover';
import { VERDICT_LABEL } from '../workspace-meta';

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

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message !== '' ? error.message : '操作失败，请重试';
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
  const { verdictRecords } = useServices().assistant;
  const records = useVerdictRecords();
  const record = records[noteId] ?? null;
  const annotations = record?.annotations ?? NO_ANNOTATIONS;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<AnnotationDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const anchorRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    setOpen(false);
    setError('');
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
    setError('');
    if (!getActiveEditorView()) {
      setError('当前没有可用的编辑区，请切到编辑或分栏视图并选中句子');
      return;
    }
    const selection = readEditorSelection();
    if (!selection) {
      setError('请先在正文中选中要标注的句子或段落');
      return;
    }
    setDraft({ ...selection, verdict });
  }

  async function saveDraft(): Promise<void> {
    if (!draft || saving) return;
    setSaving(true);
    setError('');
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
      );
      setDraft(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  function locateInEditor(annotation: VerdictAnnotation): void {
    const range = locateAnnotation(body, annotation.quote, annotation.start);
    if (!range) {
      setError('原文已被改动或删除，无法定位该标注；可以直接删除这条标注');
      return;
    }
    const view = getActiveEditorView();
    if (!view) {
      setError('当前没有可用的编辑区，请切到编辑或分栏视图后再定位');
      return;
    }
    setError('');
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
    setError('');
    try {
      await verdictRecords.removeAnnotation(noteId, annotationId);
    } catch (caught) {
      setError(errorMessage(caught));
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
        句级标注{annotations.length > 0 ? ` · ${annotations.length}` : ''}
      </button>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        label="句级标注"
        anchorRef={anchorRef}
        align="left"
        className="popover--sentence"
      >
        <section className="sentence-panel" data-testid="sentence-panel">
          <div className="sentence-panel__head">
            <span className="sentence-panel__title">句级标注（{annotations.length}）</span>
            <button
              type="button"
              className="button button--ghost"
              data-testid="sentence-begin"
              onClick={beginAnnotation}
            >
              标注选中文本
            </button>
          </div>
          <p className="settings-hint">
            在正文中选中一句话或一段话，再点「标注选中文本」。正文改动后按原文自动重新定位。
          </p>
          {error ? (
            <p className="error-banner" role="alert" data-testid="sentence-error">
              {error}
            </p>
          ) : null}
          {draft ? (
            <div className="sentence-panel__draft" data-testid="sentence-draft">
              <blockquote className="sentence-panel__quote" data-testid="sentence-draft-quote">
                {draft.quote}
              </blockquote>
              <div className="sentence-panel__verdicts" role="group" aria-label="句级判定">
                {VERDICTS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="button button--ghost sentence-panel__verdict"
                    data-testid={`sentence-draft-verdict-${item}`}
                    aria-pressed={draft.verdict === item}
                    onClick={() => setDraft({ ...draft, verdict: item })}
                  >
                    {VERDICT_LABEL[item]}
                  </button>
                ))}
              </div>
              <label className="settings-field">
                <span>标注理由（可选）</span>
                <textarea
                  className="input"
                  rows={2}
                  maxLength={500}
                  aria-label="句级标注理由"
                  placeholder="为什么这样标注这句话？"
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
                  {saving ? '保存中…' : '保存标注'}
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  data-testid="sentence-cancel"
                  disabled={saving}
                  onClick={() => {
                    setDraft(null);
                    setError('');
                  }}
                >
                  取消
                </button>
              </div>
            </div>
          ) : null}
          {located.length === 0 ? (
            <p className="settings-hint" data-testid="sentence-empty">
              还没有句级标注。选中正文中的一句话，再点「标注选中文本」。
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
                      {VERDICT_LABEL[annotation.verdict]}
                    </span>
                    {range === null ? (
                      <span className="sentence-panel__stale" data-testid="sentence-stale">
                        原文已变化
                      </span>
                    ) : null}
                    <span className="sentence-panel__item-actions">
                      <button
                        type="button"
                        className="button button--ghost"
                        data-testid="sentence-locate"
                        disabled={range === null}
                        title={range === null ? '原文已变化，无法定位' : '在编辑区选中这段原文'}
                        onClick={() => locateInEditor(annotation)}
                      >
                        定位
                      </button>
                      <button
                        type="button"
                        className="button button--ghost"
                        data-testid="sentence-delete"
                        disabled={busyId !== ''}
                        onClick={() => void removeAnnotation(annotation.id)}
                      >
                        {busyId === annotation.id ? '删除中…' : '删除'}
                      </button>
                    </span>
                  </div>
                  <blockquote className="sentence-panel__quote">{annotation.quote}</blockquote>
                  {annotation.reason !== '' ? (
                    <p className="sentence-panel__reason">理由：{annotation.reason}</p>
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

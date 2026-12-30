import { renderPanoramaMarkdown, type PanoramaDiff, type PanoramaSnapshot } from '@kernel';
import type { MessageKey } from '@kernel';
import type { PanoramaService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';

function diffSummary(diff: PanoramaDiff, t: ReturnType<typeof useT>): string {
  if (diff.initial) {
    return t('content.panorama.diffInitial', {
      nodes: diff.addedNodes.length,
      edges: diff.addedEdges.length,
      inferences: diff.addedInferences.length,
    });
  }
  if (diff.empty) return t('content.panorama.diffEmpty');
  const parts: string[] = [];
  if (diff.addedNodes.length > 0) {
    parts.push(t('content.panorama.diffAddedNodes', { count: diff.addedNodes.length }));
  }
  if (diff.removedNodes.length > 0) {
    parts.push(t('content.panorama.diffRemovedNodes', { count: diff.removedNodes.length }));
  }
  if (diff.changedNodes.length > 0) {
    parts.push(t('content.panorama.diffChangedNodes', { count: diff.changedNodes.length }));
  }
  if (diff.addedEdges.length > 0) {
    parts.push(t('content.panorama.diffAddedEdges', { count: diff.addedEdges.length }));
  }
  if (diff.removedEdges.length > 0) {
    parts.push(t('content.panorama.diffRemovedEdges', { count: diff.removedEdges.length }));
  }
  if (diff.changedEdges.length > 0) {
    parts.push(t('content.panorama.diffChangedEdges', { count: diff.changedEdges.length }));
  }
  if (diff.addedInferences.length > 0) {
    parts.push(t('content.panorama.diffAddedInferences', { count: diff.addedInferences.length }));
  }
  if (diff.removedInferences.length > 0) {
    parts.push(
      t('content.panorama.diffRemovedInferences', { count: diff.removedInferences.length }),
    );
  }
  return t('content.panorama.diffChanged', {
    parts: parts.join(t('content.panorama.listSeparator')),
  });
}

export interface PanoramaPanelProps {
  panorama: PanoramaService;
}

/**
 * 项目全景面板（ADR 0035）：只读已发布知识生成；事实与模型推断分栏展示，
 * 所有节点带 note_id；可重跑看结构 diff；另存为笔记写入待审核（staging + 保真基线）。
 */
export function PanoramaPanel({ panorama }: PanoramaPanelProps) {
  const t = useT();
  const locale = useLocale();
  const [snapshot, setSnapshot] = useState<PanoramaSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<{ cause: unknown; fallback: MessageKey } | null>(null);
  const [diff, setDiff] = useState<PanoramaDiff | null>(null);
  const [message, setMessage] = useState('');

  const display = failure ? errorDisplay(failure.cause, t, failure.fallback, locale) : null;

  const load = useCallback(async () => {
    setLoading(true);
    setFailure(null);
    try {
      setSnapshot(await panorama.load());
    } catch (loadError) {
      setFailure({ cause: loadError, fallback: 'content.panorama.loadFailed' });
    } finally {
      setLoading(false);
    }
  }, [panorama]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(): Promise<void> {
    if (running) return;
    setRunning(true);
    setFailure(null);
    setMessage('');
    try {
      const result = await panorama.run(undefined, locale);
      setSnapshot(result.snapshot);
      setDiff(result.diff);
      setMessage(t('content.panorama.runSuccess'));
    } catch (runError) {
      setFailure({ cause: runError, fallback: 'content.panorama.runFailed' });
    } finally {
      setRunning(false);
    }
  }

  async function saveAsNote(): Promise<void> {
    if (saving || !snapshot) return;
    setSaving(true);
    setFailure(null);
    setMessage('');
    try {
      const note = await panorama.saveAsNote(undefined, locale);
      setMessage(t('content.panorama.saveSuccess', { title: note.title }));
    } catch (saveError) {
      setFailure({ cause: saveError, fallback: 'content.panorama.saveFailed' });
    } finally {
      setSaving(false);
    }
  }

  const nodeTitle = new Map((snapshot?.nodes ?? []).map((node) => [node.id, node.title]));
  const factEdges = (snapshot?.edges ?? []).filter((edge) => edge.origin === 'fact');
  const inferredEdges = (snapshot?.edges ?? []).filter((edge) => edge.origin === 'inferred');
  const separator = t('content.panorama.listSeparator');

  return (
    <section
      className="panorama-panel"
      aria-label={t('content.panorama.title')}
      data-testid="panorama-panel"
    >
      <header className="panorama-panel__head">
        <div>
          <h3 className="card-title">{t('content.panorama.title')}</h3>
          <p className="knowledge-head__hint">{t('content.panorama.description')}</p>
        </div>
        <div className="panorama-panel__actions">
          <button
            type="button"
            className="button button--accent"
            data-testid="panorama-run"
            disabled={running || loading}
            onClick={() => void run()}
          >
            {running
              ? t('content.panorama.running')
              : snapshot
                ? t('content.panorama.rerun')
                : t('content.panorama.run')}
          </button>
          <button
            type="button"
            className="button"
            data-testid="panorama-save"
            disabled={saving || !snapshot}
            onClick={() => void saveAsNote()}
          >
            {saving ? t('content.panorama.saving') : t('content.panorama.saveAsNote')}
          </button>
        </div>
      </header>

      {display ? (
        <ErrorBanner
          message={display.message}
          {...(display.code ? { code: display.code } : {})}
          {...(display.detail ? { detail: display.detail } : {})}
          testId="panorama-error"
        />
      ) : null}
      {message ? (
        <p className="panorama-panel__message" role="status" data-testid="panorama-message">
          {message}
        </p>
      ) : null}
      {diff ? (
        <p className="panorama-panel__diff" data-testid="panorama-diff">
          {t('content.panorama.diffLabel', { summary: diffSummary(diff, t) })}
        </p>
      ) : null}

      {loading ? (
        <p className="empty-hint">{t('content.panorama.loading')}</p>
      ) : !snapshot ? (
        <p className="empty-hint" data-testid="panorama-empty">
          {t('content.panorama.empty')}
        </p>
      ) : (
        <>
          <p className="panorama-panel__meta" data-testid="panorama-meta">
            {t('content.panorama.meta', {
              generatedAt: snapshot.generatedAt,
              count: snapshot.nodes.length,
              modelStatus: snapshot.modelUsed
                ? t('content.panorama.modelEnabled')
                : t('content.panorama.modelDisabled'),
            })}
          </p>

          <div className="panorama-panel__section" data-testid="panorama-facts">
            <h4 className="panorama-panel__title">{t('content.panorama.factsTitle')}</h4>
            {snapshot.nodes.length === 0 ? (
              <p className="empty-hint">{t('content.panorama.noNotes')}</p>
            ) : (
              <ul className="panorama-node-list">
                {snapshot.nodes.map((node) => (
                  <li key={node.id} className="panorama-node" data-testid="panorama-node">
                    <div className="panorama-node__head">
                      <span className="panorama-node__title">{node.title}</span>
                      <span className="panorama-badge panorama-badge--fact">
                        {t('content.panorama.badgeFact')}
                      </span>
                      <code className="panorama-node__id">{node.noteId}</code>
                    </div>
                    {node.tags.length > 0 ? (
                      <p className="panorama-node__tags">
                        {t('content.panorama.tags', { tags: node.tags.join(separator) })}
                      </p>
                    ) : null}
                    {node.summary ? <p className="panorama-node__summary">{node.summary}</p> : null}
                  </li>
                ))}
              </ul>
            )}
            {factEdges.length > 0 ? (
              <ul className="panorama-edge-list" data-testid="panorama-fact-edges">
                {factEdges.map((edge) => (
                  <li key={edge.id} className="panorama-edge" data-testid="panorama-edge">
                    {t('content.panorama.edge', {
                      from: nodeTitle.get(edge.from) ?? edge.from,
                      to: nodeTitle.get(edge.to) ?? edge.to,
                      label: edge.label,
                    })}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="panorama-panel__section" data-testid="panorama-inferred">
            <h4 className="panorama-panel__title">{t('content.panorama.inferredTitle')}</h4>
            {!snapshot.modelUsed ? (
              <p className="empty-hint">{t('content.panorama.noModel')}</p>
            ) : snapshot.inferences.length === 0 && inferredEdges.length === 0 ? (
              <p className="empty-hint">{t('content.panorama.noInference')}</p>
            ) : (
              <>
                <ul className="panorama-inference-list">
                  {snapshot.inferences.map((item) => (
                    <li
                      key={item.text}
                      className="panorama-inference"
                      data-testid="panorama-inference"
                    >
                      <span className="panorama-badge panorama-badge--inferred">
                        {t('content.panorama.badgeInference')}
                      </span>
                      <span>{item.text}</span>
                      <span className="panorama-inference__refs">
                        {t('content.panorama.inferenceRefs', {
                          ids: item.noteIds.join(separator),
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
                {inferredEdges.length > 0 ? (
                  <ul className="panorama-edge-list">
                    {inferredEdges.map((edge) => {
                      const fromNoteId = edge.from.replace(/^note:/, '');
                      const toNoteId = edge.to.replace(/^note:/, '');
                      return (
                        <li
                          key={edge.id}
                          className="panorama-edge panorama-edge--inferred"
                          data-testid="panorama-inferred-edge"
                        >
                          {t('content.panorama.inferredEdge', {
                            from: nodeTitle.get(edge.from) ?? fromNoteId,
                            to: nodeTitle.get(edge.to) ?? toNoteId,
                            label: edge.label,
                            fromId: fromNoteId,
                            toId: toNoteId,
                          })}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </>
            )}
          </div>

          {snapshot.warnings.length > 0 ? (
            <div className="panorama-panel__section" data-testid="panorama-warnings">
              <h4 className="panorama-panel__title">{t('content.panorama.warningsTitle')}</h4>
              <ul className="panorama-warning-list">
                {snapshot.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <details className="panorama-doc">
            <summary data-testid="panorama-doc-summary">{t('content.panorama.docSummary')}</summary>
            <pre className="panorama-doc__body" data-testid="panorama-markdown">
              {renderPanoramaMarkdown(snapshot)}
            </pre>
          </details>
        </>
      )}
    </section>
  );
}

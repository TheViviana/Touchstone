import { useEffect, useMemo, useState } from 'react';
import type { CoverageMetric, MessageKey, Note } from '@kernel';
import type {
  FileDropSubscribe,
  FilePicker,
  StagedReview,
  StagingOriginal,
  StagingService,
} from '@services';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { CoverageReportView, enterReviewBlocked } from './CoverageReport';
import { ImportDropZone } from './ImportDropZone';
import { diffText } from './preview-diff';
import { StagingDiffPreview, type DiffSummaryItem } from './StagingDiffPreview';

export interface StagingPanelProps {
  staging: StagingService;
  onPromoted?(note: Note): void;
  /** 一次导入结束（无论成败）后通知上级刷新任务日志。 */
  onImported?(): void;
  /** 待审核条目数变化，用于右栏分段计数。 */
  onCountChange?(count: number): void;
  /** 待审核条目标题，供右栏红色数字弹出标题列表。 */
  onPendingChange?(items: { id: string; title: string }[]): void;
  /** 从标题列表点选某条时聚焦到该条。 */
  focusId?: string | null;
  /** 原生窗口的拖放订阅；有则拖拽由 Tauri 事件驱动，否则用 HTML5 事件。 */
  subscribe?: FileDropSubscribe;
  /** 桌面端系统文件选择；浏览器预览不传。 */
  picker?: FilePicker;
}

const SUMMARY_METRICS: readonly CoverageMetric[] = [
  'chars',
  'headings',
  'links',
  'images',
  'tables',
  'tableRows',
  'tableCells',
  'footnotes',
];

const SUMMARY_METRIC_KEYS: Record<CoverageMetric, MessageKey> = {
  chars: 'staging.coverage.metric.chars',
  headings: 'staging.coverage.metric.headings',
  links: 'staging.coverage.metric.links',
  images: 'staging.coverage.metric.images',
  tables: 'staging.coverage.metric.tables',
  tableRows: 'staging.coverage.metric.tableRows',
  tableCells: 'staging.coverage.metric.tableCells',
  footnotes: 'staging.coverage.metric.footnotes',
};

/**
 * 待审核区：选择或拖入文件 → 列出转换结果 → 折叠覆盖报告 → 达标后「进入审核」提升进 library。
 * 条目状态只来自服务回读结果，不用界面猜测：报告缺失时不给进入审核的入口。
 * 四个操作按钮统一放在报告之外排成一行，报告本身可折叠，避免报告把按钮挤出可视区。
 */
export function StagingPanel({
  staging,
  onPromoted,
  onImported,
  onCountChange,
  onPendingChange,
  focusId,
  subscribe,
  picker,
}: StagingPanelProps) {
  const t = useT();
  const locale = useLocale();
  const [items, setItems] = useState<StagedReview[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorDisplay | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [editorOpen, setEditorOpen] = useState(false);
  const [baselineConfirmed, setBaselineConfirmed] = useState(false);
  /** undefined = 正在读取；null = 没有导入记录或读取失败。 */
  const [original, setOriginal] = useState<StagingOriginal | null | undefined>(undefined);

  // 右栏需要知道待审核数量与标题；计数只跟随服务回读结果，不由界面猜测。
  useEffect(() => {
    if (!editorOpen) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setEditorOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [editorOpen]);

  useEffect(() => {
    onCountChange?.(items.length);
    onPendingChange?.(
      items.map((item) => ({
        id: item.note.id,
        title: item.note.title || t('staging.panel.untitled'),
      })),
    );
  }, [items, onCountChange, onPendingChange, t]);

  const selected = items.find((item) => item.note.id === selectedId) ?? items[0] ?? null;
  const selectedIdValue = selected?.note.id ?? null;
  const selectedBody = selected?.note.body ?? '';

  // 从标题列表点选某条时，把它设为当前条目。
  useEffect(() => {
    if (focusId) setSelectedId(focusId);
  }, [focusId]);

  // 换条目时保真基线要重新核对，避免上一份报告的勾选被沿用。
  useEffect(() => {
    setBaselineConfirmed(false);
  }, [selectedIdValue]);

  // 原件只在条目切换时读一次；差异随正文（重测/重转/编辑）实时重算。
  useEffect(() => {
    if (!selectedIdValue) {
      setOriginal(undefined);
      return;
    }
    let cancelled = false;
    setOriginal(undefined);
    void staging
      .originalText(selectedIdValue, locale)
      .then((value) => {
        if (!cancelled) setOriginal(value);
      })
      .catch(() => {
        if (!cancelled) setOriginal(null);
      });
    return () => {
      cancelled = true;
    };
  }, [staging, selectedIdValue, locale]);

  const diff = useMemo(() => {
    if (!original || original.text === null) return null;
    return diffText(original.text, selectedBody, original.kind);
  }, [original, selectedBody]);

  // 差异摘要只看原件与产出的不一致项：指标变化、删除块、限制与告警。
  const summary = useMemo<DiffSummaryItem[]>(() => {
    const report = selected?.report;
    if (!report) return [];
    const list: DiffSummaryItem[] = [];
    for (const metric of SUMMARY_METRICS) {
      const from = report.source[metric];
      const to = report.output[metric];
      if (from === to) continue;
      list.push({
        key: metric,
        label: t(SUMMARY_METRIC_KEYS[metric]),
        value: `${from} → ${to}`,
        tone: 'fail',
      });
    }
    if (report.removedBlocks.length > 0) {
      list.push({
        key: 'blocks',
        label: t('staging.panel.summary.blocks'),
        value: t('staging.panel.summary.blocksValue', { count: report.removedBlocks.length }),
        tone: 'warn',
      });
    }
    if (report.limitations.length > 0) {
      list.push({
        key: 'gaps',
        label: t('staging.panel.summary.gaps'),
        value: t('staging.panel.summary.gapsValue', { count: report.limitations.length }),
        tone: 'warn',
      });
    }
    if ((report.brokenRefs ?? []).length > 0) {
      list.push({
        key: 'brokenRefs',
        label: t('staging.panel.summary.brokenRefs'),
        value: t('staging.panel.summary.brokenRefsValue', {
          count: report.brokenRefs?.length ?? 0,
        }),
        tone: 'warn',
      });
    }
    if (report.warnings.length > 0) {
      list.push({
        key: 'warnings',
        label: t('staging.panel.summary.warnings'),
        value: t('staging.panel.summary.warningsValue', { count: report.warnings.length }),
        tone: 'warn',
      });
    }
    return list;
  }, [selected, t]);

  const blocked = useMemo(() => {
    if (!selected?.report) return '';
    return enterReviewBlocked(selected.report, { baselineConfirmed, locale });
  }, [selected, baselineConfirmed, locale]);

  // 待审核区是闸门而不是漏斗：重启后从 staging/ 读回，不依赖本次会话的内存状态。
  useEffect(() => {
    let cancelled = false;
    void staging
      .list()
      .then((listed) => {
        if (!cancelled) setItems(listed);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [staging]);

  /** 正文被服务端重写或条目移出后，旧草稿不再可信，必须一起清掉，避免下次保存用旧正文覆盖。 */
  function clearDraft(...ids: string[]) {
    setDrafts((current) => {
      if (!ids.some((id) => id in current)) return current;
      const next = { ...current };
      for (const id of ids) delete next[id];
      return next;
    });
  }

  async function handleImport(paths: string[]) {
    setBusy(true);
    setError(null);
    try {
      const imported = await staging.import(paths, locale);
      clearDraft(...imported.map((next) => next.note.id));
      setItems((current) => [
        ...current.filter((item) => !imported.some((next) => next.note.id === item.note.id)),
        ...imported,
      ]);
      setSelectedId(imported[0]?.note.id ?? null);
    } catch (failure) {
      setError(errorDisplay(failure, t, 'staging.panel.importFailed', locale));
      throw failure;
    } finally {
      setBusy(false);
      onImported?.();
    }
  }

  async function handleEnterReview(noteId: string) {
    setBusy(true);
    setError(null);
    try {
      const promoted = await staging.enterReview(noteId, locale);
      clearDraft(noteId);
      setItems((current) => current.filter((item) => item.note.id !== noteId));
      setSelectedId(null);
      onPromoted?.(promoted);
    } catch (failure) {
      setError(errorDisplay(failure, t, 'staging.panel.enterReviewFailed', locale));
    } finally {
      setBusy(false);
    }
  }

  function replaceItem(updated: StagedReview) {
    setItems((current) =>
      current.map((item) => (item.note.id === updated.note.id ? updated : item)),
    );
  }

  async function handleBlock(
    action: () => Promise<StagedReview>,
    options: { resetDraft?: boolean } = {},
  ) {
    setBusy(true);
    setError(null);
    try {
      const updated = await action();
      replaceItem(updated);
      if (options.resetDraft) clearDraft(updated.note.id);
    } catch (failure) {
      setError(errorDisplay(failure, t, 'staging.panel.actionFailed', locale));
    } finally {
      setBusy(false);
    }
  }

  async function handleDiscard(noteId: string) {
    setBusy(true);
    setError(null);
    try {
      await staging.discard(noteId);
      clearDraft(noteId);
      setItems((current) => current.filter((item) => item.note.id !== noteId));
      setSelectedId(null);
    } catch (failure) {
      setError(errorDisplay(failure, t, 'staging.panel.actionFailed', locale));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="staging" aria-label={t('staging.panel.aria')}>
      <ImportDropZone
        onImport={handleImport}
        disabled={busy}
        subscribe={subscribe}
        picker={picker}
      />
      {error && (
        <ErrorBanner
          className="staging-error"
          message={error.message}
          code={error.code}
          detail={error.detail}
        />
      )}
      {items.length === 0 ? (
        <p className="empty-hint">{t('staging.panel.empty')}</p>
      ) : (
        <>
          {items.length > 1 && (
            <ul className="staging-list">
              {items.map((item) => (
                <li key={item.note.id}>
                  <button
                    className={`staging-item${item.note.id === selected?.note.id ? ' staging-item--active' : ''}`}
                    data-testid="staging-item"
                    title={item.note.title || t('staging.panel.untitled')}
                    onClick={() => setSelectedId(item.note.id)}
                  >
                    <span className="staging-item__title">
                      {item.note.title || t('staging.panel.untitled')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <>
              <details className="coverage-card" open key={selected.note.id}>
                <summary className="coverage-card__summary">
                  {t('staging.coverage.title')}
                  <span className="coverage-card__note" data-testid="staging-title">
                    {selected.note.title || t('staging.panel.untitled')}
                  </span>
                </summary>
                {selected.report ? (
                  <CoverageReportView
                    report={selected.report}
                    busy={busy}
                    baselineConfirmed={baselineConfirmed}
                    onBaselineToggle={setBaselineConfirmed}
                    onAcknowledge={(metric, reason) =>
                      void handleBlock(() =>
                        staging.acknowledge(selected.note.id, metric, reason, locale),
                      )
                    }
                    onConfirmBlock={(index) =>
                      void handleBlock(() => staging.confirmBlock(selected.note.id, index, locale))
                    }
                    onRestoreBlock={(index) =>
                      void handleBlock(
                        () => staging.restoreBlock(selected.note.id, index, locale),
                        {
                          resetDraft: true,
                        },
                      )
                    }
                  />
                ) : (
                  <p className="empty-hint" data-testid="staging-no-report">
                    {t('staging.panel.noReport')}
                  </p>
                )}
              </details>
              <div className="staging-actions" aria-label={t('staging.actions.reviewAria')}>
                <button
                  className="button button--accent"
                  data-testid="enter-review"
                  disabled={blocked !== '' || busy || !selected.report}
                  onClick={() => void handleEnterReview(selected.note.id)}
                >
                  {t('staging.baseline.enterReview')}
                </button>
                <button
                  className="button"
                  disabled={busy}
                  onClick={() =>
                    void handleBlock(
                      () =>
                        staging.remeasure(
                          selected.note.id,
                          drafts[selected.note.id] ?? selected.note.body,
                          locale,
                        ),
                      { resetDraft: true },
                    )
                  }
                >
                  {t('staging.panel.saveAndRemeasure')}
                </button>
                <button
                  className="button"
                  data-testid="clean-body"
                  disabled={busy || !selected.report}
                  onClick={() => {
                    setBaselineConfirmed(false);
                    void handleBlock(() => staging.clean(selected.note.id, locale), {
                      resetDraft: true,
                    });
                  }}
                >
                  {t('staging.panel.cleanBody')}
                </button>
                <button
                  className="button"
                  disabled={busy}
                  onClick={() =>
                    void handleBlock(() => staging.retransform(selected.note.id, locale), {
                      resetDraft: true,
                    })
                  }
                >
                  {t('staging.panel.retransform')}
                </button>
                <button
                  className="button button--danger-hover"
                  disabled={busy}
                  onClick={() => void handleDiscard(selected.note.id)}
                >
                  {t('staging.panel.discard')}
                </button>
              </div>
              {blocked !== '' && (
                <p className="staging-blocked" data-testid="enter-review-blocked" role="status">
                  {blocked}
                </p>
              )}
              <StagingDiffPreview
                hasReport={Boolean(selected.report)}
                summary={summary}
                diff={diff}
                original={original}
                draftText={drafts[selected.note.id] ?? selected.note.body}
                busy={busy}
                editorOpen={editorOpen}
                onDraftChange={(value) =>
                  setDrafts((current) => ({ ...current, [selected.note.id]: value }))
                }
                onOpenEditor={() => setEditorOpen(true)}
                onCloseEditor={() => setEditorOpen(false)}
              />
            </>
          )}
        </>
      )}
    </section>
  );
}

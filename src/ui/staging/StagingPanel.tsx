import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CoverageMetric, Note } from '@kernel';
import { METRIC_LABEL, toTouchstoneError } from '@kernel';
import type {
  FileDropSubscribe,
  FilePicker,
  StagedReview,
  StagingOriginal,
  StagingService,
} from '@services';
import { ErrorBanner } from '../shell/ErrorBanner';
import { Icon } from '../shell/Icon';
import { CoverageReportView, enterReviewBlocked } from './CoverageReport';
import { ImportDropZone } from './ImportDropZone';
import { diffText } from './preview-diff';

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

type DiffTone = 'ok' | 'warn' | 'fail';

interface DiffSummaryItem {
  key: string;
  label: string;
  value: string;
  tone: DiffTone;
}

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
  const [items, setItems] = useState<StagedReview[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; code: string } | null>(null);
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
      items.map((item) => ({ id: item.note.id, title: item.note.title || '未命名导入' })),
    );
  }, [items, onCountChange, onPendingChange]);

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
      .originalText(selectedIdValue)
      .then((value) => {
        if (!cancelled) setOriginal(value);
      })
      .catch(() => {
        if (!cancelled) setOriginal(null);
      });
    return () => {
      cancelled = true;
    };
  }, [staging, selectedIdValue]);

  const diff = useMemo(() => {
    if (!original || original.text === null) return null;
    return diffText(original.text, selectedBody, original.kind);
  }, [original, selectedBody]);

  // 差异摘要只看原件与产出的不一致项：指标变化、删除块、限制与告警。
  const summary = useMemo<DiffSummaryItem[]>(() => {
    const report = selected?.report;
    if (!report) return [];
    const list: DiffSummaryItem[] = [];
    for (const metric of Object.keys(METRIC_LABEL) as CoverageMetric[]) {
      const from = report.source[metric];
      const to = report.output[metric];
      if (from === to) continue;
      list.push({
        key: metric,
        label: METRIC_LABEL[metric],
        value: `${from} → ${to}`,
        tone: 'fail',
      });
    }
    if (report.removedBlocks.length > 0) {
      list.push({
        key: 'blocks',
        label: '删除块',
        value: `${report.removedBlocks.length} 处`,
        tone: 'warn',
      });
    }
    if (report.limitations.length > 0) {
      list.push({
        key: 'gaps',
        label: '能力缺口',
        value: `${report.limitations.length} 项`,
        tone: 'warn',
      });
    }
    if (report.warnings.length > 0) {
      list.push({
        key: 'warnings',
        label: '告警',
        value: `${report.warnings.length} 条`,
        tone: 'warn',
      });
    }
    return list;
  }, [selected]);

  const blocked = useMemo(() => {
    if (!selected?.report) return '';
    return enterReviewBlocked(selected.report, { baselineConfirmed });
  }, [selected, baselineConfirmed]);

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
      const imported = await staging.import(paths);
      clearDraft(...imported.map((next) => next.note.id));
      setItems((current) => [
        ...current.filter((item) => !imported.some((next) => next.note.id === item.note.id)),
        ...imported,
      ]);
      setSelectedId(imported[0]?.note.id ?? null);
    } catch (failure) {
      const mapped = toTouchstoneError(failure);
      setError({ message: mapped.message, code: mapped.code });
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
      const promoted = await staging.enterReview(noteId);
      clearDraft(noteId);
      setItems((current) => current.filter((item) => item.note.id !== noteId));
      setSelectedId(null);
      onPromoted?.(promoted);
    } catch (failure) {
      const mapped = toTouchstoneError(failure);
      setError({ message: mapped.message, code: mapped.code });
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
      const mapped = toTouchstoneError(failure);
      setError({ message: mapped.message, code: mapped.code });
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
      const mapped = toTouchstoneError(failure);
      setError({ message: mapped.message, code: mapped.code });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="staging" aria-label="导入待审核">
      <ImportDropZone
        onImport={handleImport}
        disabled={busy}
        subscribe={subscribe}
        picker={picker}
      />
      {error && <ErrorBanner className="staging-error" message={error.message} code={error.code} />}
      {items.length === 0 ? (
        <p className="empty-hint">选择或拖入文件后，转换结果与覆盖报告会出现在这里。</p>
      ) : (
        <>
          {items.length > 1 && (
            <ul className="staging-list">
              {items.map((item) => (
                <li key={item.note.id}>
                  <button
                    className={`staging-item${item.note.id === selected?.note.id ? ' staging-item--active' : ''}`}
                    data-testid="staging-item"
                    title={item.note.title || '未命名导入'}
                    onClick={() => setSelectedId(item.note.id)}
                  >
                    <span className="staging-item__title">{item.note.title || '未命名导入'}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <>
              <details className="coverage-card" open key={selected.note.id}>
                <summary className="coverage-card__summary">
                  覆盖报告
                  <span className="coverage-card__note" data-testid="staging-title">
                    {selected.note.title || '未命名导入'}
                  </span>
                </summary>
                {selected.report ? (
                  <CoverageReportView
                    report={selected.report}
                    busy={busy}
                    baselineConfirmed={baselineConfirmed}
                    onBaselineToggle={setBaselineConfirmed}
                    onAcknowledge={(metric, reason) =>
                      void handleBlock(() => staging.acknowledge(selected.note.id, metric, reason))
                    }
                    onConfirmBlock={(index) =>
                      void handleBlock(() => staging.confirmBlock(selected.note.id, index))
                    }
                    onRestoreBlock={(index) =>
                      void handleBlock(() => staging.restoreBlock(selected.note.id, index), {
                        resetDraft: true,
                      })
                    }
                  />
                ) : (
                  <p className="empty-hint" data-testid="staging-no-report">
                    该条目缺少覆盖报告，无法进入审核。
                  </p>
                )}
              </details>
              <div className="staging-actions" aria-label="审核操作">
                <button
                  className="button button--accent"
                  data-testid="enter-review"
                  disabled={blocked !== '' || busy || !selected.report}
                  onClick={() => void handleEnterReview(selected.note.id)}
                >
                  进入审核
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
                        ),
                      { resetDraft: true },
                    )
                  }
                >
                  保存并重测
                </button>
                <button
                  className="button"
                  data-testid="clean-body"
                  disabled={busy || !selected.report}
                  onClick={() => {
                    setBaselineConfirmed(false);
                    void handleBlock(() => staging.clean(selected.note.id), { resetDraft: true });
                  }}
                >
                  清洗正文
                </button>
                <button
                  className="button"
                  disabled={busy}
                  onClick={() =>
                    void handleBlock(() => staging.retransform(selected.note.id), {
                      resetDraft: true,
                    })
                  }
                >
                  重转
                </button>
                <button
                  className="button button--danger-hover"
                  disabled={busy}
                  onClick={() => void handleDiscard(selected.note.id)}
                >
                  丢弃
                </button>
              </div>
              {blocked !== '' && (
                <p className="staging-blocked" data-testid="enter-review-blocked" role="status">
                  {blocked}
                </p>
              )}
              <div className="staging-diff">
                <div className="staging-diff__head">
                  <p className="column-title">差异 · 与原件对比</p>
                  {diff && (
                    <span className="staging-diff__stats" data-testid="staging-diff-stats">
                      +{diff.additions} −{diff.removals}
                    </span>
                  )}
                </div>
                {selected.report && (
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
                  <span className="staging-draft__size">
                    {(drafts[selected.note.id] ?? selected.note.body).length} 字符
                  </span>
                  <button
                    type="button"
                    className="button button--soft"
                    data-testid="open-draft-editor"
                    disabled={busy}
                    onClick={() => setEditorOpen(true)}
                  >
                    编辑正文
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}
      {editorOpen && selected
        ? createPortal(
            <div
              className="editor-modal"
              role="presentation"
              onPointerDown={(event) => {
                if (event.target === event.currentTarget) setEditorOpen(false);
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
                    onClick={() => setEditorOpen(false)}
                  >
                    <Icon name="x" />
                  </button>
                </header>
                <textarea
                  className="input staging-editor editor-modal__body"
                  aria-label="暂存正文"
                  autoFocus
                  disabled={busy}
                  value={drafts[selected.note.id] ?? selected.note.body}
                  onChange={(event) =>
                    setDrafts((current) => ({ ...current, [selected.note.id]: event.target.value }))
                  }
                />
                <footer className="editor-modal__foot">
                  <span className="empty-hint">浮窗里可以铺满屏幕高度，改完点「保存并重测」。</span>
                  <button
                    type="button"
                    className="button"
                    data-testid="close-draft-editor"
                    onClick={() => setEditorOpen(false)}
                  >
                    完成
                  </button>
                </footer>
              </div>
            </div>,
            document.body,
          )
        : null}
    </section>
  );
}

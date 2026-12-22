import { useEffect, useState } from 'react';
import type { CoverageVerdict, Note } from '@kernel';
import { toTouchstoneError } from '@kernel';
import type { FileDropSubscribe } from '@services';
import type { StagedReview, StagingService } from '@services';
import { MarkdownView } from '../markdown/MarkdownView';
import { CoverageReportView } from './CoverageReport';
import { ImportDropZone } from './ImportDropZone';

export interface StagingPanelProps {
  staging: StagingService;
  onPromoted?(note: Note): void;
  /** 一次导入结束（无论成败）后通知上级刷新任务日志。 */
  onImported?(): void;
  /** 原生窗口的拖放订阅；有则拖拽由 Tauri 事件驱动，否则用 HTML5 事件。 */
  subscribe?: FileDropSubscribe;
}

const REPORT_LABEL: Record<CoverageVerdict, string> = {
  pass: '报告通过',
  fail: '报告不通过',
  'needs-confirmation': '报告待确认',
};

/**
 * 待审核区：拖入文件 → 列出转换结果 → 展示覆盖报告 → 达标后"进入审核"提升进 library。
 * 条目状态只来自服务回读结果，不用界面猜测：报告缺失时不给进入审核的入口。
 */
export function StagingPanel({ staging, onPromoted, onImported, subscribe }: StagingPanelProps) {
  const [items, setItems] = useState<StagedReview[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const selected = items.find((item) => item.note.id === selectedId) ?? items[0] ?? null;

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

  async function handleImport(paths: string[]) {
    setBusy(true);
    setError('');
    try {
      const imported = await staging.import(paths);
      setItems((current) => [
        ...current.filter((item) => !imported.some((next) => next.note.id === item.note.id)),
        ...imported,
      ]);
      setSelectedId(imported[0]?.note.id ?? null);
    } catch (failure) {
      setError(toTouchstoneError(failure).message);
    } finally {
      setBusy(false);
      onImported?.();
    }
  }

  async function handleEnterReview(noteId: string) {
    setBusy(true);
    setError('');
    try {
      const promoted = await staging.enterReview(noteId);
      setItems((current) => current.filter((item) => item.note.id !== noteId));
      setSelectedId(null);
      onPromoted?.(promoted);
    } catch (failure) {
      setError(toTouchstoneError(failure).message);
    } finally {
      setBusy(false);
    }
  }

  function replaceItem(updated: StagedReview) {
    setItems((current) =>
      current.map((item) => (item.note.id === updated.note.id ? updated : item)),
    );
  }

  async function handleBlock(action: () => Promise<StagedReview>) {
    setBusy(true);
    setError('');
    try {
      replaceItem(await action());
    } catch (failure) {
      setError(toTouchstoneError(failure).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDiscard(noteId: string) {
    setBusy(true);
    setError('');
    try {
      await staging.discard(noteId);
      setItems((current) => current.filter((item) => item.note.id !== noteId));
      setSelectedId(null);
    } catch (failure) {
      setError(toTouchstoneError(failure).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="staging" aria-label="导入待审核">
      <p className="column-title">导入 · 待审核</p>
      <ImportDropZone
        onImport={(paths) => void handleImport(paths)}
        disabled={busy}
        subscribe={subscribe}
      />
      {error !== '' && (
        <p className="error-banner staging-error" role="alert">
          {error}
        </p>
      )}
      {items.length === 0 ? (
        <p className="empty-hint">拖入文件后，转换结果与覆盖报告会出现在这里。</p>
      ) : (
        <>
          <ul className="staging-list">
            {items.map((item) => (
              <li key={item.note.id}>
                <button
                  className={`staging-item${item.note.id === selected?.note.id ? ' staging-item--active' : ''}`}
                  data-testid="staging-item"
                  onClick={() => setSelectedId(item.note.id)}
                >
                  <span className="staging-item__title">{item.note.title || '未命名导入'}</span>
                  <span className="staging-item__meta">
                    {item.report ? REPORT_LABEL[item.report.verdict] : '未测量'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {selected &&
            (selected.report ? (
              <CoverageReportView
                report={selected.report}
                busy={busy}
                onAcknowledge={(metric, reason) =>
                  void handleBlock(() => staging.acknowledge(selected.note.id, metric, reason))
                }
                onConfirmBlock={(index) =>
                  void handleBlock(() => staging.confirmBlock(selected.note.id, index))
                }
                onRestoreBlock={(index) =>
                  void handleBlock(() => staging.restoreBlock(selected.note.id, index))
                }
                onEnterReview={() => void handleEnterReview(selected.note.id)}
              />
            ) : (
              <p className="empty-hint" data-testid="staging-no-report">
                该条目缺少覆盖报告，无法进入审核。
              </p>
            ))}
          {selected && (
            <div className="staging-preview">
              <p className="column-title">Markdown 预览</p>
              <div className="staging-actions">
                <button
                  className="button"
                  disabled={busy}
                  onClick={() =>
                    void handleBlock(() =>
                      staging.remeasure(
                        selected.note.id,
                        drafts[selected.note.id] ?? selected.note.body,
                      ),
                    )
                  }
                >
                  保存并重测
                </button>
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => void handleBlock(() => staging.retransform(selected.note.id))}
                >
                  重转
                </button>
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => void handleDiscard(selected.note.id)}
                >
                  丢弃
                </button>
              </div>
              <textarea
                className="input staging-editor"
                aria-label="暂存正文"
                value={drafts[selected.note.id] ?? selected.note.body}
                disabled={busy}
                rows={8}
                onChange={(event) =>
                  setDrafts((current) => ({ ...current, [selected.note.id]: event.target.value }))
                }
              />
              <MarkdownView source={selected.note.body} />
            </div>
          )}
        </>
      )}
    </section>
  );
}

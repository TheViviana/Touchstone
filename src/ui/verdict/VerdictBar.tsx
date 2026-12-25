import type { Verdict } from '@kernel';
import { useEffect, useState } from 'react';
import { useServices } from '../shell/services-context';
import { useVerdictRecords } from '../assistant/useAssistantLibrary';
import { VERDICT_LABEL } from '../workspace-meta';

export interface VerdictBarProps {
  noteId: string;
  verdict: Verdict;
  onVerdict: (verdict: Verdict) => void;
}

/** 结论检验方案 A：保留三态切换，并补充理由、证据与时间的轻量记录（存本机，不改笔记 schema）。 */
export function VerdictBar({ noteId, verdict, onVerdict }: VerdictBarProps) {
  const { verdictRecords } = useServices().assistant;
  const records = useVerdictRecords();
  const record = records[noteId] ?? null;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(record?.reason ?? '');
  const [evidenceText, setEvidenceText] = useState((record?.evidence ?? []).join('\n'));
  const [error, setError] = useState('');

  useEffect(() => {
    const current = verdictRecords.get(noteId);
    setReason(current?.reason ?? '');
    setEvidenceText((current?.evidence ?? []).join('\n'));
    setError('');
  }, [verdictRecords, noteId, record?.updatedAt]);

  const dirty =
    reason.trim() !== (record?.reason ?? '') ||
    evidenceText.trim() !== (record?.evidence ?? []).join('\n');
  const recorded = Boolean(record && (record.reason !== '' || record.evidence.length > 0));

  function saveRecord(): void {
    if (dirty === false && recorded) return;
    try {
      verdictRecords.save({
        noteId,
        verdict,
        reason,
        evidence: evidenceText.split('\n'),
      });
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，请重试');
    }
  }

  return (
    <div className="verdict-bar" data-testid="verdict-bar">
      <div className="verdict-row" aria-label="结论检验">
        <div className="seg seg--verdict" role="group" aria-label="结论检验">
          {(['supported', 'refuted', 'open'] as const).map((item) => (
            <button
              key={item}
              type="button"
              className={`seg__btn${verdict === item ? ' seg__btn--active' : ''}`}
              data-verdict={item}
              aria-pressed={verdict === item}
              onClick={() => onVerdict(item)}
            >
              {VERDICT_LABEL[item]}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="button button--ghost"
          data-testid="verdict-review-toggle"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? '收起结论记录' : recorded ? '结论记录 · 已补充' : '结论记录'}
        </button>
        {record?.updatedAt && !open ? (
          <span className="verdict-bar__hint">
            最近记录：{new Date(record.updatedAt).toLocaleString()}
          </span>
        ) : null}
      </div>
      {open ? (
        <section className="verdict-review" data-testid="verdict-review" aria-label="结论记录">
          <p className="verdict-review__hint">
            记录当前判定为「{VERDICT_LABEL[verdict]}
            」的依据；记录只存本机，不阻断发布，发布前会提示是否已补充。
          </p>
          <label className="settings-field">
            <span>判定理由</span>
            <textarea
              className="input"
              rows={2}
              aria-label="判定理由"
              placeholder="为什么支持、证伪或仍待验证？"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>证据与引用（每行一条，可填页码、链接或引用片段）</span>
            <textarea
              className="input"
              rows={3}
              aria-label="证据与引用"
              placeholder={'例如：第 12 页原文…\nhttps://example.org/reference'}
              value={evidenceText}
              onChange={(event) => setEvidenceText(event.target.value)}
            />
          </label>
          <div className="verdict-review__actions">
            <button
              type="button"
              className="button button--accent"
              data-testid="verdict-record-save"
              disabled={!dirty}
              onClick={saveRecord}
            >
              保存结论记录
            </button>
            <span className="settings-hint" role="status">
              {error
                ? error
                : record?.updatedAt
                  ? `已记录于 ${new Date(record.updatedAt).toLocaleString()}`
                  : '尚未保存记录'}
            </span>
          </div>
        </section>
      ) : null}
    </div>
  );
}

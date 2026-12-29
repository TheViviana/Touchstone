import type { Verdict } from '@kernel';
import { useEffect, useRef, useState } from 'react';
import { useServices } from '../shell/services-context';
import { useVerdictRecords } from '../assistant/useAssistantLibrary';
import { Icon } from '../shell/Icon';
import { Popover } from '../shell/Popover';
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
  const [advisoryOpen, setAdvisoryOpen] = useState(false);
  const advisoryAnchorRef = useRef<HTMLSpanElement | null>(null);
  const recordAnchorRef = useRef<HTMLSpanElement | null>(null);
  const [reason, setReason] = useState(record?.reason ?? '');
  const [evidenceText, setEvidenceText] = useState((record?.evidence ?? []).join('\n'));
  const [error, setError] = useState('');

  useEffect(() => {
    const current = verdictRecords.get(noteId);
    setReason(current?.reason ?? '');
    setEvidenceText((current?.evidence ?? []).join('\n'));
    setError('');
  }, [verdictRecords, noteId, record?.updatedAt]);

  // 切换笔记时收起两个浮窗，避免把上一条笔记的记录浮窗带到新笔记上。
  useEffect(() => {
    setAdvisoryOpen(false);
    setOpen(false);
  }, [noteId]);

  const dirty =
    reason.trim() !== (record?.reason ?? '') ||
    evidenceText.trim() !== (record?.evidence ?? []).join('\n');
  const recorded = Boolean(record && (record.reason !== '' || record.evidence.length > 0));
  // 结论检验提示与「待验证」表达同一件事：只在待验证未记录理由时挂到该分段旁，点开才展示整句。
  const showAdvisory = verdict === 'open' && !recorded;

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
        {showAdvisory ? (
          <span className="popover-anchor verdict-advisory-anchor" ref={advisoryAnchorRef}>
            <button
              type="button"
              className="verdict-advisory-trigger"
              data-testid="verdict-advisory-trigger"
              aria-label="查看结论检验提示"
              aria-expanded={advisoryOpen}
              aria-haspopup="dialog"
              title="结论检验提示"
              onClick={() => setAdvisoryOpen((value) => !value)}
            >
              <Icon name="alert" size={12} />
            </button>
            <Popover
              open={advisoryOpen}
              onClose={() => setAdvisoryOpen(false)}
              anchorRef={advisoryAnchorRef}
              label="结论检验提示"
              align="right"
              className="popover--advisory"
            >
              <p className="verdict-advisory" data-testid="verdict-advisory" role="status">
                结论检验：当前为「{VERDICT_LABEL[verdict]}
                」且尚未记录理由/证据；建议补充结论记录后再发布（不阻断发布）。
              </p>
            </Popover>
          </span>
        ) : null}
        <span className="popover-anchor verdict-record-anchor" ref={recordAnchorRef}>
          <button
            type="button"
            className="button verdict-record-toggle"
            data-testid="verdict-review-toggle"
            data-recorded={recorded ? 'true' : undefined}
            aria-expanded={open}
            aria-haspopup="dialog"
            onClick={() => setOpen((value) => !value)}
          >
            <Icon name="file-text" size={16} />
            结论记录
            {recorded ? <span className="verdict-record-dot" aria-hidden="true" /> : null}
          </button>
          <Popover
            open={open}
            onClose={() => setOpen(false)}
            anchorRef={recordAnchorRef}
            label="结论记录"
            align="right"
            className="popover--verdict"
          >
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
          </Popover>
        </span>
      </div>
    </div>
  );
}

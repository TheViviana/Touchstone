import { fnv1a64, parseEvidenceLines } from '@kernel';
import type { EvidenceKind, Verdict, VerdictEvidence } from '@kernel';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { VerdictSuggestion, VerdictSuggestionArgs } from '@services';
import { useServices } from '../shell/services-context';
import { useVerdictRecords } from '../assistant/useAssistantLibrary';
import { Icon } from '../shell/Icon';
import { Popover } from '../shell/Popover';
import { VERDICT_LABEL } from '../workspace-meta';
import { VerdictHistory } from './VerdictHistory';

function evidenceToText(items: readonly VerdictEvidence[] | undefined): string {
  return (items ?? []).map((item) => item.text).join('\n');
}

/** 与落盘口径一致：逐行去首尾空白并丢弃空行，用于判断表单是否已与记录一致。 */
function normalizeEvidenceText(value: string): string {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('\n');
}

const EVIDENCE_KIND_LABEL: Record<EvidenceKind, string> = {
  note: '笔记',
  url: '链接',
  page: '页码',
  quote: '引文',
  manual: '说明',
};

const REASON_PLACEHOLDER: Record<Verdict, string> = {
  supported: '为什么支持该笔记的主张？',
  refuted: '反例、矛盾点或为何不再可信？',
  open: '为什么仍待验证？',
};

export interface VerdictBarProps {
  noteId: string;
  /** 笔记标题：仅用于 AI 建议草稿的上下文。 */
  title?: string;
  verdict: Verdict;
  onVerdict: (verdict: Verdict) => void;
  /** 当前笔记正文：用于计算指纹，判断记录保存后正文是否又被改动（缺省时不校验过期）。 */
  body?: string;
  /** 点击笔记型证据时回跳；返回 true 表示已打开（收起浮窗），false 留在当前笔记（由上层提示未找到）。 */
  onOpenNoteRef?: (ref: string) => boolean;
  /** 点击链接型证据时用系统浏览器打开；缺省时链接条目只展示不可点。 */
  onOpenExternal?: (url: string) => void;
  /**
   * AI 结论建议草稿（ADR 0087）：只返回建议，绝不直接写入或保存；
   * 必须用户点击「填入草稿」后再手动点击「保存结论记录」。缺省时不显示 AI 入口。
   */
  onSuggest?: (args: VerdictSuggestionArgs) => Promise<VerdictSuggestion>;
}

/**
 * 结论检验方案 A：保留三态切换，并补充理由、证据、时间与正文指纹的轻量记录。
 * 记录随工作区保存（`.touchstone/verdicts/records.json`），不改笔记 schema。
 */
export function VerdictBar({
  noteId,
  title,
  verdict,
  onVerdict,
  body,
  onOpenNoteRef,
  onOpenExternal,
  onSuggest,
}: VerdictBarProps) {
  const { verdictRecords } = useServices().assistant;
  const records = useVerdictRecords();
  const record = records[noteId] ?? null;
  const [open, setOpen] = useState(false);
  const [advisoryOpen, setAdvisoryOpen] = useState(false);
  const advisoryAnchorRef = useRef<HTMLSpanElement | null>(null);
  const recordAnchorRef = useRef<HTMLSpanElement | null>(null);
  const [reason, setReason] = useState(record?.reason ?? '');
  const [evidenceText, setEvidenceText] = useState(evidenceToText(record?.evidence));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [suggestion, setSuggestion] = useState<VerdictSuggestion | null>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);
  // 证据条目列表按当前文本框内容实时解析，所见即所存；点击笔记/链接条目可直接回跳。
  const parsedEvidence = useMemo(
    () => parseEvidenceLines(evidenceText.split('\n')),
    [evidenceText],
  );

  // 表单值用 ref 跟踪，外部更新记录（例如增删句级标注只改 updatedAt）时不覆盖用户尚未保存的理由/证据。
  const formRef = useRef({ reason, evidenceText });
  formRef.current = { reason, evidenceText };
  const syncedRef = useRef({
    noteId: '',
    reason: record?.reason ?? '',
    evidence: evidenceToText(record?.evidence),
  });
  useEffect(() => {
    const current = verdictRecords.get(noteId);
    const nextReason = current?.reason ?? '';
    const nextEvidence = evidenceToText(current?.evidence);
    const synced = syncedRef.current;
    const untouched =
      synced.noteId === noteId &&
      formRef.current.reason === synced.reason &&
      formRef.current.evidenceText === synced.evidence;
    const matchesNext =
      formRef.current.reason.trim() === nextReason &&
      normalizeEvidenceText(formRef.current.evidenceText) === nextEvidence;
    // 自己保存后把首尾空白归一为落盘值；外部更新则保留尚未保存的输入。
    if (synced.noteId !== noteId || untouched || matchesNext) {
      setReason(nextReason);
      setEvidenceText(nextEvidence);
    }
    setError('');
    syncedRef.current = { noteId, reason: nextReason, evidence: nextEvidence };
  }, [verdictRecords, noteId, record?.updatedAt]);

  // 切换笔记时收起两个浮窗与 AI 草稿，避免把上一条笔记的状态带到新笔记上。
  useEffect(() => {
    suggestAbortRef.current?.abort();
    suggestAbortRef.current = null;
    setAiLoading(false);
    setAiError('');
    setSuggestion(null);
    setAdvisoryOpen(false);
    setOpen(false);
  }, [noteId]);

  useEffect(() => () => suggestAbortRef.current?.abort(), []);

  const noteHash = useMemo(() => {
    if (body === undefined || record === null) return '';
    return fnv1a64(body);
  }, [body, record]);
  const reasonDirty = reason.trim() !== (record?.reason ?? '');
  const evidenceDirty = evidenceText.trim() !== evidenceToText(record?.evidence);
  const verdictChanged = Boolean(record && record.verdict !== verdict);
  const stale = Boolean(record?.noteHash && noteHash && record.noteHash !== noteHash);
  const dirty = reasonDirty || evidenceDirty || verdictChanged || stale;
  const recorded = Boolean(record && (record.reason !== '' || record.evidence.length > 0));
  // 结论检验提示挂在「待验证」「证伪」分段旁：未记录理由时点开提醒；不阻断发布。
  const showAdvisory = (verdict === 'open' || verdict === 'refuted') && !recorded;
  const advisoryText =
    verdict === 'refuted'
      ? '结论检验：当前为「证伪」且尚未记录理由/证据；证伪表示该笔记的主张已被证据推翻，建议写明反例或矛盾来源后再发布，如已发布建议撤回（不阻断发布）。'
      : '结论检验：当前为「待验证」且尚未记录理由/证据；建议补充结论记录后再发布（不阻断发布）。';

  async function saveRecord(): Promise<void> {
    if (!dirty || saving) return;
    setSaving(true);
    try {
      await verdictRecords.save({
        noteId,
        verdict,
        reason,
        evidence: evidenceText.split('\n'),
        ...(noteHash ? { noteHash } : {}),
      });
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，请重试');
    } finally {
      setSaving(false);
    }
  }

  async function requestSuggestion(): Promise<void> {
    if (!onSuggest || aiLoading) return;
    suggestAbortRef.current?.abort();
    const controller = new AbortController();
    suggestAbortRef.current = controller;
    setAiLoading(true);
    setAiError('');
    setSuggestion(null);
    try {
      const draft = await onSuggest({
        noteId,
        title: title ?? '',
        body: body ?? '',
        verdict,
        reason,
        evidence: evidenceText.split('\n'),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setSuggestion(draft);
    } catch (cause) {
      if (controller.signal.aborted) return;
      setAiError(cause instanceof Error ? cause.message : 'AI 建议生成失败，请重试');
    } finally {
      if (suggestAbortRef.current === controller) {
        suggestAbortRef.current = null;
        setAiLoading(false);
      }
    }
  }

  function applySuggestion(): void {
    if (!suggestion) return;
    onVerdict(suggestion.verdict);
    setReason(suggestion.reason);
    setEvidenceText(suggestion.evidence.join('\n'));
    setSuggestion(null);
    setAiError('');
    setError('');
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
                {advisoryText}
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
            data-stale={stale ? 'true' : undefined}
            data-verdict-mismatch={verdictChanged ? 'true' : undefined}
            title={
              stale
                ? '正文已变动，结论记录可能已过期'
                : verdictChanged
                  ? '记录判定与当前判定不一致，点开可更新'
                  : '结论记录'
            }
            aria-expanded={open}
            aria-haspopup="dialog"
            onClick={() => setOpen((value) => !value)}
          >
            <Icon name="file-text" size={16} />
            结论记录
            {recorded ? (
              <span
                className="verdict-record-dot"
                data-stale={stale ? 'true' : undefined}
                aria-hidden="true"
              />
            ) : null}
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
                」的依据；记录随工作区保存，不阻断发布，发布前会提示是否已补充。
              </p>
              {verdictChanged && record ? (
                <p className="settings-hint" data-testid="verdict-verdict-mismatch" role="status">
                  原记录针对「{VERDICT_LABEL[record.verdict]}
                  」判定；保存后更新为「{VERDICT_LABEL[verdict]}」。
                </p>
              ) : null}
              {stale ? (
                <p className="settings-hint" data-testid="verdict-stale-notice" role="status">
                  正文在此记录保存后有改动，原依据可能已过期；核对后保存即可刷新记录。
                </p>
              ) : null}
              <label className="settings-field">
                <span>判定理由</span>
                <textarea
                  className="input"
                  rows={2}
                  aria-label="判定理由"
                  placeholder={REASON_PLACEHOLDER[verdict]}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              <label className="settings-field">
                <span>证据与引用（每行一条：页码、链接、[[笔记 id 或标题]] 或 &gt; 引用）</span>
                <textarea
                  className="input"
                  rows={3}
                  aria-label="证据与引用"
                  placeholder={
                    '例如：第 12 页原文…\nhttps://example.org/reference\n[[笔记标题]] 相关讨论'
                  }
                  value={evidenceText}
                  onChange={(event) => setEvidenceText(event.target.value)}
                />
              </label>
              {parsedEvidence.length > 0 ? (
                <div className="verdict-evidence" data-testid="verdict-evidence-list">
                  <span className="verdict-evidence__title">
                    已识别的证据条目（点击笔记或链接可回跳）
                  </span>
                  <ul className="verdict-evidence__list">
                    {parsedEvidence.map((item, index) => {
                      const ref = item.ref;
                      const jump =
                        item.kind === 'note' && ref && onOpenNoteRef
                          ? () => {
                              if (onOpenNoteRef(ref)) setOpen(false);
                            }
                          : item.kind === 'url' && ref && onOpenExternal
                            ? () => {
                                onOpenExternal(ref);
                                setOpen(false);
                              }
                            : null;
                      const body = (
                        <>
                          <span className="verdict-evidence__badge">
                            {EVIDENCE_KIND_LABEL[item.kind]}
                          </span>
                          <span className="verdict-evidence__text">{item.text}</span>
                          {item.kind === 'page' && item.locator ? (
                            <span className="verdict-evidence__meta">p.{item.locator}</span>
                          ) : null}
                        </>
                      );
                      return (
                        <li key={`${item.kind}-${index}-${item.text}`}>
                          {jump ? (
                            <button
                              type="button"
                              className="verdict-evidence__item verdict-evidence__item--jump"
                              data-testid={`verdict-evidence-${item.kind}`}
                              title={
                                item.kind === 'note' ? `打开笔记「${ref}」` : `打开链接 ${ref}`
                              }
                              onClick={jump}
                            >
                              {body}
                            </button>
                          ) : (
                            <span
                              className="verdict-evidence__item"
                              data-testid={`verdict-evidence-${item.kind}`}
                            >
                              {body}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
              {onSuggest ? (
                <div className="verdict-ai" data-testid="verdict-ai">
                  <div className="verdict-ai__head">
                    <button
                      type="button"
                      className="button button--ghost"
                      data-testid="verdict-ai-suggest"
                      disabled={aiLoading}
                      onClick={() => void requestSuggestion()}
                    >
                      {aiLoading ? '生成建议中…' : suggestion ? '重新生成建议' : 'AI 建议草稿'}
                    </button>
                    <span className="settings-hint">只生成草稿，不会自动写入或保存</span>
                  </div>
                  {aiError ? (
                    <p className="error-banner" role="alert" data-testid="verdict-ai-error">
                      {aiError}
                    </p>
                  ) : null}
                  {suggestion ? (
                    <div className="verdict-ai__card" data-testid="verdict-ai-suggestion">
                      <span className="verdict-ai__verdict">
                        建议判定：{VERDICT_LABEL[suggestion.verdict]}
                      </span>
                      <p className="verdict-ai__reason" data-testid="verdict-ai-reason">
                        {suggestion.reason || '（未给出理由）'}
                      </p>
                      {suggestion.evidence.length > 0 ? (
                        <ul className="verdict-ai__evidence" data-testid="verdict-ai-evidence">
                          {suggestion.evidence.map((line, index) => (
                            <li key={`${index}-${line}`}>{line}</li>
                          ))}
                        </ul>
                      ) : null}
                      <div className="verdict-review__actions">
                        <button
                          type="button"
                          className="button button--accent"
                          data-testid="verdict-ai-apply"
                          onClick={applySuggestion}
                        >
                          填入草稿
                        </button>
                        <button
                          type="button"
                          className="button button--ghost"
                          data-testid="verdict-ai-discard"
                          onClick={() => setSuggestion(null)}
                        >
                          放弃
                        </button>
                        <span className="settings-hint">填入后仍需检查并点击「保存结论记录」</span>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div className="verdict-review__actions">
                <button
                  type="button"
                  className="button button--accent"
                  data-testid="verdict-record-save"
                  disabled={!dirty || saving}
                  onClick={() => void saveRecord()}
                >
                  {saving ? '保存中…' : '保存结论记录'}
                </button>
                <span className="settings-hint" role="status">
                  {error
                    ? error
                    : record?.updatedAt
                      ? `已记录于 ${new Date(record.updatedAt).toLocaleString()}`
                      : '尚未保存记录'}
                </span>
              </div>
              <VerdictHistory history={record?.history ?? []} />
            </section>
          </Popover>
        </span>
      </div>
    </div>
  );
}

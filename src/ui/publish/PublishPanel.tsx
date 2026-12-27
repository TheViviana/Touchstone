import type { Note } from '@kernel';
import { describeError, isErrorCode, toTouchstoneError } from '@kernel';
import type { PublishOutcome, PublishPipeline, PublishRecordView } from '@services';
import { canPublish, publishStatusLabel } from '@services';
import { useEffect, useState } from 'react';
import { useVerdictRecords } from '../assistant/useAssistantLibrary';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorHelpHandler } from '../shell/error-help';
import { VERDICT_LABEL } from '../workspace-meta';

export interface PublishPanelProps {
  pipeline: PublishPipeline;
  note: Note;
  /** 发布状态变化后通知上级刷新列表标记。 */
  onChanged?(): void;
  /** 外链打开（查看帮助）；未注入时不渲染「查看帮助」按钮。 */
  onOpenExternal?: (url: string) => void;
}

interface FailureView {
  code: string;
  message: string;
  cause: unknown;
}

/** 失败码 → 可操作中文文案（`Prompt.md` 6.6：面向用户的文案必须能指导下一步）。 */
function guidanceOf(code: string, cause: unknown): string {
  if (code === 'RAG_PUBLISH_FAILED' && cause === 'LLM_UNAVAILABLE') {
    return 'oMLX 暂不可用：请先启动本地模型服务或检查 llm_url 配置，然后重试；本次没有写入任何发布文件。';
  }
  switch (code) {
    case 'LLM_UNAVAILABLE':
    case 'LLM_AUTH_FAILED':
      return code === 'LLM_AUTH_FAILED'
        ? 'oMLX 鉴权失败：请检查 API Key（只存 Keychain）后重试；本次没有写入任何发布文件。'
        : 'oMLX 暂不可用：请先启动本地模型服务或检查 llm_url 配置，然后重试；本次没有写入任何发布文件。';
    case 'RAG_ROLLBACK_FAILED':
      return '回滚失败，知识库已标记为不一致：请先人工核对 custom-documents 与 publish-log，再重试；在此之前不要继续发布。';
    case 'RAG_VERIFY_FAILED':
      return '发布校验未通过（索引漂移或文档未命中）：已按回滚流程恢复旧版本，请检查 /health 与索引后重试。';
    case 'RAG_PUBLISH_FAILED':
      return 'RAG 桥不可用或索引重建/重载失败：请确认桥服务与索引脚本可用后重试；重建失败时不会重载索引。';
    case 'STATE_INVALID':
      return '操作被拒绝：发布锁被占用、笔记状态不允许或知识库处于不一致状态，请检查后重试。';
    default:
      return isErrorCode(code)
        ? `${describeError(code).message}；请查看任务日志与 RAG 桥状态后重试。`
        : '请查看任务日志与 RAG 桥状态后重试。';
  }
}

function successSummary(outcome: PublishOutcome): string {
  const parts: string[] = [];
  if (outcome.steps.rebuild) parts.push(`重建完成（退出码 ${outcome.steps.rebuild.exitCode}）`);
  if (outcome.steps.reload) {
    const fingerprint = outcome.steps.reload.loadedFp
      ? `，指纹 ${outcome.steps.reload.loadedFp}`
      : '';
    parts.push(`重载完成${fingerprint}`);
  }
  if (outcome.steps.verify) {
    parts.push(`drift=${outcome.steps.verify.drift ? 'true' : 'false'}`);
    parts.push(outcome.action === 'publish' ? '文档命中 /docs' : '已确认移出 /docs');
  }
  return `${outcome.action === 'publish' ? '发布成功' : '撤回成功'}：${parts.join(' · ')}`;
}

/**
 * 发布/撤回入口（R15）：进行中、成功（重建/重载/drift/文档命中）与失败码 + 可操作文案。
 * 只经 `PublishPipeline` 说话，不直接接触 RAG 桥或文件系统；状态以 publish-log 为准。
 */
export function PublishPanel({ pipeline, note, onChanged, onOpenExternal }: PublishPanelProps) {
  const [record, setRecord] = useState<PublishRecordView | null>(null);
  const [busy, setBusy] = useState<'publish' | 'withdraw' | null>(null);
  const [outcome, setOutcome] = useState<PublishOutcome | null>(null);
  const [failure, setFailure] = useState<FailureView | null>(null);
  const verdictRecord = useVerdictRecords()[note.id];

  useEffect(() => {
    let cancelled = false;
    setOutcome(null);
    setFailure(null);
    void pipeline
      .records()
      .then((records) => {
        if (!cancelled) setRecord(records.find((item) => item.noteId === note.id) ?? null);
      })
      .catch(() => {
        if (!cancelled) setRecord(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pipeline, note.id]);

  async function run(action: 'publish' | 'withdraw') {
    setBusy(action);
    setFailure(null);
    try {
      const result =
        action === 'publish' ? await pipeline.publish(note) : await pipeline.withdraw(note.id);
      setOutcome(result);
      setRecord({
        noteId: result.record.noteId,
        docId: result.record.docId,
        docUuid: result.record.docUuid,
        docPath: result.record.docPath,
        publishedTitle: result.record.publishedTitle,
        previousPublishedTitles: result.record.previousPublishedTitles,
        contentHash: result.record.contentHash,
        publishedAt: result.record.publishedAt,
        status: result.record.status,
      });
      onChanged?.();
    } catch (error) {
      const mapped = toTouchstoneError(error);
      setFailure({ code: mapped.code, message: mapped.message, cause: mapped.cause });
    } finally {
      setBusy(null);
    }
  }

  const publishable = canPublish(note.status);
  const withdrawable = record?.status === 'published';
  const verdictRecorded = Boolean(
    verdictRecord && (verdictRecord.reason !== '' || verdictRecord.evidence.length > 0),
  );
  const verdictIncomplete = note.verdict !== 'supported' || !verdictRecorded;
  const statusText = record
    ? `${publishStatusLabel(record.status)}（${record.publishedTitle}）`
    : '未发布';

  return (
    <section className="publish-panel" aria-label="发布到知识库" data-testid="publish-panel">
      <div className="publish-panel__row">
        <span className="publish-panel__status" data-testid="publish-status">
          RAG：{statusText}
        </span>
        <button
          type="button"
          className="button"
          data-testid="publish-action"
          disabled={busy !== null || !publishable}
          onClick={() => void run('publish')}
        >
          发布
        </button>
        <button
          type="button"
          className="button"
          data-testid="withdraw-action"
          disabled={busy !== null || !withdrawable}
          onClick={() => void run('withdraw')}
        >
          撤回
        </button>
        {!publishable && (
          <span className="publish-panel__hint">需先审核通过（reviewed）才能发布</span>
        )}
      </div>
      {verdictIncomplete ? (
        <p className="publish-panel__advisory" data-testid="publish-verdict-advisory" role="status">
          结论检验：当前为「{VERDICT_LABEL[note.verdict] ?? note.verdict}」
          {verdictRecorded ? '' : '且尚未记录理由/证据'}；建议补充结论记录后再发布（不阻断发布）。
        </p>
      ) : null}
      {busy && (
        <p className="publish-panel__progress" data-testid="publish-progress" role="status">
          {busy === 'publish'
            ? '发布中：预检 → 写入 → 重建 → 重载 → 校验…'
            : '撤回中：移出文档 → 重建 → 重载 → 校验…'}
        </p>
      )}
      {!busy && outcome && (
        <p className="publish-panel__ok" data-testid="publish-success">
          {successSummary(outcome)}
        </p>
      )}
      {!busy && failure && (
        <ErrorBanner
          className="publish-panel__error"
          testId="publish-error"
          code={failure.code}
          message={guidanceOf(failure.code, failure.cause)}
          detail={failure.message}
          onHelp={errorHelpHandler(failure.code, onOpenExternal)}
        />
      )}
    </section>
  );
}

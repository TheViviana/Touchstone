import type { Locale, Note } from '@kernel';
import { describeError, isErrorCode, toTouchstoneError, translate } from '@kernel';
import type {
  NoteSyncService,
  PublishOutcome,
  PublishPipeline,
  PublishRecordView,
} from '@services';
import { canPublish, publishStatusLabel } from '@services';
import { useEffect, useState } from 'react';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorHelpHandler } from '../shell/error-help';
import { useLocale, useT } from '../i18n/locale-context';

export interface PublishPanelProps {
  pipeline: PublishPipeline;
  note: Note;
  /** 常青同步服务：先保存再发布；未注入时退化为直接发布（测试/旧装配）。 */
  sync?: NoteSyncService;
  /** 同步暂态变化（同步中/失败/结束），供头部与列表显示。 */
  onSyncStateChange?(phase: 'syncing' | 'failed' | null): void;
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

/** 失败码 → 可操作文案（`Prompt.md` 6.6：面向用户的文案必须能指导下一步）。 */
function guidanceOf(code: string, cause: unknown, locale: Locale): string {
  if (code === 'RAG_PUBLISH_FAILED' && cause === 'LLM_UNAVAILABLE') {
    return translate(locale, 'staging.publish.guidance.llmUnavailable');
  }
  if (code === 'RAG_PUBLISH_FAILED' && cause === 'SAVE_FAILED') {
    return translate(locale, 'staging.publish.guidance.saveFailed');
  }
  switch (code) {
    case 'LLM_UNAVAILABLE':
    case 'LLM_AUTH_FAILED':
      return code === 'LLM_AUTH_FAILED'
        ? translate(locale, 'staging.publish.guidance.llmAuthFailed')
        : translate(locale, 'staging.publish.guidance.llmUnavailable');
    case 'RAG_ROLLBACK_FAILED':
      return translate(locale, 'staging.publish.guidance.rollbackFailed');
    case 'RAG_VERIFY_FAILED':
      return translate(locale, 'staging.publish.guidance.verifyFailed');
    case 'RAG_PUBLISH_FAILED':
      return translate(locale, 'staging.publish.guidance.publishFailed');
    case 'STATE_INVALID':
      return translate(locale, 'staging.publish.guidance.stateInvalid');
    default:
      return isErrorCode(code)
        ? translate(locale, 'staging.publish.guidance.unknownWithCode', {
            message: describeError(code, locale).message,
          })
        : translate(locale, 'staging.publish.guidance.unknown');
  }
}

function successSummary(outcome: PublishOutcome, locale: Locale): string {
  const parts: string[] = [];
  if (outcome.steps.rebuild) {
    parts.push(
      translate(locale, 'staging.publish.success.rebuild', {
        exitCode: outcome.steps.rebuild.exitCode,
      }),
    );
  }
  if (outcome.steps.reload) {
    parts.push(
      outcome.steps.reload.loadedFp
        ? translate(locale, 'staging.publish.success.reloadFp', {
            fp: outcome.steps.reload.loadedFp,
          })
        : translate(locale, 'staging.publish.success.reload'),
    );
  }
  if (outcome.steps.verify) {
    parts.push(`drift=${outcome.steps.verify.drift ? 'true' : 'false'}`);
    parts.push(
      outcome.action === 'publish'
        ? translate(locale, 'staging.publish.success.docHit')
        : translate(locale, 'staging.publish.success.docRemoved'),
    );
  }
  return translate(
    locale,
    outcome.action === 'publish'
      ? 'staging.publish.success.publish'
      : 'staging.publish.success.withdraw',
    { summary: parts.join(' · ') },
  );
}

/**
 * 发布/撤回入口（R15）：进行中、成功（重建/重载/drift/文档命中）与失败码 + 可操作文案。
 * 只经 `PublishPipeline` 说话，不直接接触 RAG 桥或文件系统；状态以 publish-log 为准。
 */
export function PublishPanel({
  pipeline,
  note,
  sync,
  onSyncStateChange,
  onChanged,
  onOpenExternal,
}: PublishPanelProps) {
  const t = useT();
  const locale = useLocale();
  const [record, setRecord] = useState<PublishRecordView | null>(null);
  const [busy, setBusy] = useState<'publish' | 'withdraw' | 'sync' | null>(null);
  const [outcome, setOutcome] = useState<PublishOutcome | null>(null);
  const [failure, setFailure] = useState<FailureView | null>(null);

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

  async function run(action: 'publish' | 'withdraw' | 'sync') {
    setBusy(action);
    setFailure(null);
    if (action !== 'withdraw') onSyncStateChange?.('syncing');
    try {
      const result =
        action === 'withdraw'
          ? await pipeline.withdraw(note.id, locale)
          : sync
            ? (await sync.saveAndPublish(note.id, locale)).outcome
            : await pipeline.publish(note, locale);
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
      if (action !== 'withdraw') onSyncStateChange?.(null);
      onChanged?.();
    } catch (error) {
      const mapped = toTouchstoneError(error);
      setFailure({ code: mapped.code, message: mapped.message, cause: mapped.cause });
      if (action !== 'withdraw') onSyncStateChange?.('failed');
    } finally {
      setBusy(null);
    }
  }

  const publishable = canPublish(note.status);
  const withdrawable = record?.status === 'published';
  const statusText = record
    ? t('staging.publish.statusWithTitle', {
        status: publishStatusLabel(record.status, locale),
        title: record.publishedTitle,
      })
    : t('staging.publish.unpublished');

  return (
    <section
      className="publish-panel"
      aria-label={t('staging.publish.aria')}
      data-testid="publish-panel"
    >
      <div className="publish-panel__row">
        <span
          className={`publish-pill${withdrawable ? ' publish-pill--published' : ''}`}
          data-testid="publish-status"
          title={`RAG ${statusText}`}
        >
          <span className="publish-pill__dot" aria-hidden="true" />
          <span className="publish-pill__text">RAG {statusText}</span>
        </span>
        {withdrawable ? (
          <button
            type="button"
            className="button"
            data-testid="withdraw-action"
            disabled={busy !== null}
            onClick={() => void run('withdraw')}
          >
            {t('staging.publish.withdraw')}
          </button>
        ) : (
          <button
            type="button"
            className="button"
            data-testid="publish-action"
            disabled={busy !== null || !publishable}
            onClick={() => void run('publish')}
          >
            {t('staging.publish.publish')}
          </button>
        )}
        {(publishable || withdrawable) && (
          <button
            type="button"
            className="button"
            data-testid="sync-action"
            disabled={busy !== null || !publishable}
            title={!publishable ? t('staging.publish.needReview') : undefined}
            onClick={() => void run('sync')}
          >
            {t('staging.publish.saveAndUpdate')}
          </button>
        )}
        {!publishable && !withdrawable && (
          <span className="publish-panel__hint" title={t('staging.publish.needReview')}>
            {t('staging.publish.needReview')}
          </span>
        )}
      </div>
      {busy && (
        <p className="publish-panel__progress" data-testid="publish-progress" role="status">
          {busy === 'withdraw'
            ? t('staging.publish.progress.withdraw')
            : busy === 'sync'
              ? t('staging.publish.progress.sync')
              : t('staging.publish.progress.publish')}
        </p>
      )}
      {!busy && outcome && (
        <p className="publish-panel__ok" data-testid="publish-success">
          {successSummary(outcome, locale)}
        </p>
      )}
      {!busy && failure && (
        <ErrorBanner
          className="publish-panel__error"
          testId="publish-error"
          code={failure.code}
          message={guidanceOf(failure.code, failure.cause, locale)}
          detail={failure.message}
          onHelp={errorHelpHandler(failure.code, onOpenExternal)}
        />
      )}
    </section>
  );
}

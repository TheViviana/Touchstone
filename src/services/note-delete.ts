/**
 * 删除笔记的编排：确认发布状态 → 需要时先撤回发布 → 生命周期清理（RAG 记录/原件/概念/结论记录）→ 移入回收站。
 * 从 `workspace-store` 拆出，避免状态管理与删除流程互相缠绕（ADR 0084）。
 */
import type { Locale, Note } from '@kernel';
import { toTouchstoneError, translate } from '@kernel';
import type { NoteRepository, PublishRecord } from '@ports';
import type { NoteLifecycle } from './note-lifecycle';

export interface DeleteNoteDeps {
  repository: Pick<NoteRepository, 'remove'>;
  publishRecords: () => Promise<readonly Pick<PublishRecord, 'noteId' | 'status'>[]>;
  withdraw?: (noteId: string) => Promise<void>;
  lifecycle?: () => NoteLifecycle | null;
}

export type DeleteNoteResult =
  { ok: false; error: string; retryable: boolean } | { ok: true; message: string };

export async function deleteNote(
  deps: DeleteNoteDeps,
  target: Note,
  locale: Locale = 'zh-Hans',
): Promise<DeleteNoteResult> {
  let records: readonly Pick<PublishRecord, 'noteId' | 'status'>[];
  try {
    records = await deps.publishRecords();
  } catch (error) {
    // 读不到发布记录就无法确认是否会造成孤儿文档：宁可拒绝删除。
    return {
      ok: false,
      error: translate(locale, 'service.workspace.delete.confirmFailed', {
        reason: toTouchstoneError(error).message,
      }),
      retryable: false,
    };
  }
  const blocking = records.find(
    (record) =>
      record.noteId === target.id && (record.status === 'published' || record.status === 'failed'),
  );
  if (blocking?.status === 'failed') {
    return {
      ok: false,
      error: translate(locale, 'service.workspace.delete.recordFailed'),
      retryable: false,
    };
  }
  let withdrew = false;
  if (blocking?.status === 'published') {
    if (!deps.withdraw) {
      return {
        ok: false,
        error: translate(locale, 'service.workspace.delete.withdrawRequired'),
        retryable: false,
      };
    }
    try {
      await deps.withdraw(target.id);
      withdrew = true;
    } catch (error) {
      return {
        ok: false,
        error: translate(locale, 'service.workspace.delete.withdrawFailed', {
          reason: toTouchstoneError(error).message,
        }),
        retryable: false,
      };
    }
  }
  try {
    const lifecycle = deps.lifecycle?.() ?? null;
    if (lifecycle) await lifecycle.purge(target);
    const trash = await deps.repository.remove(target.id);
    const message = withdrew
      ? lifecycle
        ? translate(locale, 'service.workspace.delete.withdrawnAndCleaned')
        : translate(locale, 'service.workspace.delete.withdrawn')
      : lifecycle
        ? translate(locale, 'service.workspace.delete.removedAndCleaned')
        : translate(locale, 'service.workspace.delete.removedToTrash', { trash });
    return { ok: true, message };
  } catch (error) {
    const mapped = toTouchstoneError(error);
    return {
      ok: false,
      error: translate(locale, 'service.workspace.delete.incomplete', { reason: mapped.message }),
      retryable: true,
    };
  }
}

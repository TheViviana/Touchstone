/**
 * 删除笔记的编排：确认发布状态 → 需要时先撤回发布 → 生命周期清理（RAG 记录/原件/概念/结论记录）→ 移入回收站。
 * 从 `workspace-store` 拆出，避免状态管理与删除流程互相缠绕（ADR 0084）。
 */
import type { Note } from '@kernel';
import { toTouchstoneError } from '@kernel';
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

export async function deleteNote(deps: DeleteNoteDeps, target: Note): Promise<DeleteNoteResult> {
  let records: readonly Pick<PublishRecord, 'noteId' | 'status'>[];
  try {
    records = await deps.publishRecords();
  } catch (error) {
    // 读不到发布记录就无法确认是否会造成孤儿文档：宁可拒绝删除。
    return {
      ok: false,
      error: `无法确认发布状态，已取消删除：${toTouchstoneError(error).message}`,
      retryable: false,
    };
  }
  const blocking = records.find(
    (record) =>
      record.noteId === target.id && (record.status === 'published' || record.status === 'failed'),
  );
  if (blocking?.status === 'failed') {
    return { ok: false, error: '发布记录处于不一致状态，需先处置后再删除', retryable: false };
  }
  let withdrew = false;
  if (blocking?.status === 'published') {
    if (!deps.withdraw) {
      return { ok: false, error: '已发布笔记需先撤回发布再删除', retryable: false };
    }
    try {
      await deps.withdraw(target.id);
      withdrew = true;
    } catch (error) {
      return {
        ok: false,
        error: `撤回发布失败，笔记未删除：${toTouchstoneError(error).message}`,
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
        ? '已撤回发布并删除，RAG 记录与索引已清理'
        : '已撤回发布并删除'
      : lifecycle
        ? '已删除，并清理 RAG 记录、原件与导入残留'
        : `已删除，移入 ${trash}`;
    return { ok: true, message };
  } catch (error) {
    const mapped = toTouchstoneError(error);
    return {
      ok: false,
      error: `删除未完成，笔记仍保留：${mapped.message}；确认知识库索引可用后点击「重试删除清理」（重试幂等）`,
      retryable: true,
    };
  }
}

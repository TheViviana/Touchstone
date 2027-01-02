import type { Locale, Note } from '@kernel';
import { DEFAULT_LOCALE, TouchstoneError, translate } from '@kernel';
import type { PublishOutcome, PublishPipeline } from './publish-pipeline';
import { canPublish } from './publish-pipeline';
import type { WorkspaceStore } from './workspace-store';

export interface NoteSyncResult {
  /** 已落盘并用于本次发布的最新笔记。 */
  note: Note;
  outcome: PublishOutcome;
}

export interface NoteSyncService {
  /** 先保存当前活动笔记，再复用发布事务更新知识库；保存失败不发布（ADR 0103）。 */
  saveAndPublish(noteId: string, locale?: Locale): Promise<NoteSyncResult>;
}

export interface NoteSyncServiceDeps {
  store: WorkspaceStore;
  publish: PublishPipeline;
}

const MAX_SAVE_ATTEMPTS = 3;

export function createNoteSyncService(deps: NoteSyncServiceDeps): NoteSyncService {
  return {
    async saveAndPublish(noteId, locale = DEFAULT_LOCALE) {
      const initial = deps.store.getSnapshot();
      if (!initial.active || initial.active.id !== noteId) {
        throw new TouchstoneError('STATE_INVALID', translate(locale, 'service.noteSync.notActive'));
      }
      if (!canPublish(initial.active.status)) {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.noteSync.notPublishable'),
        );
      }

      // 写盘期间可能继续编辑：保存到磁盘快照与当前编辑一致才发布，避免把未保存的新正文送进索引。
      let saved: Note | null = null;
      for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt += 1) {
        const ok = await deps.store.save();
        const after = deps.store.getSnapshot();
        if (!ok) {
          throw new TouchstoneError(
            'RAG_PUBLISH_FAILED',
            after.error ?? translate(locale, 'service.noteSync.saveFailed'),
            { cause: 'SAVE_FAILED' },
          );
        }
        if (!after.active || after.active.id !== noteId) {
          throw new TouchstoneError(
            'STATE_INVALID',
            translate(locale, 'service.noteSync.notActive'),
          );
        }
        if (!after.dirty) {
          saved = after.active;
          break;
        }
      }
      if (!saved) {
        throw new TouchstoneError(
          'RAG_PUBLISH_FAILED',
          translate(locale, 'service.noteSync.saveFailed'),
          { cause: 'SAVE_FAILED' },
        );
      }

      const outcome = await deps.publish.publish(saved, locale);
      return { note: saved, outcome };
    },
  };
}

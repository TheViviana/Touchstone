import type { Locale, Note } from '@kernel';
import {
  DEFAULT_LOCALE,
  TouchstoneError,
  contentHashOf,
  createPublishIdentity,
  docIdFor,
  translate,
} from '@kernel';
import type { PublishLog, PublishRecord, RagPublisher } from '@ports';

/**
 * 发布准入：只有审核通过或已发布的笔记能进 RAG；draft/cleaned/withdrawn 一律拒绝且不落文件。
 * `content_hash` 是发布时记录的结果，不是准入门槛（`docs/adr/0003-publish-file-contract.md` 修订 · 2026-12-23）。
 */
const PUBLISHABLE = new Set<Note['status']>(['reviewed', 'published']);

export interface PublishServiceDeps {
  publisher: RagPublisher;
  log: PublishLog;
  /**
   * Task 13 注入位：发布前 RAG 桥与 oMLX 预检。
   * 不可用时必须抛 `RAG_PUBLISH_FAILED`（`detail.cause = LLM_UNAVAILABLE`），
   * 本轮不提供实现，只保证一旦注入就先于任何写入执行。
   */
  preflight?: (note: Note, locale?: Locale) => Promise<void>;
  /** 正文哈希；默认 SHA-256（只覆盖正文，与 frontmatter 无关）。 */
  hashBody?: (body: string) => Promise<string>;
}

export interface PublishService {
  publish(note: Note, locale?: Locale): Promise<PublishRecord>;
  /** 撤回只做文档移动 + 发布记录状态改写；重建/重载/校验由 Task 13 接手。 */
  withdraw(noteId: string, locale?: Locale): Promise<PublishRecord>;
  /** `hit.doc` 实测等于发布标题：旧标题也映射回同一笔记。 */
  lookupByPublishedTitle(publishedTitle: string): Promise<PublishRecord | null>;
}

export function createPublishService(deps: PublishServiceDeps): PublishService {
  const hashBody = deps.hashBody ?? contentHashOf;

  return {
    async publish(note, locale = DEFAULT_LOCALE) {
      if (!PUBLISHABLE.has(note.status)) {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.staging.publish.notPublishable', { status: note.status }),
        );
      }
      if (deps.preflight) await deps.preflight(note, locale);

      const identity = createPublishIdentity(note);
      // 发布标题是引用回跳与撤回校验的身份键：两篇笔记同名会互相覆盖/无法撤回，
      // 因此同一标题只允许被一个有效发布记录占用（撤回后释放）。
      const occupied = (await deps.log.list()).find(
        (record) =>
          record.status === 'published' &&
          record.noteId !== note.id &&
          record.publishedTitle === identity.publishedTitle,
      );
      if (occupied) {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.staging.publish.titleOccupied', {
            title: identity.publishedTitle,
          }),
        );
      }

      const contentHash = await hashBody(note.body);
      return deps.publisher.publish({
        note,
        docId: identity.docId,
        title: identity.publishedTitle,
        contentHash,
      });
    },

    async withdraw(noteId, locale = DEFAULT_LOCALE) {
      const record = await deps.log.read(docIdFor(noteId));
      if (!record || record.status !== 'published') {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.staging.publish.noRecordToWithdraw', { noteId }),
        );
      }
      await deps.publisher.withdraw(record);
      return { ...record, status: 'withdrawn' };
    },

    async lookupByPublishedTitle(publishedTitle) {
      const target = publishedTitle.trim();
      if (!target) return null;
      for (const record of await deps.log.list()) {
        if (record.status !== 'published') continue;
        if (record.publishedTitle === target || record.previousPublishedTitles.includes(target)) {
          return record;
        }
      }
      return null;
    },
  };
}

import type { CoverageReport, Note } from '@kernel';
import {
  appendRestoredBlock,
  confirmBlock as confirmRemovedBlock,
  ensureReviewable,
  remeasure,
  restoreBlock as restoreRemovedBlock,
  TouchstoneError,
} from '@kernel';
import type { Clock, ImportStore, NoteRepository } from '@ports';
import type { ImportService } from './import-service';

/** 一条待审核的导入：暂存笔记 + 落盘的覆盖报告（尚未测量时报告为 null）。 */
export interface StagedReview {
  note: Note;
  report: CoverageReport | null;
}

export interface StagingServiceDeps {
  imports: ImportService;
  importStore: ImportStore;
  repository: NoteRepository;
  clock: Clock;
}

export interface StagingService {
  import(paths: string[]): Promise<StagedReview[]>;
  review(noteId: string): Promise<StagedReview>;
  /** 确认某处删除合理：写回报告并重算判定。 */
  confirmBlock(noteId: string, index: number): Promise<StagedReview>;
  /** 恢复某处删除：块文本插回正文，正文与报告一并落盘。 */
  restoreBlock(noteId: string, index: number): Promise<StagedReview>;
  enterReview(noteId: string): Promise<Note>;
}

/**
 * staging 是导入与知识库之间的闸门：报告存在且 `verdict === 'pass'` 才允许把笔记
 * 提升进 `library/`（状态置为 `reviewed`）。手写笔记的保真基线确认在界面层，
 * 这里只守住"报告不达标不许进审核"这条服务级底线。
 */
export function createStagingService(deps: StagingServiceDeps): StagingService {
  async function review(noteId: string): Promise<StagedReview> {
    const note = await deps.importStore.readStaging(noteId);
    if (!note) {
      throw new TouchstoneError('STATE_INVALID', `暂存笔记不存在：${noteId}`);
    }
    const report = await deps.importStore.readCoverage(noteId);
    return { note, report };
  }

  function requireReport(item: StagedReview, action: string): CoverageReport {
    if (!item.report) {
      throw new TouchstoneError('STATE_INVALID', `缺少覆盖报告，不能${action}：${item.note.id}`);
    }
    return item.report;
  }

  return {
    async import(paths) {
      const outcomes = await deps.imports.start(paths);
      const reviews: StagedReview[] = [];
      for (const outcome of outcomes) {
        reviews.push(await review(outcome.noteId));
      }
      return reviews;
    },

    review,

    async confirmBlock(noteId, index) {
      const item = await review(noteId);
      const next = confirmRemovedBlock(requireReport(item, '确认删除块'), index);
      await deps.importStore.writeCoverage(next);
      return { note: item.note, report: next };
    },

    async restoreBlock(noteId, index) {
      const item = await review(noteId);
      const report = requireReport(item, '恢复删除块');
      const { report: withoutBlock, block } = restoreRemovedBlock(report, index);
      const body = appendRestoredBlock(item.note.body, block);
      const remeasured = remeasure(withoutBlock, body);
      const note: Note = {
        ...item.note,
        body,
        updatedAt: deps.clock.now(),
        cleaning: { ...item.note.cleaning, coverage: remeasured.ratios.chars },
      };
      await deps.importStore.writeStaging(note);
      await deps.importStore.writeCoverage(remeasured);
      return { note, report: remeasured };
    },

    async enterReview(noteId) {
      const { note, report } = await review(noteId);
      ensureReviewable(report, noteId);
      const promoted: Note = { ...note, status: 'reviewed', updatedAt: deps.clock.now() };
      await deps.repository.write(promoted);
      return promoted;
    },
  };
}

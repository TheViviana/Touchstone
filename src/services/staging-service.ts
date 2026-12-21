import type { CoverageReport, Note } from '@kernel';
import { TouchstoneError } from '@kernel';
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

    async enterReview(noteId) {
      const { note, report } = await review(noteId);
      if (!report) {
        throw new TouchstoneError('STATE_INVALID', `缺少覆盖报告，不能进入审核：${noteId}`);
      }
      if (report.verdict !== 'pass') {
        throw new TouchstoneError(
          'COVERAGE_FAILED',
          `覆盖报告未通过（${report.verdict}），不能进入审核：${noteId}`,
        );
      }
      const promoted: Note = { ...note, status: 'reviewed', updatedAt: deps.clock.now() };
      await deps.repository.write(promoted);
      return promoted;
    },
  };
}

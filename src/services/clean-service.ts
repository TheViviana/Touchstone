import type { CoverageReport, Note } from '@kernel';
import { buildRatios, countMarkdown, ensureReviewable, judgeCoverage } from '@kernel';
import type { Clock, ImportStore, NoteRepository } from '@ports';

/**
 * 手写笔记的保真基线：只记录正文自身在创建时的计数快照，不伪造外部源。
 * 之后保存/清洗可以拿它当参照，判断"这篇手写内容有没有在往返中损失"。
 */
export interface ManualBaseline {
  record(note: Note): Promise<{ path: string; coverage: number }>;
}

export interface BaselineReview {
  note: Note;
  report: CoverageReport | null;
}

export interface CleanService extends ManualBaseline {
  reviewBaseline(noteId: string): Promise<BaselineReview>;
  enterReview(noteId: string): Promise<Note>;
}

export interface CleanServiceDeps {
  importStore: ImportStore;
  repository: NoteRepository;
  clock: Clock;
}

export function createCleanService(deps: CleanServiceDeps): CleanService {
  return {
    async record(note) {
      const snapshot = countMarkdown(note.body);
      const ratios = buildRatios(snapshot, snapshot);
      const report: CoverageReport = {
        noteId: note.id,
        mode: 'fidelity',
        origin: 'manual',
        source: snapshot,
        output: snapshot,
        ratios,
        removedBlocks: [],
        warnings: [],
        verdict: judgeCoverage({ ratios, removedBlocks: [] }, 'fidelity'),
      };
      const { path } = await deps.importStore.writeCoverage(report);
      return { path, coverage: report.ratios.chars };
    },

    async reviewBaseline(noteId) {
      const note = await deps.repository.read(noteId);
      return { note, report: await deps.importStore.readCoverage(noteId) };
    },

    async enterReview(noteId) {
      const note = await deps.repository.read(noteId);
      ensureReviewable(await deps.importStore.readCoverage(noteId), noteId);
      const promoted: Note = { ...note, status: 'reviewed', updatedAt: deps.clock.now() };
      await deps.repository.write(promoted);
      return promoted;
    },
  };
}

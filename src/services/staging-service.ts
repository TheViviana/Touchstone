import type { CoverageMetric, CoverageReport, Note } from '@kernel';
import {
  acknowledgeMetric,
  appendRestoredBlock,
  confirmBlock as confirmRemovedBlock,
  ensureReviewable,
  normalizeCoverage,
  remeasure as remeasureReport,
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

/** 原件文本：只有可读为文本的格式才参与逐行对比，二进制原件给出原因。 */
export interface StagingOriginal {
  kind: Note['source']['kind'];
  text: string | null;
  reason: string | null;
}

export interface StagingServiceDeps {
  imports: ImportService;
  importStore: ImportStore;
  repository: NoteRepository;
  clock: Clock;
}

export interface StagingService {
  import(paths: string[]): Promise<StagedReview[]>;
  /** 重启后仍能列出 staging/ 下全部待审项（按 updatedAt 倒序）。 */
  list(): Promise<StagedReview[]>;
  review(noteId: string): Promise<StagedReview>;
  /** 确认某处删除合理：写回报告并重算判定。 */
  confirmBlock(noteId: string, index: number): Promise<StagedReview>;
  /** 恢复某处删除：块文本插回正文，正文与报告一并落盘。 */
  restoreBlock(noteId: string, index: number): Promise<StagedReview>;
  /** 逐指标确认缺失：理由为空抛 STATE_INVALID，确认只做兜底。 */
  acknowledge(noteId: string, metric: CoverageMetric, reason: string): Promise<StagedReview>;
  /** 就地改正文后重测：只重算比例与判定，不重新转换。 */
  remeasure(noteId: string, body: string): Promise<StagedReview>;
  /** 重转：复用原件与导入记录，重新执行一次转换并覆盖暂存稿。 */
  retransform(noteId: string): Promise<StagedReview>;
  /** 读回原件文本用于差异预览；没有导入记录时返回 null，二进制原件 text 为 null。 */
  originalText(noteId: string): Promise<StagingOriginal | null>;
  /** 丢弃暂存稿：移入垃圾箱，原件与导入记录保留。 */
  discard(noteId: string): Promise<string>;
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
    const raw = await deps.importStore.readCoverage(noteId);
    // 旧版报告缺字段时补齐并从计数重算判定，避免界面因 undefined 崩溃。
    return { note, report: raw ? normalizeCoverage(raw, note.source.kind) : null };
  }

  function requireReport(item: StagedReview, action: string): CoverageReport {
    if (!item.report) {
      throw new TouchstoneError('STATE_INVALID', `缺少覆盖报告，不能${action}：${item.note.id}`);
    }
    return item.report;
  }

  async function writeNote(note: Note, report: CoverageReport): Promise<StagedReview> {
    const measured = remeasureReport(report, note.body, note.source.kind);
    const next: Note = {
      ...note,
      updatedAt: deps.clock.now(),
      cleaning: { ...note.cleaning, coverage: measured.ratios.chars },
    };
    await deps.importStore.writeStaging(next);
    await deps.importStore.writeCoverage(measured);
    return { note: next, report: measured };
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

    async list() {
      const notes = await deps.importStore.listStaging();
      const reviews: StagedReview[] = [];
      for (const note of notes) {
        const raw = await deps.importStore.readCoverage(note.id);
        reviews.push({ note, report: raw ? normalizeCoverage(raw, note.source.kind) : null });
      }
      return reviews;
    },

    review,

    async confirmBlock(noteId, index) {
      const item = await review(noteId);
      const next = confirmRemovedBlock(
        requireReport(item, '确认删除块'),
        index,
        item.note.source.kind,
      );
      await deps.importStore.writeCoverage(next);
      return { note: item.note, report: next };
    },

    async restoreBlock(noteId, index) {
      const item = await review(noteId);
      const report = requireReport(item, '恢复删除块');
      const { report: withoutBlock, block } = restoreRemovedBlock(
        report,
        index,
        item.note.source.kind,
      );
      const body = appendRestoredBlock(item.note.body, block);
      return writeNote({ ...item.note, body }, withoutBlock);
    },

    async acknowledge(noteId, metric, reason) {
      const item = await review(noteId);
      const next = acknowledgeMetric(
        requireReport(item, '确认覆盖指标'),
        metric,
        reason,
        deps.clock.now(),
        item.note.source.kind,
      );
      await deps.importStore.writeCoverage(next);
      return { note: item.note, report: next };
    },

    async remeasure(noteId, body) {
      const item = await review(noteId);
      return writeNote({ ...item.note, body }, requireReport(item, '重测正文'));
    },

    async retransform(noteId) {
      const record = await deps.importStore.findRecordByNoteId(noteId);
      if (!record) {
        throw new TouchstoneError('STATE_INVALID', `找不到导入记录，不能重转：${noteId}`);
      }
      const [outcome] = await deps.imports.start([record.originalPath], { force: true });
      if (!outcome) {
        throw new TouchstoneError('STATE_INVALID', `重转没有产出暂存稿：${noteId}`);
      }
      return review(outcome.noteId);
    },

    async originalText(noteId) {
      const record = await deps.importStore.findRecordByNoteId(noteId);
      if (!record) return null;
      if (record.kind !== 'markdown' && record.kind !== 'html') {
        return {
          kind: record.kind,
          text: null,
          reason: `${record.kind.toUpperCase()} 原件不是可读文本，无法逐行对比`,
        };
      }
      try {
        return {
          kind: record.kind,
          text: await deps.importStore.readText(record.originalPath),
          reason: null,
        };
      } catch {
        return { kind: record.kind, text: null, reason: '原件读取失败，无法逐行对比' };
      }
    },

    async discard(noteId) {
      return deps.importStore.discardStaging(noteId);
    },

    async enterReview(noteId) {
      const { note, report } = await review(noteId);
      ensureReviewable(report, noteId);
      const promoted: Note = { ...note, status: 'reviewed', updatedAt: deps.clock.now() };
      // 先入库再清暂存：入库失败时暂存稿还在，用户可重试；入库成功但清理失败时
      // 报错并保留暂存稿，再次「进入审核」会覆盖写同样的 library 文件并重试清理（可重入）。
      await deps.repository.write(promoted);
      try {
        await deps.importStore.discardStaging(noteId);
      } catch (error) {
        throw new TouchstoneError(
          'STATE_INVALID',
          `笔记已进入知识库，但暂存稿未清理，请重试「进入审核」：${noteId}`,
          { cause: error },
        );
      }
      return promoted;
    },
  };
}

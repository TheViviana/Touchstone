import { docIdFor } from '@kernel';
import type { Note } from '@kernel';
import type { ImportStore, NoteRepository } from '@ports';
import type { ConceptNotesService } from './concept-notes';
import type { VerdictRecords } from './verdict-records';

/**
 * 删除笔记时的工作区级清理：RAG 发布记录/残留文档 + 重建并重载索引 + 导入残留（原件、
 * 导入记录、覆盖报告、暂存稿、独享附件）+ 概念解释。笔记文件本身仍由 `NoteRepository.remove`
 * 移入回收站。发布状态 (`published`) 的撤回校验在 WorkspaceStore 里先守，这里只做已撤回后的
 * 彻底清理；索引同步失败会抛错让删除中止，避免笔记已删但知识库仍残留文章。
 */
export interface NoteLifecycle {
  purge(note: Note): Promise<void>;
}

export interface NoteLifecycleDeps {
  repository: NoteRepository;
  importStore: ImportStore;
  concepts?: Pick<ConceptNotesService, 'remove'>;
  /** 结论检验记录（`.touchstone/verdicts/records.json`）：删除笔记时同步清掉该笔记的记录。 */
  verdictRecords?: Pick<VerdictRecords, 'remove'>;
  /** 发布器：按 docId 移除 publish-log 与 custom-documents 副本。 */
  publisher?: {
    purge(docId: string): Promise<void>;
    /** 用于找出归属该笔记、但 frontmatter 未记录 docId 的历史发布文档。 */
    list?: () => Promise<readonly { docId: string; noteId: string }[]>;
  };
  /** 清理发布文档后重建并重载索引，保证知识库文档清单与检索不再出现已删文章。 */
  syncIndex?: () => Promise<void>;
}

export function createNoteLifecycle(deps: NoteLifecycleDeps): NoteLifecycle {
  return {
    async purge(note) {
      const otherBodies: string[] = [];
      try {
        const metas = await deps.repository.list();
        for (const meta of metas) {
          if (meta.id === note.id) continue;
          try {
            otherBodies.push((await deps.repository.read(meta.id)).body);
          } catch {
            // 单篇损坏不阻断删除清理：附件按引用判断退化为删除，原文仍可在回收站找回。
          }
        }
      } catch {
        // 列表失败时按"没有其他引用"处理，保证删除不被残留拖住。
      }
      if (deps.publisher) {
        const docIds = new Set<string>([docIdFor(note.id)]);
        if (note.rag.docId) docIds.add(note.rag.docId);
        if (deps.publisher.list) {
          try {
            for (const record of await deps.publisher.list()) {
              if (record.noteId === note.id) docIds.add(record.docId);
            }
          } catch {
            // 发布记录读失败时至少清掉按 noteId 推导与 frontmatter 记录的文档，不阻断删除。
          }
        }
        for (const docId of docIds) await deps.publisher.purge(docId);
      }
      if (deps.syncIndex) await deps.syncIndex();
      await deps.importStore.purgeNote({ note, otherBodies });
      // 结论记录是笔记的关联用户数据：清不掉就中止删除，保证不会留下孤儿记录。
      if (deps.verdictRecords) await deps.verdictRecords.remove(note.id);
      if (deps.concepts) {
        try {
          await deps.concepts.remove(note.id);
        } catch {
          // 概念记录缺失或已被清理时保持幂等。
        }
      }
    },
  };
}

import type { Note } from '@kernel';
import { TouchstoneError, contentHashOf, locateSnippet } from '@kernel';
import type {
  Clock,
  CitationAnswer,
  CitationDocument,
  CitationLocator,
  CitationNoteReader,
  CitationSource,
} from '@ports';

/**
 * 一条可回跳的引用：RAG 侧字段原样保留（缺失即 `undefined`），
 * 应用侧补上笔记映射、历史文档标记与版本提示（`Prompt.md` 8.4 第 5/6 项）。
 */
export interface AskCitation {
  doc: string;
  chunkId?: string;
  text?: string;
  section?: string;
  rrScore?: number;
  noteId: string | null;
  noteTitle?: string;
  historical: boolean;
  stale: boolean;
  /** 命中片段在正文中的偏移；`null` 表示没定位到，界面必须展示原始摘录。 */
  snippet: { start: number; end: number } | null;
}

export interface AskMessage {
  question: string;
  answer: string;
  traceId?: string;
  askedAt: string;
  citations: AskCitation[];
}

export interface AskServiceDeps {
  rag: CitationSource;
  locator: CitationLocator;
  notes: CitationNoteReader;
  clock?: Clock;
}

export interface AskFeedback {
  traceId: string;
  vote: 'up' | 'down';
}

export interface AskService {
  ask(question: string): Promise<AskMessage>;
  feedback(input: AskFeedback): Promise<void>;
}

/** 历史文档没有对应笔记：只留 RAG 侧信息，绝不伪造回跳目标或版本结论。 */
export function markHistoricalDocument(citation: AskCitation): AskCitation {
  return {
    ...citation,
    noteId: null,
    noteTitle: undefined,
    historical: true,
    stale: false,
    snippet: null,
  };
}

function fromDocument(document: CitationDocument): AskCitation {
  return {
    doc: document.doc,
    chunkId: document.chunk_id,
    text: document.text,
    section: document.section,
    rrScore: document.rr_score,
    noteId: null,
    historical: false,
    stale: false,
    snippet: null,
  };
}

/** 笔记没了（撤回/删除）不阻断整条回答：按历史文档处理，答案仍然可读。 */
async function resolveCitation(deps: AskServiceDeps, citation: AskCitation): Promise<AskCitation> {
  const target = await deps.locator.locate(citation.doc);
  if (!target) return markHistoricalDocument(citation);

  let note: Note;
  try {
    note = await deps.notes.read(target.noteId);
  } catch {
    return markHistoricalDocument(citation);
  }

  const stale =
    target.contentHash !== null && (await contentHashOf(note.body)) !== target.contentHash;
  return {
    ...citation,
    noteId: note.id,
    noteTitle: note.title,
    historical: false,
    stale,
    snippet: citation.text ? locateSnippet(note.body, citation.text) : null,
  };
}

function createAskService(deps: AskServiceDeps): AskService {
  const clock = deps.clock ?? { now: () => new Date().toISOString() };

  async function collect(answer: CitationAnswer): Promise<AskCitation[]> {
    return Promise.all(answer.citations.map((item) => resolveCitation(deps, fromDocument(item))));
  }

  return {
    async ask(question) {
      const trimmed = question.trim();
      if (trimmed.length === 0) {
        throw new TouchstoneError('STATE_INVALID', '问题不能为空');
      }
      const answer = await deps.rag.ask(trimmed);
      return {
        question: trimmed,
        answer: answer.answer,
        traceId: answer.trace_id,
        askedAt: clock.now(),
        citations: await collect(answer),
      };
    },

    async feedback(input) {
      await deps.rag.feedback({ trace_id: input.traceId, vote: input.vote });
    },
  };
}

/** §8.4 第 5 项必备导出：提问并把引用映射回笔记。 */
export async function askWithCitations(
  deps: AskServiceDeps,
  question: string,
): Promise<AskMessage> {
  return createAskService(deps).ask(question);
}

export { createAskService };

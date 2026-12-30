import type { Note } from '@kernel';
import {
  DEFAULT_LOCALE,
  TouchstoneError,
  contentHashOf,
  createPublishIdentity,
  locateSnippet,
  renderPromptVariables,
  translate,
} from '@kernel';
import type { Locale, PromptVariableValues } from '@kernel';
import type { AgentDraftProposal, AgentDraftResult, SelfCheckMode } from '@ports';
import type { AnswerCheckReport } from './answer-check-service';
import type { AgentToolLoop, ToolLoopResult } from './tool-loop';
import type {
  Clock,
  CitationAnswer,
  CitationAskOptions,
  CitationDocument,
  CitationLocator,
  CitationNoteReader,
  CitationSource,
  CitationStreamHandlers,
  CitationTarget,
  PublishLog,
  PublishRecord,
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

export interface AskVerifyInput {
  question: string;
  answer: string;
  citations: readonly AskCitation[];
  locale?: Locale;
}

export type AskOptions = CitationAskOptions & { locale?: Locale };
export type AskStreamHandlers = CitationStreamHandlers & { locale?: Locale };

export interface AskServiceDeps {
  rag: CitationSource;
  locator: CitationLocator;
  notes: CitationNoteReader;
  clock?: Clock;
  /** 引用核验（ADR 0052）；未注入时对话页不显示核验入口。 */
  verify?: (input: AskVerifyInput) => Promise<AnswerCheckReport>;
  verifyMode?: () => SelfCheckMode;
  /** 长期提示词 / 回忆里的变量取值；所有问答路径（内置、RAG2 桥、直连模型）统一生效。 */
  promptContext?: () => PromptVariableValues;
  /** 受控工具循环（ADR 0055）；仅 agent_tools 打开时启用。 */
  agentTools?: () => boolean;
  toolLoop?: AgentToolLoop;
  /** 写入用户确认后的草稿（只进 staging/）；未注入时不提供确认入口。 */
  confirmDraft?: (proposal: AgentDraftProposal) => Promise<AgentDraftResult>;
}

export interface AskFeedback {
  traceId: string;
  vote: 'up' | 'down';
}

export interface AskService {
  ask(question: string, options?: AskOptions): Promise<AskMessage>;
  /** 流式提问：桥每吐一段就回调 `onDelta`，收尾返回完整消息（引用映射与一次性一致）。 */
  stream(question: string, handlers?: AskStreamHandlers): Promise<AskMessage>;
  feedback(input: AskFeedback): Promise<void>;
  /** 引用核验与答案自检（可选）：仅配置 rag_self_check 非 off 时注入。 */
  verify?(input: AskVerifyInput): Promise<AnswerCheckReport>;
  verifyMode?(): SelfCheckMode;
  /** 配置是否打开受控工具调用；未注入时视为关闭。 */
  agentToolsEnabled?(): boolean;
  /** 用户点击工具卡「确认写入草稿」时调用：只写入 staging/ 待审核区。 */
  confirmDraft?(proposal: AgentDraftProposal): Promise<AgentDraftResult>;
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

type StoredNote = Promise<Note | null>;

function noteLoader(deps: AskServiceDeps, cache: Map<string, StoredNote>) {
  return (id: string): StoredNote => {
    let pending = cache.get(id);
    if (!pending) {
      pending = deps.notes.read(id).catch(() => null);
      cache.set(id, pending);
    }
    return pending;
  };
}

/** 笔记没了（撤回/删除）不阻断整条回答：按历史文档处理，答案仍然可读。 */
async function resolveCitation(
  citation: AskCitation,
  target: CitationTarget | null,
  loadNote: (id: string) => StoredNote,
): Promise<AskCitation> {
  if (!target) return markHistoricalDocument(citation);

  const note = await loadNote(target.noteId);
  if (!note) return markHistoricalDocument(citation);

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
    const documents = answer.citations.map(fromDocument);
    const targets = deps.locator.locateMany
      ? await deps.locator.locateMany(documents.map((item) => item.doc))
      : await Promise.all(documents.map((item) => deps.locator.locate(item.doc)));
    const loadNote = noteLoader(deps, new Map());
    return Promise.all(
      documents.map((document, index) =>
        resolveCitation(document, targets[index] ?? null, loadNote),
      ),
    );
  }

  async function finish(question: string, answer: CitationAnswer): Promise<AskMessage> {
    return {
      question,
      answer: answer.answer,
      traceId: answer.trace_id,
      askedAt: clock.now(),
      citations: await collect(answer),
    };
  }

  function renderExtra(extra: { extraPrompt?: string; memoryContext?: string }): {
    extraPrompt?: string;
    memoryContext?: string;
  } {
    const context = deps.promptContext?.();
    if (!context) return extra;
    const out: { extraPrompt?: string; memoryContext?: string } = {};
    if (extra.extraPrompt !== undefined) {
      out.extraPrompt = renderPromptVariables(extra.extraPrompt, context).text;
    }
    if (extra.memoryContext !== undefined) {
      out.memoryContext = renderPromptVariables(extra.memoryContext, context).text;
    }
    return out;
  }

  function withRenderedExtra<T extends { extraPrompt?: string; memoryContext?: string }>(
    options: T,
  ): T {
    return { ...options, ...renderExtra(options) };
  }

  function requireQuestion(question: string, locale: Locale = DEFAULT_LOCALE): string {
    const trimmed = question.trim();
    if (trimmed.length === 0) {
      throw new TouchstoneError(
        'STATE_INVALID',
        translate(locale, 'system.chat.error.emptyQuestion'),
      );
    }
    return trimmed;
  }

  function toolsActive(): boolean {
    return Boolean(deps.toolLoop && deps.agentTools?.());
  }

  return {
    async ask(question, options) {
      const trimmed = requireQuestion(question, options?.locale);
      const rendered = options ? withRenderedExtra(options) : undefined;
      if (toolsActive()) {
        const result = await deps.toolLoop!.run({
          question: trimmed,
          ...(options?.history ? { history: options.history } : {}),
          ...(options?.model ? { model: options.model } : {}),
          ...(rendered?.extraPrompt ? { extraPrompt: rendered.extraPrompt } : {}),
          ...(rendered?.memoryContext ? { memoryContext: rendered.memoryContext } : {}),
          ...(options?.allowGeneral ? { allowGeneral: true } : {}),
          ...(options?.locale ? { locale: options.locale } : {}),
        });
        return finish(trimmed, { answer: result.answer, citations: result.citations });
      }
      return finish(trimmed, await deps.rag.ask(trimmed, rendered));
    },

    async stream(question, handlers = {}) {
      const trimmed = requireQuestion(question, handlers.locale);
      if (toolsActive()) {
        const rendered = withRenderedExtra({ ...handlers });
        const result: ToolLoopResult = await deps.toolLoop!.run({
          question: trimmed,
          ...(handlers.history ? { history: handlers.history } : {}),
          ...(handlers.model ? { model: handlers.model } : {}),
          ...(rendered.extraPrompt ? { extraPrompt: rendered.extraPrompt } : {}),
          ...(rendered.memoryContext ? { memoryContext: rendered.memoryContext } : {}),
          ...(handlers.allowGeneral ? { allowGeneral: true } : {}),
          ...(handlers.signal ? { signal: handlers.signal } : {}),
          ...(handlers.locale ? { locale: handlers.locale } : {}),
          handlers: {
            ...(handlers.onDelta ? { onDelta: handlers.onDelta } : {}),
            ...(handlers.onReasoning ? { onReasoning: handlers.onReasoning } : {}),
            ...(handlers.onToolEvent ? { onToolEvent: handlers.onToolEvent } : {}),
          },
        });
        return finish(trimmed, { answer: result.answer, citations: result.citations });
      }
      let emitted = false;
      const onDelta = (text: string) => {
        emitted = true;
        handlers.onDelta?.(text);
      };
      // 桥没有流式能力时退回一次性问答；此时用整段答案补一次回调，界面行为保持一致。
      const streamOptions = withRenderedExtra({ ...handlers, onDelta });
      const answer = deps.rag.streamAsk
        ? await deps.rag.streamAsk(trimmed, streamOptions)
        : await deps.rag.ask(trimmed, {
            ...(handlers.history ? { history: handlers.history } : {}),
            ...(handlers.model ? { model: handlers.model } : {}),
            ...(streamOptions.extraPrompt ? { extraPrompt: streamOptions.extraPrompt } : {}),
            ...(streamOptions.memoryContext ? { memoryContext: streamOptions.memoryContext } : {}),
            ...(handlers.allowGeneral ? { allowGeneral: true } : {}),
            ...(handlers.locale ? { locale: handlers.locale } : {}),
          });
      if (!emitted && answer.answer.length > 0) handlers.onDelta?.(answer.answer);
      return finish(trimmed, answer);
    },

    async feedback(input) {
      await deps.rag.feedback({ trace_id: input.traceId, vote: input.vote });
    },

    ...(deps.verify
      ? {
          verify: deps.verify,
          ...(deps.verifyMode ? { verifyMode: deps.verifyMode } : {}),
        }
      : {}),
    ...(deps.agentTools ? { agentToolsEnabled: () => toolsActive() } : {}),
    ...(deps.confirmDraft ? { confirmDraft: deps.confirmDraft } : {}),
  };
}

export interface NoteCitationLocatorDeps {
  notes: CitationNoteReader & { list(): Promise<Array<{ id: string }>> };
  /** `publish-log`：改名重发后旧标题仍靠 `previousPublishedTitles` 回跳（M3 验收第 6 条）。 */
  log: PublishLog;
}

/** 引用标题归一化：去掉首尾空白、统一斜杠并忽略 `.md` 后缀，兼容历史导入文档标题。 */
function citationKeys(value: string): string[] {
  const trimmed = value.trim().replace(/\\/g, '/');
  if (trimmed === '') return [];
  const normalized = trimmed.replace(/\.md$/i, '');
  return normalized !== trimmed ? [trimmed, normalized] : [trimmed];
}

/** 笔记可被 RAG 引用标题命中的身份：发布身份、历史发布标题、笔记标题与 docId。 */
function noteCitationKeys(note: Note): string[] {
  const byDerived = createPublishIdentity(note);
  const values = [
    byDerived.publishedTitle,
    note.rag.publishedTitle ?? '',
    note.title,
    note.rag.docId ?? '',
  ];
  return [...new Set(values.flatMap(citationKeys))];
}

function noteMatchesCitation(note: Note, publishedTitle: string): boolean {
  const wanted = new Set(citationKeys(publishedTitle));
  if (wanted.size === 0) return false;
  return noteCitationKeys(note).some((key) => wanted.has(key));
}

/**
 * 生产用引用定位器：先按 publish-log 的当前/历史标题匹配，再按笔记当前发布身份兜底。
 * 同步进工作区的历史导入文档没有 publish-log，需按 `rag.publishedTitle` / 原标题回跳。
 * `contentHash` 取发布记录里的哈希（发布时冻结），因此正文改动后能稳定判出「基于旧版本」。
 */
export function createNoteCitationLocator(deps: NoteCitationLocatorDeps): CitationLocator {
  async function locateOne(publishedTitle: string): Promise<CitationTarget | null> {
    const record = (await deps.log.list()).find(
      (item) =>
        item.publishedTitle === publishedTitle ||
        item.previousPublishedTitles.includes(publishedTitle),
    );
    if (record) {
      try {
        await deps.notes.read(record.noteId);
        return { noteId: record.noteId, contentHash: record.contentHash };
      } catch {
        return null;
      }
    }

    for (const meta of await deps.notes.list()) {
      let note: Note;
      try {
        note = await deps.notes.read(meta.id);
      } catch {
        continue;
      }
      if (noteMatchesCitation(note, publishedTitle)) {
        return { noteId: note.id, contentHash: note.rag.contentHash };
      }
    }
    return null;
  }

  return {
    locate: locateOne,
    async locateMany(publishedTitles): Promise<Array<CitationTarget | null>> {
      if (publishedTitles.length === 0) return [];
      const log = await deps.log.list();
      const recordByTitle = new Map<string, PublishRecord>();
      for (const record of log) {
        for (const title of [record.publishedTitle, ...record.previousPublishedTitles]) {
          if (!recordByTitle.has(title)) recordByTitle.set(title, record);
        }
      }

      const targets = new Map<string, CitationTarget | null>();
      const readCache = new Map<string, Promise<Note | null>>();
      const readNote = (id: string): Promise<Note | null> => {
        let pending = readCache.get(id);
        if (!pending) {
          pending = deps.notes.read(id).catch(() => null);
          readCache.set(id, pending);
        }
        return pending;
      };
      for (const title of publishedTitles) {
        if (targets.has(title)) continue;
        const record = recordByTitle.get(title);
        if (record) {
          const note = await readNote(record.noteId);
          targets.set(
            title,
            note ? { noteId: record.noteId, contentHash: record.contentHash } : null,
          );
        }
      }

      const missing = publishedTitles.filter((title) => !targets.has(title));
      if (missing.length > 0) {
        const identities = new Map<string, CitationTarget>();
        for (const meta of await deps.notes.list()) {
          const note = await readNote(meta.id);
          if (!note) continue;
          const target: CitationTarget = { noteId: note.id, contentHash: note.rag.contentHash };
          for (const key of noteCitationKeys(note)) {
            if (!identities.has(key)) identities.set(key, target);
          }
        }
        for (const title of missing) {
          const keys = citationKeys(title);
          const match = keys.map((key) => identities.get(key)).find((item) => item !== undefined);
          targets.set(title, match ?? null);
        }
      }
      return publishedTitles.map((title) => targets.get(title) ?? null);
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

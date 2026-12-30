import {
  AGENT_MAX_ROUNDS,
  AGENT_MAX_TOOL_CALLS,
  AGENT_TOOL_SPECS,
  contentHashOf,
  parseAgentToolCall,
  summarizeAgentToolArgs,
  toTouchstoneError,
  truncateToolResult,
  DEFAULT_LOCALE,
  applyOutputLanguage,
  translate,
} from '@kernel';
import type { AgentParsedToolCall, AgentProposeNoteArgs, Locale } from '@kernel';
import type { AgentDraftProposal, AgentDraftResult } from '@ports';
import type {
  AgentToolEvent,
  CitationDocument,
  CitationHistoryTurn,
  Clock,
  IdGenerator,
  ImportStore,
  ToolCall,
  ToolChatMessage,
  ToolChatPort,
  ToolSpec,
} from '@ports';

/**
 * 受控工具循环（ADR 0055 / 方案 4a）：
 * 只做「请求 → 解析 → 白名单校验 → 执行 → 回填」编排。
 * 依赖注入检索 / 读取 / 发布清单与草稿写入；工具输出与调用记录不落盘。
 * 4b 的 MCP 工具不接入本循环。
 */

export interface AgentSearchHit {
  doc: string;
  chunkId: string;
  text: string;
  noteId?: string | null;
  section?: string;
  rrScore?: number;
}

export interface AgentPublishedEntry {
  title: string;
  noteId?: string | null;
  publishedAt?: string;
}

export interface AgentPassage {
  title: string;
  text: string;
  offset: number;
  total: number;
}

/** 由组合根注入的内置工具执行器：services 不直接依赖适配器或文件系统。 */
export interface AgentToolExecutors {
  search(query: string, topK?: number): Promise<AgentSearchHit[]>;
  readPassage(noteId: string, offset: number, length: number): Promise<AgentPassage | null>;
  listPublished(): Promise<AgentPublishedEntry[]>;
}

export interface ToolLoopHandlers {
  onDelta?(text: string): void;
  onReasoning?(text: string): void;
  onToolEvent?(event: AgentToolEvent): void;
}

export interface ToolLoopInput {
  question: string;
  history?: readonly CitationHistoryTurn[];
  extraPrompt?: string;
  memoryContext?: string;
  model?: string;
  signal?: AbortSignal;
  /** 选中的技能允许通用回答时放宽「必须基于工具结果」约束（ADR 0091）。 */
  allowGeneral?: boolean;
  /** 工具卡片可见文本（结果摘要 / 状态 / 提示）语言，缺省简体。 */
  locale?: Locale;
  handlers?: ToolLoopHandlers;
}

export interface ToolLoopResult {
  answer: string;
  citations: CitationDocument[];
  events: AgentToolEvent[];
  rounds: number;
  /** true 表示达到最大轮次时模型仍请求调用工具，循环已强制收束。 */
  exceeded: boolean;
}

export interface AgentToolLoop {
  run(input: ToolLoopInput): Promise<ToolLoopResult>;
}

export interface ToolLoopDeps {
  chat: ToolChatPort;
  executors: AgentToolExecutors;
}

function buildSystemPrompt(
  extraPrompt?: string,
  memoryContext?: string,
  allowGeneral = false,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const parts = [
    translate(locale, allowGeneral ? 'system.chat.agentGeneralPrompt' : 'system.chat.agentPrompt'),
  ];
  if (extraPrompt && extraPrompt.trim() !== '') parts.push(extraPrompt.trim());
  if (memoryContext && memoryContext.trim() !== '')
    parts.push(`${translate(locale, 'system.chat.label.memoryContext')}\n${memoryContext.trim()}`);
  return applyOutputLanguage(parts.join('\n\n'), locale);
}

function resultSummary(name: string, payload: unknown, fallback: string, locale: Locale): string {
  if (name === 'search_notes') {
    const hits = Array.isArray((payload as { hits?: unknown }).hits)
      ? (payload as { hits: Array<{ doc?: string }> }).hits
      : [];
    if (hits.length === 0) return translate(locale, 'service.chat.tool.searchHitsNone');
    const docs = hits
      .slice(0, 2)
      .map((hit) => String(hit.doc ?? ''))
      .filter(Boolean);
    const summary =
      docs.length > 0
        ? translate(locale, 'service.chat.tool.searchHitsWithDocs', {
            count: hits.length,
            docs: docs.join(translate(locale, 'service.chat.listSeparator')),
          })
        : translate(locale, 'service.chat.tool.searchHits', { count: hits.length });
    return summary.slice(0, 160);
  }
  return fallback.slice(0, 160);
}

async function executeReadTool(
  call: AgentParsedToolCall,
  executors: AgentToolExecutors,
  citations: CitationDocument[],
  locale: Locale,
): Promise<{ ok: true; payload: unknown; summary: string } | { ok: false; error: string }> {
  if (call.name === 'search_notes') {
    const args = call.args as { query: string; topK?: number };
    const hits = await executors.search(args.query, args.topK ?? 5);
    for (const hit of hits) {
      citations.push({
        doc: hit.doc,
        chunk_id: hit.chunkId,
        text: hit.text,
        ...(hit.section ? { section: hit.section } : {}),
        ...(typeof hit.rrScore === 'number' ? { rr_score: hit.rrScore } : {}),
      });
    }
    const payload = {
      ok: true,
      hits: hits.map((hit) => ({
        doc: hit.doc,
        chunkId: hit.chunkId,
        ...(hit.noteId ? { noteId: hit.noteId } : {}),
        ...(hit.section ? { section: hit.section } : {}),
        text: hit.text,
      })),
    };
    return { ok: true, payload, summary: resultSummary(call.name, payload, '', locale) };
  }
  if (call.name === 'read_passage') {
    const args = call.args as { noteId: string; offset?: number; length?: number };
    const offset = args.offset ?? 0;
    const length = args.length ?? 1200;
    const passage = await executors.readPassage(args.noteId, offset, length);
    if (!passage) {
      return {
        ok: false,
        error: translate(locale, 'service.chat.tool.noteNotFound', { id: args.noteId }),
      };
    }
    const payload = {
      ok: true,
      title: passage.title,
      offset,
      total: passage.total,
      text: passage.text,
    };
    return {
      ok: true,
      payload,
      summary: translate(locale, 'service.chat.tool.passageFound', {
        title: passage.title,
        length: passage.text.length,
        total: passage.total,
      }),
    };
  }
  const documents = await executors.listPublished();
  return {
    ok: true,
    payload: { ok: true, documents },
    summary: translate(locale, 'service.chat.tool.publishedDocs', { count: documents.length }),
  };
}

/** 草稿写入器：唯一写入面是 `ImportStore.writeStaging`（staging/），不触碰笔记库与发布链路。 */
export function createDraftWriter(deps: {
  store: Pick<ImportStore, 'writeStaging'>;
  clock: Clock;
  ids: IdGenerator;
}): (proposal: AgentDraftProposal) => Promise<AgentDraftResult> {
  return async (proposal) => {
    const checked = parseAgentToolCall({
      name: 'propose_note',
      arguments: JSON.stringify({ title: proposal.title, markdown: proposal.markdown }),
    });
    if (!checked.ok) return { ok: false, error: checked.error };
    const args = checked.call.args as AgentProposeNoteArgs;
    const now = deps.clock.now();
    const id = deps.ids.next('draft');
    const sha256 = await contentHashOf(args.markdown);
    try {
      await deps.store.writeStaging({
        id,
        title: args.title,
        status: 'draft',
        verdict: 'open',
        tags: [],
        source: { kind: 'markdown', path: `staging/${id}.md`, sha256, importedAt: now },
        cleaning: { mode: 'fidelity', report: null, coverage: null },
        rag: {
          docId: null,
          publishedTitle: null,
          publishedAt: null,
          contentHash: null,
          workspace: 'rag2',
        },
        createdAt: now,
        updatedAt: now,
        body: args.markdown,
      });
      return { ok: true, noteId: id, title: args.title };
    } catch (error) {
      return { ok: false, error: toTouchstoneError(error).message };
    }
  };
}

export function createToolLoop(deps: ToolLoopDeps): AgentToolLoop {
  const tools = AGENT_TOOL_SPECS as ToolSpec[];

  return {
    async run(input: ToolLoopInput): Promise<ToolLoopResult> {
      const handlers = input.handlers ?? {};
      const locale = input.locale ?? DEFAULT_LOCALE;
      const messages: ToolChatMessage[] = [
        {
          role: 'system',
          content: buildSystemPrompt(
            input.extraPrompt,
            input.memoryContext,
            input.allowGeneral === true,
            locale,
          ),
        },
        ...(input.history ?? []).map((turn): ToolChatMessage => ({
          role: turn.role,
          content: turn.content,
        })),
        { role: 'user', content: input.question },
      ];
      const events: AgentToolEvent[] = [];
      const citations: CitationDocument[] = [];
      let totalCalls = 0;
      let rounds = 0;
      let exceeded = false;
      let answer = '';

      const emit = (event: AgentToolEvent): void => {
        const index = events.findIndex((item) => item.id === event.id);
        if (index >= 0) events[index] = event;
        else events.push(event);
        handlers.onToolEvent?.(event);
      };

      for (let round = 0; round < AGENT_MAX_ROUNDS; round += 1) {
        rounds = round + 1;
        const response = await deps.chat.chat({
          messages,
          tools,
          ...(input.model ? { model: input.model } : {}),
          ...(input.signal ? { signal: input.signal } : {}),
        });
        if (response.reasoning && response.reasoning !== '') {
          handlers.onReasoning?.(response.reasoning);
        }
        const calls = response.toolCalls ?? [];
        if (calls.length === 0) {
          answer = response.content.trim();
          break;
        }
        if (round === AGENT_MAX_ROUNDS - 1) {
          exceeded = true;
          answer = response.content.trim();
          break;
        }
        messages.push({ role: 'assistant', content: response.content, toolCalls: calls });
        for (let i = 0; i < calls.length; i += 1) {
          const call: ToolCall = calls[i]!;
          const id = call.id || `call-${round}-${i}`;
          if (totalCalls >= AGENT_MAX_TOOL_CALLS) {
            const error = translate(locale, 'service.chat.tool.callLimit', {
              max: AGENT_MAX_TOOL_CALLS,
            });
            emit({
              id,
              name: call.function.name,
              argsSummary: '',
              status: 'error',
              error,
            });
            messages.push({
              role: 'tool',
              toolCallId: id,
              name: call.function.name,
              content: truncateToolResult(JSON.stringify({ ok: false, error })),
            });
            continue;
          }
          totalCalls += 1;
          const parsed = parseAgentToolCall({
            name: call.function.name,
            arguments: call.function.arguments,
          });
          if (!parsed.ok) {
            emit({
              id,
              name: call.function.name,
              argsSummary: '',
              status: 'error',
              error: parsed.error,
            });
            messages.push({
              role: 'tool',
              toolCallId: id,
              name: call.function.name,
              content: truncateToolResult(JSON.stringify({ ok: false, error: parsed.error })),
            });
            continue;
          }
          const toolName = parsed.call.name;
          const argsSummary = summarizeAgentToolArgs(toolName, parsed.call.args);
          if (toolName === 'propose_note') {
            const args = parsed.call.args as AgentProposeNoteArgs;
            const pending = translate(locale, 'service.chat.tool.pendingConfirm');
            emit({
              id,
              name: toolName,
              argsSummary,
              status: 'awaiting-confirm',
              result: pending,
              draft: { callId: id, title: args.title, markdown: args.markdown },
            });
            messages.push({
              role: 'tool',
              toolCallId: id,
              name: toolName,
              content: truncateToolResult(
                JSON.stringify({ ok: false, pending: true, error: pending }),
              ),
            });
            continue;
          }
          emit({ id, name: toolName, argsSummary, status: 'running' });
          try {
            const outcome = await executeReadTool(parsed.call, deps.executors, citations, locale);
            if (!outcome.ok) {
              emit({ id, name: toolName, argsSummary, status: 'error', error: outcome.error });
              messages.push({
                role: 'tool',
                toolCallId: id,
                name: toolName,
                content: truncateToolResult(JSON.stringify({ ok: false, error: outcome.error })),
              });
              continue;
            }
            const summary = outcome.summary;
            emit({ id, name: toolName, argsSummary, status: 'done', result: summary });
            messages.push({
              role: 'tool',
              toolCallId: id,
              name: toolName,
              content: truncateToolResult(JSON.stringify(outcome.payload)),
            });
          } catch (error) {
            const message = toTouchstoneError(error).message;
            emit({ id, name: toolName, argsSummary, status: 'error', error: message });
            messages.push({
              role: 'tool',
              toolCallId: id,
              name: toolName,
              content: truncateToolResult(JSON.stringify({ ok: false, error: message })),
            });
          }
        }
      }

      if (answer === '') {
        answer = exceeded
          ? translate(locale, 'service.chat.tool.maxRounds', { rounds: AGENT_MAX_ROUNDS })
          : translate(locale, 'service.chat.tool.emptyAnswer');
      }
      handlers.onDelta?.(answer);
      return { answer, citations, events, rounds, exceeded };
    },
  };
}

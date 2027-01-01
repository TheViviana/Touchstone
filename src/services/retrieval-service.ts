import {
  CITATION_CALIBRATION_LIMIT,
  DEFAULT_LOCALE,
  TouchstoneError,
  abstainMessage,
  applyOutputLanguage,
  outputLanguageInstruction,
  pickCalibrationHits,
  renderPromptVariables,
  translate,
  verifyAnswer,
} from '@kernel';
import type { ChunkOptions, Locale, PromptVariableValues } from '@kernel';
import type {
  CitationAnswer,
  CitationAskOptions,
  CitationDocument,
  CitationHealth,
  CitationHistoryTurn,
  CitationKnowledgeSource,
  CitationSearchHit,
  CitationSearchOptions,
  CitationSource,
  CitationStreamHandlers,
  CitationVerifyRequest,
  Clock,
  RagChatMessage,
  RagChatPort,
  RetrievalOutcome,
  RetrievalPort,
} from '@ports';
import { createRetrievalSearch } from './retrieval-search';
import type { RetrievalServiceDeps } from './retrieval-search';

export type { RetrievalServiceDeps };

export interface RetrievalService extends RetrievalPort {
  search(query: string, options?: { topK?: number; locale?: Locale }): Promise<RetrievalOutcome>;
}

/** 内置检索：查询计划/召回/重排/章节补充/扩展拼装见 retrieval-search.ts。 */
export function createRetrievalService(deps: RetrievalServiceDeps): RetrievalService {
  const search = createRetrievalSearch(deps);
  return {
    search,

    async verifyAnswer(request: CitationVerifyRequest) {
      const query = request.query?.trim() || request.answer;
      const outcome = await search(query, {
        ...(typeof request.topK === 'number' ? { topK: request.topK } : {}),
      });
      const result = verifyAnswer({
        answer: request.answer,
        ...(request.query ? { query: request.query } : {}),
        ...(request.mode ? { mode: request.mode } : {}),
        ...(typeof request.minCoverage === 'number' ? { minCoverage: request.minCoverage } : {}),
        hits: outcome.hits.map((hit) => ({
          doc: hit.doc,
          chunk_id: hit.chunk_id,
          text: hit.text,
          ...(typeof hit.score === 'number' ? { score: hit.score } : {}),
        })),
      });
      return result;
    },
  };
}

/** 去掉外部已追加在末尾的输出语言指令，避免拼接参考资料块后指令落在中间或重复。 */
function stripTrailingOutputLanguage(prompt: string, locale: Locale): string {
  if (locale === 'zh-Hans') return prompt;
  const instruction = outputLanguageInstruction(locale);
  if (instruction === '') return prompt;
  const trimmed = prompt.trimEnd();
  if (!trimmed.endsWith(instruction)) return prompt;
  return trimmed.slice(0, -instruction.length).trimEnd();
}

function sourceContext(
  hits: Array<{ doc: string; text: string; section?: string }>,
  locale: Locale = DEFAULT_LOCALE,
): string {
  return hits
    .map((hit, index) => {
      const section = hit.section
        ? translate(locale, 'system.rag.label.sourceSection', { section: hit.section })
        : '';
      const header = translate(locale, 'system.rag.label.sourceDoc', { index: index + 1 });
      return `${header}${hit.doc}${section}\n${hit.text}`;
    })
    .join('\n\n');
}

function usedIndices(answer: string, count: number): number[] {
  const found: number[] = [];
  for (const match of answer.matchAll(/\[(\d+)\]/g)) {
    const index = Number(match[1]) - 1;
    if (index >= 0 && index < count && !found.includes(index)) found.push(index);
  }
  return found;
}

function linkedDocs(answer: string, hits: CitationSearchHit[]): CitationSearchHit[] {
  const links = new Set<string>();
  for (const match of answer.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    let target = match[1]!.trim();
    if (/^(?:[a-z][a-z0-9+.-]*:|#)/i.test(target)) continue;
    target = target.split(/[?#]/)[0]!.replace(/\\/g, '/');
    try {
      target = decodeURIComponent(target);
    } catch {
      // 非法编码按原路径比较
    }
    target = target.replace(/^(?:\.\.\/|\.\/)+/, '').replace(/^\/+/, '');
    if (target) links.add(target);
  }
  if (links.size === 0) return [];
  return hits.filter((hit) => {
    const doc = hit.doc.replace(/\\/g, '/').replace(/^\/+/, '');
    return [...links].some(
      (link) => doc === link || doc.endsWith(`/${link}`) || doc.split('/').pop() === link,
    );
  });
}

function toCitationDocuments(hits: CitationSearchHit[], answer: string): CitationDocument[] {
  const used = usedIndices(answer, hits.length);
  const picked = used.length > 0 ? used.map((index) => hits[index]!) : hits;
  const merged = used.length > 0 ? [...picked, ...linkedDocs(answer, hits)] : picked;
  const calibrated =
    used.length > 0
      ? [
          ...merged,
          ...pickCalibrationHits(hits, merged, CITATION_CALIBRATION_LIMIT, { supportText: answer }),
        ]
      : merged;
  const seen = new Set<string>();
  return calibrated
    .filter((hit) => {
      if (seen.has(hit.chunk_id)) return false;
      seen.add(hit.chunk_id);
      return true;
    })
    .map((hit) => ({
      doc: hit.doc,
      chunk_id: hit.chunk_id,
      text: hit.text,
      ...(hit.section ? { section: hit.section } : {}),
      ...(typeof hit.rr_score === 'number' ? { rr_score: hit.rr_score } : {}),
    }));
}

function buildMessages(
  question: string,
  hits: CitationSearchHit[],
  history: readonly CitationHistoryTurn[] | undefined,
  systemPrompt?: string,
  extraPrompt?: string,
  memoryContext?: string,
  promptContext?: PromptVariableValues,
  locale: Locale = DEFAULT_LOCALE,
): RagChatMessage[] {
  const render = (text: string): string =>
    promptContext ? renderPromptVariables(text, promptContext).text : text;
  const rawBase = systemPrompt?.trim() || translate(locale, 'system.rag.defaultPrompt');
  const base = stripTrailingOutputLanguage(rawBase, locale).trim();
  const blocks = [render(base)];
  if (extraPrompt?.trim()) {
    blocks.push(
      `${translate(locale, 'system.rag.label.extraPrompt')}\n${render(extraPrompt.trim())}`,
    );
  }
  if (memoryContext?.trim()) {
    blocks.push(
      `${translate(locale, 'system.rag.label.memoryContext')}\n${render(memoryContext.trim())}`,
    );
  }
  const system = blocks.join('\n\n');
  // 通用回答且无命中时不拼空的「参考资料」块；有命中或原有路径保持完全一致的提示词形状。
  const content =
    hits.length > 0
      ? `${system}\n\n${translate(locale, 'system.rag.label.referenceContext')}\n${sourceContext(hits, locale)}`
      : system;
  // 输出语言指令只出现在最终系统消息最末尾（参考资料块之后），简体原样不改一字。
  const finalContent = applyOutputLanguage(content, locale);
  const messages: RagChatMessage[] = [{ role: 'system', content: finalContent }];
  for (const turn of (history ?? []).slice(-6)) {
    if (turn.content.trim() !== '') {
      messages.push({ role: turn.role, content: turn.content.trim().slice(0, 300) });
    }
  }
  messages.push({ role: 'user', content: question });
  return messages;
}

export interface BuiltinCitationSourceDeps {
  retrieval: RetrievalService;
  chat: RagChatPort;
  clock?: Clock;
  systemPrompt?: () => string;
  /** `allowGeneral` 为 true 时的系统提示词（通常为通用对话提示词，ADR 0091）；缺省回退 `systemPrompt`。 */
  generalSystemPrompt?: () => string;
  /** 系统提示词 / 长期提示词变量取值（`{{user_name}}` 等）。 */
  promptContext?: () => PromptVariableValues;
}

/**
 * 内置问答的引用源：先走内置检索；无证据时直接 abstain 不调模型（`allowGeneral` 技能除外：
 * 跳过拒答并换用通用对话提示词）；有证据时把命中按编号拼进系统提示词，流式/一次性生成并回填引用。
 */
export function createBuiltinCitationSource(deps: BuiltinCitationSourceDeps): CitationSource {
  const clock = deps.clock ?? { now: () => new Date().toISOString() };
  let sequence = 0;
  const nextTrace = (): string => {
    sequence += 1;
    return `builtin-${clock.now()}-${sequence}`;
  };

  async function generate(
    question: string,
    options: {
      history?: readonly CitationHistoryTurn[];
      model?: string;
      signal?: AbortSignal;
      onDelta?: (text: string) => void;
      onReasoning?: (text: string) => void;
      extraPrompt?: string;
      memoryContext?: string;
      allowGeneral?: boolean;
      locale?: Locale;
    },
  ): Promise<CitationAnswer> {
    const locale = options.locale ?? DEFAULT_LOCALE;
    const outcome = await deps.retrieval.search(question, { locale });
    if (outcome.no_evidence && !options.allowGeneral) {
      const refusal = abstainMessage(outcome.abstain_reason, locale);
      options.onDelta?.(refusal);
      return { answer: refusal, citations: [], trace_id: nextTrace() };
    }
    // 主命中与辅助上下文统一编号（主命中 1..n，辅助块 n+1..）；主 hits 仍只用于文档级统计。
    const contextHits = outcome.no_evidence
      ? []
      : [...outcome.hits, ...(outcome.auxiliary_hits ?? [])];
    const systemPrompt = options.allowGeneral
      ? (deps.generalSystemPrompt?.() ?? deps.systemPrompt?.())
      : deps.systemPrompt?.();
    const messages = buildMessages(
      question,
      contextHits,
      options.history,
      systemPrompt,
      options.extraPrompt,
      options.memoryContext,
      deps.promptContext?.(),
      locale,
    );
    const chatOptions = {
      messages,
      ...(options.model ? { model: options.model } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    };
    let answer = '';
    if (options.onDelta) {
      if (options.signal?.aborted) {
        throw new TouchstoneError('STATE_INVALID', 'Generation stopped', { cause: 'ABORTED' });
      }
      try {
        if (options.onReasoning && deps.chat.streamEvents) {
          // 思考帧只回调给界面当前轮展示，不拼进答案与引用（ADR 0050）。
          for await (const event of deps.chat.streamEvents(chatOptions)) {
            if (event.type === 'reasoning') {
              if (event.text) options.onReasoning(event.text);
            } else if (event.text) {
              answer += event.text;
              options.onDelta(event.text);
            }
          }
        } else {
          for await (const delta of deps.chat.stream(chatOptions)) {
            if (delta) {
              answer += delta;
              options.onDelta(delta);
            }
          }
        }
      } catch (error) {
        if (options.signal?.aborted) {
          throw new TouchstoneError('STATE_INVALID', 'Generation stopped', { cause: 'ABORTED' });
        }
        throw error;
      }
    } else {
      answer = (await deps.chat.chat(chatOptions)).content;
    }
    return {
      answer,
      citations: toCitationDocuments(contextHits, answer),
      trace_id: nextTrace(),
    };
  }

  return {
    ask(question, options) {
      const locale = (options as (CitationAskOptions & { locale?: Locale }) | undefined)?.locale;
      return generate(question, {
        ...(options?.history ? { history: options.history } : {}),
        ...(options?.model ? { model: options.model } : {}),
        ...(options?.extraPrompt ? { extraPrompt: options.extraPrompt } : {}),
        ...(options?.memoryContext ? { memoryContext: options.memoryContext } : {}),
        ...(options?.allowGeneral ? { allowGeneral: true } : {}),
        ...(locale ? { locale } : {}),
      });
    },

    streamAsk(question, handlers: CitationStreamHandlers) {
      const locale = (handlers as CitationStreamHandlers & { locale?: Locale }).locale;
      return generate(question, {
        ...(handlers.history ? { history: handlers.history } : {}),
        ...(handlers.model ? { model: handlers.model } : {}),
        ...(handlers.signal ? { signal: handlers.signal } : {}),
        ...(handlers.onDelta ? { onDelta: handlers.onDelta } : {}),
        ...(handlers.onReasoning ? { onReasoning: handlers.onReasoning } : {}),
        ...(handlers.extraPrompt ? { extraPrompt: handlers.extraPrompt } : {}),
        ...(handlers.memoryContext ? { memoryContext: handlers.memoryContext } : {}),
        ...(handlers.allowGeneral ? { allowGeneral: true } : {}),
        ...(locale ? { locale } : {}),
      });
    },

    async feedback() {
      // 内置链路无远端反馈表：保留接口形状，不伪造持久化。
    },
  };
}

export interface BuiltinRagBundleDeps {
  retrieval: RetrievalService;
  chat: RagChatPort;
  health: () => Promise<CitationHealth>;
  docs: () => Promise<string[]>;
  reload: () => Promise<{ reloaded: boolean; loadedFp: string }>;
  clock?: Clock;
  systemPrompt?: () => string;
  generalSystemPrompt?: () => string;
  promptContext?: () => PromptVariableValues;
}

export interface BuiltinRagBundle {
  citationSource: CitationSource;
  knowledgeSource: CitationKnowledgeSource;
  rag: {
    health(): Promise<CitationHealth>;
    docs(): Promise<string[]>;
    search(query: string, options?: CitationSearchOptions): Promise<CitationSearchHit[]>;
    verifyAnswer(
      request: CitationVerifyRequest,
    ): Promise<ReturnType<RetrievalService['verifyAnswer']> extends Promise<infer T> ? T : never>;
    ask(question: string, options?: CitationAskOptions): Promise<CitationAnswer>;
    streamAsk(question: string, handlers: CitationStreamHandlers): Promise<CitationAnswer>;
    verify(docId: string): Promise<boolean>;
    reload(): Promise<{ ok: boolean }>;
    feedback(payload: Record<string, unknown>): Promise<void>;
  };
}

/** 一次装配内置问答 + 知识库读取面（compose 只做装配，不重复拼装回调）。 */
export function createBuiltinRagBundle(deps: BuiltinRagBundleDeps): BuiltinRagBundle {
  const citationSource = createBuiltinCitationSource({
    retrieval: deps.retrieval,
    chat: deps.chat,
    ...(deps.clock ? { clock: deps.clock } : {}),
    ...(deps.systemPrompt ? { systemPrompt: deps.systemPrompt } : {}),
    ...(deps.generalSystemPrompt ? { generalSystemPrompt: deps.generalSystemPrompt } : {}),
    ...(deps.promptContext ? { promptContext: deps.promptContext } : {}),
  });
  const search = (query: string, options?: CitationSearchOptions) =>
    deps.retrieval
      .search(query, { ...(typeof options?.topK === 'number' ? { topK: options.topK } : {}) })
      .then((outcome) => outcome.hits);
  return {
    citationSource,
    knowledgeSource: {
      health: deps.health,
      docs: deps.docs,
      search,
      verifyAnswer: (request) => deps.retrieval.verifyAnswer(request),
    },
    rag: {
      health: deps.health,
      docs: deps.docs,
      search,
      verifyAnswer: (request) => deps.retrieval.verifyAnswer(request),
      ask: (question, options) => citationSource.ask(question, options),
      streamAsk: (question, handlers) => citationSource.streamAsk!(question, handlers),
      verify: async (docId) => (await deps.docs()).includes(docId),
      reload: async () => ({ ok: (await deps.reload()).reloaded }),
      feedback: (payload) => citationSource.feedback(payload),
    },
  };
}

export type { ChunkOptions };

import {
  DEFAULT_LOCALE,
  TouchstoneError,
  applyOutputLanguage,
  renderPromptVariables,
  translate,
} from '@kernel';
import type { Locale, PromptVariableValues } from '@kernel';
import type {
  ChatStreamEvent,
  CitationAnswer,
  CitationAskOptions,
  CitationDocument,
  CitationHistoryTurn,
  CitationSource,
  CitationStreamHandlers,
} from '@ports';
import type { ChatPreferences } from './chat-preferences';

export interface DirectModelMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface DirectModelPort {
  chat(options: {
    messages: DirectModelMessage[];
    model?: string;
    temperature?: number;
    maxTokens?: number;
    signal?: AbortSignal;
  }): Promise<{ content: string }>;
  stream(options: {
    messages: DirectModelMessage[];
    model?: string;
    temperature?: number;
    maxTokens?: number;
    signal?: AbortSignal;
  }): AsyncGenerator<string>;
  /** 可选事件流（ADR 0050）：有思考过程时与正文分离回调。 */
  streamEvents?(options: {
    messages: DirectModelMessage[];
    model?: string;
    temperature?: number;
    maxTokens?: number;
    signal?: AbortSignal;
  }): AsyncGenerator<ChatStreamEvent>;
}

export interface ModelAwareCitationDeps {
  /** 默认 RAG2 桥路径（检索 + 桥内生成 + 引用）。 */
  readonly rag: CitationSource;
  /** 当前配置的 OpenAI 兼容模型服务；只在用户显式选择模型时启用。 */
  readonly model: DirectModelPort;
  readonly prefs: () => ChatPreferences;
  /** 系统提示词 / 长期提示词变量取值（`{{user_name}}` 等）。 */
  readonly promptContext?: () => PromptVariableValues;
  /** 默认拒答文案等可见提示语言，缺省简体。 */
  readonly locale?: Locale;
}

export type ModelAskOptions = CitationAskOptions & { locale?: Locale };
export type ModelStreamHandlers = CitationStreamHandlers & { locale?: Locale };

/** 模型感知引用源：问答/流式额外接受 locale，用于默认拒答文案。 */
export type ModelAwareCitationSource = Omit<CitationSource, 'ask' | 'streamAsk'> & {
  ask(question: string, options?: ModelAskOptions): Promise<CitationAnswer>;
  streamAsk?(question: string, handlers: ModelStreamHandlers): Promise<CitationAnswer>;
};

interface RetrievalPort {
  search(
    query: string,
    options?: { topK?: number; expand?: boolean; filters?: boolean },
  ): Promise<
    Array<{
      doc: string;
      chunk_id: string;
      text: string;
      section?: string;
      score?: number;
      rr_score?: number;
    }>
  >;
}

/** 未追加输出语言指令的基础系统提示词：自定义系统提示 → 对话模式/Query 模式默认提示词。 */
function baseChatSystemPrompt(prefs: ChatPreferences, locale: Locale): string {
  if (prefs.systemPrompt.trim() !== '') return prefs.systemPrompt.trim();
  if (prefs.chatMode === 'chat') return translate(locale, 'system.chat.chatPrompt');
  return prefs.queryModePrompt.trim() || translate(locale, 'system.chat.defaultPrompt');
}

/** 系统提示词优先级：设置里的自定义系统提示 → 对话模式/Query 模式默认提示词；非简体末尾追加输出语言指令。 */
export function resolveChatSystemPrompt(
  prefs: ChatPreferences,
  locale: Locale = DEFAULT_LOCALE,
): string {
  return applyOutputLanguage(baseChatSystemPrompt(prefs, locale), locale);
}

function sourceContext(
  hits: Array<{ doc: string; text: string; section?: string }>,
  maxChars: number,
  locale: Locale = DEFAULT_LOCALE,
): string {
  let remaining = maxChars;
  const parts: string[] = [];
  for (const [index, hit] of hits.entries()) {
    if (remaining <= 0) break;
    const section = hit.section
      ? translate(locale, 'system.rag.label.sourceSection', { section: hit.section })
      : '';
    const header = `${translate(locale, 'system.rag.label.sourceDoc', { index: index + 1 })}${hit.doc}${section}\n`;
    const budget = Math.max(80, remaining - header.length);
    const body = hit.text.slice(0, budget);
    parts.push(`${header}${body}`);
    remaining -= header.length + body.length;
  }
  return parts.join('\n\n');
}

function usedIndices(answer: string, count: number): number[] {
  const found: number[] = [];
  const pattern = /\[(\d+)\]/g;
  for (const match of answer.matchAll(pattern)) {
    const index = Number(match[1]) - 1;
    if (index >= 0 && index < count && !found.includes(index)) found.push(index);
  }
  return found;
}

function toDocuments(
  hits: Array<{
    doc: string;
    chunk_id: string;
    text: string;
    section?: string;
    rr_score?: number;
  }>,
  answer: string,
): CitationDocument[] {
  const used = usedIndices(answer, hits.length);
  const picked = used.length > 0 ? used.map((index) => hits[index]!) : hits;
  return picked.map((hit) => ({
    doc: hit.doc,
    chunk_id: hit.chunk_id,
    text: hit.text,
    ...(hit.section ? { section: hit.section } : {}),
    ...(typeof hit.rr_score === 'number' ? { rr_score: hit.rr_score } : {}),
  }));
}

function buildMessages(
  question: string,
  hits: Array<{ doc: string; text: string; section?: string }>,
  history: readonly CitationHistoryTurn[] | undefined,
  prefs: ChatPreferences,
  extra?: { extraPrompt?: string; memoryContext?: string; allowGeneral?: boolean },
  promptContext?: PromptVariableValues,
  locale: Locale = DEFAULT_LOCALE,
): DirectModelMessage[] {
  const render = (text: string): string =>
    promptContext ? renderPromptVariables(text, promptContext).text : text;
  // 允许通用回答时按 Chat 模式解析系统提示词（保留用户自定义系统提示词，ADR 0091）。
  const promptPrefs = extra?.allowGeneral ? { ...prefs, chatMode: 'chat' as const } : prefs;
  const blocks = [render(baseChatSystemPrompt(promptPrefs, locale))];
  if (extra?.extraPrompt?.trim())
    blocks.push(
      `${translate(locale, 'system.rag.label.extraPrompt')}\n${render(extra.extraPrompt.trim())}`,
    );
  if (extra?.memoryContext?.trim())
    blocks.push(
      `${translate(locale, 'system.rag.label.memoryContext')}\n${render(extra.memoryContext.trim())}`,
    );
  const system = blocks.join('\n\n');
  const content =
    hits.length > 0
      ? `${system}\n\n${translate(locale, 'system.rag.label.referenceContext')}\n${sourceContext(hits, prefs.maxContextChars, locale)}`
      : system;
  // 输出语言指令只追加在最终系统消息最末尾（参考资料块之后），简体原样不改一字。
  const turns: DirectModelMessage[] = [
    { role: 'system', content: applyOutputLanguage(content, locale) },
  ];
  for (const turn of (history ?? []).slice(-prefs.historyTurns)) {
    if (turn.content.trim() !== '') {
      turns.push({
        role: turn.role,
        content: turn.content.trim().slice(0, prefs.historyCharLimit),
      });
    }
  }
  turns.push({ role: 'user', content: question });
  return turns;
}

/**
 * 模型感知的引用源：
 * - 未选择模型（默认）→ 完全沿用 RAG2 桥的 /ask，保持原有引用与提示词效果；
 * - 用户在对话里选了具体模型 → `/search` 检索原文后直连当前模型服务生成，并把命中映射回引用。
 */
export function createModelAwareCitationSource(
  deps: ModelAwareCitationDeps & { readonly retrieval?: RetrievalPort },
): ModelAwareCitationSource {
  const retrieval = deps.retrieval ?? (deps.rag as unknown as Partial<RetrievalPort>);
  if (typeof retrieval.search !== 'function') {
    throw new TouchstoneError('STATE_INVALID', 'Direct model Q&A requires retrieval capability');
  }

  async function retrieve(question: string): Promise<
    Array<{
      doc: string;
      chunk_id: string;
      text: string;
      section?: string;
      score?: number;
      rr_score?: number;
    }>
  > {
    const prefs = deps.prefs();
    const hits = await retrieval.search!(question, { topK: prefs.topK, expand: true });
    // 桥未提供 score 时不误删命中；有分数时按 AnythingLLM 的相似度阈值过滤。
    return hits.filter(
      (hit) => typeof hit.score !== 'number' || hit.score >= prefs.similarityThreshold,
    );
  }

  async function directAsk(
    question: string,
    model: string,
    history?: readonly CitationHistoryTurn[],
    signal?: AbortSignal,
    onDelta?: (text: string) => void,
    extra?: { extraPrompt?: string; memoryContext?: string; allowGeneral?: boolean },
    onReasoning?: (text: string) => void,
    locale: Locale = deps.locale ?? DEFAULT_LOCALE,
  ): Promise<CitationAnswer> {
    const hits = await retrieve(question);
    const prefs = deps.prefs();
    if (hits.length === 0 && extra?.allowGeneral !== true) {
      const storedRefusal = prefs.refusalResponse.trim();
      const defaultRefusal = translate(DEFAULT_LOCALE, 'service.chat.refusalResponse');
      return {
        answer:
          storedRefusal && storedRefusal !== defaultRefusal
            ? storedRefusal
            : translate(locale, 'service.chat.refusalResponse'),
        citations: [],
      };
    }
    const messages = buildMessages(
      question,
      hits,
      history,
      prefs,
      extra,
      deps.promptContext?.(),
      locale,
    );
    let answer = '';
    const options = {
      messages,
      model,
      temperature: prefs.temperature,
      maxTokens: prefs.maxTokens,
      ...(signal ? { signal } : {}),
    };
    if (onDelta) {
      if (onReasoning && deps.model.streamEvents) {
        // 思考帧只送给当前轮折叠展示，不拼进答案与引用（ADR 0050）。
        for await (const event of deps.model.streamEvents(options)) {
          if (event.type === 'reasoning') {
            if (event.text) onReasoning(event.text);
          } else if (event.text) {
            answer += event.text;
            onDelta(event.text);
          }
        }
      } else {
        for await (const delta of deps.model.stream(options)) {
          if (delta) {
            answer += delta;
            onDelta(delta);
          }
        }
      }
    } else {
      answer = (await deps.model.chat(options)).content;
    }
    return {
      answer,
      citations: toDocuments(hits, answer),
      trace_id: `model:${model}`,
    };
  }

  return {
    async ask(question: string, options?: ModelAskOptions) {
      const model = options?.model?.trim() ?? '';
      if (!model) return deps.rag.ask(question, options);
      return directAsk(
        question,
        model,
        options?.history,
        undefined,
        undefined,
        {
          ...(options?.extraPrompt ? { extraPrompt: options.extraPrompt } : {}),
          ...(options?.memoryContext ? { memoryContext: options.memoryContext } : {}),
          ...(options?.allowGeneral ? { allowGeneral: true } : {}),
        },
        undefined,
        options?.locale,
      );
    },

    ...(deps.rag.streamAsk
      ? {
          async streamAsk(question: string, handlers: ModelStreamHandlers) {
            const model = handlers.model?.trim() ?? '';
            if (!model) return deps.rag.streamAsk!(question, handlers);
            return directAsk(
              question,
              model,
              handlers.history,
              handlers.signal,
              handlers.onDelta,
              {
                ...(handlers.extraPrompt ? { extraPrompt: handlers.extraPrompt } : {}),
                ...(handlers.memoryContext ? { memoryContext: handlers.memoryContext } : {}),
                ...(handlers.allowGeneral ? { allowGeneral: true } : {}),
              },
              handlers.onReasoning,
              handlers.locale,
            );
          },
        }
      : {}),

    feedback(payload: Record<string, unknown>) {
      return deps.rag.feedback(payload);
    },
  };
}

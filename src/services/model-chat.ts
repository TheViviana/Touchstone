import { TouchstoneError, renderPromptVariables } from '@kernel';
import type { PromptVariableValues } from '@kernel';
import type {
  ChatStreamEvent,
  CitationAnswer,
  CitationAskOptions,
  CitationDocument,
  CitationHistoryTurn,
  CitationSource,
  CitationStreamHandlers,
} from '@ports';
import { DEFAULT_CHAT_PREFERENCES, type ChatPreferences } from './chat-preferences';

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
}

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

const DEFAULT_SYSTEM_PROMPT = [
  '你是砚（Touchstone）的知识库助手。',
  '只能依据用户提供的资料回答，不要编造资料之外的事实。',
  '引用资料时在对应句末用 [1]、[2] 这样的编号标注，编号必须对应给定资料编号。',
  '如果资料不足以回答，请明确说明“资料中未提及”，不要猜测。',
].join('\n');

const CHAT_SYSTEM_PROMPT = [
  '你是砚（Touchstone）的知识库助手。',
  '优先依据用户提供的参考资料回答；资料不足时可以说明局限，再按你的知识给出通用回答，并标明哪些不是资料原文。',
  '引用资料时在对应句末用 [1]、[2] 这样的编号标注，编号必须对应给定资料编号。',
].join('\n');

/** 系统提示词优先级：设置里的自定义系统提示 → 对话模式/Query 模式默认提示词。 */
export function resolveChatSystemPrompt(prefs: ChatPreferences): string {
  if (prefs.systemPrompt.trim() !== '') return prefs.systemPrompt.trim();
  return prefs.chatMode === 'chat'
    ? CHAT_SYSTEM_PROMPT
    : prefs.queryModePrompt.trim() || DEFAULT_SYSTEM_PROMPT;
}

function sourceContext(
  hits: Array<{ doc: string; text: string; section?: string }>,
  maxChars: number,
): string {
  let remaining = maxChars;
  const parts: string[] = [];
  for (const [index, hit] of hits.entries()) {
    if (remaining <= 0) break;
    const section = hit.section ? `｜章节：${hit.section}` : '';
    const header = `[${index + 1}] 文档：${hit.doc}${section}\n`;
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
): DirectModelMessage[] {
  const render = (text: string): string =>
    promptContext ? renderPromptVariables(text, promptContext).text : text;
  // 允许通用回答时按 Chat 模式解析系统提示词（保留用户自定义系统提示词，ADR 0091）。
  const promptPrefs = extra?.allowGeneral ? { ...prefs, chatMode: 'chat' as const } : prefs;
  const blocks = [render(resolveChatSystemPrompt(promptPrefs))];
  if (extra?.extraPrompt?.trim())
    blocks.push(`本次提示词要求：\n${render(extra.extraPrompt.trim())}`);
  if (extra?.memoryContext?.trim())
    blocks.push(`长期回忆（供参考）：\n${render(extra.memoryContext.trim())}`);
  const system = blocks.join('\n\n');
  const content =
    hits.length > 0
      ? `${system}\n\n参考资料：\n${sourceContext(hits, prefs.maxContextChars)}`
      : system;
  const turns: DirectModelMessage[] = [{ role: 'system', content }];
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
): CitationSource {
  const retrieval = deps.retrieval ?? (deps.rag as unknown as Partial<RetrievalPort>);
  if (typeof retrieval.search !== 'function') {
    throw new TouchstoneError('STATE_INVALID', '模型直连问答缺少检索能力');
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
  ): Promise<CitationAnswer> {
    const hits = await retrieve(question);
    const prefs = deps.prefs();
    if (hits.length === 0 && extra?.allowGeneral !== true) {
      return {
        answer: prefs.refusalResponse.trim() || DEFAULT_CHAT_PREFERENCES.refusalResponse,
        citations: [],
      };
    }
    const messages = buildMessages(question, hits, history, prefs, extra, deps.promptContext?.());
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
    async ask(question: string, options?: CitationAskOptions) {
      const model = options?.model?.trim() ?? '';
      if (!model) return deps.rag.ask(question, options);
      return directAsk(question, model, options?.history, undefined, undefined, {
        ...(options?.extraPrompt ? { extraPrompt: options.extraPrompt } : {}),
        ...(options?.memoryContext ? { memoryContext: options.memoryContext } : {}),
        ...(options?.allowGeneral ? { allowGeneral: true } : {}),
      });
    },

    ...(deps.rag.streamAsk
      ? {
          async streamAsk(question: string, handlers: CitationStreamHandlers) {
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
            );
          },
        }
      : {}),

    feedback(payload: Record<string, unknown>) {
      return deps.rag.feedback(payload);
    },
  };
}

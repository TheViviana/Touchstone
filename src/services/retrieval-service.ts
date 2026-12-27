import { TouchstoneError, abstainMessage, renderPromptVariables, verifyAnswer } from '@kernel';
import type { ChunkOptions, PromptVariableValues } from '@kernel';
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
  search(query: string, options?: { topK?: number }): Promise<RetrievalOutcome>;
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

const DEFAULT_SYSTEM_PROMPT = [
  '你是砚（Touchstone）的知识库助手，严格遵守以下规则：',
  '1. 只能依据用户提供的参考资料回答，资料不足时明确说“资料中未提及”，不要用常识或资料外内容补写，不要编造。',
  '2. 必须用用户提问的语言作答：中文问题用中文回答；代码标识符、命令、URL、路径和版本号保持原文原样，不要改写大小写或符号。外文资料先忠实翻译成提问语言再回答，关键术语可在括号中保留原文，不要用大段英文原句代替中文答案。',
  '3. 先给出明确结论，再覆盖问题涉及的全部要点，列全步骤、参数和文件名，不要只答一部分。关键结论优先沿用参考资料中的原句或紧邻原句的措辞（尤其是中文规范类资料），不要用同义改写替换关键短语，尤其要保留原文中的风险词、否定词与限定词，不要弱化为近义说法，也不要整段堆砌无关原文。',
  '4. 如果资料对同一问题给出多种实现方式（命令行、库绑定/API、不同语言客户端、不同配置方式等），必须全部列出并分别标注来源，不能只答其中一种。',
  '5. 每个关键结论句末必须用 [1]、[2] 等编号标注引用，编号必须对应给定资料编号。引用优先选择包含原句的原始正文，不优先引用导读、索引或目录（如 00-中文导读.md、README.md、review/index.md、00-总索引.md、00-目录.md、toc.md）；只有用户明确询问目录、索引或概览时才以这些文档为主引用。同一结论有多份同源资料时，按“原始正文优先、与提问语言一致的版本优先”标注，不得用导读替代原文引用。',
  '6. 同一内容的中英文同源版本或原文与导读/摘要同时出现时，优先引用原始正文和与提问语言一致的版本；多份资料都支持同一结论时可分别标注编号，但不要只标导读/摘要而漏掉原文。',
  '7. 如果用户问题中的前提与参考资料冲突（尤其是“是不是/对吗”这类是非题），回答开头先直接明确说“不对”或“不是”，并直接纠正错误前提本身（用与原文一致的“不会/并非”等明确否定），不能只否定由前提推出的延伸结论，再引用资料解释；不得顺着错误前提作答，也不得在结论中出现与资料相反的句子。',
].join('\n');

function sourceContext(hits: Array<{ doc: string; text: string; section?: string }>): string {
  return hits
    .map((hit, index) => {
      const section = hit.section ? `｜章节：${hit.section}` : '';
      return `[${index + 1}] 文档：${hit.doc}${section}\n${hit.text}`;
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

function toCitationDocuments(hits: CitationSearchHit[], answer: string): CitationDocument[] {
  const used = usedIndices(answer, hits.length);
  const picked = used.length > 0 ? used.map((index) => hits[index]!) : hits;
  const seen = new Set<string>();
  return picked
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
): RagChatMessage[] {
  const render = (text: string): string =>
    promptContext ? renderPromptVariables(text, promptContext).text : text;
  const base = (systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT).trim();
  const blocks = [render(base)];
  if (extraPrompt?.trim()) blocks.push(`本次提示词要求：\n${render(extraPrompt.trim())}`);
  if (memoryContext?.trim()) blocks.push(`长期回忆（供参考）：\n${render(memoryContext.trim())}`);
  const system = blocks.join('\n\n');
  const messages: RagChatMessage[] = [
    { role: 'system', content: `${system}\n\n参考资料：\n${sourceContext(hits)}` },
  ];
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
  /** 系统提示词 / 长期提示词变量取值（`{{user_name}}` 等）。 */
  promptContext?: () => PromptVariableValues;
}

/**
 * 内置问答的引用源：先走内置检索；无证据时直接 abstain 不调模型；
 * 有证据时把命中按编号拼进系统提示词，流式/一次性生成并回填引用。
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
    },
  ): Promise<CitationAnswer> {
    const outcome = await deps.retrieval.search(question);
    if (outcome.no_evidence) {
      const refusal = abstainMessage(outcome.abstain_reason);
      options.onDelta?.(refusal);
      return { answer: refusal, citations: [], trace_id: nextTrace() };
    }
    // 主命中与辅助上下文统一编号（主命中 1..n，辅助块 n+1..）；主 hits 仍只用于文档级统计。
    const contextHits = [...outcome.hits, ...(outcome.auxiliary_hits ?? [])];
    const messages = buildMessages(
      question,
      contextHits,
      options.history,
      deps.systemPrompt?.(),
      options.extraPrompt,
      options.memoryContext,
      deps.promptContext?.(),
    );
    const chatOptions = {
      messages,
      ...(options.model ? { model: options.model } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    };
    let answer = '';
    if (options.onDelta) {
      if (options.signal?.aborted) {
        throw new TouchstoneError('STATE_INVALID', '生成已停止', { cause: 'ABORTED' });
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
          throw new TouchstoneError('STATE_INVALID', '生成已停止', { cause: 'ABORTED' });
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
      return generate(question, {
        ...(options?.history ? { history: options.history } : {}),
        ...(options?.model ? { model: options.model } : {}),
        ...(options?.extraPrompt ? { extraPrompt: options.extraPrompt } : {}),
        ...(options?.memoryContext ? { memoryContext: options.memoryContext } : {}),
      });
    },

    streamAsk(question, handlers: CitationStreamHandlers) {
      return generate(question, {
        ...(handlers.history ? { history: handlers.history } : {}),
        ...(handlers.model ? { model: handlers.model } : {}),
        ...(handlers.signal ? { signal: handlers.signal } : {}),
        ...(handlers.onDelta ? { onDelta: handlers.onDelta } : {}),
        ...(handlers.onReasoning ? { onReasoning: handlers.onReasoning } : {}),
        ...(handlers.extraPrompt ? { extraPrompt: handlers.extraPrompt } : {}),
        ...(handlers.memoryContext ? { memoryContext: handlers.memoryContext } : {}),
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

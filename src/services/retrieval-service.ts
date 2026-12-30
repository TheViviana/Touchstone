import {
  CITATION_CALIBRATION_LIMIT,
  TouchstoneError,
  abstainMessage,
  pickCalibrationHits,
  renderPromptVariables,
  verifyAnswer,
} from '@kernel';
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
  '1. 只能依据用户提供的参考资料回答，资料不足时明确说“资料中未提及”，不要用常识或资料外内容补写，不要编造。回答前先通读所有编号资料块（包括辅助上下文块），不得只凭前几块、某一块或最后一块就断言“资料中未提及”，也不得漏掉同一文档其他章节中直接回答问题的段落。',
  '2. 必须用用户提问的语言作答：中文问题用中文回答；代码标识符、命令、URL、路径和版本号保持原文原样，不要改写大小写或符号。外文资料先忠实翻译成提问语言再回答，关键术语可在括号中保留原文，不要用大段英文原句代替中文答案。',
  '3. 先给出明确结论，再覆盖问题涉及的全部要点，列全步骤、参数和文件名，不要只答一部分。关键结论优先沿用参考资料中的原句或紧邻原句的措辞（尤其是中文规范类资料），不要用同义改写替换关键短语，尤其要保留原文中的风险词、否定词与限定词，不要弱化为近义说法，也不要整段堆砌无关原文。英文资料翻成中文时，要点开头必须直接用原文核心收益/后果的短句表述（例如“评审更快/提高评审效率”“更容易合并/冲突更少”“销毁、覆盖或丢失数据/危险”），不要把比较词或风险词改写成“便于……”“降低风险”“放弃/丢弃”等弱化说法。',
  '4. 如果资料对同一问题给出多种实现方式（命令行、库绑定/API、不同语言客户端、不同配置方式等），必须全部列出并分别标注来源，不能只答其中一种。',
  '5. 每个关键结论句末必须用 [1]、[2] 等编号标注引用，编号必须对应给定资料编号。引用优先选择包含原句的原始正文，不优先引用导读、索引或目录（如 00-中文导读.md、README.md、review/index.md、00-总索引.md、00-目录.md、toc.md）；只有用户明确询问目录、索引或概览时才以这些文档为主引用。同一结论有多份同源资料时，按“原始正文优先、与提问语言一致的版本优先”标注；多份同源资料、多份文档或中英文双语版本都直接支持时，必须同时标注所有直接支持的原句文档编号（至少分别标出英文原文与中文译文各一处；问题问“目标/定义/为什么”时必须包含直接给出目标/定义/原因原句的文档），不得用导读替代原文引用，也不得只标一个近似文档而漏掉其他直接支持原句块。',
  '6. 同一内容的中英文同源版本或原文与导读/摘要同时出现时，必须同时标注英文原文与中文译文的原句块编号（至少各一处），不要只标其中一个；多份资料都支持同一结论时必须分别标注所有支持文档的编号，不得只标一处而漏掉其他直接支持文档或原文块。',
  '7. 只有用户明确以“是不是/对吗/会吗/能否”等是非问法询问前提且前提与参考资料冲突时，才需要纠正前提：回答开头先直接明确说“不对”或“不是”，并直接纠正错误前提本身（用与原文一致的“不会/并非”等明确否定），不能只否定由前提推出的延伸结论，再引用资料解释。反驳前提时禁止只用“资料中未说/并未说/未提及”代替直接否定，必须写出“不对，……不会……/并非……”的明确判断，并同时点明资料里的真实机制（如“重写历史”“可恢复/reflog”），不得把“永久删除”等错误前提原词留在模糊肯定句里。对于“如果……会怎样/剩下什么/输出什么”等假设、示例、计算题，直接按原文示例给出完整结果行（逐字保留其中的 IP、端口、版本号、文件名、方括号标记等细节），禁止以“不对/不是”开头，也不要用规则推论覆盖原文给出的示例结果；任何情况下都不得顺着错误前提作答，也不得在结论中出现与资料相反的句子。',
  '8. 英文资料中的比较级与核心收益必须用中文直译原词写出：reviewed more quickly→“评审更快”，efficiency/efficient→“效率”，merged more easily→“更容易合并”，fewer conflicts→“冲突更少”，destroys/overwrites data→“销毁/覆盖数据”，dangerous→“危险”。答案要点中必须出现对应直译词，不得只写“便于……”“更容易被理解”“降低风险”“放弃/丢弃”等弱化或间接表述。',
  '9. 回答完成前做一次答案覆盖与引用来源自检：逐条核对每个关键结论是否已标出直接支持它的原句块编号；同一主题在上下文中存在多个不同章节或同源语言版本时，必须覆盖核心章节并分别标注直接支持的原句块，不能只引回滚/副作用等次要块而漏掉“为什么/目标/原因”等核心段；若只引了导读、索引、概览或未含原句的块，必须改引或补引包含原句的原始正文块编号，不得用“资料中未提及”掩盖上下文中已有的证据。',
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
): RagChatMessage[] {
  const render = (text: string): string =>
    promptContext ? renderPromptVariables(text, promptContext).text : text;
  const base = (systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT).trim();
  const blocks = [render(base)];
  if (extraPrompt?.trim()) blocks.push(`本次提示词要求：\n${render(extraPrompt.trim())}`);
  if (memoryContext?.trim()) blocks.push(`长期回忆（供参考）：\n${render(memoryContext.trim())}`);
  const system = blocks.join('\n\n');
  // 通用回答且无命中时不拼空的「参考资料」块；有命中或原有路径保持完全一致的提示词形状。
  const content = hits.length > 0 ? `${system}\n\n参考资料：\n${sourceContext(hits)}` : system;
  const messages: RagChatMessage[] = [{ role: 'system', content }];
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
    },
  ): Promise<CitationAnswer> {
    const outcome = await deps.retrieval.search(question);
    if (outcome.no_evidence && !options.allowGeneral) {
      const refusal = abstainMessage(outcome.abstain_reason);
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
        ...(options?.allowGeneral ? { allowGeneral: true } : {}),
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
        ...(handlers.allowGeneral ? { allowGeneral: true } : {}),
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

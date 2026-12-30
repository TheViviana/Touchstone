import { TouchstoneError } from '@kernel';
import type {
  CitationAskOptions,
  CitationHistoryTurn,
  CitationSearchOptions,
  CitationStreamHandlers,
  CitationVerifyRequest,
  CitationVerifyResult,
} from '@ports';

export interface RagHealth {
  chunks: number;
  drift: boolean;
  chunks_file_fp: string;
  loaded_fp: string;
  strategy: string;
}

/** RAG2 新版 `/health` 返回指纹对象（sha256_16/size/mtime）；兼容旧版字符串，统一收成可渲染文本。 */
function normalizeFingerprint(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sha = typeof record.sha256_16 === 'string' ? record.sha256_16.trim() : '';
    if (sha !== '') {
      const lines = typeof record.lines === 'number' ? ` (${record.lines} 行)` : '';
      return `${sha}${lines}`;
    }
    const fingerprint = typeof record.fingerprint === 'string' ? record.fingerprint.trim() : '';
    if (fingerprint !== '') return fingerprint;
  }
  return '';
}

export interface RagHit {
  doc: string;
  chunk_id: string;
  text: string;
  score?: number;
  section?: string;
  rr_score?: number;
}

/**
 * 一条引用：`rr_score` / `section` 是桥的可选字段，缺失时保持 `undefined`，
 * 适配器不补默认值、不伪造数字（界面显示「—」）。
 */
export interface RagCitation {
  doc: string;
  chunk_id?: string;
  text?: string;
  section?: string;
  rr_score?: number;
}

export interface RagAnswer {
  answer: string;
  citations: RagCitation[];
  /** 桥的追踪号；缺失时为 `undefined`，不能拿空串冒充。 */
  trace_id?: string;
}

export interface Rag2Adapter {
  health(): Promise<RagHealth>;
  docs(): Promise<string[]>;
  search(query: string, options?: CitationSearchOptions): Promise<RagHit[]>;
  /** `/verify`：逐句精确子串/词元溯源校验，不调用模型。 */
  verifyAnswer(request: CitationVerifyRequest): Promise<CitationVerifyResult>;
  ask(question: string, options?: CitationAskOptions): Promise<RagAnswer>;
  /** `/ask` 的 SSE 版本：桥逐块吐 `delta`，收尾用 `done` 补齐引用与追踪号。 */
  streamAsk(question: string, handlers: CitationStreamHandlers): Promise<RagAnswer>;
  verify(docId: string): Promise<boolean>;
  reload(): Promise<{ ok: boolean }>;
  feedback(payload: Record<string, unknown>): Promise<void>;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface Rag2Options {
  baseUrl: string;
  fetch?: FetchLike;
  timeoutMs?: number;
  /** 流式回答的整体超时：生成可能远长于普通请求，默认 120s。 */
  streamTimeoutMs?: number;
  /** 非流式 `/ask` 的超时：桥要先检索再生成，不能按普通元数据请求的 5s 算，默认 120s。 */
  askTimeoutMs?: number;
}

export function createRag2Adapter(options: Rag2Options): Rag2Adapter {
  const fetcher = options.fetch ?? (globalThis.fetch as FetchLike);
  const baseUrl = options.baseUrl.replace(/\/$/, '');
  const timeoutMs = options.timeoutMs ?? 5000;
  const streamTimeoutMs = options.streamTimeoutMs ?? 120_000;
  const askTimeoutMs = options.askTimeoutMs ?? 120_000;

  /** 桥的 `/ask` 接受最近 6 条历史，每条截断 300 字；空历史不发送字段。 */
  function historyPayload(history?: readonly CitationHistoryTurn[]): CitationHistoryTurn[] {
    if (!history?.length) return [];
    return history
      .filter((turn) => turn.content.trim() !== '')
      .slice(-6)
      .map((turn) => ({ role: turn.role, content: turn.content.trim().slice(0, 300) }));
  }

  /** 长期提示词与回忆随 `/ask` 一并发送（兼容桥可消费；忽略未知字段的桥不受影响）。 */
  function promptPayload(extra?: {
    extraPrompt?: string;
    memoryContext?: string;
  }): Record<string, string> {
    const payload: Record<string, string> = {};
    if (extra?.extraPrompt?.trim()) payload.extra_prompt = extra.extraPrompt.trim();
    if (extra?.memoryContext?.trim()) payload.memory_context = extra.memoryContext.trim();
    return payload;
  }

  async function request<T>(
    path: string,
    init: RequestInit = {},
    requestTimeoutMs = timeoutMs,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
    try {
      let response: Response;
      try {
        response = await fetcher(`${baseUrl}${path}`, {
          ...init,
          signal: controller.signal,
          headers: { 'content-type': 'application/json', ...init.headers },
        });
      } catch {
        throw new TouchstoneError('RAG_UNAVAILABLE', `Unable to connect to RAG: ${baseUrl}`);
      }
      if (!response.ok) {
        throw new TouchstoneError('RAG_UNAVAILABLE', `RAG returned ${response.status}`);
      }
      try {
        return (await response.json()) as T;
      } catch {
        throw new TouchstoneError('RAG_VERIFY_FAILED', 'RAG response is not valid JSON');
      }
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchDocs(): Promise<string[]> {
    const payload = await request<{ docs?: Array<{ doc?: string; id?: string }> }>('/docs');
    return (payload.docs ?? [])
      .map((item) => item.doc ?? item.id)
      .filter((value): value is string => typeof value === 'string');
  }

  /** 桥的 `citations` 是「已引用」子集（无 text）；`sources` 是全量命中。两者字段同口径。 */
  function mapCitations(payload: {
    citations?: RagCitation[];
    sources?: RagCitation[];
  }): RagCitation[] {
    const raw =
      (payload.citations && payload.citations.length > 0 ? payload.citations : payload.sources) ??
      [];
    return raw
      .filter((item) => typeof item?.doc === 'string')
      .map((item) => ({
        doc: item.doc,
        ...(typeof item.chunk_id === 'string' ? { chunk_id: item.chunk_id } : {}),
        ...(typeof item.text === 'string' ? { text: item.text } : {}),
        ...(typeof item.section === 'string' ? { section: item.section } : {}),
        ...(typeof item.rr_score === 'number' ? { rr_score: item.rr_score } : {}),
      }));
  }

  function mapAnswer(payload: Partial<RagAnswer>): RagAnswer {
    if (typeof payload.answer !== 'string') {
      throw new TouchstoneError('RAG_VERIFY_FAILED', 'RAG answer is missing');
    }
    return {
      answer: payload.answer,
      citations: mapCitations(payload),
      ...(typeof payload.trace_id === 'string' ? { trace_id: payload.trace_id } : {}),
    };
  }

  /** 一帧内所有 `data:` 行拼成载荷；没有 data 行返回空串。 */
  function frameData(frame: string): string {
    return frame
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .join('\n');
  }

  /**
   * 按 SSE 帧读取 `data:` 行；兼容 `\r\n` 与任意网络分片边界。
   * 归一化在「累积之后」做：`\r` 与 `\n` 被拆到两个分片时也能合成一个帧边界，
   * 不会把最后一帧拖到下一次读取或直接漏掉。
   */
  async function* readFrames(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer = `${buffer}${decoder.decode(value, { stream: true })}`.replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const data = frameData(frame);
        if (data.length > 0) yield data;
        boundary = buffer.indexOf('\n\n');
      }
    }
    // 流结束时没有结尾空行：最后一帧仍要交出去，不能静默丢弃。
    const tail = frameData(buffer);
    if (tail.length > 0) yield tail;
  }

  interface StreamEvent {
    type?: string;
    text?: string;
    answer?: string;
    citations?: RagCitation[];
    sources?: RagCitation[];
    trace_id?: string;
    error?: string;
  }

  async function readStream(
    body: ReadableStream<Uint8Array>,
    handlers: CitationStreamHandlers,
  ): Promise<RagAnswer> {
    let partial = '';
    let done: StreamEvent | null = null;
    let sources: RagCitation[] = [];
    let traceId: string | undefined;

    for await (const data of readFrames(body)) {
      let event: StreamEvent;
      try {
        event = JSON.parse(data) as StreamEvent;
      } catch {
        continue;
      }
      if (event.type === 'delta' && typeof event.text === 'string') {
        partial += event.text;
        handlers.onDelta?.(event.text);
        continue;
      }
      if (event.type === 'sources') {
        sources = event.sources ?? [];
        if (typeof event.trace_id === 'string') traceId = event.trace_id;
        continue;
      }
      if (event.type === 'error') {
        throw new TouchstoneError(
          'RAG_UNAVAILABLE',
          `RAG generation failed: ${event.error ?? 'unknown error'}`,
        );
      }
      if (event.type === 'done') {
        done = event;
        if (typeof event.trace_id === 'string') traceId = event.trace_id;
      }
    }

    const answer = done?.answer && done.answer.length > 0 ? done.answer : partial;
    if (answer.length === 0) {
      throw new TouchstoneError('RAG_VERIFY_FAILED', 'RAG streaming answer is empty');
    }
    const citations = done?.citations && done.citations.length > 0 ? done.citations : sources;
    return {
      answer,
      citations: mapCitations({ citations }),
      ...(traceId ? { trace_id: traceId } : {}),
    };
  }

  return {
    health: async () => {
      const payload = await request<Partial<RagHealth>>('/health');
      if (typeof payload.chunks !== 'number' || typeof payload.drift !== 'boolean') {
        throw new TouchstoneError('RAG_VERIFY_FAILED', 'RAG health is missing chunks/drift');
      }
      return {
        chunks: payload.chunks,
        drift: payload.drift,
        chunks_file_fp: normalizeFingerprint(payload.chunks_file_fp),
        loaded_fp: normalizeFingerprint(payload.loaded_fp),
        strategy: payload.strategy ?? '',
      };
    },

    docs: fetchDocs,

    async search(query, searchOptions) {
      const payload = await request<{ hits?: RagHit[] }>('/search', {
        method: 'POST',
        body: JSON.stringify({
          query,
          topn: searchOptions?.topK ?? 8,
          ...(searchOptions?.expand ? { expand: true } : {}),
          ...(searchOptions?.filters === false ? { filters: false } : {}),
        }),
      });
      return payload.hits ?? [];
    },

    async verifyAnswer(verifyRequest) {
      const payload = await request<Partial<CitationVerifyResult>>('/verify', {
        method: 'POST',
        body: JSON.stringify({
          answer: verifyRequest.answer,
          ...(verifyRequest.query ? { query: verifyRequest.query } : {}),
          ...(verifyRequest.topK !== undefined ? { topn: verifyRequest.topK } : {}),
          ...(verifyRequest.mode ? { mode: verifyRequest.mode } : {}),
          ...(verifyRequest.minCoverage !== undefined
            ? { min_coverage: verifyRequest.minCoverage }
            : {}),
        }),
      });
      if (typeof payload.verdict !== 'string' || typeof payload.coverage !== 'number') {
        throw new TouchstoneError('RAG_VERIFY_FAILED', 'RAG verify is missing verdict/coverage');
      }
      return {
        query: payload.query ?? verifyRequest.query ?? '',
        answer_len: payload.answer_len ?? verifyRequest.answer.length,
        source_mode: payload.source_mode ?? '',
        hits_used: payload.hits_used ?? 0,
        mode: payload.mode ?? verifyRequest.mode ?? 'balanced',
        min_token_recall: payload.min_token_recall ?? null,
        sentences: payload.sentences ?? [],
        total_sentences: payload.total_sentences ?? 0,
        traceable_count: payload.traceable_count ?? 0,
        abstain_count: payload.abstain_count ?? 0,
        skipped_boilerplate: payload.skipped_boilerplate ?? 0,
        untraceable: payload.untraceable ?? [],
        coverage: payload.coverage,
        coverage_pct: payload.coverage_pct ?? Number((payload.coverage * 100).toFixed(1)),
        all_traceable: payload.all_traceable ?? false,
        any_traceable: payload.any_traceable ?? false,
        verdict: payload.verdict,
        refuse: payload.refuse ?? false,
        refuse_reason: payload.refuse_reason ?? '',
        refuse_suggested_answer: payload.refuse_suggested_answer ?? '',
        message: payload.message ?? '',
      };
    },

    async ask(question, askOptions) {
      // 桥的 `/ask` 默认流式（`stream` 缺省为 true），一次性问答必须显式关闭。
      const history = historyPayload(askOptions?.history);
      const payload = await request<Partial<RagAnswer>>(
        '/ask',
        {
          method: 'POST',
          body: JSON.stringify({
            query: question,
            stream: false,
            ...(history.length > 0 ? { history } : {}),
            ...promptPayload(askOptions),
          }),
        },
        askTimeoutMs,
      );
      return mapAnswer(payload);
    },

    async streamAsk(question, handlers) {
      const history = historyPayload(handlers.history);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), streamTimeoutMs);
      const external = handlers.signal;
      const forwardAbort = () => controller.abort();
      if (external?.aborted) {
        clearTimeout(timer);
        throw new TouchstoneError('STATE_INVALID', 'Generation stopped', { cause: 'ABORTED' });
      }
      external?.addEventListener('abort', forwardAbort, { once: true });
      let response: Response;
      try {
        response = await fetcher(`${baseUrl}/ask`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
          body: JSON.stringify({
            query: question,
            stream: true,
            ...(history.length > 0 ? { history } : {}),
            ...promptPayload(handlers),
          }),
          signal: controller.signal,
        });
      } catch {
        clearTimeout(timer);
        external?.removeEventListener('abort', forwardAbort);
        if (external?.aborted) {
          throw new TouchstoneError('STATE_INVALID', 'Generation stopped', { cause: 'ABORTED' });
        }
        throw new TouchstoneError('RAG_UNAVAILABLE', `Unable to connect to RAG: ${baseUrl}`);
      }

      try {
        if (!response.ok) {
          throw new TouchstoneError('RAG_UNAVAILABLE', `RAG returned ${response.status}`);
        }
        const contentType = response.headers.get('content-type') ?? '';
        // 旧桥/假宿主忽略 stream 参数时回退到一次性 JSON，不把兼容问题抛给用户。
        if (!contentType.includes('event-stream') || !response.body) {
          return mapAnswer((await response.json()) as Partial<RagAnswer>);
        }
        return await readStream(response.body, handlers);
      } catch (error) {
        if (external?.aborted) {
          throw new TouchstoneError('STATE_INVALID', 'Generation stopped', { cause: 'ABORTED' });
        }
        if (error instanceof TouchstoneError) throw error;
        throw new TouchstoneError('RAG_UNAVAILABLE', 'RAG streaming connection interrupted');
      } finally {
        clearTimeout(timer);
        external?.removeEventListener('abort', forwardAbort);
      }
    },

    async verify(docId) {
      const docs = await fetchDocs();
      return docs.includes(docId);
    },

    async reload() {
      const payload = await request<{ ok?: boolean }>('/reload', { method: 'POST' });
      return { ok: payload.ok !== false };
    },

    async feedback(payload) {
      await request('/feedback', { method: 'POST', body: JSON.stringify(payload) });
    },
  };
}

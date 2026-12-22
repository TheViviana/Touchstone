import { TouchstoneError } from '@kernel';

export interface RagHealth {
  chunks: number;
  drift: boolean;
  chunks_file_fp: string;
  loaded_fp: string;
  strategy: string;
}

export interface RagHit {
  doc: string;
  chunk_id: string;
  text: string;
  score?: number;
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
  search(query: string, options?: { topK?: number }): Promise<RagHit[]>;
  ask(question: string): Promise<RagAnswer>;
  verify(docId: string): Promise<boolean>;
  reload(): Promise<{ ok: boolean }>;
  feedback(payload: Record<string, unknown>): Promise<void>;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface Rag2Options {
  baseUrl: string;
  fetch?: FetchLike;
  timeoutMs?: number;
}

export function createRag2Adapter(options: Rag2Options): Rag2Adapter {
  const fetcher = options.fetch ?? (globalThis.fetch as FetchLike);
  const baseUrl = options.baseUrl.replace(/\/$/, '');
  const timeoutMs = options.timeoutMs ?? 5000;

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetcher(`${baseUrl}${path}`, {
        ...init,
        signal: controller.signal,
        headers: { 'content-type': 'application/json', ...init.headers },
      });
    } catch {
      throw new TouchstoneError('RAG_UNAVAILABLE', `无法连接 RAG：${baseUrl}`);
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      throw new TouchstoneError('RAG_UNAVAILABLE', `RAG 返回 ${response.status}`);
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new TouchstoneError('RAG_VERIFY_FAILED', 'RAG 响应不是合法 JSON');
    }
  }

  async function fetchDocs(): Promise<string[]> {
    const payload = await request<{ docs?: Array<{ doc?: string; id?: string }> }>('/docs');
    return (payload.docs ?? [])
      .map((item) => item.doc ?? item.id)
      .filter((value): value is string => typeof value === 'string');
  }

  return {
    health: async () => {
      const payload = await request<Partial<RagHealth>>('/health');
      if (typeof payload.chunks !== 'number' || typeof payload.drift !== 'boolean') {
        throw new TouchstoneError('RAG_VERIFY_FAILED', 'RAG health 缺少 chunks/drift');
      }
      return {
        chunks: payload.chunks,
        drift: payload.drift,
        chunks_file_fp: payload.chunks_file_fp ?? '',
        loaded_fp: payload.loaded_fp ?? '',
        strategy: payload.strategy ?? '',
      };
    },

    docs: fetchDocs,

    async search(query, searchOptions) {
      const payload = await request<{ hits?: RagHit[] }>('/search', {
        method: 'POST',
        body: JSON.stringify({ query, top_k: searchOptions?.topK ?? 8 }),
      });
      return payload.hits ?? [];
    },

    async ask(question) {
      const payload = await request<Partial<RagAnswer>>('/ask', {
        method: 'POST',
        body: JSON.stringify({ question }),
      });
      if (typeof payload.answer !== 'string') {
        throw new TouchstoneError('RAG_VERIFY_FAILED', 'RAG answer 缺失');
      }
      const citations = (payload.citations ?? []).map((item) => ({
        doc: item.doc,
        ...(typeof item.chunk_id === 'string' ? { chunk_id: item.chunk_id } : {}),
        ...(typeof item.text === 'string' ? { text: item.text } : {}),
        ...(typeof item.section === 'string' ? { section: item.section } : {}),
        ...(typeof item.rr_score === 'number' ? { rr_score: item.rr_score } : {}),
      }));
      return {
        answer: payload.answer,
        citations,
        ...(typeof payload.trace_id === 'string' ? { trace_id: payload.trace_id } : {}),
      };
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

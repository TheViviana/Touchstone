import type {
  CitationKnowledgeSource,
  CitationSearchHit,
  CitationVerifyRequest,
  CitationVerifyResult,
} from '@ports';
import { DEFAULT_LOCALE, TouchstoneError, translate } from '@kernel';
import type { Locale } from '@kernel';

export interface KnowledgeStatus {
  chunks: number;
  drift: boolean;
  strategy: string;
  chunksFingerprint: string;
  loadedFingerprint: string;
  dim?: number;
  indexVersion?: string;
  builtAt?: string;
  lastError?: string | null;
  loadMs?: number;
}

export interface KnowledgeHit {
  doc: string;
  chunkId: string;
  text: string;
  score?: number;
  section?: string;
  rrScore?: number;
}

export interface KnowledgeSearchOptions {
  topK?: number;
  expand?: boolean;
  filters?: boolean;
}

export interface KnowledgeVerifyInput {
  answer: string;
  query?: string;
  topK?: number;
  mode?: 'balanced' | 'strict';
  minCoverage?: number;
}

export interface KnowledgeService {
  status(): Promise<KnowledgeStatus>;
  search(query: string, options?: KnowledgeSearchOptions, locale?: Locale): Promise<KnowledgeHit[]>;
  verify(input: KnowledgeVerifyInput, locale?: Locale): Promise<CitationVerifyResult>;
  documents(): Promise<string[]>;
}

export interface KnowledgeServiceDeps {
  source: CitationKnowledgeSource;
  /** 默认召回条数，与 RAG2 桥的默认 topn 一致。 */
  defaultTopK?: number;
  maxTopK?: number;
}

function mapHit(hit: CitationSearchHit): KnowledgeHit {
  return {
    doc: hit.doc,
    chunkId: hit.chunk_id,
    text: hit.text,
    ...(typeof hit.score === 'number' ? { score: hit.score } : {}),
    ...(typeof hit.section === 'string' ? { section: hit.section } : {}),
    ...(typeof hit.rr_score === 'number' ? { rrScore: hit.rr_score } : {}),
  };
}

/**
 * 知识库只读服务：把 RAG2 桥的 health/docs/search 包装成界面可消费的 camelCase 契约。
 * 不调 LLM、不写索引；检索词为空在服务层直接拒绝，避免为空查询发请求。
 */
export function createKnowledgeService(deps: KnowledgeServiceDeps): KnowledgeService {
  const defaultTopK = deps.defaultTopK ?? 8;
  const maxTopK = deps.maxTopK ?? 20;
  return {
    async status() {
      const health = await deps.source.health();
      return {
        chunks: health.chunks,
        drift: health.drift,
        strategy: health.strategy,
        chunksFingerprint: health.chunks_file_fp,
        loadedFingerprint: health.loaded_fp,
        ...(typeof health.dim === 'number' ? { dim: health.dim } : {}),
        ...(health.index_version ? { indexVersion: health.index_version } : {}),
        ...(health.built_at ? { builtAt: health.built_at } : {}),
        ...(health.last_error !== undefined ? { lastError: health.last_error } : {}),
        ...(typeof health.load_ms === 'number' ? { loadMs: health.load_ms } : {}),
      };
    },

    async search(query, options = {}, locale: Locale = DEFAULT_LOCALE) {
      const trimmed = query.trim();
      if (trimmed.length === 0) {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.knowledge.search.emptyQuery'),
        );
      }
      const requested = options.topK ?? defaultTopK;
      const limit = Math.min(maxTopK, Math.max(1, Math.trunc(requested)));
      const hits = await deps.source.search(trimmed, {
        topK: limit,
        ...(options.expand ? { expand: true } : {}),
        ...(options.filters === false ? { filters: false } : {}),
      });
      return hits.map(mapHit);
    },

    async verify(input, locale: Locale = DEFAULT_LOCALE) {
      const answer = input.answer.trim();
      if (answer.length === 0) {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.knowledge.verify.emptyAnswer'),
        );
      }
      const query = input.query?.trim() ?? '';
      const requested = input.topK ?? 5;
      const topK = Math.min(maxTopK, Math.max(1, Math.trunc(requested)));
      const request: CitationVerifyRequest = {
        answer,
        topK,
        ...(query !== '' ? { query } : {}),
        ...(input.mode ? { mode: input.mode } : {}),
        ...(input.minCoverage !== undefined ? { minCoverage: input.minCoverage } : {}),
      };
      return deps.source.verifyAnswer(request);
    },

    async documents() {
      const docs = await deps.source.docs();
      return [...docs].sort((a, b) => a.localeCompare(b, 'zh'));
    },
  };
}

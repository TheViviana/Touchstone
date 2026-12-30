import { expect, test } from 'vitest';
import type { CitationKnowledgeSource } from '@ports';
import { createKnowledgeService } from './knowledge-service';

function source(overrides: Partial<CitationKnowledgeSource> = {}): CitationKnowledgeSource {
  return {
    health: async () => ({
      chunks: 2440,
      drift: false,
      chunks_file_fp: 'fp-chunks',
      loaded_fp: 'fp-chunks',
      strategy: 'bm25_first+vector_fallback',
    }),
    docs: async () => ['kb-git', 'kb-rust', 'kb-rag'],
    search: async () => [
      {
        doc: 'kb-git',
        chunk_id: 'c1',
        text: 'git rebase 会把提交重新应用到新基点。',
        score: 0.91,
        section: '第三节',
        rr_score: 0.77,
      },
    ],
    verifyAnswer: async (request) => ({
      query: request.query ?? '',
      answer_len: request.answer.length,
      source_mode: 'search',
      hits_used: 2,
      mode: request.mode ?? 'balanced',
      min_token_recall: 0.6,
      sentences: [
        {
          idx: 1,
          sentence: 'git rebase 会重写提交历史。',
          traceable: true,
          match: 'exact',
          matched: { doc: 'kb-git', chunk_id: 'c1', rank: 1, score: 0.9 },
        },
      ],
      total_sentences: 1,
      traceable_count: 1,
      abstain_count: 0,
      skipped_boilerplate: 0,
      untraceable: [],
      coverage: 1,
      coverage_pct: 100,
      all_traceable: true,
      any_traceable: true,
      verdict: 'accept',
      refuse: false,
      refuse_reason: '',
      refuse_suggested_answer: '',
      message: '全部句子均可在命中资料原文中找到依据。',
    }),
    ...overrides,
  };
}

test('status 映射健康字段且不改写漂移结论', async () => {
  const service = createKnowledgeService({ source: source() });
  await expect(service.status()).resolves.toEqual({
    chunks: 2440,
    drift: false,
    strategy: 'bm25_first+vector_fallback',
    chunksFingerprint: 'fp-chunks',
    loadedFingerprint: 'fp-chunks',
  });
});

test('search 去空白、限制 topK 并映射命中字段', async () => {
  let received: {
    query: string;
    options?: { topK?: number; expand?: boolean; filters?: boolean };
  } | null = null;
  const service = createKnowledgeService({
    source: source({
      search: async (query, options) => {
        received = { query, options };
        return [
          {
            doc: 'kb-git',
            chunk_id: 'c1',
            text: 'rebase 文本',
            score: 0.8,
            section: '历史',
            rr_score: 0.6,
          },
          { doc: 'kb-git', chunk_id: 'c2', text: '无分数字段' },
        ];
      },
    }),
    defaultTopK: 8,
    maxTopK: 12,
  });

  const hits = await service.search('  git rebase  ', { topK: 99, expand: true, filters: false });

  expect(received).toEqual({
    query: 'git rebase',
    options: { topK: 12, expand: true, filters: false },
  });
  expect(hits).toEqual([
    {
      doc: 'kb-git',
      chunkId: 'c1',
      text: 'rebase 文本',
      score: 0.8,
      section: '历史',
      rrScore: 0.6,
    },
    { doc: 'kb-git', chunkId: 'c2', text: '无分数字段' },
  ]);
});

test('空检索词不发请求，直接拒绝', async () => {
  let called = false;
  const service = createKnowledgeService({
    source: source({
      search: async () => {
        called = true;
        return [];
      },
    }),
  });

  await expect(service.search('   ')).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: '检索词不能为空',
  });
  expect(called).toBe(false);
});

test('documents 排序后返回，不修改源数组', async () => {
  const docs = ['kb-rust', 'kb-git', 'kb-rag'];
  const service = createKnowledgeService({ source: source({ docs: async () => docs }) });
  await expect(service.documents()).resolves.toEqual(['kb-git', 'kb-rag', 'kb-rust']);
  expect(docs).toEqual(['kb-rust', 'kb-git', 'kb-rag']);
});

test('verify 校验非空答案、传递查询/模式/阈值并原样返回桥结果', async () => {
  let received: unknown = null;
  const service = createKnowledgeService({
    source: source({
      verifyAnswer: async (request) => {
        received = request;
        return {
          query: 'rebase',
          answer_len: request.answer.length,
          source_mode: 'search',
          hits_used: 3,
          mode: request.mode ?? 'balanced',
          min_token_recall: 0.6,
          sentences: [],
          total_sentences: 0,
          traceable_count: 0,
          abstain_count: 0,
          skipped_boilerplate: 0,
          untraceable: [],
          coverage: 0,
          coverage_pct: 0,
          all_traceable: false,
          any_traceable: false,
          verdict: 'refuse',
          refuse: true,
          refuse_reason: 'empty_answer',
          refuse_suggested_answer: '',
          message: '回答的溯源覆盖率未达阈值，拒绝作答。',
        };
      },
    }),
  });

  const result = await service.verify({
    answer: '  rebase 会重写历史  ',
    query: '  rebase  ',
    mode: 'strict',
    minCoverage: 0.8,
    topK: 999,
  });

  expect(received).toEqual({
    answer: 'rebase 会重写历史',
    query: 'rebase',
    topK: 20,
    mode: 'strict',
    minCoverage: 0.8,
  });
  expect(result.verdict).toBe('refuse');
  expect(result.refuse).toBe(true);
});

test('verify 拒绝空答案且不发请求', async () => {
  let called = false;
  const service = createKnowledgeService({
    source: source({
      verifyAnswer: async (request) => {
        called = true;
        throw new Error(`不应调用：${request.answer}`);
      },
    }),
  });
  await expect(service.verify({ answer: '   ' })).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: '待校验答案不能为空',
  });
  expect(called).toBe(false);
});

test('空检索词与空答案的错误文案可随可选 locale 本地化', async () => {
  const service = createKnowledgeService({ source: source() });
  await expect(service.search('   ', {}, 'en')).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: 'Search query cannot be empty',
  });
  await expect(service.verify({ answer: '   ' }, 'en')).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: 'Answer to verify cannot be empty',
  });
  await expect(service.search('   ', {}, 'zh-Hant')).rejects.toMatchObject({
    message: '檢索詞不能為空',
  });
});

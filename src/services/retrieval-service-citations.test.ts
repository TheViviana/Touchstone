import { expect, test, vi } from 'vitest';
import type { CitationSearchHit } from '@ports';
import { createBuiltinCitationSource } from './retrieval-service';
import type { RetrievalService } from './retrieval-service';

function stubRetrieval(hits: CitationSearchHit[]): RetrievalService {
  return {
    search: vi.fn(async () => ({
      query: '问题',
      hits,
      no_evidence: false,
      abstain_reason: null,
      warnings: [],
      elapsedMs: 0,
      trace: [],
    })),
    verifyAnswer: vi.fn(),
  } as unknown as RetrievalService;
}

function chatFake(answer: string) {
  const chat = vi.fn(async () => ({ content: answer }));
  const stream = vi.fn(async function* () {
    yield answer;
  });
  return { chat, stream };
}

test('引用映射：仅返回被标记来源，按首次出现顺序并按 chunk_id 去重，字段取检索命中', async () => {
  const hits: CitationSearchHit[] = [
    { doc: 'a.md', chunk_id: 'c1', text: '重复项（先被 [1] 命中）', section: '旧', rr_score: 0.1 },
    { doc: 'b.md', chunk_id: 'c2', text: '乙', section: 'S2', rr_score: 0.2 },
    { doc: 'a.md', chunk_id: 'c1', text: '甲', section: 'S1', rr_score: 0.9 },
  ];
  const chat = chatFake(
    '结论一 [3]，结论二 [1]，补充 [2]、重复 [1]、越界 [99]、零 [0]、非法 [x]。',
  );
  const source = createBuiltinCitationSource({
    retrieval: stubRetrieval(hits),
    chat: { chat: chat.chat, stream: chat.stream },
    clock: { now: () => 't' },
  });
  const answer = await source.ask('问题');
  expect(answer.citations).toEqual([
    { doc: 'a.md', chunk_id: 'c1', text: '甲', section: 'S1', rr_score: 0.9 },
    { doc: 'b.md', chunk_id: 'c2', text: '乙', section: 'S2', rr_score: 0.2 },
  ]);
});

test('辅助上下文接续主命中编号：答案可引用辅助块，按首次出现排序并按 chunk_id 去重', async () => {
  const hits: CitationSearchHit[] = [
    { doc: 'a.md', chunk_id: 'c1', text: '主命中', section: 'S1', rr_score: 0.9 },
  ];
  const auxiliary: CitationSearchHit[] = [
    { doc: 'a.md', chunk_id: 'a1', text: '辅助块', section: 'S2', rr_score: 0.8 },
  ];
  let seenMessages: Array<{ role: string; content: string }> = [];
  const chat = vi.fn(async (request: { messages: Array<{ role: string; content: string }> }) => {
    seenMessages = request.messages;
    return { content: '引用辅助块 [2]，再引主块 [1]，重复辅助 [2]。' };
  });
  const retrieval = {
    search: vi.fn(async () => ({
      query: '问题',
      hits,
      auxiliary_hits: auxiliary,
      no_evidence: false,
      abstain_reason: null,
      warnings: [],
      elapsedMs: 0,
      trace: [],
    })),
    verifyAnswer: vi.fn(),
  } as unknown as RetrievalService;
  const source = createBuiltinCitationSource({
    retrieval,
    chat: { chat, stream: vi.fn() },
    clock: { now: () => 't' },
  });
  const answer = await source.ask('问题');
  expect(answer.citations).toEqual([
    { doc: 'a.md', chunk_id: 'a1', text: '辅助块', section: 'S2', rr_score: 0.8 },
    { doc: 'a.md', chunk_id: 'c1', text: '主命中', section: 'S1', rr_score: 0.9 },
  ]);
  const prompt = seenMessages.map((message) => message.content).join('\n');
  expect(prompt).toContain('[2] 文档：a.md');
  expect(prompt).toContain('辅助块');
});

test('无 [n] 标记时保留既有回退：返回本次检索来源而不是空引用', async () => {
  const hits: CitationSearchHit[] = [
    { doc: 'a.md', chunk_id: 'c1', text: '甲' },
    { doc: 'b.md', chunk_id: 'c2', text: '乙' },
  ];
  const chat = chatFake('没有编号的答案。');
  const source = createBuiltinCitationSource({
    retrieval: stubRetrieval(hits),
    chat: { chat: chat.chat, stream: chat.stream },
    clock: { now: () => 't' },
  });
  const answer = await source.ask('问题');
  expect(answer.citations).toEqual([
    { doc: 'a.md', chunk_id: 'c1', text: '甲' },
    { doc: 'b.md', chunk_id: 'c2', text: '乙' },
  ]);
});

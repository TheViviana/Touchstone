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

test('答案中的 Markdown 来源链接也计入引用并与编号引用合并去重', async () => {
  const hits: CitationSearchHit[] = [
    { doc: '04-Google代码评审/review/reviewer/pushback.md', chunk_id: 'c1', text: '甲' },
    {
      doc: '04-Google代码评审/review/reviewer/speed.md',
      chunk_id: 'c2',
      text: '乙',
      section: 'Speed',
      rr_score: 0.8,
    },
    { doc: 'a.md', chunk_id: 'c3', text: '丙' },
  ];
  const chat = chatFake(
    '结论一 [1]，另见 [speed](review/reviewer/speed.md)，重复链接 [speed](../reviewer/speed.md)，重复编号 [1]。',
  );
  const source = createBuiltinCitationSource({
    retrieval: stubRetrieval(hits),
    chat: { chat: chat.chat, stream: chat.stream },
    clock: { now: () => 't' },
  });
  const answer = await source.ask('问题');
  expect(answer.citations).toEqual([
    { doc: '04-Google代码评审/review/reviewer/pushback.md', chunk_id: 'c1', text: '甲' },
    {
      doc: '04-Google代码评审/review/reviewer/speed.md',
      chunk_id: 'c2',
      text: '乙',
      section: 'Speed',
      rr_score: 0.8,
    },
  ]);
});

test('显式引用之外从本次上下文补齐高相关原始正文来源，排除导读索引并限量', async () => {
  const hits: CitationSearchHit[] = [
    { doc: 'a.md', chunk_id: 'c1', text: '被显式引用的正文', score: 0.6 },
    { doc: '00-中文导读.md', chunk_id: 'g1', text: '导读', score: 0.99 },
    { doc: 'b.md', chunk_id: 'c2', text: '正文乙', score: 0.9 },
    { doc: 'c.md', chunk_id: 'c3', text: '正文丙', score: 0.8 },
    { doc: 'd.md', chunk_id: 'c4', text: '正文丁', score: 0.7 },
    { doc: 'e.md', chunk_id: 'c5', text: '正文戊', score: 0.6 },
    { doc: 'f.md', chunk_id: 'c6', text: '正文己', score: 0.5 },
  ];
  const chat = chatFake('结论 [1]。');
  const source = createBuiltinCitationSource({
    retrieval: stubRetrieval(hits),
    chat: { chat: chat.chat, stream: chat.stream },
    clock: { now: () => 't' },
  });
  const answer = await source.ask('问题');
  expect(answer.citations.map((citation) => citation.chunk_id)).toEqual([
    'c1',
    'c2',
    'c3',
    'c4',
    'c5',
  ]);
  expect(answer.citations.some((citation) => citation.doc === '00-中文导读.md')).toBe(false);
});

test('引用校准同文档候选优先选与答案重叠更高的块，不改变文档级补齐', async () => {
  const hits: CitationSearchHit[] = [
    { doc: 'standard.md', chunk_id: 's1', text: '标准原句', score: 0.9 },
    {
      doc: 'target.md',
      chunk_id: 'high-score',
      text: 'Your first step in resolving conflicts is to come to consensus with your reviewer.',
      score: 0.7,
    },
    {
      doc: 'target.md',
      chunk_id: 'supporting',
      text: 'The goal of review is to maintain the quality of our codebase and our products.',
      score: 0.6,
    },
    { doc: 'other.md', chunk_id: 'o1', text: '其他正文', score: 0.5 },
  ];
  const chat = chatFake('代码评审的目标是 maintain the quality of our codebase [1]。');
  const source = createBuiltinCitationSource({
    retrieval: stubRetrieval(hits),
    chat: { chat: chat.chat, stream: chat.stream },
    clock: { now: () => 't' },
  });
  const answer = await source.ask('代码评审的目标是什么');
  expect(answer.citations.map((citation) => citation.chunk_id)).toEqual(['s1', 'supporting', 'o1']);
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

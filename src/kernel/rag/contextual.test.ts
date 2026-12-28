import { describe, expect, test } from 'vitest';
import {
  CONTEXT_MAX_CHARS,
  buildContextCacheKey,
  buildDocContextLine,
  extractDocLead,
  normalizeGeneratedContext,
  withContext,
  withinContextBudget,
} from './contextual';
import { chunkConfigFingerprint } from './manifest';
import { scoreAuxiliaryCandidates, tokenCoverage } from './context';
import { selectAuxiliaryHits } from './aux-select';
import { DEFAULT_CHUNK_OPTIONS } from './types';
import type { RagChunk, RagHit } from './types';

describe('extractDocLead', () => {
  test('跳过代码围栏、标题、引用与分隔线，取首个可读段落并清理 Markdown', () => {
    const markdown = [
      '---',
      '# 一级标题',
      '> 引用',
      '```ts',
      'const hidden = 1;',
      '```',
      '',
      '- 见 [链接](https://example.com) 与 ![图](a.png) 说明',
    ].join('\n');
    expect(extractDocLead(markdown)).toBe('见 链接 与 图 说明');
    expect(extractDocLead(`1. ${'长'.repeat(50)}`)).toHaveLength(40);
  });

  test('只有标题与围栏或为空时返回空串', () => {
    expect(extractDocLead('# 标题\n\n---\n<组件 />')).toBe('');
    expect(extractDocLead('```\n正文被围栏包住\n```')).toBe('');
    expect(extractDocLead('')).toBe('');
  });
});

describe('buildDocContextLine', () => {
  test('生成《标题》：导语且总长不超过 60 字；无导语或空标题有兜底', () => {
    const line = buildDocContextLine('备份策略', '每周做一次全量备份，增量每日执行');
    expect(line).toBe('《备份策略》：每周做一次全量备份，增量每日执行');
    expect(line.length).toBeLessThanOrEqual(CONTEXT_MAX_CHARS);

    const long = buildDocContextLine('很长的标题'.repeat(20), '导语'.repeat(100));
    expect(Array.from(long)).toHaveLength(CONTEXT_MAX_CHARS);
    expect(buildDocContextLine('  备份  ', '   ')).toBe('《备份》');
    expect(buildDocContextLine('', '')).toBe('《未命名文档》');
  });
});

describe('上下文缓存键与拼接', () => {
  test('键随块哈希、文档上下文哈希或模板版本变化', () => {
    const base = buildContextCacheKey('chunk-a', 'doc-a');
    expect(base).toBe(buildContextCacheKey('chunk-a', 'doc-a', 'ctx-v1'));
    expect(buildContextCacheKey('chunk-b', 'doc-a')).not.toBe(base);
    expect(buildContextCacheKey('chunk-a', 'doc-b')).not.toBe(base);
    expect(buildContextCacheKey('chunk-a', 'doc-a', 'ctx-v2')).not.toBe(base);
  });

  test('withContext 空上下文原样返回，非空时前置一行；normalize 压成单行并截断', () => {
    expect(withContext('正文', '   ')).toBe('正文');
    expect(withContext('正文', ' 《标题》：  导语 ')).toBe('《标题》： 导语\n正文');
    expect(normalizeGeneratedContext(' 第一行\n第二行 ')).toBe('第一行 第二行');
    expect(Array.from(normalizeGeneratedContext('长'.repeat(100)))).toHaveLength(60);
  });
});

test('withinContextBudget 要求调用数与字符数都未达上限', () => {
  const state = { calls: 0, maxCalls: 2, chars: 0, maxChars: 60 };
  expect(withinContextBudget(state)).toBe(true);
  expect(withinContextBudget({ ...state, calls: 2 })).toBe(false);
  expect(withinContextBudget({ ...state, chars: 60 })).toBe(false);
});

test('chunkConfigFingerprint 把上下文档位并入指纹：off 保持旧值，开启后变化', () => {
  const off = chunkConfigFingerprint(DEFAULT_CHUNK_OPTIONS);
  expect(chunkConfigFingerprint(DEFAULT_CHUNK_OPTIONS, 'off')).toBe(off);
  expect(chunkConfigFingerprint(DEFAULT_CHUNK_OPTIONS, 'deterministic')).not.toBe(off);
  expect(chunkConfigFingerprint(DEFAULT_CHUNK_OPTIONS, 'model')).not.toBe(
    chunkConfigFingerprint(DEFAULT_CHUNK_OPTIONS, 'deterministic'),
  );
});

test('辅助上下文纯函数：空查询/缺位置/低预算/缺主块等边界与选择优先级', () => {
  expect(tokenCoverage([], '标题', new Map())).toBe(0);
  expect(tokenCoverage(['备份'], '备份 策略', new Map([['备份', 2]]))).toBe(1);

  const chunk = (
    id: string,
    docId: string,
    ordinal: number,
    section: string,
    text: string,
  ): RagChunk => ({
    id,
    docId,
    noteId: null,
    title: `${docId}.md`,
    section,
    text,
    start: 0,
    end: text.length,
    ordinal,
    hash: id,
  });
  const scored = scoreAuxiliaryCandidates({
    chunks: [
      chunk('c1', 'd', 0, 'S', '备份'),
      chunk('c2', 'd', 1, 'S', '恢复'),
      chunk('c3', 'd', 2, 'S', '无位置'),
    ],
    positions: new Map([
      ['c1', 0],
      ['c2', 1],
    ]),
    vectors: Float32Array.from([1, 0, 0, 1]),
    dim: 2,
    queryVector: [1, 0],
    queryTokens: ['备份'],
    idf: new Map([['备份', 2]]),
    bm25Scores: new Map([['c1', 3]]),
    vectorMax: 1,
    bm25Max: 3,
    docNorm: new Map([['d', 1]]),
  });
  expect(scored.get('c1')!.score).toBeGreaterThan(scored.get('c2')!.score);
  expect(scored.has('c3')).toBe(false);
  expect(
    scoreAuxiliaryCandidates({
      chunks: [chunk('z', 'd', 0, 'S', '零')],
      positions: new Map([['z', 0]]),
      vectors: Float32Array.from([0, 0]),
      dim: 0,
      queryVector: [1, 0],
      queryTokens: [],
      idf: new Map(),
      bm25Scores: new Map(),
      vectorMax: 0,
      bm25Max: 0,
      docNorm: new Map(),
    }).size,
  ).toBe(0);

  const a0 = chunk('a0', 'da', 0, '章节', '主块');
  const a1 = chunk('a1', 'da', 1, '章节', '相邻块');
  const a2 = chunk('a2', 'da', 2, '另一章', '高分块');
  const b0 = chunk('b0', 'db', 0, '章节', '另一主块');
  const b1 = chunk('b1', 'db', 1, '章节', '很长'.repeat(5));
  const main: RagHit[] = [
    { doc: 'da.md', chunk_id: 'a0', text: '主块', score: 0.9, section: '章节', rr_score: 0.9 },
    { doc: 'da.md', chunk_id: 'a0', text: '主块', score: 0.9, section: '章节', rr_score: 0.9 },
    { doc: 'db.md', chunk_id: 'b0', text: '另一主块', score: 0.8, section: '章节', rr_score: 0.8 },
    { doc: 'x.md', chunk_id: 'missing', text: '', score: 0.1, section: '', rr_score: 0.1 },
    { doc: 'c.md', chunk_id: 'a2', text: '高分块', score: 0.7, section: '另一章', rr_score: 0.7 },
  ];
  const selected = selectAuxiliaryHits({
    mainHits: main,
    byId: new Map([
      [a0.id, a0],
      [a1.id, a1],
      [a2.id, a2],
      [b0.id, b0],
      [b1.id, b1],
    ]),
    byDoc: new Map([
      ['da', [a0, a1, a2]],
      ['db', [b0, b1]],
    ]),
    candidates: new Map([
      ['a1', { score: 0.3 }],
      ['a2', { score: 0.9 }],
      ['b1', { score: 0.5 }],
    ]),
    minScore: 0.18,
    budgetChars: 10,
    usedChars: 0,
  });
  expect(selected.map((hit) => hit.chunk_id)).toEqual(['b1']);
});

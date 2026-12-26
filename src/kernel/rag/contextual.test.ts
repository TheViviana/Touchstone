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
import { DEFAULT_CHUNK_OPTIONS } from './types';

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

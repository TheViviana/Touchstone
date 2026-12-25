import { describe, expect, test } from 'vitest';
import { createBm25Index, searchBm25, BM25_B, BM25_K1 } from './bm25';
import { chunkDocument } from './chunk';
import { assembleContext, abstainMessage, decideAbstain, splitSubQueries } from './context';
import { applyRerank, rrfFuse } from './fusion';
import { chunkIdFor, fnv1a64 } from './hash';
import {
  buildManifest,
  chunkConfigFingerprint,
  planIncrementalRebuild,
  validateManifest,
} from './manifest';
import { tokenize, uniqueTokens } from './tokenize';
import { toRebuildSummary } from './report';
import { DEFAULT_CHUNK_OPTIONS } from './types';
import type { RagChunk, RagManifest } from './types';

function sample(text: string, ordinal = 0, title = '笔记.md'): RagChunk {
  return {
    id: chunkIdFor('doc-1', ordinal, text),
    docId: 'doc-1',
    noteId: 'note-1',
    title,
    section: '未分节',
    text,
    start: 0,
    end: text.length,
    ordinal,
    hash: fnv1a64(text),
  };
}

describe('hash 与 tokenize', () => {
  test('FNV-1a 稳定且块 ID 由 docId + 序号 + 文本派生', () => {
    expect(fnv1a64('abc')).toBe(fnv1a64('abc'));
    expect(fnv1a64('abc')).not.toBe(fnv1a64('abd'));
    expect(chunkIdFor('d', 1, 'x')).toHaveLength(16);
    expect(chunkIdFor('d', 1, 'x')).not.toBe(chunkIdFor('d', 2, 'x'));
  });

  test('CJK 逐字、拉丁按空白标点切分并小写', () => {
    expect(tokenize('备份 Backup, 每周一次 OK!')).toEqual([
      '备',
      '份',
      'backup',
      '每',
      '周',
      '一',
      '次',
      'ok',
    ]);
    expect(uniqueTokens('a b a')).toEqual(['a', 'b']);
    expect(tokenize('')).toEqual([]);
  });
});

describe('切块 chunkDocument', () => {
  const base = { docId: 'doc-1', noteId: 'note-1', title: '笔记.md' };

  test('空文档返回空数组', () => {
    expect(chunkDocument({ ...base, text: '   \n ' })).toEqual([]);
  });

  test('按标题层级与段落切块并写入 section 路径', () => {
    const text = '# 备份\n\n第一段内容。\n\n## 策略\n\n第二段内容。';
    const chunks = chunkDocument({
      ...base,
      text,
      maxChars: 200,
      minChars: 1,
      overlap: 0,
      sectionMaxChars: 1800,
    });
    expect(chunks.map((chunk) => chunk.section)).toEqual(['备份', '备份 / 策略']);
    expect(chunks[0]!.text).toBe('第一段内容。');
    expect(chunks[1]!.text).toBe('第二段内容。');
    expect(chunks[0]!.ordinal).toBe(0);
    // 确定性：重复调用结果完全一致
    expect(chunkDocument({ ...base, text, maxChars: 200, minChars: 1, overlap: 0 })).toEqual(
      chunks,
    );
  });

  test('无标题文本归入未分节', () => {
    const chunks = chunkDocument({ ...base, text: '只有一段正文。', minChars: 1, overlap: 0 });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.section).toBe('未分节');
  });

  test('代码块、表格、脚注不被切断', () => {
    const text = [
      '# 结构',
      '',
      '```ts',
      'const a = 1;',
      'const b = 2;',
      '```',
      '',
      '| 列一 | 列二 |',
      '| --- | --- |',
      '| 甲 | 乙 |',
      '',
      '[^1]: 脚注正文',
      '  续行内容',
    ].join('\n');
    const chunks = chunkDocument({ ...base, text, maxChars: 30, minChars: 1, overlap: 0 });
    const all = chunks.map((chunk) => chunk.text).join('\n');
    expect(all).toContain('const a = 1;\nconst b = 2;');
    expect(all).toContain('| 列一 | 列二 |');
    expect(all).toContain('脚注正文');
    expect(chunks).toHaveLength(3);
  });

  test('超长普通段落按句末切分，重叠窗口生效，小尾块并入下一块', () => {
    const sentence = '这是一个用于测试切块边界的完整句子。';
    const text = `# 长文\n\n${sentence.repeat(6)}`;
    const chunks = chunkDocument({
      ...base,
      text,
      maxChars: 60,
      minChars: 30,
      overlap: 10,
    });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[1]!.text.startsWith(chunks[0]!.text.slice(-10))).toBe(true);
    for (const chunk of chunks) {
      expect(chunk.end).toBeGreaterThan(chunk.start);
    }
  });

  test('过长的受保护块不切分（允许超过 maxChars），超长标题被截断', () => {
    const longCode = `\`\`\`\n${'x'.repeat(120)}\n\`\`\``;
    const heading = '标'.repeat(20);
    const chunks = chunkDocument({
      ...base,
      text: `# ${heading}\n\n${longCode}`,
      maxChars: 50,
      minChars: 10,
      overlap: 0,
      sectionMaxChars: 8,
    });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.text).toHaveLength(120 + 8);
    expect(chunks[0]!.section).toHaveLength(8);
  });

  test('相邻小段落合并，不把 protected 标志误判为普通块', () => {
    const text = '# T\n\n短一\n\n短二\n\n' + '| a | b |\n| --- | --- |\n| 1 | 2 |';
    const chunks = chunkDocument({ ...base, text, maxChars: 80, minChars: 20, overlap: 0 });
    expect(chunks.join).toBeTypeOf('function');
    expect(chunks[0]!.text).toContain('短一');
    expect(chunks[0]!.text).toContain('短二');
  });

  test('只有空行与标题的文档不产出块', () => {
    expect(chunkDocument({ ...base, text: '# 标题\n\n' })).toEqual([]);
  });
});

describe('BM25', () => {
  test('空索引与空查询返回空；命中按分数与序号稳定排序', () => {
    expect(createBm25Index([]).avgLength).toBe(0);
    expect(searchBm25(createBm25Index([]), '备份')).toEqual([]);
    const chunks = [
      sample('每周做一次全量备份', 0),
      sample('备份策略与恢复演练', 1),
      sample('无关内容', 2),
    ];
    const index = createBm25Index(chunks);
    expect(searchBm25(index, '')).toEqual([]);
    const hits = searchBm25(index, '备份 恢复', 2);
    expect(hits).toHaveLength(2);
    expect(hits[0]!.score).toBeGreaterThanOrEqual(hits[1]!.score);
    expect(BM25_K1).toBe(1.5);
    expect(BM25_B).toBe(0.75);
  });
});

describe('RRF 融合与重排', () => {
  test('按名次融合、去重、标注来源', () => {
    const fused = rrfFuse([
      { source: 'bm25', items: [{ id: 'a', score: 3 }, { id: 'b' }, { id: 'a' }] },
      { source: 'vector', items: [{ id: 'b', score: 0.9 }, { id: 'c' }] },
    ]);
    expect(fused.map((hit) => hit.id)).toEqual(['b', 'a', 'c']);
    const b = fused.find((hit) => hit.id === 'b')!;
    expect(b.sources).toEqual(['bm25', 'vector']);
    expect(b.sourceScores).toEqual({ vector: 0.9 });
  });

  test('重排覆盖顺序并把未重排的追加在后；空重排回退原顺序', () => {
    const fused = rrfFuse([{ source: 'bm25', items: [{ id: 'a' }, { id: 'b' }] }]);
    expect(applyRerank(fused, [])).toEqual(fused);
    const reranked = applyRerank(fused, [
      { id: 'b', score: 0.8 },
      { id: 'missing', score: 0.99 },
    ]);
    expect(reranked.map((hit) => hit.id)).toEqual(['b', 'a']);
    expect(reranked[0]!.sources).toContain('rerank');
    expect(reranked[0]!.score).toBe(0.8);
  });
});

describe('查询路由、上下文预算与 abstain', () => {
  test('多子查询按问号/分号拆分并限制数量', () => {
    expect(splitSubQueries('  ')).toEqual([]);
    expect(splitSubQueries('单一问题')).toEqual(['单一问题']);
    expect(splitSubQueries('问题一？问题二；问题三\n问题四', 3)).toEqual([
      '问题一',
      '问题二',
      '问题三',
    ]);
  });

  test('上下文按预算/去重/topK 拼装且按分数排序', () => {
    const first = sample('甲'.repeat(30), 0);
    const second = sample('乙'.repeat(30), 1);
    const items = [
      { chunk: first, score: 1, rrScore: 0.9, sources: ['bm25'] as const },
      { chunk: first, score: 2, rrScore: 0.8, sources: ['vector'] as const },
      { chunk: second, score: 0.5, rrScore: 0.4, sources: ['vector'] as const },
    ];
    const result = assembleContext(items, 35, 8);
    expect(result.hits).toHaveLength(1);
    expect(result.hits[0]!.chunk_id).toBe(first.id);
    const all = assembleContext(items, 500, 8);
    expect(all.hits).toHaveLength(2);
    expect(all.usedChars).toBe(60);
    expect(all.hits[0]!.score).toBe(2);
  });

  test('abstain 五种原因显式返回并有文案', () => {
    expect(decideAbstain({ indexEmpty: false, engineOff: true, hits: [{}] })).toEqual({
      abstain: true,
      reason: 'engine-off',
    });
    expect(decideAbstain({ indexEmpty: true, hits: [] }).reason).toBe('empty-index');
    expect(decideAbstain({ indexEmpty: false, hits: [] }).reason).toBe('no-hit');
    expect(decideAbstain({ indexEmpty: false, hits: [{ score: 0.1 }], minScore: 0.5 })).toEqual({
      abstain: true,
      reason: 'below-threshold',
    });
    expect(decideAbstain({ indexEmpty: false, hits: [{ rr_score: 0.8 }], minScore: 0.5 })).toEqual({
      abstain: false,
      reason: null,
    });
    expect(
      decideAbstain({ indexEmpty: false, hits: [{ score: 0.6 }], minScore: 0.5 }).abstain,
    ).toBe(false);
    for (const reason of [
      'engine-off',
      'empty-index',
      'no-hit',
      'below-threshold',
      null,
    ] as const) {
      expect(typeof abstainMessage(reason)).toBe('string');
    }
  });
});

describe('manifest 与增量重建计划', () => {
  const chunk = sample('内容', 0);
  const manifest = buildManifest({
    model: 'm',
    dim: 4,
    fingerprint: 'fp',
    builtAt: '2026-12-24T00:00:00.000Z',
    chunks: [chunk],
    docs: [
      {
        docId: 'doc-1',
        noteId: 'note-1',
        title: 'a',
        contentHash: 'h1',
        chunks: 1,
        tombstone: false,
      },
      { docId: 'doc-2', noteId: null, title: 'b', contentHash: 'h2', chunks: 0, tombstone: true },
    ],
  });

  test('构建 manifest 并校验通过', () => {
    expect(manifest.chunkCount).toBe(1);
    expect(manifest.docCount).toBe(1);
    expect(validateManifest(manifest)).toEqual({ ok: true, errors: [] });
  });

  test('校验拒绝非法结构并指出错误', () => {
    expect(validateManifest(null).ok).toBe(false);
    const bad = {
      version: 2,
      indexVersion: '',
      model: '',
      builtAt: '',
      fingerprint: '',
      dim: -1,
      chunkCount: 2.5,
      docCount: -1,
      docs: [
        null,
        { docId: '', title: 1, contentHash: 1, chunks: -1, tombstone: 'no' },
        { docId: 'd', title: 't', contentHash: 'h', chunks: 0, tombstone: false },
      ],
    };
    const result = validateManifest(bad);
    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(5);
    expect(validateManifest({ ...manifest, docs: 'nope' }).ok).toBe(false);
    expect(validateManifest({ ...manifest, chunkCount: 9 }).errors.join()).toContain('chunkCount');
    expect(validateManifest({ ...manifest, docCount: 9 }).errors.join()).toContain('docCount');
  });

  test('增量计划：模型/维度变化触发全量，否则按 contentHash 增量并墓碑化消失文档', () => {
    const previous: RagManifest = manifest;
    const full = planIncrementalRebuild({
      previous,
      currentDocs: [{ docId: 'doc-1', contentHash: 'h1' }],
      model: 'other',
      dim: 4,
    });
    expect(full.fullRebuild).toBe(true);
    expect(full.rebuildDocIds).toEqual(['doc-1']);
    expect(full.tombstoned).toEqual(['doc-1', 'doc-2']);

    const first = planIncrementalRebuild({
      previous: null,
      currentDocs: [{ docId: 'doc-1', contentHash: 'h1' }],
      model: 'm',
      dim: null,
    });
    expect(first.fullRebuild).toBe(true);
    expect(first.tombstoned).toEqual([]);

    const incremental = planIncrementalRebuild({
      previous,
      currentDocs: [
        { docId: 'doc-1', contentHash: 'h1' },
        { docId: 'doc-3', contentHash: 'h3' },
      ],
      model: 'm',
      dim: 4,
    });
    expect(incremental.fullRebuild).toBe(false);
    expect(incremental.rebuildDocIds).toEqual(['doc-3']);
    expect(incremental.tombstoned).toEqual([]);

    const removed = planIncrementalRebuild({
      previous,
      currentDocs: [{ docId: 'doc-1', contentHash: 'h1' }],
      model: 'm',
      dim: null,
    });
    expect(removed.rebuildDocIds).toEqual([]);
    expect(removed.tombstoned).toEqual([]);
  });

  test('增量计划：标题变化与切块配置变化都必须重建，不能复用旧块', () => {
    const previous: RagManifest = {
      ...manifest,
      chunkConfig: chunkConfigFingerprint(DEFAULT_CHUNK_OPTIONS),
    };

    const renamed = planIncrementalRebuild({
      previous,
      currentDocs: [{ docId: 'doc-1', contentHash: 'h1', title: '新标题' }],
      model: 'm',
      dim: 4,
      chunkConfig: chunkConfigFingerprint(DEFAULT_CHUNK_OPTIONS),
    });
    expect(renamed.fullRebuild).toBe(false);
    expect(renamed.rebuildDocIds).toEqual(['doc-1']);

    const rechunked = planIncrementalRebuild({
      previous,
      currentDocs: [{ docId: 'doc-1', contentHash: 'h1', title: 'a' }],
      model: 'm',
      dim: 4,
      chunkConfig: chunkConfigFingerprint({ ...DEFAULT_CHUNK_OPTIONS, maxChars: 400 }),
    });
    expect(rechunked.fullRebuild).toBe(true);

    // 旧 manifest 没有切块配置指纹时也要全量重建一次。
    const legacy = planIncrementalRebuild({
      previous: { ...manifest },
      currentDocs: [{ docId: 'doc-1', contentHash: 'h1', title: 'a' }],
      model: 'm',
      dim: 4,
      chunkConfig: chunkConfigFingerprint(DEFAULT_CHUNK_OPTIONS),
    });
    expect(legacy.fullRebuild).toBe(true);
  });

  test('重建摘要翻译：只接受有限数值与布尔，解析失败返回 null', () => {
    expect(toRebuildSummary('{"chunks":3,"dim":4,"fullRebuild":true}')).toEqual({
      chunks: 3,
      dim: 4,
      fullRebuild: true,
    });
    expect(toRebuildSummary({ chunks: Number.NaN, docs: 2 })).toEqual({ docs: 2 });
    expect(toRebuildSummary('not json')).toBeNull();
    expect(toRebuildSummary('[]')).toBeNull();
    expect(toRebuildSummary(null)).toBeNull();
    expect(toRebuildSummary({ note: '无关字段' })).toBeNull();
  });
});

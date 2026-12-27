import { describe, expect, test } from 'vitest';
import { createBm25Index, searchBm25, BM25_B, BM25_K1 } from './bm25';
import { chunkDocument } from './chunk';
import {
  assembleContext,
  assembleRerankedContext,
  abstainMessage,
  decideAbstain,
  planQueryVariants,
  splitSubQueries,
} from './context';
import {
  FAST_FLOOR,
  FAST_WEIGHTS,
  applyRerank,
  balancedUnion,
  fastFuse,
  normalizeByMax,
  rrfFuse,
} from './fusion';
import { chunkIdFor, fnv1a64 } from './hash';
import { buildSectionIndex, rankSectionChildren, searchSectionIndex } from './sections';
import { chunkIndexText } from './text';
import { tokenize, tokenizeForSearch, uniqueTokens } from './tokenize';
import type { RagChunk } from './types';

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

// REG-031：标识符/URL/版本词项扩展与 CJK 二元组（索引与查询共用）。
describe('检索词项扩展 tokenizeForSearch', () => {
  test('驼峰、下划线与紧凑写法互相对齐，且保留原 tokenize 行为', () => {
    const camel = tokenizeForSearch('setTags setRemote lsRemote');
    expect(camel).toEqual(
      expect.arrayContaining(['settags', 'set', 'tags', 'setremote', 'lsremote', 'remote']),
    );
    expect(tokenizeForSearch('set_tags')).toEqual(
      expect.arrayContaining(['set', 'tags', 'settags']),
    );
    expect(tokenizeForSearch('settags')).toContain('settags');
    expect(tokenize('setTags')).toEqual(['settags']);
  });

  test('URL/路径保留有效片段，版本号生成有界紧凑变体', () => {
    const url = tokenizeForSearch('https://regex101.com/r/Ly7O1x/3/');
    expect(url).toEqual(expect.arrayContaining(['regex101', 'ly7o1x', 'ly7', 'o1x']));
    expect(tokenizeForSearch('review/developer/handling-comments.md')).toEqual(
      expect.arrayContaining(['review', 'developer', 'handling', 'comments', 'md']),
    );
    expect(tokenizeForSearch('v2.0.0')).toEqual(expect.arrayContaining(['v2', '0', 'v200', '200']));
    expect(tokenizeForSearch('v200')).toContain('v200');
    const long = tokenizeForSearch('a-b-c-d-e-f-g-h-i-j-k-l-m-n-o-p-q-r-s-t');
    expect(long.length).toBeLessThanOrEqual(16);
  });

  test('CJK 单字回退并追加相邻二元组，空查询保持空', () => {
    expect(tokenizeForSearch('远程标签')).toEqual(['远', '远程', '程', '程标', '标', '标签', '签']);
    expect(tokenizeForSearch('')).toEqual([]);
  });

  test('标题/章节与正文共用扩展词项，标识符查询可召回代码块', () => {
    const codeChunk = sample('const flags = repo.set_tags();', 0, 'Git 标签.md');
    const metaChunk = sample('只有说明文字。', 1, '命令.md');
    metaChunk.section = 'setRemote / ls-remote';
    const index = createBm25Index([codeChunk, metaChunk], { includeMeta: true });
    expect(searchBm25(index, 'setTags').map((hit) => hit.chunk.id)).toContain(codeChunk.id);
    expect(searchBm25(index, 'lsRemote').map((hit) => hit.chunk.id)).toContain(metaChunk.id);
    expect(searchBm25(index, '').length).toBe(0);
    expect(searchBm25(index, 'zzzqqq').length).toBe(0);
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

  // REG-033：非空文档零块回退（ADR 0072）：纯标题/标题+链接目录必须至少产出 1 块。
  test('纯标题与标题+链接目录文档回退产出块，偏移/哈希/确定性正确', () => {
    const pure = '# 标题一\n\n## 标题二\n';
    const pureChunks = chunkDocument({ ...base, text: pure, minChars: 1, overlap: 0 });
    expect(pureChunks.length).toBeGreaterThanOrEqual(1);
    expect(pureChunks.map((chunk) => chunk.text).join('\n')).toContain('# 标题一');

    const toc = [
      '# 总目录',
      '',
      '## [一、日志](logs.md)',
      '### 把日志当作事件流',
      '',
      '## [二、配置](config.md)',
      '### 配置存于环境变量',
      '',
    ].join('\n');
    const options = { ...base, text: toc, maxChars: 40, minChars: 1, overlap: 0 };
    const chunks = chunkDocument(options);
    expect(chunks.length).toBeGreaterThanOrEqual(1);
    for (const chunk of chunks) {
      expect(chunk.start).toBeGreaterThanOrEqual(0);
      expect(chunk.end).toBeLessThanOrEqual(toc.length);
      expect(chunk.end).toBeGreaterThan(chunk.start);
      expect(chunk.text).not.toBe('');
      expect(toc.slice(chunk.start, chunk.end).trim()).toBe(chunk.text);
      expect(chunk.hash).toBe(fnv1a64(chunk.text));
    }
    expect(chunks.map((chunk) => chunk.ordinal)).toEqual(chunks.map((_, index) => index));
    expect(new Set(chunks.map((chunk) => chunk.id)).size).toBe(chunks.length);
    expect(chunkDocument(options)).toEqual(chunks);
    // 空文档仍为空；普通文档切块不受回退影响。
    expect(chunkDocument({ ...base, text: '  \n\t ' })).toEqual([]);
    const normal = chunkDocument({ ...base, text: '# 备份\n\n第一段。\n\n## 策略\n\n第二段。' });
    expect(normal.map((chunk) => chunk.section)).toEqual(['备份', '备份 / 策略']);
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

describe('BM25 元数据索引', () => {
  // REG-028：标题/章节进 BM25 倒排。
  test('标题/章节进倒排后能召回正文没写标题词的块', () => {
    const chunk = sample('取最新标签用 describe 命令。', 0);
    chunk.title = 'Git 标签管理.md';
    chunk.section = '发布';
    expect(searchBm25(createBm25Index([chunk]), 'git')).toEqual([]);
    const hits = searchBm25(createBm25Index([chunk], { includeMeta: true }), 'git');
    expect(hits).toHaveLength(1);
    expect(hits[0]!.chunk.id).toBe(chunk.id);
  });
});

describe('快排特征融合', () => {
  test('权重和为 1，满分输入得 1，来源只标注实际有分的通道', () => {
    const sum = Object.values(FAST_WEIGHTS).reduce((total, value) => total + value, 0);
    expect(Number(sum.toFixed(6))).toBe(1);
    const [full] = fastFuse([
      { id: 'a', rrf: 1, vector: 1, bm25: 1, title: 1, section: 1, docPrior: 1 },
    ]);
    expect(full!.score).toBe(1);
    expect(full!.sources).toEqual(['vector', 'bm25']);
  });

  test('越界与负数被截断，同分按 id 稳定排序，空输入返回空', () => {
    const hits = fastFuse([
      { id: 'b', vector: 2 },
      { id: 'a', vector: 0.5 },
      { id: 'c', vector: -3, bm25: Number.NaN },
    ]);
    expect(hits.map((hit) => hit.id)).toEqual(['b', 'a', 'c']);
    expect(hits[0]!.score).toBe(FAST_WEIGHTS.vector);
    expect(hits[2]!.score).toBe(0);
    expect(hits[2]!.sources).toEqual([]);
    expect(fastFuse([])).toEqual([]);
    expect(FAST_FLOOR).toBeGreaterThan(0);
  });

  test('title/section 覆盖可以压过单路向量的微弱优势', () => {
    const hits = fastFuse([
      { id: 'vector-only', vector: 0.8, docPrior: 1 },
      { id: 'meta-hit', bm25: 1, title: 1, section: 0.5, docPrior: 1 },
    ]);
    expect(hits[0]!.id).toBe('meta-hit');
  });

  test('按最大值归一化：负分截断、全零记零', () => {
    const norm = normalizeByMax(
      new Map([
        ['a', 4],
        ['b', -1],
        ['c', 2],
      ]),
    );
    expect(norm.get('a')).toBe(1);
    expect(norm.get('b')).toBe(0);
    expect(norm.get('c')).toBe(0.5);
    expect([...normalizeByMax(new Map([['a', 0]])).values()]).toEqual([0]);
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

  test('多面查询拆出原查询与分面子查询，保留领域前缀', () => {
    const multi = planQueryVariants(
      '仓库根目录的 .gitignore 模板和 Global 平台模板分别要覆盖哪些内容？',
      3,
    );
    expect(multi).toEqual([
      {
        query: '仓库根目录的 .gitignore 模板和 Global 平台模板分别要覆盖哪些内容？',
        primary: true,
      },
      { query: '仓库根目录的 .gitignore 模板要覆盖哪些内容', primary: false },
      { query: 'Global 平台模板要覆盖哪些内容', primary: false },
    ]);
    const scoped = planQueryVariants(
      'MIT 课程里做文本筛选和列处理，grep 与 awk 各自的典型用法是什么？',
      3,
    );
    expect(scoped.map((variant) => variant.query)).toEqual([
      'MIT 课程里做文本筛选和列处理，grep 与 awk 各自的典型用法是什么？',
      'MIT 课程里 grep 的典型用法是什么',
      'MIT 课程里 awk 的典型用法是什么',
    ]);
    expect(planQueryVariants('单一问题')).toEqual([{ query: '单一问题', primary: true }]);
    expect(
      planQueryVariants('Twelve-Factor 应用里日志该怎么处理、进程又该按什么原则设计？').map(
        (variant) => variant.query,
      ),
    ).toEqual([
      'Twelve-Factor 应用里日志该怎么处理、进程又该按什么原则设计？',
      'Twelve-Factor 应用里日志该怎么处理',
      'Twelve-Factor 进程又该按什么原则设计',
    ]);
    expect(planQueryVariants('备份、恢复分别需要做什么？').map((variant) => variant.query)).toEqual(
      ['备份、恢复分别需要做什么？', '备份分别需要做什么', '恢复分别需要做什么'],
    );
    for (const query of ['？', '甲和乙各自', '甲乙和分别如何', '甲乙和丙丁各自', '、']) {
      expect(planQueryVariants(query)).toEqual([{ query, primary: true }]);
    }
  });

  test('索引文本包含标题与章节路径，平衡并集交替取并去重', () => {
    const chunk = { ...sample('正文', 0), title: '文档.md', section: '文档 / 章节' };
    expect(chunkIndexText(chunk)).toBe('文档.md\n文档 / 章节\n正文');
    expect(balancedUnion(['a', 'b', 'c'], ['b', 'd'], 3)).toEqual(['a', 'b', 'd']);
    expect(balancedUnion(['a'], ['b'], 0)).toEqual([]);
    expect(balancedUnion(['a', 'a'], ['b'], 3)).toEqual(['a', 'b']);
  });

  test('重排上下文合并相邻选中块，并对高分命中扩展相邻块', () => {
    const make = (ordinal: number, text: string, docId = 'doc-1', title = '文档.md'): RagChunk => ({
      ...sample(text, ordinal, title),
      docId,
      id: `${docId}-${ordinal}`,
    });
    const chunks = [
      make(0, '零号块'),
      make(1, '一号块'),
      make(2, '二号块'),
      make(0, '另一篇', 'doc-2', '另一篇.md'),
    ];
    const item = (chunk: RagChunk, score: number) => ({
      chunk,
      score,
      rrScore: 0.1,
      sources: ['rerank'] as const,
    });
    const merged = assembleRerankedContext(
      chunks,
      [item(chunks[0]!, 0.9), item(chunks[1]!, 0.8), item(chunks[2]!, 0.7)],
      1000,
      8,
      { mergeAdjacent: true },
    );
    expect(merged.hits).toHaveLength(1);
    expect(merged.hits[0]!.text).toBe('零号块\n\n一号块\n\n二号块');
    expect(merged.hits[0]!.rr_score).toBe(0.1);

    const expanded = assembleRerankedContext(
      chunks,
      [item(chunks[0]!, 0.95), item(chunks[3]!, 0.5)],
      1000,
      8,
      { mergeAdjacent: true, expandRadius: 1, expandMinScore: 0.9, expandMaxExtraChars: 100 },
    );
    expect(expanded.hits).toHaveLength(2);
    expect(expanded.hits[0]!.text).toContain('零号块');
    expect(expanded.hits[0]!.text).toContain('一号块');
    expect(expanded.hits[1]!.text).toBe('另一篇');

    const plain = assembleRerankedContext(
      chunks,
      [item(chunks[0]!, 0.9), item(chunks[0]!, 0.85), item(chunks[2]!, 0.8), item(chunks[3]!, 0.7)],
      4,
      8,
    );
    expect(plain.hits).toHaveLength(1);
    expect(plain.hits[0]!.text).toBe('零号块');
    const adjacent = assembleRerankedContext(
      chunks,
      [item(chunks[0]!, 0.9), item(chunks[2]!, 0.8)],
      1000,
      8,
      { mergeAdjacent: true },
    );
    expect(adjacent.hits).toHaveLength(2);
    const wide = assembleRerankedContext(
      chunks,
      [item(chunks[0]!, 0.95), item(chunks[1]!, 0.93)],
      1000,
      8,
      { mergeAdjacent: true, expandRadius: 1, expandMinScore: 0.9, expandMaxExtraChars: 100 },
    );
    expect(wide.hits[0]!.text).toBe('零号块\n\n一号块\n\n二号块');
    const capped = assembleRerankedContext(
      chunks,
      [item(chunks[0]!, 0.95), item(chunks[1]!, 0.93)],
      1000,
      8,
      { mergeAdjacent: true, expandRadius: 1, expandMinScore: 0.9, expandMaxExtraChars: 2 },
    );
    expect(capped.hits[0]!.text).toBe('零号块\n\n一号块');
  });

  test('章节索引聚合文档级与二级章节，支持章节检索与子块排序', () => {
    const first = { ...sample('甲', 0), id: 'c0', docId: 'd1', title: 'T.md', section: 'A / B' };
    const second = { ...sample('乙', 1), id: 'c1', docId: 'd1', title: 'T.md', section: 'A / C' };
    const third = { ...sample('丙', 0), id: 'c2', docId: 'd2', title: 'U.md', section: 'X' };
    const vectors = Float32Array.from([1, 0, 0, 1, 1, 0]);
    const index = buildSectionIndex([first, second, third], vectors, 2);
    expect(index.sections.map((section) => `${section.key}:${section.children.length}`)).toEqual([
      'd1::doc:2',
      'd1::p2::A / B:1',
      'd1::p2::A / C:1',
      'd2::doc:1',
      'd2::p2::X:1',
    ]);
    const docSection = index.byKey.get('d1::doc')!;
    expect(docSection.text).toContain('A / B | A / C');
    expect(docSection.vector[0]).toBeCloseTo(Math.SQRT1_2);
    const hits = searchSectionIndex(index, 'A', [1, 0], 2);
    expect(hits).toHaveLength(2);
    expect(hits[0]!.score).toBeGreaterThan(0);
    expect(rankSectionChildren(docSection, vectors, 2, [0, 1], 1)).toEqual([1]);
    const zeroIndex = buildSectionIndex([first], new Float32Array([0, 0]), 2);
    expect(zeroIndex.sections[0]!.vector).toEqual([0, 0]);
    expect(searchSectionIndex(zeroIndex, 'A', [0, 0], 1)).toHaveLength(1);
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

test('REG-033 超长纯标题文档回退：按段落分组切分并保留原文偏移与截断章节', () => {
  const text = [
    '# 根',
    '',
    `## ${'很长章节'.repeat(5)}`,
    '',
    ...Array.from({ length: 6 }, (_, index) => `### 条目${index} ${'内容'.repeat(30)}\n`),
  ].join('\n');
  const options = {
    docId: 'd',
    noteId: null,
    title: 'd.md',
    text,
    maxChars: 30,
    minChars: 1,
    overlap: 0,
    sectionMaxChars: 12,
  };
  const chunks = chunkDocument(options);
  expect(chunks.length).toBeGreaterThan(1);
  for (const chunk of chunks) {
    expect(chunk.start).toBeGreaterThanOrEqual(0);
    expect(chunk.end).toBeLessThanOrEqual(text.length);
    expect(text.slice(chunk.start, chunk.end).trim()).toBe(chunk.text);
    expect(chunk.section.length).toBeLessThanOrEqual(12);
  }
  expect(chunkDocument(options)).toEqual(chunks);
});

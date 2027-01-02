import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  checkFreeze,
  computeCer,
  computeImportMetrics,
  validateHistory,
  validateHoldout,
} from '../../scripts/holdout-core.mjs';
import { resolveCorpusRoot, summarizeHoldout, summarizeRun } from '../../scripts/holdout-eval.mjs';

const LOCAL_SAMPLE_ROOT = join(process.cwd(), '.touchstone-bench/holdout');
const LOCK_PATH = join(process.cwd(), 'tests/fixtures/holdout/holdout.lock.json');

function makeItem(overrides = {}) {
  return {
    id: 'H-01',
    type: 'fact',
    contentType: 'text',
    lang: 'zh-Hans',
    doc: ['doc.md'],
    q: '测试问题？',
    keys: ['测试'],
    answer_keys: [['答案']],
    evidence: [{ doc: 'doc.md', quote: '答案在文中' }],
    sourceSample: 'sample-1',
    ...overrides,
  };
}

function makeGold(overrides = {}) {
  const items = overrides.items ?? [makeItem()];
  const scenarios = overrides.scenarios ?? [];
  const byType = {};
  const byContentType = {};
  let unavailable = 0;
  for (const item of items) {
    byType[item.type] = (byType[item.type] ?? 0) + 1;
    byContentType[item.contentType] = (byContentType[item.contentType] ?? 0) + 1;
    if (item.availability === 'corpus-missing') unavailable += 1;
  }
  return {
    meta: {
      version: 'holdout-v1',
      frozen: true,
      notForTuning: true,
      thresholds: null,
      contentTypes: ['text', 'ocr', 'formula', 'table', 'figure', 'long-book', 'freshness'],
      counts: {
        items: items.length,
        scenarios: scenarios.length,
        byType,
        byContentType,
        unavailable,
      },
    },
    items,
    scenarios,
  };
}

function makeTempRoot() {
  return mkdtempSync(join(tmpdir(), 'touchstone-holdout-test-'));
}

test('holdout live 语料根解析兼容样本根、corpus 目录与纯 Markdown 目录', () => {
  const root = makeTempRoot();
  try {
    mkdirSync(join(root, 'corpus'), { recursive: true });
    writeFileSync(join(root, 'corpus', 'manifest.json'), JSON.stringify({ entries: [] }));
    assert.equal(resolveCorpusRoot(root), root);
    assert.equal(resolveCorpusRoot(join(root, 'corpus')), root);
    const raw = join(root, 'raw');
    mkdirSync(raw);
    assert.equal(resolveCorpusRoot(raw), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('合法 holdout 结构通过校验；冻结标记、阈值、重复 id、缺 evidence 与计数不符均失败', () => {
  const valid = makeGold();
  assert.equal(validateHoldout(valid, { checkContent: false }).ok, true);

  const cases = [
    ['冻结标记', { meta: { ...valid.meta, frozen: false } }],
    ['禁调参标记', { meta: { ...valid.meta, notForTuning: false } }],
    ['非空阈值', { meta: { ...valid.meta, thresholds: { accuracy: 0.9 } } }],
    ['重复 id', makeGold({ items: [makeItem(), makeItem()] })],
    ['未知内容类型', makeGold({ items: [makeItem({ contentType: 'audio' })] })],
    ['缺 evidence', makeGold({ items: [makeItem({ evidence: [] })] })],
    ['缺 answer_keys', makeGold({ items: [makeItem({ answer_keys: [] })] })],
    [
      '拒答题缺 neg_keys',
      makeGold({ items: [makeItem({ type: 'refuse', keys: [], neg_keys: [] })] }),
    ],
    [
      'corpus-missing 非空 doc',
      makeGold({
        items: [
          makeItem({
            contentType: 'ocr',
            availability: 'corpus-missing',
            availabilityReason: '无 OCR',
            doc: ['still.md'],
          }),
        ],
      }),
    ],
  ];
  for (const [label, gold] of cases) {
    const result = validateHoldout(gold, { checkContent: false });
    assert.equal(result.ok, false, `${label} 应失败`);
  }

  const badCounts = makeGold();
  badCounts.meta.counts.items = 99;
  assert.equal(validateHoldout(badCounts, { checkContent: false }).ok, false);
});

test('语料存在时校验证据引文与答案键；bait 否定标记可不在原文', () => {
  const root = makeTempRoot();
  try {
    mkdirSync(join(root, 'corpus'), { recursive: true });
    writeFileSync(join(root, 'corpus/manifest.json'), JSON.stringify({ entries: [] }));
    const gold = makeGold({
      items: [
        makeItem({
          id: 'H-01',
          answer_keys: [['答案']],
          evidence: [{ doc: 'doc.md', quote: '答案在文中' }],
        }),
        makeItem({
          id: 'H-02',
          type: 'bait',
          answer_keys: [['错误', '不正确'], ['答案']],
          evidence: [{ doc: 'doc.md', quote: '答案在文中' }],
        }),
      ],
    });
    // 手工把语料注入临时 sample root：写入 kb 文件并补 manifest。
    writeFileSync(
      join(root, 'corpus/kb-doc.json'),
      JSON.stringify({ pageContent: '这是答案在文中的内容' }),
    );
    writeFileSync(
      join(root, 'corpus/manifest.json'),
      JSON.stringify({
        entries: [
          {
            sampleId: 'sample-1',
            corpusFile: 'corpus/kb-doc.json',
            docId: 'doc',
            review: { published: true },
          },
        ],
      }),
    );
    const ok = validateHoldout(gold, { sampleRoot: root, checkContent: true });
    assert.equal(ok.ok, true, ok.problems.join('; '));

    gold.items[0].evidence[0].quote = '不存在的引文';
    const bad = validateHoldout(gold, { sampleRoot: root, checkContent: true });
    assert.equal(bad.ok, false);
    assert.ok(bad.problems.some((problem) => problem.includes('引文不在')));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('场景编辑离线校验：替换/插入可应用且 mustContain 生效', () => {
  const root = makeTempRoot();
  try {
    mkdirSync(join(root, 'corpus'), { recursive: true });
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'corpus/kb-doc.json'), JSON.stringify({ pageContent: '答案在文中' }));
    writeFileSync(
      join(root, 'corpus/manifest.json'),
      JSON.stringify({
        entries: [
          {
            sampleId: 'sample-1',
            corpusFile: 'corpus/kb-doc.json',
            docId: 'doc',
            review: { published: true },
          },
        ],
      }),
    );
    writeFileSync(join(root, 'src/doc.md'), '旧值 5 分钟\n\n结束\n');
    const scenario = {
      id: 'H-FR-01',
      contentType: 'freshness',
      sourceSample: 'freshness-1',
      doc: ['doc.md'],
      sourceFile: 'src/doc.md',
      edits: [
        { kind: 'replace', oldText: '旧值 5 分钟', newText: '新值 10 分钟' },
        { kind: 'insert-before', anchorText: '结束', newText: '新增段落' },
      ],
      qaBefore: [{ q: '多久？', a: '5 分钟' }],
      qaAfter: [{ q: '多久？', a: '10 分钟' }],
      evaluation: { mustContain: ['10 分钟', '新增段落'] },
    };
    const gold = makeGold({ scenarios: [scenario] });
    const ok = validateHoldout(gold, { sampleRoot: root, checkContent: true });
    assert.equal(ok.ok, true, ok.problems.join('; '));

    scenario.edits[0].oldText = '不存在的锚点';
    const bad = validateHoldout(gold, { sampleRoot: root, checkContent: true });
    assert.equal(bad.ok, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('冻结锁：本机题集存在时与锁一致，篡改哈希会失败；dev 金样哈希被固定', () => {
  const lock = JSON.parse(readFileSync(LOCK_PATH, 'utf8'));
  assert.equal(lock.frozen, true);
  assert.equal(lock.notForTuning, true);
  assert.equal(lock.holdout.items, 60);
  assert.equal(lock.holdout.scenarios, 3);
  assert.equal(lock.corpus.docs, 12);
  assert.ok(lock.devGold.sha256);
  assert.equal(checkFreeze({ lockPath: LOCK_PATH }).ok, true);

  const root = makeTempRoot();
  try {
    const holdoutPath = join(root, 'holdout-v1.json');
    const gold = makeGold();
    writeFileSync(holdoutPath, JSON.stringify(gold));
    const tempLock = {
      frozen: true,
      notForTuning: true,
      holdout: {
        path: holdoutPath,
        sha256: 'deadbeef',
        bytes: readFileSync(holdoutPath).length,
        items: 1,
        scenarios: 0,
        counts: gold.meta.counts,
      },
      corpus: { docs: 0, chars: 0, files: [] },
      samples: {},
    };
    const lockPath = join(root, 'lock.json');
    writeFileSync(lockPath, JSON.stringify(tempLock));
    const result = checkFreeze({
      lockPath,
      sampleRoot: join(root, 'missing'),
      checkDevGold: false,
    });
    assert.equal(result.ok, false);
    assert.ok(result.problems.some((problem) => problem.includes('sha256')));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('本机真实 holdout 若存在则通过完整内容校验且题量/分型/内容类型达标', () => {
  const holdoutPath = join(LOCAL_SAMPLE_ROOT, 'holdout-v1.json');
  let exists = true;
  try {
    readFileSync(holdoutPath);
  } catch {
    exists = false;
  }
  if (!exists) return; // CI 无本机样本时不强制内容校验；锁结构与合成用例已覆盖。
  const gold = JSON.parse(readFileSync(holdoutPath, 'utf8'));
  const result = validateHoldout(gold, { sampleRoot: LOCAL_SAMPLE_ROOT, checkContent: true });
  assert.equal(result.ok, true, result.problems.join('; '));
  assert.equal(gold.items.length, 60);
  assert.equal(gold.scenarios.length, 3);
  assert.deepEqual(gold.meta.counts.byType, { fact: 30, multi: 12, bait: 8, refuse: 10 });
  assert.deepEqual(gold.meta.counts.byContentType, {
    'long-book': 12,
    text: 12,
    formula: 10,
    table: 10,
    figure: 8,
    ocr: 8,
  });
  assert.ok(gold.scenarios.every((scenario) => scenario.contentType === 'freshness'));
});

test('CER：相同为 0，替换/插入/删除按字符级计算，空期望返回 null', () => {
  assert.equal(computeCer('abc', 'abc'), 0);
  assert.equal(computeCer('abcd', 'abxd'), 0.25);
  assert.equal(computeCer('abcd', 'abcde'), 0.25);
  assert.equal(computeCer('abcd', 'abc'), 0.25);
  assert.equal(computeCer('', 'abc'), null);
});

test('导入保真指标：从临时样本目录计算表格/公式/图注与 OCR CER', () => {
  const root = makeTempRoot();
  try {
    mkdirSync(join(root, 'corpus'), { recursive: true });
    mkdirSync(join(root, 'expected'), { recursive: true });
    const corpus = {
      'formula-cryptography-notes': '公式 $a+b$ 已保留',
      'figure-caict-computing-2026': '图 1 示例图 来源：中国信息通信研究院',
      'table-cda-talent-2026': '| 维度 | 指标 |\n| --- | --- |\n| 技术 | 工程能力 |',
      'ocr-ccid-2026': '识别文本',
    };
    const manifest = {
      entries: Object.entries(corpus).map(([sampleId], index) => ({
        sampleId,
        corpusFile: `corpus/kb-${index}.json`,
        docId: `kb-${index}`,
        review: { published: true },
      })),
    };
    for (const [index, [, text]] of Object.entries(corpus).entries()) {
      writeFileSync(join(root, `corpus/kb-${index}.json`), JSON.stringify({ pageContent: text }));
    }
    writeFileSync(join(root, 'corpus/manifest.json'), JSON.stringify(manifest));
    writeFileSync(
      join(root, 'expected/formula-cryptography-notes.json'),
      JSON.stringify({ formulas: [{ latex: '$a+b$' }, { latex: '$c$' }] }),
    );
    writeFileSync(
      join(root, 'expected/figure-caict-computing-2026.json'),
      JSON.stringify({
        figures: [{ caption: '图 1 示例图', source: '中国信息通信研究院' }],
      }),
    );
    writeFileSync(
      join(root, 'expected/table-cda-talent-2026.md'),
      '| 维度 | 指标 |\n| --- | --- |\n| 技术 | 工程能力 |\n',
    );
    writeFileSync(join(root, 'expected/ocr-ccid-2026.md'), '识别文本');
    const metrics = computeImportMetrics(root);
    assert.equal(metrics.available, true);
    assert.equal(metrics.metrics.formulaFidelity.value, 0.5);
    assert.equal(metrics.metrics.figureCaptionFidelity.value, 1);
    assert.equal(metrics.metrics.tableFidelity.value, 1);
    assert.equal(metrics.metrics.ocrCer.value, 0);
    assert.equal(computeImportMetrics(join(root, 'missing')).available, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('单轮汇总按内容类型拆分准确率、引用、拒答与延迟；corpus-missing 单列', () => {
  const gold = makeGold({
    items: [
      makeItem({
        id: 'H-01',
        contentType: 'text',
        answer_keys: [['答案']],
        evidence: [{ doc: 'doc.md', quote: '答案' }],
      }),
      makeItem({
        id: 'H-02',
        contentType: 'table',
        type: 'refuse',
        doc: [],
        keys: [],
        neg_keys: ['不存在的表'],
        evidence: undefined,
      }),
      makeItem({
        id: 'H-03',
        contentType: 'ocr',
        availability: 'corpus-missing',
        availabilityReason: '无 OCR',
        doc: [],
        evidence: [{ doc: 'expected/ocr.md', quote: '识别' }],
      }),
    ],
  });
  const responses = {
    'H-01': {
      answer: '答案是答案',
      citations: [{ doc: 'doc.md', chunk_id: 'c1', text: '答案' }],
      abstained: false,
      elapsedMs: 100,
    },
    'H-02': { answer: '未提及相关内容。', citations: [], abstained: true, elapsedMs: 200 },
  };
  const summary = summarizeRun(gold, responses);
  assert.equal(summary.items, 2);
  assert.equal(summary.unavailable, 1);
  assert.equal(summary.accuracy, 1);
  assert.equal(summary.citationHitRate, 1);
  assert.equal(summary.citationSupportRate, 1);
  assert.equal(summary.refuseAccuracy, 1);
  assert.equal(summary.byContentType.text.accuracy, 1);
  assert.equal(summary.byContentType.table.accuracy, 1);
  assert.equal(summary.byContentType.ocr.unavailable, 1);
  assert.equal(summary.byContentType.text.latency.p50, 100);
});

test('多轮汇总取最差准确率与平均、识别不稳定题；不足 3 轮标记 insufficient-runs', () => {
  const gold = makeGold({
    items: [
      makeItem({
        id: 'H-01',
        answer_keys: [['答案']],
        evidence: [{ doc: 'doc.md', quote: '答案' }],
      }),
    ],
  });
  const rows = [
    {
      run: 1,
      id: 'H-01',
      answer: '答案',
      citations: [{ doc: 'doc.md', chunk_id: 'c1', text: '答案' }],
      elapsedMs: 10,
    },
    {
      run: 2,
      id: 'H-01',
      answer: '无关',
      citations: [],
      elapsedMs: 20,
    },
  ];
  const two = summarizeHoldout(gold, rows, { minRuns: 3 });
  assert.equal(two.stability.status, 'insufficient-runs');
  assert.equal(two.summary.accuracy, 0);
  assert.equal(two.summary.meanAccuracy, 0.5);
  assert.deepEqual(two.stability.unstable, ['H-01']);
  assert.equal(two.summary.items, 1);

  const three = summarizeHoldout(
    gold,
    [...rows, { run: 3, id: 'H-01', answer: '答案', citations: [], elapsedMs: 30 }],
    { minRuns: 3 },
  );
  assert.equal(three.stability.runs, 3);
  assert.equal(three.summary.accuracy, 0);
});

test('历史 JSONL 校验：合法行通过，非法 JSON/缺 commit 的 recorded/未知 status 失败', () => {
  assert.deepEqual(
    validateHistory([
      JSON.stringify({ at: '2027-01-02T00:00:00Z', tag: 'baseline', status: 'not_run' }),
      JSON.stringify({
        at: '2027-01-02T00:00:00Z',
        tag: 'baseline',
        status: 'recorded',
        commit: 'abc1234',
      }),
    ]),
    [],
  );
  assert.ok(validateHistory(['not json']).length === 1);
  assert.ok(
    validateHistory([JSON.stringify({ at: 'x', tag: 't', status: 'recorded', commit: null })])
      .length > 0,
  );
  assert.ok(validateHistory([JSON.stringify({ at: 'x', tag: 't', status: 'unknown' })]).length > 0);
});

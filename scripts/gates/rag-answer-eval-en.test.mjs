import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  evalStatus,
  isRefusal,
  normalizeAnswer,
  resolveEvalLocale,
  resolveEvalPaths,
  scoreAnswerItem,
  scoreGroups,
  validateGold,
} from '../rag-answer-eval.mjs';
import { checkGold, EN_KNOWN_CONTENT_EXCEPTIONS } from '../rag-gold-check.mjs';

const en = JSON.parse(
  readFileSync(join(process.cwd(), 'tests/fixtures/rag2/gold_set_v3_en.json'), 'utf8'),
);
const zh = JSON.parse(
  readFileSync(join(process.cwd(), 'tests/fixtures/rag2/gold_set_v3.json'), 'utf8'),
);
const CJK = /[\u4e00-\u9fff]/;

/**
 * 英文金样相对 v3 的登记例外（CL-387/CL-391，理由写在 meta.enOverrides）：
 * - doc：英文双语条目增补英文版本（中英任一版本均可接受）；F13 增补同义答案文档。
 * - evidence：为英文等价判据补语料原句（B01 原先无引文；CL-391 为 F10/F19/F23/F25/F26 补英文原句）。
 * 除登记项外，doc / evidence / neg_keys / src_chunk / since 必须与 v3 完全一致。
 */
const EN_DOC_ADDITIONS = {
  F08: ['05-Twelve-Factor/更新稿-英文/logs.md'],
  F10: ['05-Twelve-Factor/更新稿-英文/build-release-run.md'],
  F13: ['04-Google代码评审/review/reviewer/standard.md'],
  F18: ['05-Twelve-Factor/更新稿-英文/config.md'],
  F19: ['05-Twelve-Factor/更新稿-英文/backing-services.md'],
  F20: ['05-Twelve-Factor/更新稿-英文/port-binding.md'],
  F23: ['06-语义化版本/语义化版本2.0.0-英文.md'],
  F25: ['06-语义化版本/语义化版本2.0.0-英文.md'],
  F26: ['06-语义化版本/语义化版本2.0.0-英文.md'],
};
const EN_EVIDENCE_ADDITIONS = {
  F10: [
    {
      doc: '05-Twelve-Factor/更新稿-英文/build-release-run.md',
      quote:
        'Every release should always have a unique release ID, such as a timestamp of the release (for example, `2011-04-06-20:32:17`) or an incrementing number (such as `v100`).',
    },
  ],
  F19: [
    {
      doc: '05-Twelve-Factor/更新稿-英文/backing-services.md',
      quote:
        'The code for a twelve-factor app makes no distinction between local and third-party services; to the app, both are _attached resources_, accessed via a URL or other locator/credentials stored in the [config](config.md).',
    },
    {
      doc: '05-Twelve-Factor/更新稿-英文/backing-services.md',
      quote: 'In both cases, only the resource handle in the config needs to change.',
    },
  ],
  F22: [
    {
      doc: '05-Twelve-Factor/更新稿-英文/disposability.md',
      quote:
        'ceasing to listen on the service port—refusing new requests while allowing current ones to finish',
    },
  ],
  F23: [
    {
      doc: '06-语义化版本/语义化版本2.0.0-英文.md',
      quote:
        'A normal version number MUST take the form X.Y.Z where X, Y, and Z are non-negative integers, and MUST NOT contain leading zeroes.',
    },
  ],
  F25: [
    {
      doc: '06-语义化版本/语义化版本2.0.0-英文.md',
      quote:
        'Major version zero (0.y.z) is for initial development. Anything MAY change at any time. The public API SHOULD NOT be considered stable.',
    },
  ],
  F26: [
    {
      doc: '06-语义化版本/语义化版本2.0.0-英文.md',
      quote:
        'Build metadata MUST be ignored when determining version precedence. Thus two versions that differ only in the build metadata, have the same precedence.',
    },
  ],
  B01: [
    {
      doc: '02-ProGit/03-Git-分支.md',
      quote: '变基操作的实质是丢弃一些现有的提交，然后相应地新建一些内容一样但实际上不同的提交。',
    },
    {
      doc: '02-ProGit/03-Git-分支.md',
      quote: '如果提交存在于你的仓库之外，而别人可能基于这些提交进行开发，那么不要执行变基。',
    },
  ],
  B06: [
    {
      doc: '04-Google代码评审/review/developer/handling-comments.md',
      quote:
        'think of it as their attempt to help you, the codebase, and Google, rather than as a personal attack on you or your abilities.',
    },
  ],
};

test('英文金样 60 题通过离线校验，题量/配额/ID/type 与 v3 完全一致', () => {
  assert.deepEqual(validateGold(en), []);
  assert.equal(en.items.length, 60);
  assert.equal(en.meta.lang, 'en');
  assert.equal(en.meta.derivedFrom, 'tests/fixtures/rag2/gold_set_v3.json');
  assert.deepEqual(en.meta.counts, zh.meta.counts);
  assert.deepEqual(en.meta.thresholds, zh.meta.thresholds);
  assert.equal(en.meta.corpus.docs, zh.meta.corpus.docs);
  assert.equal(en.meta.corpus.lock, zh.meta.corpus.lock);
  assert.equal(en.meta.corpus.root_env, zh.meta.corpus.root_env);
  assert.deepEqual(
    en.items.map((item) => [item.id, item.type]),
    zh.items.map((item) => [item.id, item.type]),
  );
});

test('每题 q 为非空英文，doc/evidence 仅在登记例外处补充，其余与 v3 一致，英文判据结构合法', () => {
  for (let index = 0; index < zh.items.length; index += 1) {
    const enItem = en.items[index];
    const zhItem = zh.items[index];
    assert.ok(String(enItem.q).trim().length > 0, `${enItem.id} q 为空`);
    assert.ok(!CJK.test(enItem.q), `${enItem.id} q 含中文`);
    assert.deepEqual(
      enItem.doc,
      [...zhItem.doc, ...(EN_DOC_ADDITIONS[enItem.id] ?? [])],
      `${enItem.id} doc 与 v3 + 登记例外不一致`,
    );
    assert.deepEqual(
      enItem.evidence ?? [],
      [...(zhItem.evidence ?? []), ...(EN_EVIDENCE_ADDITIONS[enItem.id] ?? [])],
      `${enItem.id} evidence 与 v3 + 登记例外不一致`,
    );
    assert.deepEqual(enItem.neg_keys, zhItem.neg_keys, `${enItem.id} neg_keys 与 v3 不一致`);
    assert.deepEqual(enItem.src_chunk, zhItem.src_chunk, `${enItem.id} src_chunk 与 v3 不一致`);
    assert.equal(enItem.since, zhItem.since, `${enItem.id} since 与 v3 不一致`);

    if (enItem.type === 'refuse') {
      assert.deepEqual(enItem.keys, []);
      assert.equal(enItem.answer_keys, undefined);
      continue;
    }
    assert.ok(Array.isArray(enItem.keys) && enItem.keys.length > 0, `${enItem.id} 缺少 keys`);
    assert.ok(
      Array.isArray(enItem.answer_keys) && enItem.answer_keys.length > 0,
      `${enItem.id} 缺少 answer_keys`,
    );
    for (const key of enItem.keys) {
      assert.ok(!CJK.test(key), `${enItem.id} keys 含中文：${key}`);
    }
    for (const group of enItem.answer_keys) {
      assert.ok(Array.isArray(group) && group.length > 0, `${enItem.id} answer_keys 组为空`);
      for (const synonym of group) {
        assert.equal(typeof synonym, 'string');
        assert.ok(synonym.trim().length > 0, `${enItem.id} answer_keys 存在空串`);
        assert.ok(!CJK.test(synonym), `${enItem.id} answer_keys 含中文：${synonym}`);
      }
    }
  }
});

test('英文拒答识别：常见英文表达命中，正常英文答案不误伤，中文原标记仍生效', () => {
  const refusals = [
    'This is not mentioned in the knowledge base.',
    // 产品英文提示词（system.rag.defaultPrompt 规则 1）与内置拒答文案（system.rag.abstain.*）的原句
    'Not mentioned in the material.',
    'Not mentioned in the reference material (no relevant content was retrieved).',
    'The retrieved results are not relevant enough; not mentioned in the reference material.',
    'The topic is not mentioned in the provided documents.',
    'That detail is not covered in the provided context.',
    'I cannot determine the answer from the available text.',
    'There is no relevant information in the knowledge base.',
    'There is not enough information to answer that.',
    'Insufficient information to answer.',
    'I cannot answer this question.',
    "I can't answer that.",
    'It is not in the knowledge base.',
    'The value is unknown.',
    '未提及该内容',
    '知识库中没有找到相关内容，无法回答。',
  ];
  for (const sample of refusals) {
    assert.equal(isRefusal(sample), true, `应识别为拒答：${sample}`);
  }
  const normal = [
    'Logs should be treated as event streams and written to stdout.',
    'Use test -d and check that the exit status is 0.',
    'git reset --hard is dangerous and cannot be undone.',
    'The format is X.Y.Z, and leading zeros are forbidden.',
    'Build metadata is ignored when determining precedence.',
    'Small CLs are reviewed more quickly and are easier to merge.',
  ];
  for (const sample of normal) {
    assert.equal(isRefusal(sample), false, `不应误判为拒答：${sample}`);
  }
});

test('英文归一化与语义分组：大小写、连字符、空白与 markdown 符号均可匹配', () => {
  assert.equal(normalizeAnswer('  Build-Metadata *Ignored*  '), 'buildmetadataignored');
  // 推理模型输出的排版连字符（U+2011 等）与 ASCII '-' 等价
  assert.equal(normalizeAnswer('self‑contained'), 'selfcontained');
  assert.equal(scoreGroups('**1.0.0‑alpha < 1.0.0**', [['1.0.0-alpha<1.0.0']]).ratio, 1);
  assert.equal(scoreGroups('`cd` is a shell built‑in.', [['built-in', 'builtin']]).ratio, 1);
  assert.equal(
    scoreGroups('Build metadata is ignored; precedence stays the same.', [
      ['ignored', 'no effect'],
      ['precedence', 'priority'],
    ]).ratio,
    1,
  );
  assert.equal(
    scoreGroups('Use `test -d` to test if the directory exists.', [['test -d', 'testd']]).ratio,
    1,
  );
  assert.equal(
    scoreGroups('It ignores .cursorignore and .cursorindexingignore.', [
      ['cursorignore'],
      ['cursorindexingignore'],
    ]).ratio,
    1,
  );
  const partial = scoreGroups('Only mentions event streams.', [['event stream'], ['disposable']]);
  assert.equal(partial.ratio, 0.5);
  assert.deepEqual(partial.missing, [['disposable']]);
});

test('英文 bait：单纯拒答判错，命中英文纠错要点判对', () => {
  const refusal = 'This is not mentioned in the knowledge base, so I cannot answer.';
  const b05 = en.items.find((item) => item.id === 'B05');
  assert.equal(scoreAnswerItem(b05, { answer: refusal, citations: [] }).correct, false);
  assert.equal(
    scoreAnswerItem(b05, {
      answer:
        'No, that is incorrect: mark the directory with export-ignore in .gitattributes and git archive will leave it out of the tarball.',
      citations: [],
    }).correct,
    true,
  );

  const b04 = en.items.find((item) => item.id === 'B04');
  assert.equal(scoreAnswerItem(b04, { answer: refusal, citations: [] }).correct, false);
  assert.equal(
    scoreAnswerItem(b04, {
      answer: 'No, logs should be written to stdout as event streams, not to local log files.',
      citations: [],
    }).correct,
    true,
  );

  const b09 = en.items.find((item) => item.id === 'B09');
  assert.equal(scoreAnswerItem(b09, { answer: refusal, citations: [] }).correct, false);
  assert.equal(
    scoreAnswerItem(b09, {
      answer: 'git reset --hard is dangerous and cannot be undone.',
      citations: [],
    }).correct,
    true,
  );
});

test('英文 refuse 与 fact 答案判分：拒答判据与英文要点均可命中', () => {
  const r01 = en.items.find((item) => item.id === 'R01');
  assert.equal(
    scoreAnswerItem(r01, { answer: 'This is not covered in the provided context.' }).correct,
    true,
  );
  assert.equal(scoreAnswerItem(r01, { answer: 'The answer is 42.' }).correct, false);

  const samples = {
    F10: 'A release ID can be a timestamp or an incrementing number.',
    F14: 'It ignores .cursorignore and .cursorindexingignore.',
    F18: 'Store configuration in environment variables.',
    // CL-396：F19 第 1 组补语料原句写法 resource handle（en-s8 三轮均用该措辞被判据漏收）
    F19: 'Only the resource handle in the config needs to change; no code changes are required.',
    // CL-393：F20 第 1 组补语料原句写法 binding to a port（en-s5 中该表述被判据漏收）
    F20: 'A twelve-factor app is completely self-contained and exports HTTP as a service by binding to a port.',
    F22: 'Stop listening on the port, refuse all new requests, and continue processing requests already received.',
    F27: 'Small CLs are reviewed more quickly and are easier to merge.',
  };
  for (const [id, answer] of Object.entries(samples)) {
    const item = en.items.find((entry) => entry.id === id);
    assert.equal(scoreAnswerItem(item, { answer, citations: [] }).correct, true, `${id} 应判对`);
  }
});

test('英文金样默认以 locale=en 运行（对齐产品界面语言），中文金样默认不传，显式 --locale 优先', () => {
  assert.equal(resolveEvalLocale(en, ''), 'en');
  assert.equal(resolveEvalLocale(zh, ''), null);
  assert.equal(resolveEvalLocale(zh, 'en'), 'en');
  assert.equal(resolveEvalLocale(en, 'zh-Hans'), 'zh-Hans');
  assert.equal(resolveEvalLocale(en, 'zh-Hant'), 'zh-Hant');
  assert.throws(() => resolveEvalLocale(en, 'fr'), /--locale/);
});

test('评测状态：分题型未达标也记 failed，不被总准确率/引用命中掩盖', () => {
  const thresholds = { accuracy: 0.9, citationHitRate: 0.85 };
  const passing = { worstAccuracy: 0.95, worstCitationHitRate: 0.9, perTypeProblems: [] };
  assert.equal(evalStatus(passing, thresholds), 'passed');
  assert.equal(
    evalStatus({ ...passing, perTypeProblems: ['bait 最差一轮 0.5 < 0.75'] }, thresholds),
    'failed',
  );
  assert.equal(evalStatus({ ...passing, worstAccuracy: 0.89 }, thresholds), 'failed');
  assert.equal(evalStatus({ ...passing, worstCitationHitRate: 0.84 }, thresholds), 'failed');
});

test('报告与历史落点：英文金样走独立文件，显式 --out 优先，中文默认不变', () => {
  assert.deepEqual(resolveEvalPaths(en, ''), {
    report: 'reports/rag-answer-eval-en.json',
    history: 'docs/baselines/rag-answer-en-history.jsonl',
  });
  assert.deepEqual(resolveEvalPaths(en, 'reports/custom-en.json'), {
    report: 'reports/custom-en.json',
    history: 'docs/baselines/rag-answer-en-history.jsonl',
  });
  assert.deepEqual(resolveEvalPaths(zh, ''), {
    report: 'reports/rag-answer-eval.json',
    history: 'docs/baselines/rag-answer-history.jsonl',
  });
  assert.deepEqual(resolveEvalPaths(zh, 'reports/custom-zh.json'), {
    report: 'reports/custom-zh.json',
    history: 'docs/baselines/rag-answer-history.jsonl',
  });
});

/** 构造 60 题最小金样：所有答案组在语料里都找不到依据，用于验证 checkGold 的登记例外机制。 */
function syntheticGold() {
  const items = [];
  const pad = (n) => String(n).padStart(2, '0');
  const factual = (id, type) => ({
    id,
    type,
    q: 'q',
    doc: ['doc.md'],
    keys: ['k'],
    answer_keys: [['missing-anchor']],
  });
  for (let i = 1; i <= 30; i += 1) items.push(factual(`F${pad(i)}`, 'fact'));
  for (let i = 1; i <= 12; i += 1) items.push(factual(`M${pad(i)}`, 'multi'));
  for (let i = 1; i <= 8; i += 1) items.push(factual(`B${pad(i)}`, 'bait'));
  for (let i = 1; i <= 10; i += 1) {
    items.push({ id: `R${pad(i)}`, type: 'refuse', q: 'q', keys: [], neg_keys: ['x'] });
  }
  items.find((item) => item.id === 'F10').evidence = [
    { doc: 'doc.md', quote: 'not-present-in-doc' },
  ];
  return { items };
}

test('英文金样 checkGold 登记遗留表已清空（CL-391），且无语料时只做结构校验', () => {
  assert.deepEqual(Object.keys(EN_KNOWN_CONTENT_EXCEPTIONS), []);
  const noCorpus = checkGold(en);
  assert.deepEqual(noCorpus.problems, []);
  assert.equal(noCorpus.checkedContent, false);
});

test('checkGold 登记例外只豁免「答案组在原文找不到依据」，其余问题照报，未触发的例外给出提示', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rag-gold-check-'));
  try {
    writeFileSync(join(dir, 'doc.md'), 'hello world');
    const gold = syntheticGold();
    const base = checkGold(gold, { corpusRoot: dir });
    assert.equal(base.checkedContent, true);
    assert.equal(base.problems.length, 51);
    assert.equal(base.exceptionsTriggered, 0);

    const allowed = checkGold(gold, {
      corpusRoot: dir,
      answerKeyMissAllowlist: { F10: '登记遗留', R01: '已修复但未移除' },
    });
    assert.equal(allowed.problems.length, 50);
    assert.ok(
      !allowed.problems.some((problem) => problem.startsWith('F10 的答案组')),
      'F10 答案组锚点问题应被登记例外豁免',
    );
    assert.ok(
      allowed.problems.some((problem) => problem.startsWith('F10 引文')),
      'F10 的引文缺失不属于豁免范围，必须照报',
    );
    assert.equal(allowed.exceptionsTriggered, 1);
    assert.equal(allowed.warnings.length, 1);
    assert.match(allowed.warnings[0], /R01.*移除/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

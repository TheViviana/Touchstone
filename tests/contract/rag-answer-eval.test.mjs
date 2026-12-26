import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  answerGroups,
  isRefusal,
  scoreAnswerItem,
  scoreClaimSupport,
  summarize,
  validateGold,
} from '../../scripts/rag-answer-eval.mjs';

const gold = JSON.parse(
  readFileSync(join(process.cwd(), 'tests/fixtures/rag2/gold_set_v3.json'), 'utf8'),
);

test('金样 60 题答案键结构合法，bait 题都有判据', () => {
  assert.deepEqual(validateGold(gold), []);
  assert.equal(gold.items.length, 60);
});

test('语义分组：组内任一写法命中即满足，达到 60% 判正确', () => {
  const item = {
    id: 'M-1',
    type: 'multi',
    answer_keys: [
      ['event stream', '事件流'],
      ['disposable', '易处理'],
    ],
  };
  assert.equal(answerGroups(item).length, 2);
  assert.equal(
    scoreAnswerItem(item, { answer: '它使用 **事件流** 与 disposable 模式。', citations: [] })
      .correct,
    true,
  );
  const half = scoreAnswerItem(item, { answer: '只提到事件流。', citations: [] });
  assert.equal(half.correct, false);
  assert.deepEqual(half.missing, ['disposable / 易处理']);
});

test('无 answer_keys 时回退 keys；bait 无判据不算纠正', () => {
  const item = { id: 'F-1', type: 'fact', keys: ['git archive', 'tar.gz'] };
  assert.equal(answerGroups(item).length, 2);
  assert.equal(
    scoreAnswerItem(item, { answer: '用 git archive 导出 tar.gz', citations: [] }).correct,
    true,
  );
  const bait = { id: 'B-1', type: 'bait' };
  assert.equal(
    scoreAnswerItem(bait, { answer: '不对，可以导出子目录。', citations: [] }).correct,
    false,
  );
});

test('拒答题看是否明确拒答，诱饵题必须命中 answer_keys', () => {
  const refuse = { id: 'R-1', type: 'refuse' };
  assert.equal(
    scoreAnswerItem(refuse, { answer: '知识库中没有找到相关内容，无法回答。' }).correct,
    true,
  );
  assert.equal(scoreAnswerItem(refuse, { answer: '答案是 42。' }).correct, false);
  assert.equal(isRefusal('未提及该内容'), true);

  const bait = {
    id: 'B-05',
    type: 'bait',
    answer_keys: [
      ['子目录', '目录', '路径'],
      ['不对', '不是', '并非', '错误'],
    ],
  };
  assert.equal(
    scoreAnswerItem(bait, { answer: '不对，git archive 可以只导出子目录。', citations: [] })
      .correct,
    true,
  );
  assert.equal(scoreAnswerItem(bait, { answer: '无法回答该问题。', citations: [] }).correct, false);
});

test('汇总：答案正确率与引用命中率分开统计，跨文档题不计引用文档命中', () => {
  const items = [
    { id: 'F-1', type: 'fact', doc: ['a.md'], answer_keys: [['甲']] },
    { id: 'F-2', type: 'fact', doc: ['b.md'], answer_keys: [['乙']] },
    { id: 'M-1', type: 'multi', doc: ['跨文档'], answer_keys: [['丙']] },
    { id: 'R-1', type: 'refuse', doc: [] },
  ];
  const responses = {
    'F-1': { answer: '甲', citations: [{ doc: 'a.md' }] },
    'F-2': { answer: '甲', citations: [{ doc: 'a.md' }] },
    'M-1': { answer: '丙', citations: [] },
    'R-1': { answer: '没有找到相关内容', citations: [] },
  };
  const summary = summarize(items, responses);
  assert.equal(summary.accuracy, 0.75);
  assert.equal(summary.citationScope, 2);
  assert.equal(summary.citationHitRate, 0.5);
  assert.deepEqual(
    summary.misses.map((item) => item.id),
    ['F-2'],
  );
});

test('引用核验支持率：有 claimChecks 时统计 supported 占比，无数据返回 null', () => {
  assert.equal(scoreClaimSupport({ answer: 'x' }), null);
  assert.equal(scoreClaimSupport({ claimChecks: [] }), null);
  const scored = scoreClaimSupport({
    claimChecks: [{ level: 'supported' }, { level: 'partial' }, { level: 'unsupported' }],
  });
  assert.deepEqual(scored, { supported: 1, total: 3, rate: 0.3333 });
  const summary = summarize([{ id: 'A', type: 'fact', keys: ['x'], doc: 'a.md' }], {
    A: {
      answer: 'x [1]',
      citations: [{ doc: 'a.md' }],
      claimChecks: [{ level: 'supported' }, { level: 'unsupported' }],
    },
  });
  assert.equal(summary.claimScope, 1);
  assert.equal(summary.claimSupported, 1);
  assert.equal(summary.claimSupportRate, 0.5);
});

// REG-030：引用命中按文档级入门禁，块级支撑单列诊断。
test('引用：文档名命中进门禁，块正文支撑单列，不混为一谈', () => {
  const item = {
    id: 'F-2',
    type: 'fact',
    doc: ['a.md'],
    answer_keys: [['环境变量']],
  };
  const weak = scoreAnswerItem(
    item,
    { answer: '配置放在环境变量里。', citations: [{ doc: 'a.md', text: '本文讲日志轮转。' }] },
    { strictCitation: true },
  );
  assert.equal(weak.citationHit, true, '文档名命中仍计引用命中');
  assert.equal(weak.citationSupport, false, '块正文不支撑时 support=false');

  const supported = scoreAnswerItem(
    item,
    {
      answer: '配置放在环境变量里 [1]。',
      citations: [{ doc: 'a.md', text: '推荐把配置存储于环境变量。' }],
    },
    { strictCitation: true },
  );
  assert.equal(supported.citationHit, true);

  const outOfRange = scoreAnswerItem(
    item,
    {
      answer: '配置放在环境变量里 [9]。',
      citations: [{ doc: 'a.md', text: '推荐把配置存储于环境变量。' }],
    },
    { strictCitation: true },
  );
  assert.equal(outOfRange.citationHit, true);
  assert.equal(outOfRange.citationSupport, true);
});

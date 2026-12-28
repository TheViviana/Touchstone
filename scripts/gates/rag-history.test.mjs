import assert from 'node:assert/strict';
import test from 'node:test';
import {
  answerHistoryEntry,
  answerReleaseVerdict,
  goldCounts,
  goldHistoryConsistency,
  historyEntry,
  latestPassed,
  releaseVerdict,
  waiverComplete,
  waiverStatus,
} from './rag-history.mjs';

test('RAG 历史行按阈值自动标记 passed / failed', () => {
  const base = {
    at: '2026-12-22T00:00:00Z',
    items: 31,
    scoreable: 23,
    threshold: 0.95,
    misses: [],
  };
  assert.equal(historyEntry({ ...base, retCov: 0.96 }).status, 'passed');
  assert.equal(historyEntry({ ...base, retCov: 0.5, misses: ['F08'] }).status, 'failed');
});

test('release-check 只取最近一次通过，失败行不占据最近一次', () => {
  const rows = [
    historyEntry({ at: 't0', retCov: 0.96, items: 31, scoreable: 23, threshold: 0.95, misses: [] }),
    historyEntry({
      at: 't1',
      retCov: 0.5,
      items: 31,
      scoreable: 23,
      threshold: 0.95,
      misses: ['F08'],
    }),
  ];
  assert.equal(rows.at(-1).status, 'failed');
  assert.equal(latestPassed(rows)?.at, 't0');
});

test('无 status 的旧行按 retCov 判定；全失败时返回 null', () => {
  assert.equal(latestPassed([{ at: 'legacy', retCov: 0.96, threshold: 0.95 }])?.at, 'legacy');
  assert.equal(latestPassed([{ at: 'legacy', retCov: 0.5, threshold: 0.95 }]), null);
  assert.equal(latestPassed([]), null);
});

test('旧格式历史中有较早通过、最新记录低于阈值时仍阻断发布', () => {
  const verdict = releaseVerdict([
    { at: 'legacy-pass', retCov: 0.96, threshold: 0.95 },
    { at: 'legacy-fail', retCov: 0.5, threshold: 0.95, misses: ['F08'] },
  ]);
  assert.equal(verdict.passed?.at, 'legacy-pass');
  assert.equal(verdict.problems.length, 1);
  assert.match(verdict.problems[0], /status=failed/);
});

test('最新一条失败且无豁免时阻断发布', () => {
  const rows = [
    historyEntry({ at: 't0', retCov: 0.96, items: 31, scoreable: 23, threshold: 0.95, misses: [] }),
    historyEntry({
      at: 't1',
      retCov: 0.5,
      items: 31,
      scoreable: 23,
      threshold: 0.95,
      misses: ['F08'],
    }),
  ];
  const verdict = releaseVerdict(rows);
  assert.equal(verdict.waived.length, 0);
  assert.equal(verdict.problems.length, 1);
  assert.match(verdict.problems[0], /未达标/);
});

const NOW = new Date('2026-12-22T12:00:00+08:00');

function failedRow(extra = {}) {
  return {
    ...historyEntry({
      at: 't1',
      retCov: 0.5,
      items: 31,
      scoreable: 23,
      threshold: 0.95,
      misses: [],
    }),
    ...extra,
  };
}

test('最新一条失败但豁免五字段齐全且未过期时放行并高亮', () => {
  const rows = [
    historyEntry({ at: 't0', retCov: 0.96, items: 31, scoreable: 23, threshold: 0.95, misses: [] }),
    failedRow({
      waived: true,
      waivedReason: '8010 未启动',
      waivedAt: '2026-12-22T10:00:00+08:00',
      waivedUntil: '2026-12-29T10:00:00+08:00',
      waivedBy: 'zero',
    }),
  ];
  const verdict = releaseVerdict(rows, { now: NOW });
  assert.equal(verdict.problems.length, 0);
  assert.equal(verdict.waived.length, 1);
  assert.equal(
    waiverComplete({
      waived: true,
      waivedReason: 'x',
      waivedAt: 'y',
      waivedUntil: '2026-12-29T10:00:00+08:00',
      waivedBy: 'zero',
    }),
    true,
  );
  assert.equal(
    waiverComplete({
      waived: true,
      waivedReason: 'x',
      waivedAt: 'y',
      waivedUntil: '2026-12-29T10:00:00+08:00',
    }),
    false,
  );
});

test('旧格式失败记录使用有效豁免时，回报仍标记为 failed', () => {
  const verdict = releaseVerdict(
    [
      {
        at: 'legacy-fail',
        retCov: 0.5,
        threshold: 0.95,
        misses: ['F08'],
        waived: true,
        waivedReason: '旧桥维护后复测',
        waivedAt: '2026-12-22T10:00:00+08:00',
        waivedUntil: '2026-12-29T10:00:00+08:00',
        waivedBy: 'zero',
      },
    ],
    { now: NOW },
  );
  assert.equal(verdict.problems.length, 0);
  assert.equal(verdict.waived[0]?.status, 'failed');
});

test('发布证据必须来自默认引擎：external 旧通过不能为 builtin 背书', () => {
  const external = [
    { at: 'old', retCov: 0.97, threshold: 0.95, status: 'passed', engine: 'external' },
  ];
  const builtin = [
    { at: 'new', retCov: 0.97, threshold: 0.95, status: 'passed', engine: 'builtin' },
  ];

  const daily = releaseVerdict(external, { now: NOW, expectedEngine: 'builtin' });
  assert.deepEqual(daily.problems, []);
  assert.equal(daily.warnings.length, 1);
  assert.match(daily.warnings[0], /external 引擎/);

  const release = releaseVerdict(external, {
    now: NOW,
    final: true,
    expectedEngine: 'builtin',
  });
  assert.match(release.problems[0], /需用 builtin 重新跑 live 回归/);

  assert.deepEqual(
    releaseVerdict(builtin, { now: NOW, final: true, expectedEngine: 'builtin' }).problems,
    [],
  );

  // 旧记录没有 engine 字段按 external 处理。
  const legacy = [{ at: 'legacy', retCov: 0.97, threshold: 0.95, status: 'passed' }];
  assert.equal(releaseVerdict(legacy, { now: NOW, expectedEngine: 'builtin' }).warnings.length, 1);
});

test('历史行写入引擎与提交号，便于引擎或代码变更后追溯', () => {
  const base = {
    at: '2026-12-22T00:00:00Z',
    retCov: 0.96,
    items: 31,
    scoreable: 23,
    threshold: 0.95,
    misses: [],
  };
  assert.deepEqual(historyEntry({ ...base, engine: 'builtin', commit: 'abc1234' }), {
    ...base,
    engine: 'builtin',
    commit: 'abc1234',
    status: 'passed',
  });
  assert.equal('engine' in historyEntry(base), false);
});

test('豁免过期后自动阻断', () => {
  const rows = [
    historyEntry({ at: 't0', retCov: 0.96, items: 31, scoreable: 23, threshold: 0.95, misses: [] }),
    failedRow({
      waived: true,
      waivedReason: '8010 未启动',
      waivedAt: '2026-12-20T10:00:00+08:00',
      waivedUntil: '2026-12-21T10:00:00+08:00',
      waivedBy: 'zero',
    }),
  ];
  assert.equal(waiverStatus(rows[1], NOW), 'expired');
  const verdict = releaseVerdict(rows, { now: NOW });
  assert.equal(verdict.waived.length, 0);
  assert.equal(verdict.problems.length, 1);
  assert.match(verdict.problems[0], /已于 2026-12-21T10:00:00\+08:00 过期/);
});

test('waivedUntil 无法解析时阻断', () => {
  const rows = [
    failedRow({
      waived: true,
      waivedReason: 'x',
      waivedAt: 'y',
      waivedUntil: 'not-a-date',
      waivedBy: 'zero',
    }),
  ];
  assert.equal(waiverStatus(rows[0], NOW), 'invalid-date');
  assert.match(releaseVerdict(rows, { now: NOW }).problems[0], /无法解析/);
});

test('豁免缺字段仍视为未豁免并阻断', () => {
  const rows = [
    {
      ...historyEntry({
        at: 't1',
        retCov: 0.5,
        items: 31,
        scoreable: 23,
        threshold: 0.95,
        misses: [],
      }),
      waived: true,
    },
  ];
  assert.equal(releaseVerdict(rows).problems.length, 1);
});

test('答案级评测历史：准确率与引用命中率都达标才 passed，阈值一并落盘', () => {
  const passed = answerHistoryEntry({
    at: 't0',
    items: 31,
    correct: 29,
    accuracy: 0.9355,
    citationHitRate: 0.9,
    accuracyThreshold: 0.8,
    citationThreshold: 0.85,
    misses: ['F08'],
  });
  assert.equal(passed.status, 'passed');
  assert.equal(passed.accuracyThreshold, 0.8);
  assert.equal(passed.citationThreshold, 0.85);

  const lowCitation = answerHistoryEntry({
    at: 't1',
    items: 31,
    correct: 31,
    accuracy: 1,
    citationHitRate: 0.5,
    misses: [],
  });
  assert.equal(lowCitation.status, 'failed');
});

test('答案级评测发布判定：失败无豁免阻断，有有效豁免放行，旧行按默认阈值回放', () => {
  const passedRow = answerHistoryEntry({
    at: 't0',
    items: 31,
    correct: 29,
    accuracy: 0.9355,
    citationHitRate: 0.9,
    misses: [],
  });
  assert.deepEqual(answerReleaseVerdict([passedRow]).problems, []);

  const failedRow = answerHistoryEntry({
    at: 't1',
    items: 31,
    correct: 20,
    accuracy: 0.645,
    citationHitRate: 0.6,
    misses: ['F08'],
  });
  const blocked = answerReleaseVerdict([passedRow, failedRow], { final: true, now: NOW });
  assert.equal(blocked.problems.length, 1);
  assert.match(blocked.problems[0], /答案级评测未达标/);

  const waived = answerReleaseVerdict(
    [
      passedRow,
      {
        ...failedRow,
        waived: true,
        waivedReason: 'bridge 离线待复测',
        waivedAt: '2026-12-22',
        waivedUntil: '2026-12-30',
        waivedBy: 'zero',
      },
    ],
    { final: true, now: NOW },
  );
  assert.deepEqual(waived.problems, []);
  assert.equal(waived.waived.length, 1);

  const legacy = {
    at: 't0',
    items: 31,
    correct: 29,
    accuracy: 0.9355,
    citationHitRate: 0.9,
    misses: [],
  };
  assert.deepEqual(answerReleaseVerdict([legacy]).problems, []);
  assert.equal(answerReleaseVerdict([], { final: true }).problems.length, 1);
});

test('金样题量：items 为总题数，scoreable 只计 fact + multi', () => {
  const gold = {
    items: [
      { type: 'fact' },
      { type: 'fact' },
      { type: 'multi' },
      { type: 'bait' },
      { type: 'refuse' },
    ],
  };
  assert.deepEqual(goldCounts(gold), { items: 5, scoreable: 3 });
  assert.deepEqual(goldCounts({}), { items: 0, scoreable: 0 });
});

test('历史最近 passed 与当前金样题量不一致标记 RAG_HISTORY_STALE', () => {
  const staleRows = [
    historyEntry({
      at: 'v2',
      retCov: 0.9565,
      items: 31,
      scoreable: 23,
      threshold: 0.95,
      misses: [],
    }),
  ];
  const stale = goldHistoryConsistency(staleRows, { items: 60, scoreable: 42 });
  assert.equal(stale.stale, true);
  assert.equal(stale.problems.length, 2);
  assert.match(stale.problems[0], /RAG_HISTORY_STALE/);
  assert.match(stale.problems[0], /items=31.*60/);
  assert.match(stale.problems[1], /scoreable=23.*42/);

  const currentRows = [
    historyEntry({
      at: 'v3',
      retCov: 0.9667,
      items: 60,
      scoreable: 42,
      threshold: 0.95,
      misses: [],
    }),
  ];
  assert.deepEqual(goldHistoryConsistency(currentRows, { items: 60, scoreable: 42 }), {
    stale: false,
    problems: [],
  });
  // 没有通过记录或没有金样时由 releaseVerdict 处理缺证据，不重复报陈旧。
  assert.deepEqual(goldHistoryConsistency([], { items: 60, scoreable: 42 }), {
    stale: false,
    problems: [],
  });
  assert.deepEqual(goldHistoryConsistency(staleRows, { items: 0, scoreable: 0 }), {
    stale: false,
    problems: [],
  });
});

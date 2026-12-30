import { expect, test, vi } from 'vitest';
import type { ClaimJudgePort, SelfCheckMode } from '@ports';
import { createAnswerCheckService } from './answer-check-service';

const clock = { now: () => '2026-12-26T00:00:00.000Z' };
const citations = [
  { doc: '备份.md', text: '每周做一次全量备份', section: '频率' },
  { doc: '恢复.md', text: '每季度恢复演练一次' },
];

function service(mode: SelfCheckMode, judge?: ClaimJudgePort | null, timeoutMs?: number) {
  return createAnswerCheckService({
    ...(judge !== undefined ? { judge } : {}),
    clock,
    mode: () => mode,
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
  });
}

test('advisory：逐句核验并统计，部分支持/未标注引用只提示不阻断', async () => {
  const judge: ClaimJudgePort = {
    judge: vi.fn(async () => [
      { index: 0, verdict: 'supported' as const, reason: '证据一致' },
      { index: 1, verdict: 'partial' as const },
    ]),
  };
  const check = service('advisory', judge);
  expect(check.mode()).toBe('advisory');
  const report = await check.check({
    question: '备份频率？',
    answer: '每周全量备份 [1]。每季度演练 [2]。这是额外说明。',
    citations,
  });
  expect(report).toMatchObject({
    mode: 'advisory',
    failed: false,
    degraded: false,
    checkedAt: '2026-12-26T00:00:00.000Z',
    canAdopt: true,
  });
  expect(report.counts).toEqual({
    total: 3,
    supported: 1,
    partial: 1,
    unsupported: 0,
    uncited: 1,
    unverified: 0,
  });
  expect(judge.judge).toHaveBeenCalledWith({
    question: '备份频率？',
    claims: [
      { index: 0, text: '每周全量备份 [1]。' },
      { index: 1, text: '每季度演练 [2]。' },
    ],
    evidence: [
      { index: 1, doc: '备份.md', section: '频率', text: '每周做一次全量备份' },
      { index: 2, doc: '恢复.md', text: '每季度恢复演练一次' },
    ],
    locale: 'zh-Hans',
  });
});

test('blocking：存在不支持句时 canAdopt=false；全部支持时允许写入', async () => {
  const badJudge = vi.fn(async () => [
    { index: 0, verdict: 'unsupported' as const, reason: '与证据相反' },
    { index: 1, verdict: 'supported' as const },
  ]);
  const bad = service('blocking', { judge: badJudge });
  const failed = await bad.check({
    question: 'q',
    answer: '错误结论 [1]。正确结论 [2]。',
    citations,
  });
  expect(failed.failed).toBe(true);
  expect(failed.canAdopt).toBe(false);
  expect(failed.claims[0]).toMatchObject({ level: 'unsupported', reason: '与证据相反' });

  badJudge.mockResolvedValueOnce([{ index: 0, verdict: 'supported' as const }]);
  const good = await bad.check({
    question: 'q',
    answer: '正确结论 [1]。',
    citations,
  });
  expect(good.failed).toBe(false);
  expect(good.canAdopt).toBe(true);
});

test('没有可核验句子或没有引用时不调用模型', async () => {
  const judge = { judge: vi.fn(async () => []) };
  const check = service('advisory', judge);
  const empty = await check.check({ question: 'q', answer: '', citations: [] });
  expect(empty.counts.total).toBe(0);
  expect(empty.failed).toBe(false);
  expect(empty.degraded).toBe(false);

  const uncited = await check.check({ question: 'q', answer: '没有任何引用的句子。', citations });
  expect(uncited.counts.uncited).toBe(1);
  expect(uncited.degraded).toBe(false);
  expect(judge.judge).not.toHaveBeenCalled();
});

test('降级：缺模型、模型抛错、超时或缺少部分句子结论都标为降级并视为未核验', async () => {
  const missing = await service('advisory', null).check({
    question: 'q',
    answer: '句子 [1]。',
    citations,
  });
  expect(missing).toMatchObject({
    degraded: true,
    degradedReason: '引用核验模型未配置',
    failed: true,
  });
  expect(missing.claims[0]?.level).toBe('unverified');
  expect(missing.canAdopt).toBe(true);
  // blocking 下降级同样禁止写入待验证。
  const blocked = await service('blocking', null).check({
    question: 'q',
    answer: '句子 [1]。',
    citations,
  });
  expect(blocked.canAdopt).toBe(false);

  const throwing = service('advisory', {
    judge: vi.fn(async () => {
      throw new Error('模型挂了');
    }),
  });
  const thrown = await throwing.check({ question: 'q', answer: '句子 [1]。', citations });
  expect(thrown).toMatchObject({ degraded: true, degradedReason: '模型挂了', failed: true });

  const nonError = service('advisory', {
    judge: vi.fn(async () => {
      throw 'raw';
    }),
  });
  expect(
    (await nonError.check({ question: 'q', answer: '句子 [1]。', citations })).degradedReason,
  ).toBe('raw');

  const slow = service('advisory', { judge: () => new Promise(() => undefined) }, 5);
  const timedOut = await slow.check({ question: 'q', answer: '句子 [1]。', citations });
  expect(timedOut.degradedReason).toBe('引用核验超时');

  const partial = service('advisory', {
    judge: vi.fn(async () => [{ index: 0, verdict: 'supported' as const }]),
  });
  const missingVerdict = await partial.check({
    question: 'q',
    answer: '第一句 [1]。第二句 [2]。',
    citations,
  });
  expect(missingVerdict.degraded).toBe(true);
  expect(missingVerdict.degradedReason).toBe('引用核验结果缺少部分句子');
  expect(missingVerdict.counts.supported).toBe(1);
  expect(missingVerdict.counts.unverified).toBe(1);
  expect(missingVerdict.failed).toBe(true);

  const judgeSpy = vi.fn(async () => [{ index: 0, verdict: 'supported' as const }]);
  const signal = new AbortController().signal;
  await service('advisory', { judge: judgeSpy }).check(
    { question: 'q', answer: '句子 [1]。', citations },
    { signal },
  );
  expect(judgeSpy).toHaveBeenCalledWith(expect.objectContaining({ signal }));
});

test('把解析后的 locale 传给引用核验端口，输入 locale 优先于服务依赖默认值', async () => {
  const judge: ClaimJudgePort = {
    judge: vi.fn(async () => [{ index: 0, verdict: 'supported' as const }]),
  };
  await service('advisory', judge).check({
    question: 'q',
    answer: '句子 [1]。',
    citations,
    locale: 'en',
  });
  expect(judge.judge).toHaveBeenLastCalledWith(expect.objectContaining({ locale: 'en' }));

  const byDeps = createAnswerCheckService({
    clock,
    mode: () => 'advisory',
    judge,
    locale: 'zh-Hant',
  });
  await byDeps.check({ question: 'q', answer: '句子 [1]。', citations });
  expect(judge.judge).toHaveBeenLastCalledWith(expect.objectContaining({ locale: 'zh-Hant' }));
  await byDeps.check({ question: 'q', answer: '句子 [1]。', citations, locale: 'en' });
  expect(judge.judge).toHaveBeenLastCalledWith(expect.objectContaining({ locale: 'en' }));
});

test('locale=en 时降级原因按语言输出，输入 locale 优先于服务依赖默认值', async () => {
  const enMissing = await createAnswerCheckService({
    clock,
    mode: () => 'advisory',
    locale: 'en',
  }).check({ question: 'q', answer: '句子 [1]。', citations });
  expect(enMissing.degradedReason).toBe('Citation verification model is not configured');

  const slow = createAnswerCheckService({
    clock,
    mode: () => 'advisory',
    judge: { judge: () => new Promise(() => undefined) },
    timeoutMs: 5,
    locale: 'en',
  });
  expect(
    (await slow.check({ question: 'q', answer: '句子 [1]。', citations })).degradedReason,
  ).toBe('Citation verification timed out');

  const partial = createAnswerCheckService({
    clock,
    mode: () => 'advisory',
    judge: { judge: vi.fn(async () => [{ index: 0, verdict: 'supported' as const }]) },
    locale: 'en',
  });
  const missingVerdict = await partial.check({
    question: 'q',
    answer: '第一句 [1]。第二句 [2]。',
    citations,
  });
  expect(missingVerdict.degradedReason).toBe(
    'Citation verification results are missing some sentences',
  );
});

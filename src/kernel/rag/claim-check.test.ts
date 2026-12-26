import { describe, expect, test } from 'vitest';
import {
  badgeOf,
  buildClaimChecks,
  claimCheckFailed,
  countClaimChecks,
  shouldBlockAdopt,
  splitClaims,
} from './claim-check';

describe('splitClaims', () => {
  test('切成句子级主张，跳过代码围栏/标题/分隔线，清理列表前缀并提取引用标记', () => {
    const answer = [
      '# 标题不是主张',
      '每周做一次全量备份 [1]，增量每日执行 [2][1]。',
      '- 恢复演练按季度进行 [3]；未演练视为风险。',
      '```',
      '代码里的句子 [9] 不算。',
      '```',
      '---',
      '   ',
      '1. 没有引用的说明句',
      '。！？',
    ].join('\n');
    const claims = splitClaims(answer);
    expect(claims.map((claim) => claim.text)).toEqual([
      '每周做一次全量备份 [1]，增量每日执行 [2][1]。',
      '恢复演练按季度进行 [3]；',
      '未演练视为风险。',
      '没有引用的说明句',
    ]);
    expect(claims.map((claim) => claim.markers)).toEqual([[1, 2], [3], [], []]);
    expect(claims.map((claim) => claim.index)).toEqual([0, 1, 2, 3]);
    expect(splitClaims('')).toEqual([]);
    expect(splitClaims('```\n只看代码\n```')).toEqual([]);
  });
});

describe('buildClaimChecks 与统计', () => {
  const claims = splitClaims('已核实 [1]。部分相关 [2]。证据相反 [3]。无引用句。超范围 [9]。');
  const checks = buildClaimChecks(claims, 3, [
    { index: 0, verdict: 'supported' },
    { index: 1, verdict: 'partial', reason: '证据只说了一半' },
    { index: 2, verdict: 'unsupported', reason: '与证据相反' },
  ]);

  test('按标记与核验结论给出等级与理由；缺结论标为未核验', () => {
    expect(checks.map((check) => check.level)).toEqual([
      'supported',
      'partial',
      'unsupported',
      'uncited',
      'unverified',
    ]);
    expect(checks[1]?.reason).toBe('证据只说了一半');
    expect(checks[2]?.reason).toBe('与证据相反');
    expect(checks[4]?.markers).toEqual([]);
  });

  test('统计、失败判定与阻断规则', () => {
    const counts = countClaimChecks(checks);
    expect(counts).toEqual({
      total: 5,
      supported: 1,
      partial: 1,
      unsupported: 1,
      uncited: 1,
      unverified: 1,
    });
    expect(claimCheckFailed(counts)).toBe(true);
    expect(shouldBlockAdopt('blocking', counts)).toBe(true);
    expect(shouldBlockAdopt('advisory', counts)).toBe(false);
    expect(shouldBlockAdopt('off', counts)).toBe(false);
    expect(claimCheckFailed(countClaimChecks(buildClaimChecks([], 0)))).toBe(false);
  });
});

test('badgeOf 覆盖全部等级', () => {
  expect(badgeOf('supported')).toEqual({ label: '已核验', tone: 'ok' });
  expect(badgeOf('partial')).toEqual({ label: '部分支持', tone: 'warn' });
  expect(badgeOf('unsupported')).toEqual({ label: '核验未通过', tone: 'bad' });
  expect(badgeOf('uncited')).toEqual({ label: '未标注引用', tone: 'warn' });
  expect(badgeOf('unverified')).toEqual({ label: '未核验', tone: 'muted' });
});

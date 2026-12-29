import assert from 'node:assert/strict';
import test from 'node:test';
import { perfCommitViolation } from '../perf-check.mjs';

test('perf 证据绑定：未指定 expectedCommit 时不判陈旧', () => {
  assert.equal(perfCommitViolation('8060b43', null), null);
  assert.equal(perfCommitViolation('8060b43', undefined), null);
});

test('perf 证据绑定：result.commit 等于 HEAD 时通过', () => {
  assert.equal(perfCommitViolation('d2a63cb', 'd2a63cb'), null);
});

test('perf 证据绑定：result.commit 不等于 HEAD 时判 PERF_COMMIT_STALE', () => {
  assert.equal(perfCommitViolation('8060b43', 'd2a63cb'), 'PERF_COMMIT_STALE');
});

test('perf 证据绑定：result 缺 commit 时判陈旧', () => {
  assert.equal(perfCommitViolation(undefined, 'd2a63cb'), 'PERF_COMMIT_STALE');
  assert.equal(perfCommitViolation('', 'd2a63cb'), 'PERF_COMMIT_STALE');
});

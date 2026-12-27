import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateVersionPolicy, hasBreakingSection, parseSemver } from '../release/policy.mjs';

test('parseSemver 接受标准 SemVer 并拒绝非法输入', () => {
  assert.deepEqual(parseSemver('0.5.0'), { major: 0, minor: 5, patch: 0 });
  assert.deepEqual(parseSemver('1.2.3'), { major: 1, minor: 2, patch: 3 });
  assert.equal(parseSemver('1.2'), null);
  assert.equal(parseSemver('v1.2.3'), null);
  assert.equal(parseSemver('1.2.3-beta.1'), null);
  assert.equal(parseSemver(''), null);
  assert.equal(parseSemver(null), null);
});

test('0.x 存在 breaking 且草稿缺少破坏性变更章节时返回问题', () => {
  const result = evaluateVersionPolicy({
    previousVersion: '0.5.0',
    nextVersion: '0.6.0',
    commits: [{ type: 'feat', breaking: true }],
    releaseNotes: '### 新增\n- 某个功能\n',
  });
  assert.equal(result.ok, false);
  assert.equal(result.breakingCommitCount, 1);
  assert.ok(result.problems.some((item) => item.includes('破坏性变更')));
  assert.equal(hasBreakingSection('### 破坏性变更\n- 改了协议'), true);
  assert.equal(hasBreakingSection('### 新增\n- x'), false);
});

test('0.x 存在 breaking 且草稿含破坏性变更章节时通过', () => {
  const result = evaluateVersionPolicy({
    previousVersion: '0.5.0',
    nextVersion: '0.6.0',
    commits: [{ type: 'feat', breaking: true }],
    releaseNotes: '### 破坏性变更\n\n- 改动数据库字段',
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.problems, []);
});

test('0.x 无 breaking 不要求破坏性变更章节', () => {
  const result = evaluateVersionPolicy({
    previousVersion: '0.5.0',
    nextVersion: '0.5.1',
    commits: [{ type: 'fix', breaking: false }],
    releaseNotes: '',
  });
  assert.equal(result.ok, true);
});

test('1.0+ breaking 必须升级主版本', () => {
  const minor = evaluateVersionPolicy({
    previousVersion: '1.2.0',
    nextVersion: '1.3.0',
    commits: [{ type: 'feat', breaking: true }],
    releaseNotes: '### 破坏性变更\n- 原因',
  });
  assert.equal(minor.ok, false);
  assert.ok(minor.problems.some((item) => item.includes('BREAKING_REQUIRES_MAJOR')));
  const major = evaluateVersionPolicy({
    previousVersion: '1.2.0',
    nextVersion: '2.0.0',
    commits: [{ type: 'feat', breaking: true }],
    releaseNotes: '### 破坏性变更\n- 原因',
  });
  assert.equal(major.ok, true);
});

test('1.0+ feat 需要至少次版本增加', () => {
  const bad = evaluateVersionPolicy({
    previousVersion: '1.2.3',
    nextVersion: '1.2.4',
    commits: [{ type: 'feat', breaking: false }],
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.problems.some((item) => item.includes('FEATURE_REQUIRES_MINOR')));
  const good = evaluateVersionPolicy({
    previousVersion: '1.2.3',
    nextVersion: '1.3.0',
    commits: [{ type: 'feat', breaking: false }],
  });
  assert.equal(good.ok, true);
  const majorCovers = evaluateVersionPolicy({
    previousVersion: '1.2.3',
    nextVersion: '2.0.0',
    commits: [{ type: 'feat', breaking: false }],
  });
  assert.equal(majorCovers.ok, true);
});

test('1.0+ fix/perf/refactor 需要至少补丁版本增加', () => {
  for (const type of ['fix', 'perf', 'refactor']) {
    const good = evaluateVersionPolicy({
      previousVersion: '1.2.3',
      nextVersion: '1.2.4',
      commits: [{ type, breaking: false }],
    });
    assert.equal(good.ok, true, `${type} patch bump`);
    const notIncremented = evaluateVersionPolicy({
      previousVersion: '1.2.3',
      nextVersion: '1.2.3',
      commits: [{ type, breaking: false }],
    });
    assert.equal(notIncremented.ok, false, `${type} equal version`);
    assert.ok(notIncremented.problems.some((item) => item.includes('VERSION_NOT_INCREMENTED')));
  }
});

test('1.0+ docs/test/chore/build/ci 不强制类型递增但版本必须严格大于上一版本', () => {
  for (const type of ['docs', 'test', 'chore', 'build', 'ci']) {
    const equal = evaluateVersionPolicy({
      previousVersion: '1.0.0',
      nextVersion: '1.0.0',
      commits: [{ type, breaking: false }],
    });
    assert.equal(equal.ok, false, `${type} equal`);
    const bumped = evaluateVersionPolicy({
      previousVersion: '1.0.0',
      nextVersion: '1.0.1',
      commits: [{ type, breaking: false }],
    });
    assert.equal(bumped.ok, true, `${type} bumped`);
  }
});

test('非法 SemVer 与版本倒退报错', () => {
  const invalid = evaluateVersionPolicy({
    previousVersion: 'not-a-version',
    nextVersion: '0.5.1',
    commits: [],
  });
  assert.equal(invalid.ok, false);
  assert.ok(invalid.problems.some((item) => item.includes('INVALID_SEMVER')));
  const invalidNext = evaluateVersionPolicy({
    previousVersion: '0.5.0',
    nextVersion: '0.5',
    commits: [],
  });
  assert.equal(invalidNext.ok, false);
  assert.ok(invalidNext.problems.some((item) => item.includes('INVALID_SEMVER')));
  const regression = evaluateVersionPolicy({
    previousVersion: '0.5.0',
    nextVersion: '0.4.9',
    commits: [],
  });
  assert.equal(regression.ok, false);
  assert.ok(regression.problems.some((item) => item.includes('VERSION_REGRESSION')));
});

test('0.x 同版本不按版本倒退处理，支持当前版本重打验证包', () => {
  const result = evaluateVersionPolicy({
    previousVersion: '0.5.0',
    nextVersion: '0.5.0',
    commits: [{ type: 'docs', breaking: false }],
    releaseNotes: '',
  });
  assert.equal(result.ok, true);
});

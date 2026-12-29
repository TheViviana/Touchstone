import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CODE_PATHS,
  commitsMatch,
  evidenceCommit,
  gitHead,
  isCommitHash,
  resolveEvidenceCommit,
} from './commit-binding.mjs';

const FULL = '8060b4382bec9b85d7083deaf77ac2c1d8447dbc';

test('短哈希与完整哈希指向同一提交时匹配', () => {
  assert.equal(commitsMatch('8060b43', FULL), true);
  assert.equal(commitsMatch(FULL, '8060b43'), true);
  assert.equal(commitsMatch(FULL, FULL), true);
});

test('不同提交、过短或非法哈希不匹配', () => {
  assert.equal(commitsMatch('8060b43', 'd2a63cb1234567890abcdef1234567890abcdef1'), false);
  assert.equal(commitsMatch('8060b4', FULL), false);
  assert.equal(commitsMatch('zzzzzzz', FULL), false);
  assert.equal(commitsMatch('', FULL), false);
  assert.equal(commitsMatch(undefined, FULL), false);
  assert.equal(isCommitHash(FULL), true);
  assert.equal(isCommitHash('ABCDEF1'), false);
});

test('有效代码提交是完整哈希，且代码路径覆盖运行与评测脚本', () => {
  const head = gitHead();
  assert.equal(isCommitHash(head), true);
  const commit = evidenceCommit();
  assert.equal(isCommitHash(commit), true);
  assert.equal(commit.length, 40);
  for (const required of ['src', 'src-tauri/src', 'scripts', 'config', 'package.json']) {
    assert.ok(CODE_PATHS.includes(required), `CODE_PATHS 缺少 ${required}`);
  }
});

test('历史写入提交号优先本地有效代码提交，无 git 时回退 CI 环境变量', () => {
  assert.equal(
    resolveEvidenceCommit({ readGit: () => 'abc1234', env: { GITHUB_SHA: 'env9999' } }),
    'abc1234',
  );
  assert.equal(
    resolveEvidenceCommit({ readGit: () => null, env: { GITHUB_SHA: 'env9999' } }),
    'env9999',
  );
  assert.equal(
    resolveEvidenceCommit({
      readGit: () => null,
      env: { TOUCHSTONE_COMMIT: 'touch1', GIT_COMMIT: 'git1234' },
    }),
    'touch1',
  );
  assert.equal(resolveEvidenceCommit({ readGit: () => null, env: {} }), null);
});

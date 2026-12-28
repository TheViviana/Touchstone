import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  extractReleaseCommit,
  groupCommits,
  parseCommit,
  parseGitLog,
  renderDraft,
} from '../release-notes-draft.mjs';
import {
  assertNoLeak,
  assertSafeRelativePath,
  buildManifest,
  collectEvidenceState,
  formatSha256Sums,
  isReleaseNotesUpdated,
  sha256TextHex,
  validateE2eDesktopSummary,
  validateE2eResults,
} from '../release/package-core.mjs';

const repoRoot = new URL('../..', import.meta.url).pathname;

test('草稿解析：Conventional Commits、scope、! 与 BREAKING CHANGE 原因', () => {
  const commit = parseCommit({
    hash: 'abcdef1234567890abcdef1234567890abcdef12',
    subject: 'feat(api)!: 移除旧字段',
    body: '说明\n\nBREAKING CHANGE: 调用方必须改用新字段',
  });
  assert.equal(commit.shortHash, 'abcdef1');
  assert.equal(commit.type, 'feat');
  assert.equal(commit.scope, 'api');
  assert.equal(commit.description, '移除旧字段');
  assert.equal(commit.breaking, true);
  assert.deepEqual(commit.breakingReasons, ['调用方必须改用新字段']);
});

test('草稿解析：跳过 Merge/Revert/fixup/squash，非规范提交归入其他（未归类）', () => {
  for (const subject of [
    'Merge branch main',
    'Merge pull request #1',
    'Revert "feat: x"',
    'fixup! feat: x',
    'squash! fix: y',
  ]) {
    assert.equal(parseCommit({ hash: '1234567', subject }), null, subject);
  }
  const other = parseCommit({ hash: '1234567', subject: '随手改了点东西' });
  assert.equal(other.type, 'other');
  assert.equal(other.conventional, false);
  assert.equal(other.description, '随手改了点东西');
  const chore = parseCommit({ hash: '1234567', subject: 'chore(deps): bump x' });
  assert.equal(chore.type, 'other');
  assert.equal(chore.scope, 'deps');
});

test('parseGitLog 解析分隔记录并过滤跳过项', () => {
  const output = [
    '1111111\x1ffeat(core): 新能力\x1fBREAKING CHANGE: 破坏原因\x1e',
    '2222222\x1fMerge branch x\x1f\x1e',
    '3333333\x1ffix: 修问题\x1f\x1e',
  ].join('\n');
  const commits = parseGitLog(output);
  assert.equal(commits.length, 2);
  assert.equal(commits[0].breaking, true);
  assert.deepEqual(commits[0].breakingReasons, ['破坏原因']);
  assert.equal(commits[1].description, '修问题');
});

test('草稿分组固定顺序与破坏性提交不重复', () => {
  const commits = [
    parseCommit({ hash: 'aaaaaaa1', subject: 'docs: 文档' }),
    parseCommit({ hash: 'bbbbbbb2', subject: 'feat: 新功能' }),
    parseCommit({ hash: 'ccccccc3', subject: 'fix(scope): 修复' }),
    parseCommit({ hash: 'ddddddd4', subject: 'feat!: 破坏改动', body: 'BREAKING CHANGE: 原因甲' }),
    parseCommit({ hash: 'eeeeeee5', subject: '随手提交' }),
  ];
  const groups = groupCommits(commits);
  assert.deepEqual(
    groups.map((group) => group.title),
    ['破坏性变更', '新增', '修复', '文档', '其他（未归类）'],
  );
  const breakingGroup = groups[0];
  assert.equal(breakingGroup.items.length, 1);
  const featGroup = groups[1];
  assert.deepEqual(
    featGroup.items.map((item) => item.shortHash),
    ['bbbbbbb'],
  );
  const draft = renderDraft({
    versionLabel: '0.5.0',
    since: 'f3a7e5f',
    until: 'HEAD',
    commits,
    generatedAt: '2026-12-27',
  });
  assert.ok(draft.indexOf('### 破坏性变更') < draft.indexOf('### 新增'));
  assert.ok(draft.indexOf('### 新增') < draft.indexOf('### 修复'));
  assert.ok(draft.indexOf('### 修复') < draft.indexOf('### 文档'));
  assert.ok(draft.indexOf('### 文档') < draft.indexOf('### 其他（未归类）'));
  assert.equal(draft.match(/ddddddd/g).length, 1);
  assert.ok(draft.includes('原因甲'));
  assert.ok(draft.includes('(scope)'));
  assert.ok(draft.includes('随手提交'));
  assert.ok(!draft.includes('/Users/'));
});

test('从发布说明解析默认提交号', () => {
  const notes = '# 0.5.0\n\n- 日期：2026-12-24\n- 提交：`f3a7e5f`（构建产物对应代码提交）\n';
  assert.equal(extractReleaseCommit(notes), 'f3a7e5f');
  assert.equal(extractReleaseCommit('没有提交字段'), null);
});

test('sha256 与 SHA256SUMS 格式、排序与路径校验', () => {
  assert.equal(
    sha256TextHex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  const hashA = 'a'.repeat(64);
  const hashB = 'b'.repeat(64);
  const sums = formatSha256Sums([
    { path: 'src-tauri/target/release/bundle/dmg/Touchstone_0.5.0_aarch64.dmg', sha256: hashA },
    {
      path: 'reports/release/0.5.0-20261227-120000/release-evidence.tar.gz',
      sha256: hashB,
    },
  ]);
  const lines = sums.trim().split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith(`${hashB}  reports/release/`));
  assert.ok(lines[1].startsWith(`${hashA}  src-tauri/`));
  assert.throws(() => formatSha256Sums([{ path: '/Users/alice/x.dmg', sha256: hashA }]));
  assert.throws(() => formatSha256Sums([{ path: 'a.dmg', sha256: 'xyz' }]));
  assert.throws(() => assertSafeRelativePath('/tmp/a', 'x'));
  assert.throws(() => assertSafeRelativePath('/Users/alice/a', 'x'));
  assert.throws(() => assertNoLeak({ path: '/Users/alice/secret' }, 'manifest'));
});

test('Playwright 结果校验：要求 expected > 0 且 unexpected/skipped/flaky 均为 0', () => {
  const valid = { stats: { expected: 28, unexpected: 0, skipped: 0, flaky: 0 } };
  assert.deepEqual(validateE2eResults(valid), {
    expected: 28,
    unexpected: 0,
    skipped: 0,
    flaky: 0,
  });
  assert.throws(() =>
    validateE2eResults({ stats: { expected: 0, unexpected: 0, skipped: 0, flaky: 0 } }),
  );
  assert.throws(() =>
    validateE2eResults({ stats: { expected: 28, unexpected: 1, skipped: 0, flaky: 0 } }),
  );
  assert.throws(() =>
    validateE2eResults({ stats: { expected: 28, unexpected: 0, skipped: 1, flaky: 0 } }),
  );
  assert.throws(() =>
    validateE2eResults({ stats: { expected: 28, unexpected: 0, skipped: 0, flaky: 1 } }),
  );
  assert.throws(() => validateE2eResults({}));
});

test('桌面端 E2E summary 校验：6 会话 / 20 断言且无失败项', () => {
  const assertions = Array.from({ length: 20 }, (_, index) => ({
    id: `A${index + 1}`,
    session: (index % 6) + 1,
    ok: true,
  }));
  const valid = {
    ok: true,
    failure: null,
    sessions: 6,
    assertionsTotal: 20,
    assertionsPassed: 20,
    assertions,
  };
  assert.deepEqual(validateE2eDesktopSummary(valid), {
    sessions: 6,
    assertionsTotal: 20,
    assertionsPassed: 20,
  });
  assert.throws(() => validateE2eDesktopSummary({ ...valid, ok: false }));
  assert.throws(() => validateE2eDesktopSummary({ ...valid, sessions: 5 }));
  assert.throws(() => validateE2eDesktopSummary({ ...valid, assertionsPassed: 19 }));
  assert.throws(() => validateE2eDesktopSummary({ ...valid, failure: '封装失败' }));
  assert.throws(() =>
    validateE2eDesktopSummary({
      ...valid,
      assertions: assertions.map((item, index) => (index === 0 ? { ...item, ok: false } : item)),
    }),
  );
});

const passedCoverage = { status: 'passed', metrics: { lines: 98.4 } };
const passedPerf = { status: 'passed' };
const passedE2e = { status: 'passed', stats: { expected: 28 } };
const passedDesktop = { status: 'passed', sessions: 6, assertionsPassed: 20 };
const passedPolicy = { ok: true, problems: [] };

test('证据状态：全通过且干净工作区才 releaseReady=true', () => {
  const state = collectEvidenceState({
    coverage: passedCoverage,
    perf: passedPerf,
    e2e: passedE2e,
    e2eDesktop: passedDesktop,
    dirty: false,
    policy: passedPolicy,
  });
  assert.equal(state.releaseReady, true);
  assert.deepEqual(state.reasons, []);
});

test('证据状态：dirty、桌面证据缺失与策略失败分别给出原因', () => {
  const dirtyState = collectEvidenceState({
    coverage: passedCoverage,
    perf: passedPerf,
    e2e: passedE2e,
    e2eDesktop: passedDesktop,
    dirty: true,
    policy: passedPolicy,
  });
  assert.equal(dirtyState.releaseReady, false);
  assert.ok(dirtyState.reasons.includes('dirty-workspace'));

  const desktopState = collectEvidenceState({
    coverage: passedCoverage,
    perf: passedPerf,
    e2e: passedE2e,
    e2eDesktop: { status: 'unavailable' },
    dirty: false,
    policy: passedPolicy,
  });
  assert.equal(desktopState.releaseReady, false);
  assert.ok(desktopState.reasons.includes('e2e-desktop-unavailable'));

  const policyState = collectEvidenceState({
    coverage: passedCoverage,
    perf: passedPerf,
    e2e: passedE2e,
    e2eDesktop: passedDesktop,
    dirty: false,
    policy: { ok: false, problems: ['VERSION_REGRESSION'] },
  });
  assert.equal(policyState.releaseReady, false);
  assert.ok(policyState.reasons.includes('version-policy-failed'));

  const missingState = collectEvidenceState({ dirty: false, policy: passedPolicy });
  assert.equal(missingState.releaseReady, false);
  assert.ok(missingState.reasons.includes('coverage-evidence-unavailable'));
  assert.ok(missingState.reasons.includes('perf-evidence-unavailable'));
  assert.ok(missingState.reasons.includes('e2e-evidence-unavailable'));
});

test('证据状态：release-notes-not-updated 仅作提示不阻断 releaseReady', () => {
  const state = collectEvidenceState({
    coverage: passedCoverage,
    perf: passedPerf,
    e2e: passedE2e,
    e2eDesktop: passedDesktop,
    dirty: false,
    policy: passedPolicy,
    releaseNotesNotUpdated: true,
  });
  assert.equal(state.releaseReady, true);
  assert.ok(state.warnings.includes('release-notes-not-updated'));
  assert.equal(
    isReleaseNotesUpdated('提交 abc1234 sha ' + 'a'.repeat(64), {
      commit: 'abc1234',
      dmgSha256: 'a'.repeat(64),
    }),
    true,
  );
  assert.equal(
    isReleaseNotesUpdated('旧内容', { commit: 'abc1234', dmgSha256: 'a'.repeat(64) }),
    false,
  );
});

test('manifest 结构完整且不含绝对路径/用户名泄漏', () => {
  const manifest = buildManifest({
    version: '0.5.0',
    platform: 'macOS',
    commit: 'f3a7e5f',
    dirty: false,
    generatedAt: '2026-12-27T00:00:00.000Z',
    artifacts: {
      dmg: {
        path: 'src-tauri/target/release/bundle/dmg/Touchstone_0.5.0_aarch64.dmg',
        bytes: 123,
        sha256: 'a'.repeat(64),
      },
    },
    evidence: {
      coverage: passedCoverage,
      perf: passedPerf,
      e2e: passedE2e,
      e2eDesktop: passedDesktop,
      environment: { file: 'evidence/environment.json', os: 'macOS' },
    },
    versionPolicy: { ok: true, problems: [] },
    releaseReady: false,
    reasons: ['dirty-workspace', 'e2e-desktop-unavailable'],
    warnings: ['release-notes-not-updated'],
  });
  assert.equal(manifest.schemaFormatVersion, 1);
  assert.equal(manifest.product, 'Touchstone');
  assert.equal(manifest.platform, 'macOS');
  assert.equal(manifest.releaseReady, false);
  assert.deepEqual(manifest.reasons, ['dirty-workspace', 'e2e-desktop-unavailable']);
  assert.ok(!JSON.stringify(manifest).includes('/Users/'));
  assert.throws(() =>
    buildManifest({
      version: '0.5.0',
      commit: 'f3a7e5f',
      dirty: false,
      generatedAt: '2026-12-27T00:00:00.000Z',
      artifacts: {
        dmg: {
          path: '/Users/alice/Touchstone.dmg',
          bytes: 123,
          sha256: 'a'.repeat(64),
        },
      },
      evidence: {},
      versionPolicy: { ok: true, problems: [] },
      releaseReady: true,
      reasons: [],
    }),
  );
});

test('发布脚本静态约束：仅 darwin、不改发布说明、不签名/不生成更新清单、不提交', () => {
  const source = readFileSync(join(repoRoot, 'scripts/release-package.mjs'), 'utf8');
  assert.ok(source.includes("process.platform !== 'darwin'"));
  assert.ok(source.includes('--e2e-desktop-summary'));
  assert.ok(source.includes("'check:full'"));
  assert.ok(source.includes("'test:e2e'"));
  assert.ok(source.includes('delete e2eEnv.CI'));
  assert.ok(source.includes("'exec', 'tauri', 'build'"));
  assert.ok(source.includes('release-evidence.tar.gz'));
  assert.ok(source.includes('SHA256SUMS.txt'));
  assert.ok(source.includes('release-notes.draft.md'));
  assert.ok(source.includes('manifest.json'));
  assert.ok(source.includes('releaseReady='));
  for (const forbidden of [
    'latest.json',
    'codesign',
    'notarytool',
    'xcrun',
    'git commit',
    'git tag',
    'git push',
  ]) {
    assert.ok(!source.includes(forbidden), `不得包含 ${forbidden}`);
  }
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['release:package'], 'node scripts/release-package.mjs');
  assert.equal(pkg.scripts['release:notes:draft'], 'node scripts/release-notes-draft.mjs');
  const playwright = readFileSync(join(repoRoot, 'playwright.config.ts'), 'utf8');
  assert.ok(playwright.includes("['list']"));
  assert.ok(playwright.includes('reports/e2e-results.json'));
  assert.ok(playwright.includes("mkdirSync('reports'"));
  const tauri = JSON.parse(readFileSync(join(repoRoot, 'src-tauri/tauri.conf.json'), 'utf8'));
  assert.deepEqual(tauri.bundle?.targets, ['app', 'dmg']);
  assert.equal(tauri.bundle?.createUpdaterArtifacts, true);
  assert.equal(tauri.bundle?.macOS?.signingIdentity, '-');
  assert.deepEqual(tauri.plugins?.updater?.endpoints, [
    'https://github.com/TheViviana/Touchstone/releases/latest/download/latest.json',
  ]);
  assert.match(tauri.plugins?.updater?.pubkey ?? '', /^[A-Za-z0-9+/=]+$/);
  const capability = JSON.parse(
    readFileSync(join(repoRoot, 'src-tauri/capabilities/default.json'), 'utf8'),
  );
  assert.ok(capability.permissions.includes('updater:default'));
  assert.ok(capability.permissions.includes('process:allow-restart'));
  const cargo = readFileSync(join(repoRoot, 'src-tauri/Cargo.toml'), 'utf8');
  assert.match(cargo, /tauri-plugin-updater = "2"/);
  assert.match(cargo, /tauri-plugin-process = "2"/);
  const libRs = readFileSync(join(repoRoot, 'src-tauri/src/lib.rs'), 'utf8');
  const logIndex = libRs.indexOf('tauri_plugin_log::Builder');
  const updaterIndex = libRs.indexOf('tauri_plugin_updater::Builder');
  assert.ok(logIndex > 0 && updaterIndex > logIndex, '日志插件必须在更新器之前初始化');
  assert.ok(libRs.includes('tauri_plugin_process::init()'));
});

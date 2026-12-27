import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { coverageGuard } from './baseline.mjs';
import {
  DEFAULT_REPO,
  downloadDesktopSummary,
  fetchCiDesktopSummary,
  findSuccessfulRun,
  resolveE2eDesktopEvidence,
} from '../release/ci-evidence.mjs';
import { collectEvidenceState, validateReleaseNotes } from '../release/package-core.mjs';
import {
  auditTarContents,
  findLeaks,
  relativizePath,
  sanitizeCoverageSummary,
  sanitizeEvidenceJson,
  sanitizeText,
} from '../release/sanitize.mjs';

function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'touchstone-release-test-'));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function validSummary(overrides = {}) {
  const assertions = Array.from({ length: 20 }, (_, index) => ({
    id: `A${index + 1}`,
    session: (index % 6) + 1,
    ok: true,
  }));
  return {
    ok: true,
    failure: null,
    sessions: 6,
    assertionsTotal: 20,
    assertionsPassed: 20,
    assertions,
    ...overrides,
  };
}

test('脱敏：绝对路径（POSIX/Windows/含空格/嵌套）改写成仓库相对路径', () => {
  const root = '/Users/alice/Downloads/Touchstone';
  assert.equal(relativizePath(`${root}/src/a.ts`, { repoRoot: root }), 'src/a.ts');
  assert.equal(
    relativizePath('C:\\Users\\Alice Smith\\Touchstone\\src\\nested\\a b.ts', {
      repoRoot: 'C:\\Users\\Alice Smith\\Touchstone',
    }),
    'src/nested/a b.ts',
  );
  assert.equal(
    relativizePath('/Users/bob/work/Touchstone/src/deep/x/y.ts', { rootName: 'Touchstone' }),
    'src/deep/x/y.ts',
  );
  assert.equal(
    relativizePath('src/already/relative.ts', { repoRoot: root }),
    'src/already/relative.ts',
  );
  assert.equal(relativizePath('./src/dot.ts', { repoRoot: root }), 'src/dot.ts');
  assert.equal(relativizePath('/Users/bob/elsewhere/file.ts'), 'file.ts');
  assert.equal(relativizePath(`${root}`, { repoRoot: root }), '');
});

test('脱敏：覆盖率 summary 保留 total，key 相对化后仍过 coverageGuard', () => {
  const root = '/Users/alice/Downloads/Touchstone';
  const raw = {
    total: { lines: { total: 100, covered: 99, pct: 99 }, branches: { pct: 90 } },
    [`${root}/src/a.ts`]: { lines: { pct: 95 } },
    [`${root}/src/nested/b.ts`]: { lines: { pct: 90 } },
  };
  const clean = sanitizeCoverageSummary(raw, { repoRoot: root });
  assert.deepEqual(clean.total, raw.total);
  assert.ok('src/a.ts' in clean);
  assert.ok('src/nested/b.ts' in clean);
  assert.ok(!JSON.stringify(clean).includes('/Users/'));
  const guard = coverageGuard({
    coverage: clean,
    baseline: { lines: 80, statements: 80, functions: 80, branches: 80 },
    final: true,
  });
  assert.deepEqual(guard.problems, []);
  assert.throws(() => sanitizeCoverageSummary({ foo: {} }, { repoRoot: root }));
});

test('脱敏：字符串与嵌套 JSON 去用户目录、临时目录与仓库根', () => {
  const options = { repoRoot: '/Users/alice/Downloads/Touchstone', home: '/Users/alice' };
  const payload = {
    rootDir: '/Users/alice/Downloads/Touchstone/e2e',
    artifact: 'C:\\Users\\Alice\\Touchstone\\bin\\app.exe',
    tmp: '/var/folders/ab/cd/T/touchstone/summary.json',
    nested: [{ path: '/Users/alice/Downloads/Touchstone/src/a.ts' }],
  };
  const clean = sanitizeEvidenceJson(payload, options);
  assert.ok(!JSON.stringify(clean).includes('/Users/'));
  assert.ok(!JSON.stringify(clean).includes('C:\\Users\\'));
  assert.ok(!JSON.stringify(clean).includes('/var/folders/'));
  assert.equal(clean.rootDir, 'e2e');
  assert.equal(clean.nested[0].path, 'src/a.ts');
  assert.equal(sanitizeText('/home/bob/project/x', options), 'project/x');
});

test('泄漏扫描：命中绝对路径、用户名与临时目录，干净对象零命中', () => {
  const options = {
    username: 'alice',
    home: '/Users/alice',
    repoRoot: '/Users/alice/Downloads/Touchstone',
  };
  const leaks = findLeaks(
    {
      a: '/Users/alice/Downloads/Touchstone/src/a.ts',
      b: 'C:\\Users\\alice\\secret',
      c: '/private/var/folders/x/y',
      d: { e: 'ok', f: '/home/alice/z' },
    },
    options,
  );
  assert.ok(leaks.length >= 4);
  assert.deepEqual(findLeaks({ a: 'src/a.ts', b: 'release notes' }, options), []);
});

test('发布说明校验：哈希/提交号/版本一致时无 warning，不一致给出稳定 warning', () => {
  const sha = 'a'.repeat(64);
  const head = '2d14f7b0123456789012345678901234567890ab';
  const matching = ['# 0.5.0', `- 提交：\`${head.slice(0, 7)}\``, `- SHA-256：\`${sha}\``, ''].join(
    '\n',
  );
  const ok = validateReleaseNotes({ notesText: matching, version: '0.5.0', head, dmgSha256: sha });
  assert.deepEqual(ok.warnings, []);

  const mismatched = ['# 0.5.0', '- 提交：`f3a7e5f`', `- SHA-256：\`${'b'.repeat(64)}\``, ''].join(
    '\n',
  );
  const bad = validateReleaseNotes({
    notesText: mismatched,
    version: '0.5.0',
    head,
    dmgSha256: sha,
  });
  assert.ok(bad.warnings.includes('release-notes-sha-mismatch'));
  assert.ok(bad.warnings.includes('release-notes-commit-mismatch'));
  assert.ok(bad.details.some((line) => line.includes('f3a7e5f')));

  const wrongVersion = validateReleaseNotes({
    notesText: `# 0.4.0\n- 提交：\`${head.slice(0, 7)}\`\n- SHA-256：\`${sha}\`\n`,
    version: '0.5.0',
    head,
    dmgSha256: sha,
  });
  assert.ok(wrongVersion.warnings.includes('release-notes-version-mismatch'));
});

function passedRunner({ headSha, runId = 42, downloadOk = true } = {}) {
  const calls = [];
  const runner = (args) => {
    calls.push(args);
    if (args[0] === 'run' && args[1] === 'list') {
      return {
        ok: true,
        status: 0,
        stdout: JSON.stringify([
          { databaseId: runId, headSha, conclusion: 'success', status: 'completed' },
        ]),
        stderr: '',
      };
    }
    if (args[0] === 'run' && args[1] === 'download') {
      return downloadOk
        ? { ok: true, status: 0, stdout: '', stderr: '' }
        : { ok: false, status: 1, stdout: '', stderr: 'artifact not found' };
    }
    return { ok: false, status: 1, stdout: '', stderr: 'unexpected' };
  };
  runner.calls = calls;
  return runner;
}

test('CI 证据：成功 run + HEAD 匹配 + summary 合法 → passed', () => {
  withTempDir((dir) => {
    writeFileSync(join(dir, 'summary.json'), JSON.stringify(validSummary()));
    const runner = passedRunner({ headSha: 'abc1234' });
    const result = fetchCiDesktopSummary({
      head: 'abc1234',
      repo: DEFAULT_REPO,
      run: runner,
      workDir: dir,
    });
    assert.equal(result.status, 'passed');
    assert.equal(result.runId, 42);
    assert.equal(result.stats.sessions, 6);
    assert.ok(runner.calls[0].includes('--workflow'));
    assert.ok(runner.calls[0].includes('ci.yml'));
    assert.ok(runner.calls[0].includes('--status'));
    assert.ok(runner.calls[0].includes('success'));
  });
});

test('CI 证据：gh 不可用 / 无成功 run / commit 不匹配 / artifact 缺失 / summary 失败', () => {
  const unavailable = findSuccessfulRun({
    run: () => ({ ok: false, status: 1, stdout: '', stderr: 'not logged in', error: null }),
  });
  assert.equal(unavailable.reasonCode, 'e2e-desktop-gh-unavailable');
  assert.equal(unavailable.status, 'unavailable');

  const noRun = findSuccessfulRun({
    run: () => ({ ok: true, status: 0, stdout: '[]', stderr: '' }),
  });
  assert.equal(noRun.reasonCode, 'e2e-desktop-no-successful-run');

  withTempDir((dir) => {
    const mismatch = fetchCiDesktopSummary({
      head: 'head111',
      run: passedRunner({ headSha: 'other999' }),
      workDir: dir,
    });
    assert.equal(mismatch.reasonCode, 'e2e-desktop-commit-mismatch');
    assert.ok(mismatch.reason.includes('other999'));
    assert.ok(mismatch.reason.includes('head111'));
    assert.notEqual(mismatch.status, 'passed');

    const missing = fetchCiDesktopSummary({
      head: 'abc1234',
      run: passedRunner({ headSha: 'abc1234', downloadOk: false }),
      workDir: dir,
    });
    assert.equal(missing.reasonCode, 'e2e-desktop-artifact-missing');

    const emptyDir = join(dir, 'empty');
    mkdirSync(emptyDir);
    const noSummary = downloadDesktopSummary({
      runId: 42,
      run: passedRunner({ headSha: 'abc1234' }),
      workDir: emptyDir,
    });
    assert.equal(noSummary.reasonCode, 'e2e-desktop-artifact-missing');

    const badDir = join(dir, 'bad');
    mkdirSync(badDir);
    writeFileSync(join(badDir, 'summary.json'), JSON.stringify(validSummary({ ok: false })));
    const failed = fetchCiDesktopSummary({
      head: 'abc1234',
      run: passedRunner({ headSha: 'abc1234' }),
      workDir: badDir,
    });
    assert.equal(failed.status, 'failed');
    assert.equal(failed.reasonCode, 'e2e-desktop-failed');
  });
});

test('CI 证据：假 gh 桩脚本走真实子进程路径', () => {
  withTempDir((dir) => {
    const binDir = join(dir, 'bin');
    mkdirSync(binDir);
    const gh = join(binDir, 'gh');
    writeFileSync(
      gh,
      [
        '#!/bin/sh',
        'if [ "$1" = "run" ] && [ "$2" = "list" ]; then',
        '  printf \'[{"databaseId":777,"headSha":"%s","conclusion":"success","status":"completed"}]\' "$FAKE_HEAD"',
        '  exit 0',
        'fi',
        'if [ "$1" = "run" ] && [ "$2" = "download" ]; then',
        '  while [ $# -gt 0 ]; do',
        '    if [ "$1" = "--dir" ]; then dir="$2"; shift 2; else shift; fi',
        '  done',
        '  mkdir -p "$dir" && cp "$FAKE_SUMMARY" "$dir/summary.json" && exit 0',
        'fi',
        'exit 1',
        '',
      ].join('\n'),
    );
    chmodSync(gh, 0o755);
    const summaryFile = join(dir, 'fixture-summary.json');
    writeFileSync(summaryFile, JSON.stringify(validSummary()));
    const previous = {
      PATH: process.env.PATH,
      FAKE_HEAD: process.env.FAKE_HEAD,
      FAKE_SUMMARY: process.env.FAKE_SUMMARY,
    };
    process.env.PATH = `${binDir}:${process.env.PATH ?? ''}`;
    process.env.FAKE_HEAD = 'feed123';
    process.env.FAKE_SUMMARY = summaryFile;
    try {
      const result = fetchCiDesktopSummary({ head: 'feed123', workDir: join(dir, 'download') });
      assert.equal(result.status, 'passed');
      assert.equal(result.runId, 777);
      assert.equal(result.stats.assertionsPassed, 20);
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});

test('resolveE2eDesktopEvidence：手动覆盖优先、干净时自动取 CI、--no-fetch-ci 与 dirty 不访问网络', () => {
  withTempDir((dir) => {
    const manualPath = join(dir, 'manual.json');
    writeFileSync(manualPath, JSON.stringify(validSummary()));
    const localPath = join(dir, 'local.json');
    writeFileSync(localPath, JSON.stringify(validSummary()));
    let fetchCalls = 0;
    const fetchCi = () => {
      fetchCalls += 1;
      return {
        status: 'passed',
        summary: validSummary(),
        stats: { sessions: 6, assertionsTotal: 20, assertionsPassed: 20 },
        runId: 9,
        runHeadSha: 'abc1234',
      };
    };
    const manual = resolveE2eDesktopEvidence({
      manualSummaryPath: manualPath,
      localSummaryPath: localPath,
      head: 'abc1234',
      dirty: false,
      fetchCi,
    });
    assert.equal(manual.source, 'manual');
    assert.equal(fetchCalls, 0);

    const ci = resolveE2eDesktopEvidence({
      manualSummaryPath: null,
      localSummaryPath: localPath,
      head: 'abc1234',
      dirty: false,
      fetchCi,
    });
    assert.equal(ci.source, 'ci');
    assert.equal(fetchCalls, 1);
    assert.equal(ci.file, 'evidence/e2e-desktop-summary.json');

    const noFetch = resolveE2eDesktopEvidence({
      manualSummaryPath: null,
      localSummaryPath: null,
      head: 'abc1234',
      dirty: false,
      noFetchCi: true,
      fetchCi,
    });
    assert.equal(noFetch.status, 'unavailable');
    assert.equal(noFetch.reasonCode, null);
    assert.equal(fetchCalls, 1);

    const dirtySkip = resolveE2eDesktopEvidence({
      manualSummaryPath: null,
      localSummaryPath: null,
      head: 'abc1234',
      dirty: true,
      fetchCi,
    });
    assert.equal(dirtySkip.status, 'unavailable');
    assert.equal(fetchCalls, 1);

    const dirtyLocal = resolveE2eDesktopEvidence({
      manualSummaryPath: null,
      localSummaryPath: localPath,
      head: 'abc1234',
      dirty: true,
      fetchCi,
    });
    assert.equal(dirtyLocal.status, 'passed');
    assert.equal(dirtyLocal.source, 'local');

    const badLocal = join(dir, 'bad-local.json');
    writeFileSync(badLocal, JSON.stringify(validSummary({ ok: false })));
    const failedLocal = resolveE2eDesktopEvidence({
      manualSummaryPath: null,
      localSummaryPath: badLocal,
      head: 'abc1234',
      dirty: true,
      fetchCi,
    });
    assert.equal(failedLocal.status, 'failed');
    assert.equal(failedLocal.reasonCode, 'e2e-desktop-failed');

    const badCi = resolveE2eDesktopEvidence({
      manualSummaryPath: null,
      localSummaryPath: localPath,
      head: 'abc1234',
      dirty: false,
      fetchCi: () => ({
        status: 'failed',
        reasonCode: 'e2e-desktop-failed',
        reason: 'summary.ok 不为 true',
      }),
    });
    assert.equal(badCi.status, 'failed');
    assert.equal(badCi.reasonCode, 'e2e-desktop-failed');
  });
});

test('CI 失败分支进入 reasons 且 releaseReady 永远为 false', () => {
  const base = {
    coverage: { status: 'passed' },
    perf: { status: 'passed' },
    e2e: { status: 'passed' },
    dirty: false,
    policy: { ok: true, problems: [] },
  };
  const codes = [
    ['e2e-desktop-gh-unavailable', 'unavailable'],
    ['e2e-desktop-no-successful-run', 'unavailable'],
    ['e2e-desktop-commit-mismatch', 'failed'],
    ['e2e-desktop-artifact-missing', 'unavailable'],
    ['e2e-desktop-failed', 'failed'],
  ];
  for (const [reasonCode, status] of codes) {
    const state = collectEvidenceState({
      ...base,
      e2eDesktop: { status, reasonCode, reason: 'x' },
    });
    assert.equal(state.releaseReady, false, reasonCode);
    assert.ok(state.reasons.includes(reasonCode), reasonCode);
  }
});

test('tar 成员内容审计：命中绝对路径/用户名即报告，干净归档零命中', () => {
  withTempDir((dir) => {
    const cleanDir = join(dir, 'clean');
    mkdirSync(cleanDir);
    writeFileSync(
      join(cleanDir, 'manifest.json'),
      JSON.stringify({ commit: 'abc', path: 'src/a.ts' }),
    );
    const cleanTar = join(dir, 'clean.tar.gz');
    const made = spawnSync('tar', ['-czf', cleanTar, '-C', cleanDir, 'manifest.json']);
    assert.equal(made.status, 0);
    const options = {
      username: 'alice',
      home: '/Users/alice',
      repoRoot: '/Users/alice/Downloads/Touchstone',
    };
    assert.deepEqual(auditTarContents(cleanTar, options), []);

    const dirtyDir = join(dir, 'dirty');
    mkdirSync(dirtyDir);
    writeFileSync(
      join(dirtyDir, 'manifest.json'),
      JSON.stringify({ path: '/Users/alice/Downloads/Touchstone/src/a.ts' }),
    );
    const dirtyTar = join(dir, 'dirty.tar.gz');
    assert.equal(spawnSync('tar', ['-czf', dirtyTar, '-C', dirtyDir, 'manifest.json']).status, 0);
    const leaks = auditTarContents(dirtyTar, options);
    assert.ok(leaks.length > 0);
    assert.ok(leaks[0].trail.startsWith('tar:manifest.json'));
    assert.ok(leaks[0].reasons.includes('users-dir'));
  });
});

test('release-package.mjs 静态接入：自动 CI 证据、--no-fetch-ci、脱敏与泄漏自检', () => {
  const source = readFileSync(new URL('../release-package.mjs', import.meta.url), 'utf8');
  assert.ok(source.includes('--no-fetch-ci'));
  assert.ok(source.includes('resolveE2eDesktopEvidence'));
  assert.ok(source.includes('sanitizeCoverageSummary'));
  assert.ok(source.includes('auditTarContents'));
  assert.ok(source.includes('validateReleaseNotes'));
  assert.ok(source.includes('release-notes-sha-mismatch') === false);
  assert.ok(source.includes('证据脱敏自检失败'));
});

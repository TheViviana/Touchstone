#!/usr/bin/env node
/**
 * P1-5 macOS 单平台一条命令打包（ADR 0070）：
 * check:full → test:e2e → tauri build → 真实证据收集 → manifest/SHA256SUMS/草稿/证据归档。
 * 不生成更新清单、不签名公证、不修改 docs/releases/<version>.md、不提交或打 tag。
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readQualityGates } from './bench/launch-harness.mjs';
import { coverageGuard } from './gates/baseline.mjs';
import { checkVersionSources, readVersionSources } from './gates/versions.mjs';
import { findLatestResultFile, validatePerfResult } from './perf-check.mjs';
import { evidenceCommit } from './gates/commit-binding.mjs';
import {
  extractReleaseCommit,
  formatLocalDate,
  readGitCommits,
  renderDraft,
} from './release-notes-draft.mjs';
import {
  assertNoLeak,
  buildManifest,
  collectEvidenceState,
  formatReleaseTimestamp,
  formatSha256Sums,
  isReleaseNotesUpdated,
  pickPreviousVersion,
  sha256FileHex,
  validateE2eResults,
  validateReleaseNotes,
} from './release/package-core.mjs';
import { resolveE2eDesktopEvidence } from './release/ci-evidence.mjs';
import { evaluateVersionPolicy } from './release/policy.mjs';
import {
  auditTarContents,
  findLeaks,
  formatLeaks,
  sanitizeCoverageSummary,
  sanitizeEvidenceJson,
} from './release/sanitize.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function rel(file) {
  return relative(repoRoot, file).split(sep).join('/');
}

function readJson(label, file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(
      `${label} 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

function commandOutput(command, args) {
  const result = spawnSync(command, args, { cwd: repoRoot, encoding: 'utf8' });
  if (result.error) throw new Error(`${command} 启动失败：${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} 失败（exit ${String(result.status)}）：${String(result.stderr ?? '').trim()}`,
    );
  }
  return result.stdout.trim();
}

function runStep(label, command, args, env = process.env) {
  process.stdout.write(`\n[release-package] ${label}\n`);
  const result = spawnSync(command, args, { cwd: repoRoot, stdio: 'inherit', env });
  if (result.error) throw new Error(`${label} 启动失败：${result.error.message}`);
  if (result.status !== 0) throw new Error(`${label} 失败（exit ${String(result.status)}）`);
}

function parseCliArgs(argv) {
  const options = { e2eDesktopSummary: null, noFetchCi: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--e2e-desktop-summary') {
      const value = argv[index + 1];
      if (!value) throw new Error('--e2e-desktop-summary 需要文件路径');
      index += 1;
      options.e2eDesktopSummary = resolve(repoRoot, value);
    } else if (arg === '--no-fetch-ci') {
      options.noFetchCi = true;
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  return options;
}

function collectEnvironment() {
  const migrationsDir = join(repoRoot, 'src-tauri/migrations');
  const supported = existsSync(migrationsDir)
    ? readdirSync(migrationsDir)
        .filter((name) => name.endsWith('.sql'))
        .sort()
    : [];
  return {
    node: process.version,
    pnpm: commandOutput('pnpm', ['--version']),
    rustc: commandOutput('rustc', ['--version']),
    cargo: commandOutput('cargo', ['--version']),
    os: 'macOS',
    osVersion: commandOutput('sw_vers', ['-productVersion']),
    osBuild: commandOutput('sw_vers', ['-buildVersion']),
    arch: process.arch,
    schemaSupported: supported,
    generatedAt: new Date().toISOString(),
  };
}

function locateArtifacts(version) {
  const dmgDir = join(repoRoot, 'src-tauri/target/release/bundle/dmg');
  const dmgNames = existsSync(dmgDir)
    ? readdirSync(dmgDir).filter(
        (name) => name.startsWith(`Touchstone_${version}_`) && name.endsWith('.dmg'),
      )
    : [];
  if (dmgNames.length !== 1) {
    throw new Error(
      `未能唯一定位 macOS 安装包：期望 ${dmgDir} 下 1 个 Touchstone_${version}_*.dmg，实际 ${dmgNames.length} 个`,
    );
  }
  const dmgFile = join(dmgDir, dmgNames[0]);
  const executableFile = join(
    repoRoot,
    'src-tauri/target/release/bundle/macos/Touchstone.app/Contents/MacOS/touchstone',
  );
  if (!existsSync(executableFile)) {
    throw new Error(`缺少 macOS 可执行文件：${rel(executableFile)}`);
  }
  return { dmgFile, executableFile };
}

function artifactInfo(file) {
  const bytes = statSync(file).size;
  if (!Number.isInteger(bytes) || bytes <= 0) throw new Error(`产物为空：${rel(file)}`);
  return { path: rel(file), bytes, sha256: sha256FileHex(file) };
}

function currentUsername() {
  try {
    return userInfo().username;
  } catch {
    return process.env.USER ?? '';
  }
}

function leakOptions() {
  return { repoRoot, home: homedir(), username: currentUsername() };
}

function sanitizeOptions() {
  return { repoRoot, home: homedir() };
}

function readEvidence({ options, head, dirty }) {
  const coverageFile = join(repoRoot, 'coverage/coverage-summary.json');
  if (!existsSync(coverageFile)) {
    throw new Error('缺少 coverage/coverage-summary.json，请先运行 pnpm test:coverage');
  }
  const coverageRaw = readJson('coverage/coverage-summary.json', coverageFile);
  const baseline = readJson(
    'docs/baselines/coverage.json',
    join(repoRoot, 'docs/baselines/coverage.json'),
  );
  const guard = coverageGuard({
    coverage: coverageRaw,
    baseline: baseline.metrics ?? {},
    final: true,
  });
  if (guard.problems.length > 0) throw new Error(`覆盖率证据无效：${guard.problems.join('；')}`);
  const coveragePayload = sanitizeCoverageSummary(coverageRaw, sanitizeOptions());
  const sanitizedGuard = coverageGuard({
    coverage: coveragePayload,
    baseline: baseline.metrics ?? {},
    final: true,
  });
  if (sanitizedGuard.problems.length > 0) {
    throw new Error(`脱敏后的覆盖率证据无效：${sanitizedGuard.problems.join('；')}`);
  }
  const coverage = {
    status: 'passed',
    file: 'evidence/coverage-summary.json',
    metrics: {
      lines: coverageRaw.total.lines.pct,
      statements: coverageRaw.total.statements.pct,
      functions: coverageRaw.total.functions.pct,
      branches: coverageRaw.total.branches.pct,
    },
  };

  const perfFile = findLatestResultFile(join(repoRoot, 'docs/benchmarks/results'));
  if (!perfFile || !existsSync(perfFile)) {
    throw new Error('缺少性能基线结果，请先运行 pnpm perf:foundation');
  }
  const perfRaw = readJson(rel(perfFile), perfFile);
  const perfViolations = validatePerfResult(perfRaw, readQualityGates().perf, {
    expectedCommit: evidenceCommit(),
  });
  if (perfViolations.length > 0) throw new Error(`性能证据无效：${perfViolations.join('、')}`);
  const perfPayload = sanitizeEvidenceJson(perfRaw, sanitizeOptions());
  const perf = {
    status: 'passed',
    file: 'evidence/perf-foundation.json',
    resultFile: rel(perfFile),
    date: perfRaw.date,
    commit: perfRaw.commit,
    metrics: {
      launchMedianMs: perfRaw.metrics.launch.medianMs,
      firstPaintMedianMs: perfRaw.metrics.firstPaint.medianMs,
      indexLoadMedianMs: perfRaw.metrics.indexLoad.medianMs,
      retrievalP95Ms: perfRaw.metrics.retrieval.p95Ms,
    },
  };

  const e2eFile = join(repoRoot, 'reports/e2e-results.json');
  if (!existsSync(e2eFile)) {
    throw new Error('缺少 reports/e2e-results.json，请先运行 pnpm test:e2e');
  }
  const e2eRaw = readJson('reports/e2e-results.json', e2eFile);
  const e2eStats = validateE2eResults(e2eRaw);
  const e2ePayload = sanitizeEvidenceJson(e2eRaw, sanitizeOptions());
  const e2e = { status: 'passed', file: 'evidence/e2e-results.json', stats: e2eStats };

  const defaultDesktop = join(repoRoot, 'reports/e2e-desktop/summary.json');
  const desktopDecision = resolveE2eDesktopEvidence({
    manualSummaryPath: options.e2eDesktopSummary,
    localSummaryPath: defaultDesktop,
    head,
    dirty,
    noFetchCi: options.noFetchCi,
  });
  const desktopPayload = desktopDecision.raw
    ? sanitizeEvidenceJson(desktopDecision.raw, sanitizeOptions())
    : null;
  const e2eDesktop =
    desktopDecision.status === 'passed'
      ? {
          status: 'passed',
          file: desktopDecision.file,
          source: desktopDecision.source,
          ...desktopDecision.stats,
          ...(desktopDecision.runId ? { runId: desktopDecision.runId } : {}),
          ...(desktopDecision.runHeadSha ? { runHeadSha: desktopDecision.runHeadSha } : {}),
        }
      : {
          status: desktopDecision.status,
          file: null,
          ...(desktopDecision.reasonCode ? { reasonCode: desktopDecision.reasonCode } : {}),
          reason: desktopDecision.reason ?? '桌面端 E2E 证据不可用',
          ...(desktopDecision.runId ? { runId: desktopDecision.runId } : {}),
          ...(desktopDecision.runHeadSha ? { runHeadSha: desktopDecision.runHeadSha } : {}),
        };

  return {
    payloads: {
      coverage: coveragePayload,
      perf: perfPayload,
      e2e: e2ePayload,
      desktop: desktopPayload,
    },
    evidence: { coverage, perf, e2e, e2eDesktop },
    e2eStats,
  };
}

function buildDraft({ version, since, commits, artifacts, dirty, head, e2eStats }) {
  const base = renderDraft({
    versionLabel: version,
    since,
    until: 'HEAD',
    commits,
    generatedAt: formatLocalDate(),
  });
  const lines = [
    base.trimEnd(),
    '',
    `## 本次构建产物（${version}）`,
    '',
    `- 提交：\`${head}\`（dirty：${dirty ? 'true' : 'false'}）`,
    `- macOS 安装包：\`${artifacts.dmg.path}\`（${artifacts.dmg.bytes} 字节）`,
    `- 可执行文件：\`${artifacts.appExecutable.path}\`（${artifacts.appExecutable.bytes} 字节）`,
    `- SHA-256（dmg）：\`${artifacts.dmg.sha256}\``,
    `- SHA-256（可执行文件）：\`${artifacts.appExecutable.sha256}\``,
    `- 验证命令摘要：\`pnpm check:full\` 通过；\`pnpm test:e2e\` 通过（${e2eStats.expected} 个用例）；\`pnpm exec tauri build\` 通过`,
    `- 人工确认提示：请人工确认后再写入 \`docs/releases/${version}.md\`；本脚本不自动修改发布说明。`,
    '',
  ];
  const text = lines.join('\n');
  assertNoLeak(text, 'release-notes.draft.md');
  return text;
}

function main() {
  if (process.platform !== 'darwin') {
    process.stderr.write(
      'release-package: 当前只支持 macOS（darwin）单平台打包；Windows/Linux 安装包与 CI 发布留待 P2\n',
    );
    process.exit(1);
  }
  const options = parseCliArgs(process.argv.slice(2));
  const versionSources = readVersionSources(repoRoot);
  const violations = checkVersionSources(versionSources);
  if (violations.length > 0) {
    throw new Error(
      `版本号/环境校验失败：${violations.map((item) => `${item.rule} ${item.detail}`).join('；')}`,
    );
  }
  const version = versionSources.appVersion;

  runStep('pnpm check:full', 'pnpm', ['check:full']);
  const e2eEnv = { ...process.env };
  delete e2eEnv.CI;
  runStep('pnpm test:e2e', 'pnpm', ['test:e2e'], e2eEnv);
  runStep('pnpm exec tauri build', 'pnpm', ['exec', 'tauri', 'build']);

  const head = commandOutput('git', ['rev-parse', 'HEAD']);
  const dirty = commandOutput('git', ['status', '--porcelain']).length > 0;
  const { dmgFile, executableFile } = locateArtifacts(version);
  const artifacts = {
    dmg: artifactInfo(dmgFile),
    appExecutable: artifactInfo(executableFile),
  };
  const evidenceInput = readEvidence({ options, head, dirty });
  const environment = collectEnvironment();
  assertNoLeak(environment, 'evidence/environment.json');

  const notesPath = join(repoRoot, 'docs/releases', `${version}.md`);
  const notesText = readFileSync(notesPath, 'utf8');
  const since = extractReleaseCommit(notesText);
  if (!since) {
    throw new Error(`docs/releases/${version}.md 未找到可解析的「提交」字段，无法生成发布说明草稿`);
  }
  const commits = readGitCommits({ cwd: repoRoot, since, until: 'HEAD' });
  const releaseVersions = readdirSync(join(repoRoot, 'docs/releases'))
    .filter((name) => /^\d+\.\d+\.\d+\.md$/.test(name))
    .map((name) => name.replace(/\.md$/, ''));
  const previousVersion = pickPreviousVersion(releaseVersions, version);
  const baseDraft = renderDraft({
    versionLabel: version,
    since,
    until: 'HEAD',
    commits,
    generatedAt: formatLocalDate(),
  });
  const policy = evaluateVersionPolicy({
    previousVersion,
    nextVersion: version,
    commits,
    releaseNotes: baseDraft,
  });
  const draftText = buildDraft({
    version,
    since,
    commits,
    artifacts,
    dirty,
    head,
    e2eStats: evidenceInput.e2eStats,
  });
  const releaseNotesNotUpdated = !isReleaseNotesUpdated(notesText, {
    commit: head,
    dmgSha256: artifacts.dmg.sha256,
  });

  const notesCheck = validateReleaseNotes({
    notesText,
    version,
    head,
    dmgSha256: artifacts.dmg.sha256,
  });
  const state = collectEvidenceState({
    coverage: evidenceInput.evidence.coverage,
    perf: evidenceInput.evidence.perf,
    e2e: evidenceInput.evidence.e2e,
    e2eDesktop: evidenceInput.evidence.e2eDesktop,
    dirty,
    policy,
    releaseNotesNotUpdated,
    releaseNotesWarnings: notesCheck.warnings,
  });
  const generatedAt = new Date().toISOString();
  const outRel = `reports/release/${version}-${formatReleaseTimestamp(new Date())}`;
  const outDir = join(repoRoot, outRel);
  if (existsSync(outDir)) throw new Error(`输出目录已存在：${outRel}`);
  mkdirSync(join(outDir, 'evidence'), { recursive: true });

  const writeEvidenceJson = (name, payload) => {
    writeFileSync(join(outDir, 'evidence', name), `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  };
  writeEvidenceJson('coverage-summary.json', evidenceInput.payloads.coverage);
  writeEvidenceJson('perf-foundation.json', evidenceInput.payloads.perf);
  writeEvidenceJson('e2e-results.json', evidenceInput.payloads.e2e);
  if (evidenceInput.payloads.desktop) {
    writeEvidenceJson('e2e-desktop-summary.json', evidenceInput.payloads.desktop);
  }
  writeEvidenceJson('environment.json', environment);

  const manifest = buildManifest({
    version,
    platform: 'macOS',
    commit: head,
    dirty,
    generatedAt,
    artifacts,
    evidence: {
      ...state.evidence,
      environment: {
        file: 'evidence/environment.json',
        node: environment.node,
        pnpm: environment.pnpm,
        rustc: environment.rustc,
        cargo: environment.cargo,
        os: environment.os,
        osVersion: environment.osVersion,
        osBuild: environment.osBuild,
        arch: environment.arch,
        schemaSupported: environment.schemaSupported,
      },
    },
    versionPolicy: {
      previousVersion,
      nextVersion: version,
      ok: policy.ok,
      problems: policy.problems,
      breakingCommitCount: policy.breakingCommitCount,
    },
    releaseReady: state.releaseReady,
    reasons: state.reasons,
    warnings: state.warnings,
    schemaCompat: {
      supportedMigrations: environment.schemaSupported,
      rejectionCode: 'DB_MIGRATION_FAILED',
    },
  });
  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  writeFileSync(join(outDir, 'release-notes.draft.md'), draftText, 'utf8');

  const tarFile = join(outDir, 'release-evidence.tar.gz');
  const tarResult = spawnSync('tar', ['-czf', tarFile, '-C', outDir, 'manifest.json', 'evidence'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  if (tarResult.error) throw new Error(`tar 启动失败：${tarResult.error.message}`);
  if (tarResult.status !== 0) {
    throw new Error(
      `tar 打包证据失败（exit ${String(tarResult.status)}）：${String(tarResult.stderr).trim()}`,
    );
  }
  const listing = commandOutput('tar', ['-tzf', tarFile]);
  for (const entry of listing.split('\n').filter(Boolean)) {
    if (entry.startsWith('/') || entry.split('/').includes('..') || entry.includes('/Users/')) {
      throw new Error(`release-evidence.tar.gz 含非法路径：${entry}`);
    }
  }
  const tarSha256 = sha256FileHex(tarFile);
  const tarRel = `${outRel}/release-evidence.tar.gz`;
  const checksumText = formatSha256Sums([
    { path: artifacts.dmg.path, sha256: artifacts.dmg.sha256 },
    { path: tarRel, sha256: tarSha256 },
  ]);
  writeFileSync(join(outDir, 'SHA256SUMS.txt'), checksumText, 'utf8');
  for (const line of checksumText.trim().split('\n')) {
    const [hash, ...rest] = line.split('  ');
    const path = rest.join('  ');
    if (sha256FileHex(join(repoRoot, path)) !== hash) {
      throw new Error(`SHA256SUMS 与实际哈希不一致：${path}`);
    }
  }

  // 脱敏自检：manifest/草稿/SHA256SUMS/evidence 与 tar 成员内容都不得出现绝对路径或用户名。
  const leakAuditOptions = leakOptions();
  const leaks = [];
  for (const name of ['manifest.json', 'release-notes.draft.md', 'SHA256SUMS.txt']) {
    const file = join(outDir, name);
    leaks.push(
      ...findLeaks(readFileSync(file, 'utf8'), leakAuditOptions).map((leak) => ({
        ...leak,
        trail: `${name}${leak.trail.replace(/^\$/, '')}`,
      })),
    );
  }
  for (const name of readdirSync(join(outDir, 'evidence')).sort()) {
    const file = join(outDir, 'evidence', name);
    leaks.push(
      ...findLeaks(readFileSync(file, 'utf8'), leakAuditOptions).map((leak) => ({
        ...leak,
        trail: `evidence/${name}${leak.trail.replace(/^\$/, '')}`,
      })),
    );
  }
  leaks.push(...auditTarContents(tarFile, leakAuditOptions));
  if (leaks.length > 0) {
    throw new Error(`证据脱敏自检失败（发现绝对路径/用户名泄漏）：${formatLeaks(leaks)}`);
  }

  const warn = (text) => process.stderr.write(`release-package: WARN ${text}\n`);
  if (dirty) {
    warn('dirty-workspace：当前包来自未提交工作区，仅用于验证，不得作为正式发布物');
  }
  if (!policy.ok) warn(`version-policy-failed：${policy.problems.join('；')}`);
  if (state.evidence.e2eDesktop.status !== 'passed') {
    const code = state.evidence.e2eDesktop.reasonCode ?? 'e2e-desktop-failed';
    warn(`${code}：${state.evidence.e2eDesktop.reason ?? '桌面端 E2E 证据不可用'}`);
  }
  if (releaseNotesNotUpdated) {
    warn(
      `release-notes-not-updated：docs/releases/${version}.md 尚未按本次产物更新，需人工确认草稿后写入`,
    );
  }
  for (const warning of notesCheck.warnings) {
    warn(`${warning}：${notesCheck.details.join('；')}`);
  }
  process.stdout.write(
    `release-package: dmg ${artifacts.dmg.path} (${artifacts.dmg.bytes} bytes) sha256=${artifacts.dmg.sha256}\n`,
  );
  process.stdout.write(
    `release-package: evidence ${tarRel} (${statSync(tarFile).size} bytes) sha256=${tarSha256}\n`,
  );
  process.stdout.write(
    `release-package: ok (${version}) dir=${outRel} sha256=${artifacts.dmg.sha256} releaseReady=${state.releaseReady}\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main();
  } catch (error) {
    process.stderr.write(
      `release-package: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exit(1);
  }
}

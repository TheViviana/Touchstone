/**
 * P1-5 发布工程纯核心（ADR 0070）：哈希/校验和/证据校验/状态判定/清单构造与路径泄漏守卫。
 * 不启动构建、不写仓库文件，便于门禁单测与 release-package.mjs 复用。
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';

const SHA256 = /^[0-9a-f]{64}$/;
const FORBIDDEN_PATH = /(^|[\s'"`(])\/(?:Users|home|private\/var|var\/folders)\//;

export function sha256FileHex(file) {
  const hash = createHash('sha256');
  hash.update(readFileSync(file));
  return hash.digest('hex');
}

export function sha256TextHex(text) {
  return createHash('sha256').update(String(text), 'utf8').digest('hex');
}

export function assertSafeRelativePath(value, label = 'path') {
  const text = String(value ?? '').trim();
  if (!text) throw new Error(`${label} 不能为空`);
  if (text.includes('\\')) throw new Error(`${label} 必须是 POSIX 相对路径：${text}`);
  if (text.startsWith('/') || /^[A-Za-z]:/.test(text)) {
    throw new Error(`${label} 不能是绝对路径：${text}`);
  }
  if (text.split('/').includes('..')) throw new Error(`${label} 不能越出仓库：${text}`);
  if (text.includes('/Users/') || /^Users\//.test(text) || text.includes('/home/')) {
    throw new Error(`${label} 泄漏用户目录：${text}`);
  }
  return text;
}

export function assertNoLeak(value, context = 'document') {
  const home = homedir();
  const visit = (node, trail) => {
    if (typeof node === 'string') {
      if (
        node.includes('/Users/') ||
        node.includes('/home/') ||
        /[A-Za-z]:\\Users\\/.test(node) ||
        FORBIDDEN_PATH.test(node) ||
        (home && node.includes(home))
      ) {
        throw new Error(`${context} 不得包含绝对路径或用户名泄漏（${trail}）`);
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item, index) => visit(item, `${trail}[${index}]`));
      return;
    }
    if (node && typeof node === 'object') {
      for (const [key, item] of Object.entries(node)) visit(item, `${trail}.${key}`);
    }
  };
  visit(value, '$');
  return value;
}

export function formatSha256Sums(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error('SHA256SUMS 至少需要一条记录');
  }
  const normalized = entries.map((entry) => {
    const item = Array.isArray(entry) ? { path: entry[0], sha256: entry[1] } : entry;
    const path = assertSafeRelativePath(item?.path, 'checksum path');
    const sha256 = String(item?.sha256 ?? '');
    if (!SHA256.test(sha256)) throw new Error(`SHA-256 非法：${path}`);
    return { path, sha256 };
  });
  normalized.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  const seen = new Set();
  for (const item of normalized) {
    if (seen.has(item.path)) throw new Error(`SHA256SUMS 路径重复：${item.path}`);
    seen.add(item.path);
  }
  return `${normalized.map((item) => `${item.sha256}  ${item.path}`).join('\n')}\n`;
}

export function validateE2eResults(results) {
  if (!results || typeof results !== 'object' || Array.isArray(results)) {
    throw new Error('Playwright 结果不是 JSON 对象');
  }
  const stats = results.stats;
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) {
    throw new Error('Playwright 结果缺少 stats');
  }
  if (!Number.isInteger(stats.expected) || stats.expected <= 0) {
    throw new Error('Playwright 结果未记录已运行用例（stats.expected 必须 > 0）');
  }
  const problems = [];
  for (const key of ['unexpected', 'skipped', 'flaky']) {
    if (stats[key] !== 0) problems.push(`${key}=${String(stats[key])}`);
  }
  if (problems.length > 0) {
    throw new Error(`Playwright 结果不满足全通过要求（${problems.join('、')}）`);
  }
  return {
    expected: stats.expected,
    unexpected: stats.unexpected,
    skipped: stats.skipped,
    flaky: stats.flaky,
  };
}

export function validateE2eDesktopSummary(summary) {
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
    throw new Error('桌面端 E2E summary 不是 JSON 对象');
  }
  if (summary.ok !== true) throw new Error('桌面端 E2E summary.ok 不为 true');
  if (summary.failure !== null && summary.failure !== undefined) {
    throw new Error(`桌面端 E2E 存在失败项：${String(summary.failure)}`);
  }
  if (summary.sessions !== 6) {
    throw new Error(`桌面端 E2E sessions 应为 6，实际 ${String(summary.sessions)}`);
  }
  if (summary.assertionsTotal !== 20 || summary.assertionsPassed !== 20) {
    throw new Error(
      `桌面端 E2E 断言应为 20/20，实际 ${String(summary.assertionsPassed)}/${String(summary.assertionsTotal)}`,
    );
  }
  if (!Array.isArray(summary.assertions) || summary.assertions.length !== 20) {
    throw new Error('桌面端 E2E assertions 必须为 20 项明细');
  }
  const failed = summary.assertions.filter((item) => !item || item.ok !== true);
  if (failed.length > 0) {
    throw new Error(`桌面端 E2E 存在未通过断言：${String(failed.length)} 项`);
  }
  return {
    sessions: summary.sessions,
    assertionsTotal: summary.assertionsTotal,
    assertionsPassed: summary.assertionsPassed,
  };
}

function normalizeEvidence(input) {
  if (!input || typeof input !== 'object') return { status: 'unavailable' };
  if (input.status === 'passed' || input.status === 'unavailable' || input.status === 'failed') {
    return input;
  }
  return { ...input, status: 'failed' };
}

export function collectEvidenceState({
  coverage,
  perf,
  e2e,
  e2eDesktop,
  dirty = true,
  policy,
  releaseNotesNotUpdated = false,
  releaseNotesWarnings = [],
} = {}) {
  const states = {
    coverage: normalizeEvidence(coverage),
    perf: normalizeEvidence(perf),
    e2e: normalizeEvidence(e2e),
    e2eDesktop: normalizeEvidence(e2eDesktop),
  };
  const reasons = [];
  const warnings = [];
  if (dirty) reasons.push('dirty-workspace');
  if (!policy || policy.ok !== true) reasons.push('version-policy-failed');
  for (const key of ['coverage', 'perf', 'e2e']) {
    const status = states[key].status;
    if (status === 'passed') continue;
    reasons.push(`${key}-evidence-${status === 'unavailable' ? 'unavailable' : 'invalid'}`);
  }
  if (states.e2eDesktop.status !== 'passed') {
    const fallback =
      states.e2eDesktop.status === 'unavailable' ? 'e2e-desktop-unavailable' : 'e2e-desktop-failed';
    const code =
      typeof states.e2eDesktop.reasonCode === 'string' && states.e2eDesktop.reasonCode !== ''
        ? states.e2eDesktop.reasonCode
        : fallback;
    reasons.push(code);
  }
  if (releaseNotesNotUpdated) warnings.push('release-notes-not-updated');
  for (const warning of Array.isArray(releaseNotesWarnings) ? releaseNotesWarnings : []) {
    if (typeof warning === 'string' && warning !== '' && !warnings.includes(warning)) {
      warnings.push(warning);
    }
  }
  return {
    releaseReady: reasons.length === 0,
    reasons,
    warnings,
    evidence: states,
  };
}

export function formatReleaseTimestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return [
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`,
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`,
  ].join('-');
}

export function pickPreviousVersion(versions, currentVersion) {
  const current = parseVersionParts(currentVersion);
  const parsed = (Array.isArray(versions) ? versions : [])
    .map((version) => ({ raw: String(version), parts: parseVersionParts(version) }))
    .filter((item) => item.parts && current && compareParts(item.parts, current) < 0)
    .sort((left, right) => compareParts(left.parts, right.parts));
  return parsed.length > 0 ? parsed[parsed.length - 1].raw : String(currentVersion);
}

function parseVersionParts(text) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(text ?? '').trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareParts(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] < right[index] ? -1 : 1;
  }
  return 0;
}

export function isReleaseNotesUpdated(notesText, { commit, dmgSha256 }) {
  const text = String(notesText ?? '');
  return Boolean(commit && dmgSha256 && text.includes(commit) && text.includes(dmgSha256));
}

/**
 * 发布说明与本次真实产物的一致性校验（T3 · D1）：
 * 文中出现 SHA-256（64 位 hex）须与 dmg 哈希一致；出现 7–40 位提交号须是 HEAD 前缀；
 * 标题版本须与本次版本一致。只产出 warning，不修改发布说明文件。
 */
export function validateReleaseNotes({ notesText, version, head, dmgSha256 } = {}) {
  const text = String(notesText ?? '');
  const warnings = [];
  const details = [];
  const hashes = new Set();
  for (const line of text.split('\n')) {
    if (!/sha-?256/i.test(line)) continue;
    for (const match of line.matchAll(/\b([0-9a-fA-F]{64})\b/g)) hashes.add(match[1].toLowerCase());
  }
  if (dmgSha256) {
    const actual = String(dmgSha256).toLowerCase();
    const mismatched = [...hashes].filter((hash) => hash !== actual);
    if (mismatched.length > 0) {
      warnings.push('release-notes-sha-mismatch');
      details.push(`发布说明 SHA-256（${mismatched.join('、')}）≠ 本次 dmg ${actual}`);
    }
  }
  const commits = new Set();
  for (const line of text.split('\n')) {
    for (const match of line.matchAll(/(?<![0-9a-fA-F])([0-9a-f]{7,40})(?![0-9a-fA-F])/g)) {
      const candidate = match[1].toLowerCase();
      if ([...hashes].some((hash) => hash.includes(candidate))) continue;
      // 64 位哈希的内部片段已被 hashes 覆盖；纯年份/日期不会被 7 位 hex 匹配。
      commits.add(candidate);
    }
  }
  if (head) {
    const normalizedHead = String(head).toLowerCase();
    const mismatched = [...commits].filter((commit) => !normalizedHead.startsWith(commit));
    if (mismatched.length > 0) {
      warnings.push('release-notes-commit-mismatch');
      details.push(`发布说明提交号（${mismatched.join('、')}）与 HEAD ${normalizedHead} 不一致`);
    }
  }
  const titleVersion = /^#\s+v?(\d+\.\d+\.\d+)\b/m.exec(text)?.[1];
  if (version && titleVersion && titleVersion !== version) {
    warnings.push('release-notes-version-mismatch');
    details.push(`发布说明标题版本 ${titleVersion} ≠ 当前版本 ${version}`);
  }
  return {
    warnings: [...new Set(warnings)],
    details,
    hashes: [...hashes],
    commits: [...commits],
  };
}

export function buildManifest({
  version,
  platform = 'macOS',
  commit,
  dirty,
  generatedAt,
  artifacts,
  evidence,
  versionPolicy,
  releaseReady,
  reasons = [],
  warnings = [],
  schemaCompat,
} = {}) {
  if (typeof version !== 'string' || version.trim() === '') {
    throw new Error('manifest.version 不能为空');
  }
  const manifest = {
    schemaFormatVersion: 1,
    product: 'Touchstone',
    version,
    platform,
    generatedAt,
    git: { commit: String(commit ?? ''), dirty: Boolean(dirty) },
    artifacts: { ...(artifacts ?? {}) },
    evidence: { ...(evidence ?? {}) },
    versionPolicy: versionPolicy ?? { ok: false, problems: ['missing-policy'] },
    releaseReady: Boolean(releaseReady),
    reasons: Array.isArray(reasons) ? [...reasons] : [],
    warnings: Array.isArray(warnings) ? [...warnings] : [],
    schemaCompat: schemaCompat ?? { supportedMigrations: [] },
  };
  const artifactEntries = Object.entries(manifest.artifacts);
  if (artifactEntries.length === 0) throw new Error('manifest.artifacts 不能为空');
  for (const [name, artifact] of artifactEntries) {
    if (!artifact || typeof artifact !== 'object') {
      throw new Error(`manifest.artifacts.${name} 必须是对象`);
    }
    assertSafeRelativePath(artifact.path, `manifest.artifacts.${name}.path`);
    if (!Number.isInteger(artifact.bytes) || artifact.bytes <= 0) {
      throw new Error(`manifest.artifacts.${name}.bytes 必须为正整数`);
    }
    if (!SHA256.test(String(artifact.sha256 ?? ''))) {
      throw new Error(`manifest.artifacts.${name}.sha256 非法`);
    }
  }
  for (const key of ['coverage', 'perf', 'e2e', 'e2eDesktop', 'environment']) {
    const entry = manifest.evidence[key];
    if (entry && typeof entry === 'object' && entry.file) {
      assertSafeRelativePath(entry.file, `manifest.evidence.${key}.file`);
    }
  }
  assertNoLeak(manifest, 'manifest.json');
  return manifest;
}

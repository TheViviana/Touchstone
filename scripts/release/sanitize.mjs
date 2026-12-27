/**
 * 发布证据脱敏与泄漏审计（T3 · D1，ADR 0075）：
 * 复制进证据包的覆盖率/桌面端 summary 等原始 JSON 必须去掉本机绝对路径、用户名与仓库根路径；
 * 同时提供统一的泄漏扫描函数，供打包脚本对 manifest/草稿/SHA256SUMS/tar 成员做自检。
 * 纯函数不读仓库状态，便于门禁单测。
 */
import { spawnSync } from 'node:child_process';

function normalizeSlashes(value) {
  return String(value).replace(/\\/g, '/');
}

function stripLeadingDotSlash(value) {
  return value.replace(/^\.\//, '');
}

const SOURCE_SEGMENT = /(?:^|\/)(src|scripts|tests|docs|e2e|config)(\/.*)?$/;

/** 把本机绝对路径（POSIX / Windows 盘符 / 含空格目录）改写成仓库相对路径。 */
export function relativizePath(raw, { repoRoot = '', rootName = 'Touchstone' } = {}) {
  const value = String(raw ?? '');
  if (value === '') return '';
  const normalized = normalizeSlashes(value);
  const absolute = normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized);
  if (!absolute) return stripLeadingDotSlash(normalized);
  const root = repoRoot ? normalizeSlashes(repoRoot).replace(/\/+$/, '') : '';
  if (root) {
    const lowerValue = normalized.toLowerCase();
    const lowerRoot = root.toLowerCase();
    if (lowerValue === lowerRoot) return '';
    if (lowerValue.startsWith(`${lowerRoot}/`)) {
      return stripLeadingDotSlash(normalized.slice(root.length + 1));
    }
  }
  const marker = `/${rootName}/`;
  const markerIndex = normalized.toLowerCase().lastIndexOf(marker.toLowerCase());
  if (markerIndex >= 0) {
    return stripLeadingDotSlash(normalized.slice(markerIndex + marker.length));
  }
  const segment = SOURCE_SEGMENT.exec(normalized);
  if (segment) {
    const offset = segment.index + (normalized[segment.index] === '/' ? 1 : 0);
    return stripLeadingDotSlash(normalized.slice(offset));
  }
  const parts = normalized.split('/').filter(Boolean);
  return parts.at(-1) ?? normalized;
}

export function isAbsoluteLikePath(value) {
  const normalized = normalizeSlashes(String(value ?? ''));
  return (
    normalized.startsWith('/') ||
    /^[A-Za-z]:\//.test(normalized) ||
    normalized.includes('/Users/') ||
    normalized.includes('/home/') ||
    /[A-Za-z]:\/Users\//i.test(normalized)
  );
}

/** 覆盖率 summary：total 原样保留，其余文件 key 改写为仓库相对路径。 */
export function sanitizeCoverageSummary(coverage, options = {}) {
  if (!coverage || typeof coverage !== 'object' || Array.isArray(coverage)) {
    throw new Error('覆盖率 summary 不是 JSON 对象');
  }
  if (!coverage.total || typeof coverage.total !== 'object') {
    throw new Error('覆盖率 summary 缺少 total');
  }
  const out = { total: structuredClone(coverage.total) };
  for (const [key, value] of Object.entries(coverage)) {
    if (key === 'total') continue;
    const relative = relativizePath(key, options);
    if (!relative || isAbsoluteLikePath(relative)) {
      throw new Error(`覆盖率 key 无法脱敏为相对路径：${key}`);
    }
    out[relative] = structuredClone(value);
  }
  return out;
}

/** 字符串脱敏：去仓库根、用户目录与临时目录的机器前缀，保留可读的相对文件名。 */
export function sanitizeText(raw, { repoRoot = '', home = '' } = {}) {
  let text = String(raw ?? '');
  const roots = new Set();
  if (repoRoot) {
    roots.add(String(repoRoot));
    roots.add(normalizeSlashes(repoRoot));
    roots.add(normalizeSlashes(repoRoot).replace(/\//g, '\\'));
  }
  if (home) {
    roots.add(String(home));
    roots.add(normalizeSlashes(home));
    roots.add(normalizeSlashes(home).replace(/\//g, '\\'));
  }
  // 先替换带尾部斜杠的长前缀，避免留下开头的 `/`。
  const variants = [...roots]
    .filter(Boolean)
    .flatMap((root) => [`${root}/`, `${root}\\`, root])
    .sort((left, right) => right.length - left.length);
  for (const variant of variants) {
    text = text.split(variant).join('');
  }
  text = text
    .replace(/\/Users\/[^/\\\s"']+[\\/]?/g, '')
    .replace(/\/home\/[^/\\\s"']+[\\/]?/g, '')
    .replace(/[A-Za-z]:\\Users\\[^\\\s"']+\\?/g, '')
    .replace(/[A-Za-z]:\/Users\/[^/\s"']+\/?/g, '');
  text = text.replace(/\/(?:private\/)?var\/folders\/[^\s"']+/g, (match) => {
    const pieces = match.split('/').filter(Boolean);
    return pieces.at(-1) ?? 'tmp';
  });
  return text;
}

/** 递归脱敏任意证据 JSON（字符串字段逐个清洗，结构保持不变）。 */
export function sanitizeEvidenceJson(value, options = {}) {
  if (typeof value === 'string') return sanitizeText(value, options);
  if (Array.isArray(value)) return value.map((item) => sanitizeEvidenceJson(item, options));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      const cleanKey = sanitizeText(key, options);
      out[cleanKey] = sanitizeEvidenceJson(item, options);
    }
    return out;
  }
  return value;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 在任意 JSON/文本树里扫描绝对路径、用户目录与用户名泄漏。 */
export function findLeaks(value, { username = '', home = '', repoRoot = '' } = {}) {
  const leaks = [];
  const homeVariants = [home, normalizeSlashes(home)]
    .filter((item) => typeof item === 'string' && item.length > 0)
    .map((item) => item.replace(/\/+$/, ''));
  const rootVariants = [repoRoot, normalizeSlashes(repoRoot)]
    .filter((item) => typeof item === 'string' && item.length > 0)
    .map((item) => item.replace(/\/+$/, ''));
  const usernamePattern =
    username !== ''
      ? new RegExp(
          `(?:/Users/|/home/|[A-Za-z]:[\\\\/]Users[\\\\/])${escapeRegExp(username)}(?:[\\\\/]|$)`,
          'i',
        )
      : null;
  const visit = (node, trail) => {
    if (typeof node === 'string') {
      const reasons = [];
      if (node.includes('/Users/')) reasons.push('users-dir');
      if (node.includes('/home/')) reasons.push('home-dir');
      if (/[A-Za-z]:[\\/]Users[\\/]/i.test(node)) reasons.push('windows-users-dir');
      if (/\/(?:private\/)?var\/(?:folders|tmp)\//.test(node)) reasons.push('temp-dir');
      if (homeVariants.some((variant) => variant !== '' && node.includes(variant))) {
        reasons.push('home-path');
      }
      if (rootVariants.some((variant) => variant !== '' && node.includes(variant))) {
        reasons.push('repo-root');
      }
      if (usernamePattern && usernamePattern.test(node)) reasons.push('username');
      if (reasons.length > 0) {
        leaks.push({ trail, reasons: [...new Set(reasons)], sample: node.slice(0, 160) });
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item, index) => visit(item, `${trail}[${index}]`));
      return;
    }
    if (node && typeof node === 'object') {
      for (const [key, item] of Object.entries(node)) {
        visit(item, `${trail}.${key}`);
      }
    }
  };
  visit(value, '$');
  return leaks;
}

export function formatLeaks(leaks) {
  return leaks
    .map((item) => `${item.trail}（${item.reasons.join('/')}）：${item.sample}`)
    .join('；');
}

/** 读取 tar 内文本成员并扫描路径/用户名泄漏（成员名与内容都检查）。 */
export function auditTarContents(tarFile, options = {}, { run = spawnSync } = {}) {
  const leaks = [];
  const list = run('tar', ['-tzf', tarFile], { encoding: 'utf8' });
  if (list.error || list.status !== 0) {
    throw new Error(
      `无法列出 tar 成员：${list.error ? list.error.message : String(list.stderr ?? '').trim()}`,
    );
  }
  const members = String(list.stdout ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  for (const member of members) {
    if (member.startsWith('/') || member.split('/').includes('..') || member.includes('/Users/')) {
      leaks.push({ trail: `tar:${member}`, reasons: ['member-path'], sample: member });
      continue;
    }
    if (!/\.(?:json|md|txt)$/.test(member)) continue;
    const content = run('tar', ['-xzOf', tarFile, member], { encoding: 'utf8' });
    if (content.error || content.status !== 0) {
      throw new Error(`无法读取 tar 成员 ${member}`);
    }
    for (const leak of findLeaks(String(content.stdout ?? ''), options)) {
      leaks.push({ ...leak, trail: `tar:${member}${leak.trail.replace(/^\$/, '')}` });
    }
  }
  return leaks;
}

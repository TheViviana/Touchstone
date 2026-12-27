#!/usr/bin/env node
/**
 * 发布说明草稿生成器（ADR 0070）：
 * 从 git log 读取区间提交，按 Conventional Commits 分组生成草稿；
 * 草稿仅供人工确认，不自动写入 docs/releases/<version>.md。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const GROUP_ORDER = [
  { key: 'feat', title: '新增' },
  { key: 'fix', title: '修复' },
  { key: 'perf', title: '性能' },
  { key: 'refactor', title: '重构' },
  { key: 'docs', title: '文档' },
  { key: 'test', title: '测试' },
  { key: 'build', title: '构建' },
  { key: 'ci', title: 'CI' },
  { key: 'other', title: '其他（未归类）' },
];
const GROUP_KEYS = new Set(GROUP_ORDER.map((item) => item.key));
const SKIP_SUBJECT = /^(Merge\b|Revert\b|fixup!|squash!)/;

export function shouldSkipSubject(subject) {
  return SKIP_SUBJECT.test(String(subject ?? '').trim());
}

export function extractBreakingReasons(body) {
  const text = String(body ?? '');
  const reasons = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^BREAKING[ -]CHANGE:\s*(.+)$/.exec(line.trim());
    if (match && match[1].trim() !== '') reasons.push(match[1].trim());
  }
  return reasons;
}

/** 解析单条提交；Merge/Revert/fixup/squash 返回 null（不静默当作普通条目）。 */
export function parseCommit({ hash, subject, body = '' }) {
  const rawSubject = String(subject ?? '').trim();
  if (!rawSubject || shouldSkipSubject(rawSubject)) return null;
  const fullHash = String(hash ?? '').trim();
  if (!fullHash) return null;
  const shortHash = fullHash.slice(0, 7);
  const reasons = extractBreakingReasons(body);
  const match = /^([A-Za-z]+)(?:\(([^)]+)\))?(!)?:\s+(.+)$/.exec(rawSubject);
  if (!match) {
    const breaking = reasons.length > 0;
    return {
      hash: fullHash,
      shortHash,
      type: 'other',
      rawType: null,
      scope: null,
      description: rawSubject,
      conventional: false,
      breaking,
      breakingReasons: breaking ? reasons : [],
    };
  }
  const rawType = match[1].toLowerCase();
  const type = GROUP_KEYS.has(rawType) ? rawType : 'other';
  const scope = match[2] ? match[2].trim() : null;
  const description = match[4].trim();
  const hasBang = match[3] === '!';
  const breaking = hasBang || reasons.length > 0;
  const breakingReasons = breaking
    ? reasons.length > 0
      ? reasons
      : ['标题带 ! 标记，但正文未提供 BREAKING CHANGE 原因']
    : [];
  return {
    hash: fullHash,
    shortHash,
    type,
    rawType,
    scope,
    description,
    conventional: true,
    breaking,
    breakingReasons,
  };
}

/** 解析 `git log --format=%H%x1f%s%x1f%b%x1e` 输出；跳过记录返回 null 已被过滤。 */
export function parseGitLog(output) {
  return String(output ?? '')
    .split('\x1e')
    .map((record) => record.replace(/^\r?\n/, ''))
    .filter((record) => record.trim() !== '')
    .map((record) => {
      const [hash = '', subject = '', body = ''] = record.split('\x1f');
      return parseCommit({ hash, subject, body });
    })
    .filter(Boolean);
}

export function formatLocalDate(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatCommitLine(commit, { withReason = false } = {}) {
  const scope = commit.scope ? `(${commit.scope})` : '';
  const type = commit.rawType ?? commit.type;
  const prefix = commit.conventional ? `${type}${scope}: ` : '';
  const reason =
    withReason && commit.breakingReasons && commit.breakingReasons.length > 0
      ? `（破坏性原因：${commit.breakingReasons.join('；')}）`
      : '';
  return `- \`${commit.shortHash}\` ${prefix}${commit.description}${reason}`;
}

/** 按固定顺序分组；breaking 仅放最前，不在类型组重复；空组不输出。 */
export function groupCommits(commits = []) {
  const groups = [];
  const breaking = commits.filter((commit) => commit.breaking);
  if (breaking.length > 0) {
    groups.push({ key: 'breaking', title: '破坏性变更', items: breaking });
  }
  for (const definition of GROUP_ORDER) {
    const items = commits.filter(
      (commit) =>
        !commit.breaking &&
        (commit.type === definition.key ||
          (definition.key === 'other' && !GROUP_KEYS.has(commit.type))),
    );
    if (items.length > 0) {
      groups.push({ key: definition.key, title: definition.title, items });
    }
  }
  return groups;
}

export function renderDraft({ versionLabel, since, until = 'HEAD', commits = [], generatedAt }) {
  const date = generatedAt ?? formatLocalDate();
  const groups = groupCommits(commits);
  const lines = [
    `# 发布说明草稿 · ${versionLabel}`,
    '',
    `- 版本：${versionLabel}`,
    `- 提交区间：\`${since}..${until}\``,
    `- 生成日期：${date}`,
    `- 提交数：${commits.length}`,
    `- 草稿：人工确认后写入 \`docs/releases/${versionLabel}.md\`，不自动修改发布说明；本文件由 \`pnpm release:notes:draft\` 生成。`,
    '',
  ];
  for (const group of groups) {
    lines.push(`### ${group.title}`, '');
    for (const item of group.items) {
      lines.push(formatCommitLine(item, { withReason: group.key === 'breaking' }));
    }
    lines.push('');
  }
  if (groups.length === 0) {
    lines.push('（本区间没有需要列入的提交）', '');
  }
  return lines.join('\n');
}

/** 从 docs/releases/<version>.md 的「提交」字段解析默认 --since（7–40 位十六进制）。 */
export function extractReleaseCommit(text) {
  const match = /^\s*[-*]?\s*提交[：:][^\n]*?\b([0-9a-f]{7,40})\b/m.exec(String(text ?? ''));
  return match ? match[1] : null;
}

export function resolveDefaultSince(root, version) {
  const file = join(root, 'docs/releases', `${version}.md`);
  if (!existsSync(file)) {
    throw new Error(`缺少 docs/releases/${version}.md，无法推断 --since；请显式传入 --since <ref>`);
  }
  const commit = extractReleaseCommit(readFileSync(file, 'utf8'));
  if (!commit) {
    throw new Error(
      `docs/releases/${version}.md 未找到可解析的「提交：<7-40 位提交号>」，请显式传入 --since <ref>`,
    );
  }
  return commit;
}

export function readGitCommits({ cwd, since, until = 'HEAD' }) {
  const from = String(since ?? '').trim();
  const to = String(until ?? 'HEAD').trim();
  if (!from || from.startsWith('-')) throw new Error(`非法 --since：${String(since)}`);
  if (!to || to.startsWith('-')) throw new Error(`非法 --until：${String(until)}`);
  const output = execFileSync('git', ['log', `${from}..${to}`, '--format=%H%x1f%s%x1f%b%x1e'], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  return parseGitLog(output);
}

export function parseArgs(argv, { root, defaultVersion }) {
  let since = null;
  let until = 'HEAD';
  let version = defaultVersion;
  let out = null;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--since' || arg === '--until' || arg === '--version' || arg === '--out') {
      const value = argv[index + 1];
      if (!value) throw new Error(`参数 ${arg} 需要值`);
      index += 1;
      if (arg === '--since') since = value;
      if (arg === '--until') until = value;
      if (arg === '--version') version = value;
      if (arg === '--out') out = value;
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  const resolvedSince = since ?? resolveDefaultSince(root, version);
  return { since: resolvedSince, until, version, out: out ? resolve(root, out) : null };
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const args = parseArgs(process.argv.slice(2), { root, defaultVersion: pkg.version });
  const commits = readGitCommits({ cwd: root, since: args.since, until: args.until });
  const text = renderDraft({
    versionLabel: args.version,
    since: args.since,
    until: args.until,
    commits,
    generatedAt: formatLocalDate(),
  });
  if (args.out) {
    mkdirSync(dirname(args.out), { recursive: true });
    writeFileSync(args.out, text, 'utf8');
  } else {
    process.stdout.write(text);
  }
  process.stdout.write(`release-notes-draft: ok (${commits.length} commits)\n`);
}

if (
  process.argv[1] &&
  import.meta.url ===
    pathToFileURL(isAbsolute(process.argv[1]) ? process.argv[1] : resolve(process.argv[1])).href
) {
  try {
    main();
  } catch (error) {
    process.stderr.write(
      `release-notes-draft: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exit(1);
  }
}

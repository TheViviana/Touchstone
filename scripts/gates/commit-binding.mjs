/**
 * 发布证据与代码提交绑定（ADR 0070 发布诚信原则）：
 * 记录与校验统一使用「有效代码提交」——HEAD 或最近一次改动代码路径的提交。
 * 证据本身写在 docs/ 下，提交证据产生的文档提交不应让刚生成的证据失效；
 * 一旦有代码路径变更，有效代码提交前移，旧 live/性能证据必须重跑。
 */
import { execFileSync } from 'node:child_process';

/** 影响运行时、评测、构建或发布行为的代码路径。 */
export const CODE_PATHS = [
  'src',
  'src-tauri/src',
  'src-tauri/Cargo.toml',
  'src-tauri/Cargo.lock',
  'src-tauri/build.rs',
  'src-tauri/capabilities',
  'src-tauri/tauri.conf.json',
  'scripts',
  'config',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'vite.config.ts',
  'tsconfig.json',
  'eslint.config.js',
  'index.html',
  'playwright.config.ts',
];

const COMMIT_HASH = /^[0-9a-f]{7,40}$/;

export function isCommitHash(value) {
  return typeof value === 'string' && COMMIT_HASH.test(value);
}

/** 短哈希与完整哈希只要至少 7 位且一方是另一方前缀，即视为同一提交。 */
export function commitsMatch(left, right) {
  if (!isCommitHash(left) || !isCommitHash(right)) return false;
  const [short, long] = left.length <= right.length ? [left, right] : [right, left];
  return long.startsWith(short);
}

function git(args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8' }).trim() || null;
  } catch {
    return null;
  }
}

/** 当前 HEAD 的完整提交号；读不到返回 null。 */
export function gitHead() {
  return git(['rev-parse', 'HEAD']);
}

/** 证据绑定使用的有效代码提交；读不到 git 时返回 null。 */
export function evidenceCommit() {
  const head = gitHead();
  if (!head) return null;
  const code = git(['rev-list', '-1', 'HEAD', '--', ...CODE_PATHS]);
  return code || head;
}

/**
 * 历史写入方的提交号解析：优先读本地 git 的有效代码提交（与校验端同源），
 * 仅在没有 git 环境时回退 CI 注入的提交环境变量。
 */
export function resolveEvidenceCommit({ readGit = evidenceCommit, env = process.env } = {}) {
  const fromGit = readGit();
  if (fromGit) return fromGit;
  return env.GITHUB_SHA || env.TOUCHSTONE_COMMIT || env.GIT_COMMIT || null;
}

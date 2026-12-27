/**
 * 版本语义策略（ADR 0070）：
 * - 0.x：允许破坏性变更，但存在 breaking 提交时草稿/发布说明必须含「破坏性变更」章节；
 * - >=1.0.0：严格 SemVer（breaking 升主、feat 至少升次、fix/perf/refactor 至少升补丁，且严格递增）；
 * - 非 SemVer 与版本倒退一律报错。
 * 纯函数，不读写文件，便于门禁单测与打包脚本复用。
 */
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const BREAKING_SECTION = /^#{1,6}\s*破坏性变更/m;

export function parseSemver(text) {
  if (typeof text !== 'string') return null;
  const match = SEMVER.exec(text.trim());
  if (!match) return null;
  const [major, minor, patch] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (![major, minor, patch].every(Number.isSafeInteger)) return null;
  return { major, minor, patch };
}

function compareSemver(left, right) {
  for (const key of ['major', 'minor', 'patch']) {
    if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1;
  }
  return 0;
}

export function hasBreakingSection(text) {
  return BREAKING_SECTION.test(String(text ?? ''));
}

export function evaluateVersionPolicy({
  previousVersion,
  nextVersion,
  commits = [],
  releaseNotes = '',
} = {}) {
  const problems = [];
  const previous = parseSemver(previousVersion);
  const next = parseSemver(nextVersion);
  if (!previous) {
    problems.push(`INVALID_SEMVER：上一版本 ${String(previousVersion)} 不是合法 SemVer`);
  }
  if (!next) {
    problems.push(`INVALID_SEMVER：目标版本 ${String(nextVersion)} 不是合法 SemVer`);
  }

  const list = Array.isArray(commits) ? commits : [];
  const breakingCommits = list.filter((commit) => commit && commit.breaking === true);
  const types = new Set(list.map((commit) => commit && commit.type).filter(Boolean));

  if (previous && next) {
    const comparison = compareSemver(next, previous);
    if (comparison < 0) {
      problems.push(`VERSION_REGRESSION：目标版本 ${nextVersion} 低于上一版本 ${previousVersion}`);
    }
    if (next.major === 0) {
      if (breakingCommits.length > 0 && !hasBreakingSection(releaseNotes)) {
        problems.push(
          'BREAKING_SECTION_MISSING：0.x 存在破坏性变更，发布说明/草稿必须包含「破坏性变更」章节标注',
        );
      }
    } else if (comparison >= 0) {
      if (comparison === 0) {
        problems.push(`VERSION_NOT_INCREMENTED：1.0+ 目标版本必须严格大于上一版本`);
      }
      if (breakingCommits.length > 0 && next.major <= previous.major) {
        problems.push('BREAKING_REQUIRES_MAJOR：存在破坏性变更时必须升级主版本');
      }
      if (types.has('feat') && !(next.major > previous.major || next.minor > previous.minor)) {
        problems.push('FEATURE_REQUIRES_MINOR：存在 feat 提交时至少升级次版本（或主版本）');
      }
      const hasFixLike = ['fix', 'perf', 'refactor'].some((type) => types.has(type));
      if (
        hasFixLike &&
        !(next.major > previous.major || next.minor > previous.minor || next.patch > previous.patch)
      ) {
        problems.push(
          'FIX_REQUIRES_PATCH：存在 fix/perf/refactor 提交时至少升级补丁版本（或更高版本）',
        );
      }
    }
  }

  return {
    ok: problems.length === 0,
    problems,
    breakingCommitCount: breakingCommits.length,
  };
}

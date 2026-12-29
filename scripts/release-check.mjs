import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  answerReleaseVerdict,
  goldCounts,
  goldHistoryConsistency,
  releaseVerdict,
} from './gates/rag-history.mjs';
import { coverageGuard } from './gates/baseline.mjs';
import { releaseNoteProblems } from './gates/release-notes.mjs';

/** 发布证据必须绑定当前代码：取 HEAD 提交号，失败即视为不可发布。 */
function gitHead() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

/** 发布证据必须来自默认引擎（ADR 0045：内置 RAG 接管）；external 旧证据不能为 builtin 背书。 */
export const RELEASE_RAG_ENGINE = 'builtin';

const root = process.cwd();
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const final = process.argv.includes('--release');
const problems = [];

function readJson(relative) {
  try {
    return JSON.parse(readFileSync(join(root, relative), 'utf8'));
  } catch {
    return null;
  }
}

function readJsonl(relative) {
  try {
    return readFileSync(join(root, relative), 'utf8')
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

if (!/^\d+\.\d+\.\d+$/.test(pkg.version)) {
  problems.push(`版本号不是语义化版本：${pkg.version}`);
}

if (!existsSync(join(root, 'dist/index.html'))) {
  problems.push('缺少 dist/index.html，请先跑 pnpm build');
}

// 版本同源：package.json 与 tauri.conf.json 必须一致（gate:versions 在提交前也查一次）。
const tauriConf = readJson('src-tauri/tauri.conf.json');
if (tauriConf && tauriConf.version !== pkg.version) {
  problems.push(
    `src-tauri/tauri.conf.json 版本 ${tauriConf.version} ≠ package.json ${pkg.version}`,
  );
}

// 覆盖率不得低于基线；无产物时日常口径显式告警，发布模式下阻断（不再静默跳过）。
const guard = coverageGuard({
  coverage: readJson('coverage/coverage-summary.json'),
  baseline: readJson('docs/baselines/coverage.json')?.metrics ?? {},
  final,
});
for (const warning of guard.warnings) {
  process.stdout.write(`release-check: WARN ${warning}\n`);
}
problems.push(...guard.problems);

// 两条独立断言：① 最近一次"通过"必须达标；② 最新一条必须 passed，否则要有五字段齐全的豁免。
// 发布口径还要核对 live 证据的引擎：默认引擎是 builtin，external 的旧通过不能为它背书。
const head = gitHead();
const gold = goldCounts(readJson('tests/fixtures/rag2/gold_set_v3.json'));
for (const [label, relative, judge, expectedEngine] of [
  ['RAG 回归', 'docs/baselines/rag-regression-history.jsonl', releaseVerdict, RELEASE_RAG_ENGINE],
  ['答案级评测', 'docs/baselines/rag-answer-history.jsonl', answerReleaseVerdict, null],
]) {
  const history = readJsonl(relative);
  const options = { final, expectedEngine, expectedCommit: head };
  if (label === '答案级评测') options.counts = { items: gold.items };
  const verdict = judge(history, options);
  for (const warning of verdict.warnings ?? []) {
    process.stdout.write(`release-check: WARN ${label} ${warning}\n`);
  }
  if (label === 'RAG 回归') {
    // 历史 passed 条目必须与当前金样题量一致：旧 v2 31 题不能为 v3 60 题背书。
    const stale = goldHistoryConsistency(
      history,
      goldCounts(readJson('tests/fixtures/rag2/gold_set_v3.json')),
    );
    for (const problem of stale.problems) {
      if (final) problems.push(problem);
      else process.stdout.write(`release-check: WARN ${problem}\n`);
    }
  }
  for (const item of verdict.waived) {
    const metric =
      label === 'RAG 回归'
        ? `retCov=${item.retCov}`
        : `accuracy=${item.accuracy} citationHitRate=${item.citationHitRate}`;
    process.stdout.write(
      `release-check: WAIVED ${label} ${item.waivedAt} → 至 ${item.waivedUntil} by=${item.waivedBy} ${item.waivedReason}（status=${item.status ?? 'passed'}, ${metric}）\n`,
    );
  }
  problems.push(...verdict.problems);
}

if (final) {
  const releaseNotesPath = join(root, 'docs/releases', `${pkg.version}.md`);
  if (!existsSync(releaseNotesPath)) {
    problems.push(`缺少发布说明：docs/releases/${pkg.version}.md`);
  } else {
    // 草稿不允许通过最终发布检查：占位符、提交号、SHA-256 与桌面产物必须齐备且真实存在。
    for (const note of releaseNoteProblems(readFileSync(releaseNotesPath, 'utf8'), {
      exists: (relative) => existsSync(join(root, relative)),
    })) {
      problems.push(`docs/releases/${pkg.version}.md：${note}`);
    }
  }
  const changelog = readFileSync(join(root, 'docs/ChangeLog.md'), 'utf8');
  if (!changelog.includes(pkg.version)) {
    problems.push(`docs/ChangeLog.md 未记录版本 ${pkg.version}`);
  }
}

if (problems.length > 0) {
  for (const problem of problems) process.stderr.write(`RELEASE_CHECK ${problem}\n`);
  process.exit(1);
}

process.stdout.write(`release-check: ok (${pkg.version})\n`);

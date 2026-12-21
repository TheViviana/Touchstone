import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { releaseVerdict } from './gates/rag-history.mjs';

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

// 覆盖率不得低于基线；无产物时只在发布模式下阻断。
const coverage = readJson('coverage/coverage-summary.json');
if (coverage) {
  const baseline = readJson('docs/baselines/coverage.json')?.metrics ?? {};
  for (const metric of ['lines', 'statements', 'functions', 'branches']) {
    const next = coverage.total?.[metric]?.pct;
    const prev = baseline[metric];
    if (typeof next === 'number' && typeof prev === 'number' && next < prev) {
      problems.push(`覆盖率 ${metric} ${next}% 低于基线 ${prev}%`);
    }
  }
} else if (final) {
  problems.push('缺少 coverage/coverage-summary.json，请先跑 pnpm test:coverage');
}

// 两条独立断言：① 最近一次"通过"必须达标；② 最新一条必须 passed，否则要有三字段齐全的豁免。
const history = readJsonl('docs/baselines/rag-regression-history.jsonl');
const verdict = releaseVerdict(history, { final });
for (const item of verdict.waived) {
  process.stdout.write(
    `release-check: WAIVED ${item.waivedAt} → 至 ${item.waivedUntil} by=${item.waivedBy} ${item.waivedReason}（status=${item.status ?? 'passed'}, retCov=${item.retCov}）\n`,
  );
}
problems.push(...verdict.problems);

if (final) {
  const releaseNotes = join(root, 'docs/releases', `${pkg.version}.md`);
  if (!existsSync(releaseNotes)) {
    problems.push(`缺少发布说明：docs/releases/${pkg.version}.md`);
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

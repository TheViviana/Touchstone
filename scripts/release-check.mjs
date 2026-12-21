import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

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

// 最近一次 live 回归必须达到阈值（历史文件随仓库走，reports/ 不入库）。
const history = readJsonl('docs/baselines/rag-regression-history.jsonl');
if (history.length > 0) {
  const last = history.at(-1);
  const threshold = Number(last.threshold ?? 0.95);
  if (typeof last.retCov !== 'number') {
    problems.push('docs/baselines/rag-regression-history.jsonl 最后一行缺少 retCov');
  } else if (last.retCov < threshold) {
    problems.push(`最近一次 RAG 回归 retCov ${last.retCov} < ${threshold}`);
  }
} else if (final) {
  problems.push(
    '缺少 docs/baselines/rag-regression-history.jsonl，请先跑 pnpm test:rag-regression --live',
  );
}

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

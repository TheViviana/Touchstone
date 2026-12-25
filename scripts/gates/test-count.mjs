import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const TEST_ROOTS = ['src', 'tests'];
// 报告写在 reports/ 而不是 coverage/：`test:unit` 不产覆盖率，若复用 coverage 目录会让
// `release:check` 读到上一次遗留的 coverage-summary.json（旧数据冒充本次结果）。
const REPORT_PATH = 'reports/vitest-report.json';
const CASE_PATTERN = /\b(?:test|it)(?:\.(?:each|for|skip|only|todo|fails|concurrent))*\s*\(/g;
const EACH_PATTERN = /\.(?:each|for)\s*\(/;

export function staticTestCount(text) {
  const matches = [...String(text).matchAll(CASE_PATTERN)].map((match) => match[0]);
  return {
    declarations: matches.length,
    expanded: matches.filter((match) => EACH_PATTERN.test(match)).length,
  };
}

export function compareTestCounts({ declarations, runtimeCount, expanded }) {
  if (runtimeCount < declarations) {
    return [{ rule: `TEST_COUNT_DRIFT runtime ${runtimeCount} < source ${declarations}` }];
  }
  if (runtimeCount > declarations && expanded === 0) {
    return [{ rule: `TEST_COUNT_DRIFT runtime ${runtimeCount} > source ${declarations}` }];
  }
  return [];
}

/**
 * 用例文件数也必须守恒：`test.include` 由 `vite.config.ts` 的 projects 维护，
 * 新增目录若没被任一 project 匹配，文件会被静默跳过（运行时用例数可能仍然 ≥ 声明数）。
 */
export function compareFileCounts({ collected, reported }) {
  if (reported === collected) return [];
  return [{ rule: `TEST_FILE_DRIFT collected ${collected} ≠ reported ${reported}` }];
}

function collectTestFiles(dir, results = []) {
  if (!existsSync(dir)) return results;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue;
    const full = join(dir, name);
    const entry = statSync(full);
    if (entry.isDirectory()) {
      collectTestFiles(full, results);
    } else if (/\.test\.(ts|tsx)$/.test(name)) {
      results.push(full);
    }
  }
  return results;
}

function countSources(root) {
  let declarations = 0;
  let expanded = 0;
  for (const dir of TEST_ROOTS) {
    for (const file of collectTestFiles(join(root, dir))) {
      const counted = staticTestCount(readFileSync(file, 'utf8'));
      declarations += counted.declarations;
      expanded += counted.expanded;
    }
  }
  return { declarations, expanded };
}

function readReport(root) {
  const path = join(root, REPORT_PATH);
  if (!existsSync(path)) return null;
  const report = JSON.parse(readFileSync(path, 'utf8'));
  if (typeof report.numTotalTests !== 'number') return null;
  return {
    tests: report.numTotalTests,
    files: Array.isArray(report.testResults) ? report.testResults.length : null,
    mtimeMs: statSync(path).mtimeMs,
  };
}

/** 复用同一次运行的 JSON 报告：报告必须比所有用例文件都新，否则视为过期并重跑。 */
function reportIsFresh(report, testFiles) {
  if (!report) return false;
  return testFiles.every((file) => statSync(file).mtimeMs <= report.mtimeMs);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  const testFiles = TEST_ROOTS.flatMap((dir) => collectTestFiles(join(root, dir)));
  // `pnpm test:unit` / `pnpm test:coverage` 已顺带产出该报告，这里只在缺失或过期时重跑，
  // 避免同一套单测在 `pnpm check` 里跑两遍。
  if (!reportIsFresh(readReport(root), testFiles)) {
    mkdirSync(join(root, 'reports'), { recursive: true });
    const run = spawnSync(
      'pnpm',
      ['exec', 'vitest', 'run', '--reporter=json', `--outputFile=${REPORT_PATH}`],
      { stdio: 'inherit', cwd: root },
    );
    if (run.status !== 0) {
      process.stderr.write(`TEST_RUN_FAILED exit ${run.status ?? 'null'}\n`);
      process.exit(run.status ?? 1);
    }
  }
  const report = readReport(root);
  if (!report) {
    process.stderr.write(`TEST_REPORT_MISSING ${REPORT_PATH}\n`);
    process.exit(1);
  }
  const { declarations, expanded } = countSources(root);
  const violations = [
    ...compareTestCounts({ declarations, runtimeCount: report.tests, expanded }),
    ...(report.files === null
      ? []
      : compareFileCounts({ collected: testFiles.length, reported: report.files })),
  ];
  if (violations.length > 0) {
    for (const item of violations) process.stderr.write(`${item.rule}\n`);
    process.exit(1);
  }
  process.stdout.write(
    `test-count: ok (runtime ${report.tests}, source ${declarations}, files ${testFiles.length}, each ${expanded})\n`,
  );
}

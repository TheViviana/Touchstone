import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const TEST_ROOTS = ['src', 'tests'];
const REPORT_PATH = 'coverage/vitest-report.json';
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

function readRuntimeCount(root) {
  const path = join(root, REPORT_PATH);
  if (!existsSync(path)) return null;
  const report = JSON.parse(readFileSync(path, 'utf8'));
  return typeof report.numTotalTests === 'number' ? report.numTotalTests : null;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  mkdirSync(join(root, 'coverage'), { recursive: true });
  const run = spawnSync(
    'pnpm',
    ['exec', 'vitest', 'run', '--reporter=json', `--outputFile=${REPORT_PATH}`],
    { stdio: 'inherit', cwd: root },
  );
  if (run.status !== 0) {
    process.stderr.write(`TEST_RUN_FAILED exit ${run.status ?? 'null'}\n`);
    process.exit(run.status ?? 1);
  }
  const runtimeCount = readRuntimeCount(root);
  if (runtimeCount === null) {
    process.stderr.write(`TEST_REPORT_MISSING ${REPORT_PATH}\n`);
    process.exit(1);
  }
  const { declarations, expanded } = countSources(root);
  const violations = compareTestCounts({ declarations, runtimeCount, expanded });
  if (violations.length > 0) {
    for (const item of violations) process.stderr.write(`${item.rule}\n`);
    process.exit(1);
  }
  process.stdout.write(
    `test-count: ok (runtime ${runtimeCount}, source ${declarations}, each ${expanded})\n`,
  );
}

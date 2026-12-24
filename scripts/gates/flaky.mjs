import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const SKIP_PATTERNS = [
  /\b(?:test|it|describe)\.(?:skip|only|fixme|todo|fails)\b/g,
  /\b(?:xtest|xit|xdescribe)\s*\(/g,
];

const SCAN_ROOTS = ['src', 'tests', 'e2e'];
const EXTS = /\.(?:ts|tsx|mjs|js)$/;

function walk(dir, root, results) {
  let stat;
  try {
    stat = statSync(dir);
  } catch {
    return;
  }
  if (!stat.isDirectory()) return;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, root, results);
    else if (EXTS.test(name)) results.push(relative(root, full));
  }
}

/** 找测试代码中的跳过/独占/预期失败标记：没有登记在 docs/flaky.md 的都不是合法状态。 */
export function findSkippedCases(files) {
  const hits = [];
  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, index) => {
      for (const pattern of SKIP_PATTERNS) {
        pattern.lastIndex = 0;
        if (pattern.test(line)) {
          hits.push({ file, line: index + 1, text: line.trim() });
        }
      }
    });
  }
  return hits;
}

export function collectTestFiles(root) {
  const files = [];
  for (const dir of SCAN_ROOTS) walk(join(root, dir), root, files);
  return files;
}

/**
 * 解析 docs/flaky.md 登记表：状态不是「已修复…」且到期日早于今天即阻断。
 * 到期日按 YYYY-MM-DD 文本比较；没有登记表视为空表。
 */
export function findExpiredFlaky(markdown, today) {
  const violations = [];
  const rows = String(markdown)
    .split('\n')
    .filter((line) => line.trim().startsWith('|') && !/^\s*\|\s*-+/.test(line));
  for (const row of rows) {
    const cells = row
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length < 6) continue;
    const [name, , , owner, due, status] = cells;
    if (!name || name === '用例' || /^-+$/.test(name)) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due ?? '')) {
      violations.push({ rule: 'FLAKY_DUE_INVALID', detail: `${name}: 到期日 ${due}` });
      continue;
    }
    if (status?.startsWith('已修复')) continue;
    if (due < today) {
      violations.push({
        rule: 'FLAKY_EXPIRED',
        detail: `${name} 到期日 ${due}（负责人 ${owner}，状态 ${status}）已过期且未修复`,
      });
    }
  }
  return violations;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  const today = new Date().toISOString().slice(0, 10);
  const skipped = findSkippedCases(collectTestFiles(root));
  const flakyPath = join(root, 'docs/flaky.md');
  const expired = existsSync(flakyPath)
    ? findExpiredFlaky(readFileSync(flakyPath, 'utf8'), today)
    : [];

  if (skipped.length > 0) {
    for (const hit of skipped) {
      process.stderr.write(`SKIPPED_CASE ${hit.file}:${hit.line} ${hit.text}\n`);
    }
  }
  for (const item of expired) {
    process.stderr.write(`${item.rule} ${item.detail}\n`);
  }
  if (skipped.length > 0 || expired.length > 0) {
    process.stderr.write(
      'flaky: 未登记的跳过/独占用例必须修复；不稳定用例登记 docs/flaky.md 并在到期前关闭\n',
    );
    process.exit(1);
  }
  process.stdout.write('flaky: ok\n');
}

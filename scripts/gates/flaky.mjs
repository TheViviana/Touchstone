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

const TEST_DECL = /^\s*(?:test|it|describe)(?:\.\w+)?\s*\(\s*(['"`])(.+?)\1/;

/** 命中行所属的用例名：同一行声明优先，否则向上找最近的 test/it/describe 声明。 */
function enclosingCase(lines, index, hitLine) {
  const sameLine = TEST_DECL.exec(hitLine);
  if (sameLine) return sameLine[2];
  for (let cursor = index; cursor >= 0; cursor -= 1) {
    const match = TEST_DECL.exec(lines[cursor] ?? '');
    if (match) return match[2];
  }
  return null;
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
          hits.push({
            file,
            line: index + 1,
            text: line.trim(),
            caseName: enclosingCase(lines, index, line),
          });
        }
      }
    });
  }
  return hits;
}

/**
 * 解析登记表里的「文件 > 用例名」条目：只有登记且未过期、状态不是「已修复」的跳过才允许。
 * 表格其它信息（失败率/根因/负责人）不参与判定。
 */
export function registeredFlaky(markdown) {
  const registrations = [];
  for (const row of String(markdown).split('\n')) {
    if (!row.trim().startsWith('|')) continue;
    if (/^\s*\|\s*-+/.test(row)) continue;
    const [name, , , , due, status] = row
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (!name || name === '用例' || /^-+$/.test(name)) continue;
    const cleaned = name.replace(/`/g, '').trim();
    const separator = cleaned.indexOf('>');
    if (separator < 0) continue;
    registrations.push({
      file: cleaned.slice(0, separator).trim(),
      name: cleaned.slice(separator + 1).trim(),
      due: due ?? '',
      status: status ?? '',
    });
  }
  return registrations;
}

/** 跳过是否被有效登记豁免：文件与用例名都要匹配，且未过期、未标已修复。 */
export function skipExempted(hit, registrations, today) {
  let relativePath = hit.file;
  try {
    relativePath = relative(process.cwd(), hit.file);
  } catch {
    // 保留原路径
  }
  return registrations.some(
    (item) =>
      item.name === hit.caseName &&
      (hit.file.endsWith(item.file) || relativePath === item.file) &&
      !item.status.startsWith('已修复') &&
      /^\d{4}-\d{2}-\d{2}$/.test(item.due) &&
      item.due >= today,
  );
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
  const markdown = existsSync(flakyPath) ? readFileSync(flakyPath, 'utf8') : '';
  const expired = findExpiredFlaky(markdown, today);
  const registrations = registeredFlaky(markdown);

  // 已登记且未过期的跳过可以放行（文档承诺的短期豁免）；其余一律阻断。
  const unregistered = skipped.filter((hit) => !skipExempted(hit, registrations, today));
  const exempted = skipped.filter((hit) => skipExempted(hit, registrations, today));

  for (const hit of unregistered) {
    process.stderr.write(`SKIPPED_CASE ${hit.file}:${hit.line} ${hit.text}\n`);
  }
  for (const hit of exempted) {
    process.stdout.write(
      `flaky: 已登记豁免 ${hit.file}:${hit.line}${hit.caseName ? ` ${hit.caseName}` : ''}\n`,
    );
  }
  for (const item of expired) {
    process.stderr.write(`${item.rule} ${item.detail}\n`);
  }
  if (unregistered.length > 0 || expired.length > 0) {
    process.stderr.write(
      'flaky: 未登记的跳过/独占用例必须修复；不稳定用例登记 docs/flaky.md 并在到期前关闭\n',
    );
    process.exit(1);
  }
  process.stdout.write('flaky: ok\n');
}

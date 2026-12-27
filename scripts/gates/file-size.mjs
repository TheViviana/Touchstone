import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.rs', '.css']);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', '.git', 'target']);
const CONFIG = JSON.parse(
  readFileSync(new URL('../../config/quality-gates.json', import.meta.url), 'utf8'),
);

export function countLines(text) {
  if (text.length === 0) return 0;
  return text.split('\n').length;
}

/** `.css` 与源码同为 600 行上限：`cssMaxLines` 显式声明（缺省回落 `fileSizeMaxLines`），逻辑不分叉。 */
export function maxLinesFor(path, config = CONFIG) {
  if (path.endsWith('.css')) return config.cssMaxLines ?? config.fileSizeMaxLines;
  return config.fileSizeMaxLines;
}

export function checkFileSize(entries, limit = null) {
  const config = typeof limit === 'number' ? { ...CONFIG, fileSizeMaxLines: limit } : CONFIG;
  return entries.filter((entry) => entry.lines > maxLinesFor(entry.path, config));
}

/** CSS 行数棘轮：已登记基线只允许下降，当前行数超过基线即失败；基线缺失返回 null。 */
export function checkCssLines(entries, baseline) {
  const lines = baseline?.lines;
  if (!lines || typeof lines !== 'object') return null;
  return entries
    .filter((entry) => entry.path.endsWith('.css'))
    .filter((entry) => typeof lines[entry.path] === 'number' && entry.lines > lines[entry.path])
    .map((entry) => ({ path: entry.path, lines: entry.lines, baseline: lines[entry.path] }));
}

export function collectFiles(root, dirs = ['src', 'scripts', 'tests', 'src-tauri/src']) {
  const results = [];
  for (const dir of dirs) {
    walk(join(root, dir), root, results);
  }
  return results;
}

function walk(dir, root, results) {
  let stat;
  try {
    stat = statSync(dir);
  } catch {
    return;
  }
  if (!stat.isDirectory()) return;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const entry = statSync(full);
    if (entry.isDirectory()) {
      walk(full, root, results);
      continue;
    }
    const ext = name.slice(name.lastIndexOf('.'));
    if (!SOURCE_EXTENSIONS.has(ext)) continue;
    results.push({ path: relative(root, full), lines: countLines(readFileSync(full, 'utf8')) });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  const files = collectFiles(root);
  const violations = checkFileSize(files);
  let failed = violations.length > 0;
  for (const item of violations) {
    process.stderr.write(`FILE_TOO_LONG ${item.path} ${item.lines} > ${maxLinesFor(item.path)}\n`);
  }
  let baseline;
  try {
    baseline = JSON.parse(readFileSync(join(root, 'docs/baselines/css-lines.json'), 'utf8'));
  } catch {
    baseline = null;
  }
  const growth = baseline === null ? null : checkCssLines(files, baseline);
  if (growth === null) {
    process.stderr.write('CSS_LINES_BASELINE_MISSING docs/baselines/css-lines.json\n');
    failed = true;
  } else {
    for (const item of growth) {
      process.stderr.write(`CSS_LINES_GROWTH ${item.path} ${item.lines} > ${item.baseline}\n`);
    }
    if (growth.length > 0) failed = true;
  }
  if (failed) process.exit(1);
  process.stdout.write('file-size: ok\n');
}

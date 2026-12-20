import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.rs']);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', '.git', 'target']);
const CONFIG = JSON.parse(
  readFileSync(new URL('../../config/quality-gates.json', import.meta.url), 'utf8'),
);

export function countLines(text) {
  if (text.length === 0) return 0;
  return text.split('\n').length;
}

export function checkFileSize(entries, limit = CONFIG.fileSizeMaxLines) {
  return entries.filter((entry) => entry.lines > limit);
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
  const violations = checkFileSize(collectFiles(root));
  if (violations.length > 0) {
    for (const item of violations) {
      process.stderr.write(`FILE_TOO_LONG ${item.path} ${item.lines} > 600\n`);
    }
    process.exit(1);
  }
  process.stdout.write('file-size: ok\n');
}

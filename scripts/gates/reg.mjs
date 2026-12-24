import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROW = /^\|\s*(REG-\d{3})\s*\|\s*([^|]+?)\s*\|\s*(`[^`]+`|同上)\s*\|\s*$/;
const MARKER = /\bREG-\d{3}\b/g;

/** 解析 `docs/08-RAG-REGRESSION.md §六` 的 REG 映射表；`同上` 沿用上一行测试文件。 */
export function parseRegRows(text) {
  const rows = [];
  let lastPath = null;
  for (const line of String(text).split('\n')) {
    const match = ROW.exec(line.trim());
    if (!match) continue;
    const cell = match[3];
    const path = cell === '同上' ? lastPath : cell.slice(1, -1);
    if (cell !== '同上') lastPath = path;
    rows.push({ id: match[1], description: match[2], path });
  }
  return rows;
}

/** 核对表内编号唯一连续、映射文件存在且包含对应 REG 编号标记。 */
export function checkRegRows(
  rows,
  exists = existsSync,
  readText = (path) => readFileSync(path, 'utf8'),
) {
  const violations = [];
  const seen = new Set();
  rows.forEach((row, index) => {
    const expected = `REG-${String(index + 1).padStart(3, '0')}`;
    if (row.id !== expected) {
      violations.push({
        rule: 'REG_SEQUENCE',
        detail: `第 ${index + 1} 行应为 ${expected}，实际 ${row.id}`,
      });
    }
    if (seen.has(row.id)) {
      violations.push({ rule: 'REG_DUPLICATE', detail: row.id });
    }
    seen.add(row.id);
    if (!row.path) {
      violations.push({ rule: 'REG_PATH_MISSING', detail: row.id });
      return;
    }
    if (!exists(row.path)) {
      violations.push({ rule: 'REG_FILE_MISSING', detail: `${row.id} → ${row.path}` });
      return;
    }
    const text = readText(row.path);
    if (!new RegExp(`\\b${row.id}\\b`).test(text)) {
      violations.push({ rule: 'REG_MARKER_MISSING', detail: `${row.id} 未在 ${row.path} 出现` });
    }
  });
  return violations;
}

/** 测试文件里的 REG 标记必须与文档映射一致，且不能有表外编号。 */
export function checkMarkers(markers, rows) {
  const byId = new Map(rows.map((row) => [row.id, row.path]));
  const violations = [];
  for (const marker of markers) {
    const path = byId.get(marker.id);
    if (!path) {
      violations.push({ rule: 'REG_MARKER_UNKNOWN', detail: `${marker.id}（${marker.file}）` });
    } else if (path !== marker.file) {
      violations.push({
        rule: 'REG_MARKER_MISMATCH',
        detail: `${marker.id} 文档写 ${path}，测试在 ${marker.file}`,
      });
    }
  }
  return violations;
}

export function collectMarkers(root, files) {
  const markers = [];
  for (const file of files) {
    const text = readFileSync(join(root, file), 'utf8');
    for (const match of text.matchAll(MARKER)) {
      markers.push({ id: match[0], file });
    }
  }
  return markers;
}

function testFiles(root, dir = '') {
  const base = join(root, dir);
  if (!existsSync(base)) return [];
  const files = [];
  for (const name of readdirSync(base)) {
    const relative = dir ? `${dir}/${name}` : name;
    const full = join(root, relative);
    if (statSync(full).isDirectory()) {
      if (name === 'node_modules' || name === 'fixtures') continue;
      files.push(...testFiles(root, relative));
    } else if (/\.test\.(ts|tsx|mjs)$/.test(name)) {
      files.push(relative);
    }
  }
  return files;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  const doc = readFileSync('docs/08-RAG-REGRESSION.md', 'utf8');
  const rows = parseRegRows(doc);
  const markers = collectMarkers(root, [...testFiles(root, 'src'), ...testFiles(root, 'tests')]);
  const violations = [...checkRegRows(rows), ...checkMarkers(markers, rows)];
  if (violations.length > 0) {
    for (const violation of violations) {
      process.stderr.write(`${violation.rule} ${violation.detail}\n`);
    }
    process.exit(1);
  }
  process.stdout.write(`reg: ok (${rows.length} entries)\n`);
}

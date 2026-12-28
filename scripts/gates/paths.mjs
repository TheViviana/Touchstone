import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** 允许的占位用户名（测试与文档示例统一使用；`...` 是文档里的通用省略写法）。 */
export const PLACEHOLDER_USERS = new Set([
  'example',
  'alice',
  'bob',
  'reader',
  'demo',
  'test',
  'user',
  '...',
]);

const PERSONAL_PATH = /\/(?:Users|home)\/([A-Za-z0-9._-]+)/g;
const MAX_SCAN_BYTES = 1024 * 1024;

/** 找出文本中的个人机器路径，返回 `{ file, line, text }` 列表。 */
export function findPersonalPaths(text, file = '<inline>') {
  const hits = [];
  text.split('\n').forEach((line, index) => {
    for (const match of line.matchAll(PERSONAL_PATH)) {
      if (PLACEHOLDER_USERS.has(match[1])) continue;
      hits.push({ file, line: index + 1, text: line.trim() });
      break;
    }
  });
  return hits;
}

function isTextFile(file) {
  try {
    const info = statSync(file);
    if (!info.isFile() || info.size === 0 || info.size > MAX_SCAN_BYTES) return false;
    return !readFileSync(file).includes(0);
  } catch {
    return false;
  }
}

/** 扫描 git 跟踪的文本文件；命中输出 `PERSONAL_PATH: <file>:<line>`。 */
export function scanRepository(cwd = process.cwd()) {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd, encoding: 'utf8' })
    .split('\0')
    .filter(Boolean);
  const hits = [];
  for (const file of files) {
    const full = `${cwd}/${file}`;
    if (!isTextFile(full)) continue;
    const text = readFileSync(full, 'utf8');
    if (!text.includes('/Users/') && !text.includes('/home/')) continue;
    hits.push(...findPersonalPaths(text, file));
  }
  return hits;
}

const invokedDirectly = process.argv[1] === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const hits = scanRepository();
  for (const hit of hits) {
    process.stderr.write(`PERSONAL_PATH: ${hit.file}:${hit.line}\n`);
  }
  if (hits.length > 0) {
    process.stderr.write(
      `paths: 发现 ${hits.length} 处个人机器路径，请改用占位名（alice/example）或按规则登记精确白名单\n`,
    );
    process.exit(1);
  }
  process.stdout.write('paths: ok\n');
}

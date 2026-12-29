import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const ADR_STATUSES = ['已接受', '已实施', '实施中', '已废弃', '已取代', '提议中'];

function normalizeStatus(raw) {
  return String(raw).replace(/（.*$/, '').trim();
}

/** 校验单个 ADR 文件头部：一级标题、状态、日期；状态值必须在白名单内。 */
export function checkAdrFile(name, text) {
  const violations = [];
  if (!/^# ADR (\d{4})\b/m.test(text)) {
    violations.push({ rule: 'ADR_TITLE_INVALID', detail: name });
  }
  const statusMatch = /^- 状态：(.+)$/m.exec(text);
  if (!statusMatch) {
    violations.push({ rule: 'ADR_STATUS_MISSING', detail: name });
  } else {
    const status = normalizeStatus(statusMatch[1]);
    if (!ADR_STATUSES.includes(status)) {
      violations.push({ rule: 'ADR_STATUS_INVALID', detail: `${name}: ${statusMatch[1]}` });
    }
  }
  const dateMatch = /^- 日期：(\d{4}-\d{2}-\d{2})/m.exec(text);
  if (!dateMatch) {
    violations.push({ rule: 'ADR_DATE_MISSING', detail: name });
  }
  return violations;
}

/** 校验索引表覆盖全部 ADR，且索引里的状态与文件头部一致。 */
export function checkAdrIndex(files, indexText) {
  const violations = [];
  const rows = new Map();
  for (const line of indexText.split('\n')) {
    const match = /^\|\s*\[[^\]]*\]\(\.\/(\d{4}-[^)]+\.md)\)\s*\|\s*[^|]+\|\s*([^|]+?)\s*\|$/.exec(
      line,
    );
    if (match) rows.set(match[1], normalizeStatus(match[2]));
  }
  for (const { name, text } of files) {
    if (!indexText.includes(`./${name}`)) {
      violations.push({ rule: 'ADR_INDEX_MISSING', detail: name });
      continue;
    }
    const statusMatch = /^- 状态：(.+)$/m.exec(text);
    if (!statusMatch) continue;
    const fileStatus = normalizeStatus(statusMatch[1]);
    const indexStatus = rows.get(name);
    if (indexStatus !== fileStatus) {
      violations.push({
        rule: 'ADR_INDEX_STATUS_MISMATCH',
        detail: `${name}: 索引 ${indexStatus ?? '未解析'} ≠ 文件 ${fileStatus}`,
      });
    }
  }
  return violations;
}

/**
 * 校验 README 顶部「下一位 NNNN」提示与实际 ADR 编号一致。
 * 期望下一位 = 最小未使用正整数（连续时即 max+1；有缺口时指向缺口，避免掩盖跳号）。
 * 编号不连续时额外报 ADR_NUMBER_GAP，守住「顺延编号」不变量。
 */
export function checkAdrNextNumberHint(numbers, indexText) {
  const violations = [];
  const set = new Set(numbers.filter((n) => Number.isInteger(n)));
  const sorted = [...set].sort((a, b) => a - b);
  const max = sorted.length ? sorted[sorted.length - 1] : 0;

  for (let n = 1; n <= max; n++) {
    if (!set.has(n)) {
      violations.push({ rule: 'ADR_NUMBER_GAP', detail: String(n).padStart(4, '0') });
    }
  }

  let expected = 1;
  while (set.has(expected)) expected++;
  const expectedStr = String(expected).padStart(4, '0');

  const hintMatch = /（下一位\s*(\d{4})）/.exec(indexText);
  if (!hintMatch) {
    violations.push({ rule: 'ADR_NEXT_HINT_MISSING', detail: `期望下一位 ${expectedStr}` });
  } else if (hintMatch[1] !== expectedStr) {
    violations.push({
      rule: 'ADR_NEXT_HINT_STALE',
      detail: `提示 ${hintMatch[1]} ≠ 实际下一位 ${expectedStr}`,
    });
  }
  return violations;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = join(process.cwd(), 'docs/adr');
  const names = existsSync(dir)
    ? readdirSync(dir).filter((name) => /^\d{4}-.+\.md$/.test(name))
    : [];
  const files = names.map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }));
  const indexText = readFileSync(join(dir, 'README.md'), 'utf8');
  const numbers = files
    .map((file) => {
      const match = /^(\d{4})-/.exec(file.name);
      return match ? parseInt(match[1], 10) : NaN;
    })
    .filter((n) => Number.isInteger(n));
  const violations = [
    ...files.flatMap((file) => checkAdrFile(file.name, file.text)),
    ...checkAdrIndex(files, indexText),
    ...checkAdrNextNumberHint(numbers, indexText),
  ];
  if (violations.length > 0) {
    for (const item of violations) process.stderr.write(`${item.rule} ${item.detail}\n`);
    process.exit(1);
  }
  process.stdout.write(`adr: ok (${files.length} docs)\n`);
}

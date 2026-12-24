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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = join(process.cwd(), 'docs/adr');
  const names = existsSync(dir)
    ? readdirSync(dir).filter((name) => /^\d{4}-.+\.md$/.test(name))
    : [];
  const files = names.map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }));
  const indexText = readFileSync(join(dir, 'README.md'), 'utf8');
  const violations = [
    ...files.flatMap((file) => checkAdrFile(file.name, file.text)),
    ...checkAdrIndex(files, indexText),
  ];
  if (violations.length > 0) {
    for (const item of violations) process.stderr.write(`${item.rule} ${item.detail}\n`);
    process.exit(1);
  }
  process.stdout.write(`adr: ok (${files.length} docs)\n`);
}

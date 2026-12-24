import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ENTRY = /^### CL-(\d{3}) · (\d{4}-\d{2}-\d{2}) · .+$/gm;
const REQUIRED_FIELDS = [
  '- 依据：',
  '- 改动文件：',
  '- 验证命令与结果：',
  '- 结论：',
  '- 遗留项：',
];

/** 从文本里切出每条 CL 条目的编号与正文（到下一个 `### CL-` 或文件结束）。 */
export function parseEntries(text) {
  const entries = [];
  const matches = [...String(text).matchAll(ENTRY)];
  matches.forEach((match, index) => {
    const start = match.index ?? 0;
    const end = matches[index + 1]?.index ?? text.length;
    entries.push({
      number: Number(match[1]),
      date: match[2],
      body: text.slice(start, end),
    });
  });
  return entries;
}

/**
 * 主账本与归档合并后必须是从 1 开始、无缺口无重复的连续编号；
 * 每个文件内部条目倒序（新的在上）；每条记录带齐模板要求的五段字段。
 */
export function checkChangelog(mainText, archiveTexts) {
  const violations = [];
  const mainEntries = parseEntries(mainText);
  const all = [...mainEntries];
  for (const [name, text] of Object.entries(archiveTexts)) {
    const entries = parseEntries(text);
    if (!isDescending(entries)) {
      violations.push({ rule: 'CHANGELOG_ORDER', detail: `${name} 未按编号倒序排列` });
    }
    all.push(...entries);
  }
  if (!isDescending(mainEntries)) {
    violations.push({ rule: 'CHANGELOG_ORDER', detail: 'docs/ChangeLog.md 未按编号倒序排列' });
  }
  const seen = new Map();
  for (const entry of all) {
    if (seen.has(entry.number)) {
      violations.push({
        rule: 'CHANGELOG_DUPLICATE',
        detail: `CL-${String(entry.number).padStart(3, '0')} 重复出现`,
      });
    }
    seen.set(entry.number, entry);
  }
  // 历史归档条目按当时模板书写，只强制主账本里新增的条目字段齐全。
  for (const entry of mainEntries) {
    const missing = REQUIRED_FIELDS.filter((field) => !entry.body.includes(field));
    if (missing.length > 0) {
      violations.push({
        rule: 'CHANGELOG_FIELD_MISSING',
        detail: `CL-${String(entry.number).padStart(3, '0')} 缺少 ${missing.join('、')}`,
      });
    }
  }
  const numbers = [...seen.keys()].sort((a, b) => a - b);
  const max = numbers.at(-1) ?? 0;
  for (let n = 1; n <= max; n += 1) {
    if (!seen.has(n)) {
      violations.push({
        rule: 'CHANGELOG_GAP',
        detail: `缺少 CL-${String(n).padStart(3, '0')}`,
      });
    }
  }
  return { violations, entries: all, latest: max };
}

function isDescending(entries) {
  for (let i = 1; i < entries.length; i += 1) {
    if (entries[i].number >= entries[i - 1].number) return false;
  }
  return true;
}

export function readChangelogSources(root) {
  const mainText = readFileSync(join(root, 'docs/ChangeLog.md'), 'utf8');
  const archiveDir = join(root, 'docs/changelog');
  const archiveTexts = {};
  if (existsSync(archiveDir)) {
    for (const name of readdirSync(archiveDir).filter((file) => /\.md$/.test(file))) {
      if (name === 'README.md') continue;
      archiveTexts[`docs/changelog/${name}`] = readFileSync(join(archiveDir, name), 'utf8');
    }
  }
  return { mainText, archiveTexts };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { mainText, archiveTexts } = readChangelogSources(process.cwd());
  const { violations, latest } = checkChangelog(mainText, archiveTexts);
  if (violations.length > 0) {
    for (const item of violations) process.stderr.write(`${item.rule} ${item.detail}\n`);
    process.exit(1);
  }
  const archived = Object.values(archiveTexts).flatMap((text) => parseEntries(text)).length;
  process.stdout.write(
    `changelog: ok (CL-001..CL-${String(latest).padStart(3, '0')}, archived ${archived})\n`,
  );
}

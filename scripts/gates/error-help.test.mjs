import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

export const ERROR_HELP_BASE =
  'https://github.com/TheViviana/Touchstone/blob/main/docs/10-TROUBLESHOOTING.md';
export const ERROR_HELP_PREFIX = `${ERROR_HELP_BASE}#`;

/** 与 GitHub 标题锚点同口径的简化 slug：小写，去掉标点，空白转连字符（保留中文与连字符）。 */
export function headingSlug(heading) {
  return String(heading)
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s+/g, '-');
}

export function headingSlugs(markdown) {
  const slugs = new Set();
  for (const line of String(markdown).split(/\r?\n/)) {
    const match = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (match) slugs.add(headingSlug(match[1]));
  }
  return slugs;
}

export function parseErrorCodes(source) {
  const block = /export const ERROR_CODES\s*=\s*\[([\s\S]*?)\]\s*as const;/.exec(source);
  assert.ok(block, '未能解析 ERROR_CODES');
  return [...block[1].matchAll(/'([A-Z][A-Z0-9_]*)'/g)].map((match) => match[1]);
}

export function parseDocAnchors(source) {
  const anchors = new Map();
  const entryPattern = /^ {2}([A-Z][A-Z0-9_]*): \{([\s\S]*?)^ {2}\},/gm;
  for (const match of source.matchAll(entryPattern)) {
    const anchor = /docAnchor: '([^']*)'/.exec(match[2]);
    if (anchor) anchors.set(match[1], anchor[1]);
  }
  return anchors;
}

export function sectionTen(markdown) {
  const start = markdown.indexOf('\n## 十、错误码索引');
  if (start < 0) return '';
  const rest = markdown.slice(start + 1);
  const next = rest.slice(1).search(/\n## /);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

test('headingSlug 对中文标题、空格与标点的样例断言', () => {
  assert.equal(headingSlug('文件与工作区'), '文件与工作区');
  assert.equal(headingSlug('RAG 与检索'), 'rag-与检索');
  assert.equal(headingSlug('十、错误码索引'), '十错误码索引');
  assert.equal(headingSlug('Hello World!'), 'hello-world');
  assert.equal(headingSlug('  数据库  '), '数据库');
});

test('每个 ERROR_CODES 都有非空 docAnchor，errorHelpUrl 前缀固定且锚点在排障文档标题内', () => {
  const codes = parseErrorCodes(
    readFileSync(join(ROOT, 'src/kernel/error-codes.generated.ts'), 'utf8'),
  );
  const guidance = readFileSync(join(ROOT, 'src/kernel/error-guidance.ts'), 'utf8');
  const doc = readFileSync(join(ROOT, 'docs/10-TROUBLESHOOTING.md'), 'utf8');
  const anchors = parseDocAnchors(guidance);
  const slugs = headingSlugs(doc);

  assert.ok(codes.length > 0, 'ERROR_CODES 不能为空');
  assert.ok(guidance.includes(ERROR_HELP_BASE), 'errorHelpUrl 必须使用固定的排障文档链接前缀');
  assert.ok(
    guidance.includes('`${ERROR_HELP_BASE_URL}#${describeError(code).docAnchor}`'),
    'errorHelpUrl 必须在固定前缀后拼接 docAnchor',
  );
  for (const code of codes) {
    const anchor = anchors.get(code);
    assert.ok(anchor !== undefined, `${code} 缺少 docAnchor`);
    assert.ok(anchor.trim().length > 0, `${code} 的 docAnchor 不能为空`);
    assert.ok(!anchor.includes('#'), `${code} 的 docAnchor 不应包含 #`);
    assert.ok(
      slugs.has(anchor),
      `${code} 的 docAnchor「${anchor}」在 docs/10-TROUBLESHOOTING.md 中没有对应标题`,
    );
  }
});

test('docs/10-TROUBLESHOOTING.md 第十节索引覆盖全部错误码且不含未知码与本机路径样例', () => {
  const codes = parseErrorCodes(
    readFileSync(join(ROOT, 'src/kernel/error-codes.generated.ts'), 'utf8'),
  );
  const doc = readFileSync(join(ROOT, 'docs/10-TROUBLESHOOTING.md'), 'utf8');
  const section = sectionTen(doc);
  assert.ok(section.length > 0, 'docs/10-TROUBLESHOOTING.md 缺少「## 十、错误码索引」');
  assert.ok(!/\/Users\//.test(doc), 'docs/10-TROUBLESHOOTING.md 不得出现 /Users/ 本机路径样例');

  const mentioned = new Set([...section.matchAll(/`([A-Z][A-Z0-9_]*)`/g)].map((match) => match[1]));
  for (const code of codes) {
    assert.ok(mentioned.has(code), `第十节错误码索引缺少 ${code}`);
  }
  for (const token of mentioned) {
    assert.ok(codes.includes(token), `第十节错误码索引出现未定义错误码 ${token}`);
  }
});

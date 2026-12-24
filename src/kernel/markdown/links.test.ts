import { expect, test } from 'vitest';
import { extractInlineTags, extractWikiLinks, normalizeTitle, stripCode } from './links';

test('stripCode 保留换行与偏移', () => {
  const body = '第一行\n```\n代码\n```\n[[链接]]';
  const stripped = stripCode(body);
  expect(stripped.split('\n')).toHaveLength(body.split('\n').length);
  expect(stripped).not.toContain('代码');
  expect(stripped).toContain('[[链接]]');
});

test('围栏与行内代码里的双链不计入', () => {
  const body = '`[[行内]]`\n\n```\n[[围栏]]\n```\n\n[[真的]]';
  expect(extractWikiLinks(body).map((link) => link.target)).toEqual(['真的']);
});

test('行号按原文计算，代码块不会让后续行号前移', () => {
  const body = '开头\n```\n代码\n```\n\n[[目标]]';
  expect(extractWikiLinks(body)[0]?.line).toBe(6);
});

test('只有章节没有目标时忽略该引用', () => {
  expect(extractWikiLinks('前 [[#只有章节]] 后 [[正常]]')).toMatchObject([
    { target: '正常', heading: null, alias: null, embed: false, line: 1 },
  ]);
});

test('别名、章节与嵌入标记完整保留', () => {
  const [link] = extractWikiLinks('![[卡片#封面|封面图]]');
  expect(link).toMatchObject({
    target: '卡片',
    heading: '封面',
    alias: '封面图',
    embed: true,
  });
});

test('内联标签忽略代码与纯 # 号', () => {
  expect(extractInlineTags('正文 #运维 与 `#代码` # 标题')).toEqual(['运维']);
});

test('标题归一化合并空白并忽略大小写', () => {
  expect(normalizeTitle('  Backup   Plan ')).toBe('backup plan');
});

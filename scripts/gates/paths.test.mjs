import assert from 'node:assert/strict';
import test from 'node:test';
import { findPersonalPaths, PLACEHOLDER_USERS, scanRepository } from './paths.mjs';

// 动态拼接，避免门禁脚本自身命中。
const personalUser = ['Users', 'carol'].join('/');
const personalHome = ['home', 'carol'].join('/');
const personal = `/${personalUser}/Downloads/x.md`;

test('命中个人机器路径并报告文件与行号', () => {
  const text = ['第一行', `const p = '${personal}';`, `const h = '/${personalHome}/a';`].join('\n');
  const hits = findPersonalPaths(text, 'src/example.ts');
  assert.equal(hits.length, 2);
  assert.equal(hits[0].file, 'src/example.ts');
  assert.equal(hits[0].line, 2);
  assert.equal(hits[1].line, 3);
  assert.match(hits[0].text, /carol/);
});

test('占位用户名与省略写法放行', () => {
  assert.deepEqual([...PLACEHOLDER_USERS].sort(), [
    '...',
    'alice',
    'bob',
    'demo',
    'example',
    'reader',
    'test',
    'user',
  ]);
  const text = [
    '/Users/example/a.md',
    '/Users/alice/Downloads/a.md',
    '/Users/bob/x',
    '/Users/reader/note.md',
    '/Users/demo/y',
    '/Users/...',
    '/Users/<name>/vault',
    '/home/alice/file.txt',
    '/home/<name>/file.txt',
  ].join('\n');
  assert.deepEqual(findPersonalPaths(text, 'src/a.test.ts'), []);
});

test('仓库内不残留个人机器路径', () => {
  const hits = scanRepository();
  for (const hit of hits) {
    console.error(`PERSONAL_PATH: ${hit.file}:${hit.line}`);
  }
  assert.equal(
    hits.length,
    0,
    `发现 ${hits.length} 处个人机器路径：请改用占位名（alice/example）或按规则登记精确白名单`,
  );
});

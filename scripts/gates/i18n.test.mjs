import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  checkMessageCatalogs,
  checkUiFiles,
  countCjkLiteralsInText,
  findCjkLiteralsInText,
  scanUiFiles,
} from './i18n.mjs';

test('AST 统计：忽略注释，识别 JSX 文本、属性字符串与模板片段', () => {
  const text = [
    '// 中文行注释',
    '/* 中文块注释 */',
    "const a = '中文';",
    'const b = `模板${x}尾部`;',
    'const c = `无插值`;',
    'export function A() { return <div title="提示">你好</div>; }',
  ].join('\n');
  assert.equal(countCjkLiteralsInText(text, 'x.tsx'), 6);
});

test('AST 统计：只有注释或纯空白 JSX 文本时为 0', () => {
  assert.equal(countCjkLiteralsInText('// 只有注释\nconst a = 1;', 'x.ts'), 0);
  assert.equal(countCjkLiteralsInText('export const A = () => <div>\n  \n</div>;', 'x.tsx'), 0);
});

test('零容忍：字符串字面量、模板字面量、JSX 文本含中文均报 I18N_UI_CJK 并带行号与预览', () => {
  const text = [
    '// 注释中文不报错',
    "export const a = '中文';",
    'export const b = `模板${x}尾部`;',
    'export function A() { return <div title="提示">你好</div>; }',
  ].join('\n');
  const violations = checkUiFiles([{ path: 'src/ui/demo.tsx', text }]);
  assert.equal(violations.length, 5);
  assert.ok(violations.every((item) => item.rule === 'I18N_UI_CJK'));
  assert.ok(violations.some((item) => item.detail.startsWith('src/ui/demo.tsx:2 中文')));
  assert.ok(violations.some((item) => item.detail.startsWith('src/ui/demo.tsx:4 你好')));
  const long = `export const s = '${'中'.repeat(60)}';`;
  const found = findCjkLiteralsInText(long, 'x.ts');
  assert.equal(found.length, 1);
  assert.equal(found[0].line, 1);
  assert.ok(found[0].preview.endsWith('…'));
  assert.equal(found[0].preview.length, 41);
});

test('零容忍：只有中文注释或空白 JSX 文本不报错', () => {
  assert.deepEqual(
    checkUiFiles([
      { path: 'src/ui/a.ts', text: '// 中文注释\n/* 块注释 */\nexport const a = 1;' },
      { path: 'src/ui/b.tsx', text: 'export const B = () => <div>\n  \n</div>;' },
    ]),
    [],
  );
});

test('零容忍扫描：测试文件与 src/ui/i18n/** 豁免，普通 UI 源码报错', () => {
  const root = mkdtempSync(join(tmpdir(), 'touchstone-i18n-'));
  try {
    mkdirSync(join(root, 'src/ui/settings'), { recursive: true });
    mkdirSync(join(root, 'src/ui/i18n'), { recursive: true });
    writeFileSync(
      join(root, 'src/ui/settings/Panel.tsx'),
      'export const P = () => <div>中文</div>;\n',
    );
    writeFileSync(join(root, 'src/ui/settings/Panel.test.tsx'), "export const T = '中文';\n");
    writeFileSync(join(root, 'src/ui/i18n/messages.ts'), "export const M = '中文';\n");
    const scanned = scanUiFiles(root);
    assert.equal(scanned.fileCount, 1);
    assert.equal(scanned.violations.length, 1);
    assert.equal(scanned.violations[0].rule, 'I18N_UI_CJK');
    assert.match(scanned.violations[0].detail, /^src\/ui\/settings\/Panel\.tsx:1 /);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

const VALID = [
  "import type { MessageCatalog } from '../types';",
  'export const demoMessages = {',
  "  'demo.ok': ['好的', '好的', 'OK'],",
  "  'demo.count': ['{count} 项', '{count} 項', '{count} item|{count} items'],",
  '} as const satisfies MessageCatalog;',
].join('\n');

test('合法目录通过校验', () => {
  assert.deepEqual(
    checkMessageCatalogs([{ path: 'src/kernel/i18n/messages/demo.ts', text: VALID }]),
    [],
  );
});

test('跨文件重复 key 报 I18N_DUPLICATE_KEY', () => {
  const a = "export const a = { 'demo.same': ['一', '一', 'One'] } as const;";
  const b = "export const b = { 'demo.same': ['二', '二', 'Two'] } as const;";
  const violations = checkMessageCatalogs([
    { path: 'a.ts', text: a },
    { path: 'b.ts', text: b },
  ]);
  assert.ok(violations.some((item) => item.rule === 'I18N_DUPLICATE_KEY'));
});

test('缺列、非字面量列、空列分别报错', () => {
  const missing = "export const a = { 'demo.missing': ['一', '二'] } as const;";
  const dynamic = "export const a = { 'demo.dynamic': ['一', '二', `x${y}`] } as const;";
  const empty = "export const a = { 'demo.empty': ['一', '  ', 'One'] } as const;";
  assert.ok(
    checkMessageCatalogs([{ path: 'a.ts', text: missing }]).some(
      (item) => item.rule === 'I18N_ROW_SHAPE',
    ),
  );
  assert.ok(
    checkMessageCatalogs([{ path: 'a.ts', text: dynamic }]).some(
      (item) => item.rule === 'I18N_ROW_SHAPE',
    ),
  );
  assert.ok(
    checkMessageCatalogs([{ path: 'a.ts', text: empty }]).some(
      (item) => item.rule === 'I18N_EMPTY',
    ),
  );
});

test('占位符集合三列不一致报 I18N_PLACEHOLDER_MISMATCH', () => {
  const text = "export const a = { 'demo.p': ['你好 {name}', '你好', 'Hello {name}'] } as const;";
  const violations = checkMessageCatalogs([{ path: 'a.ts', text }]);
  assert.ok(violations.some((item) => item.rule === 'I18N_PLACEHOLDER_MISMATCH'));
});

test('目录规则：合法单数与复数行通过校验', () => {
  const text = [
    'export const demo = {',
    "  'demo.one': ['{count} 项', '{count} 項', '{count} item|{count} items'],",
    "  'demo.plain': ['普通', '普通', 'Plain'],",
    '} as const;',
  ].join('\n');
  assert.deepEqual(checkMessageCatalogs([{ path: 'a.ts', text }]), []);
});

test('英文复数形态错误报 I18N_PLURAL_SHAPE', () => {
  const missingCount =
    "export const a = { 'demo.p1': ['{count} 项', '{count} 項', '{count} item|items'] } as const;";
  const threeParts =
    "export const a = { 'demo.p2': ['{count} 项', '{count} 項', '{count} a|{count} b|{count} c'] } as const;";
  assert.ok(
    checkMessageCatalogs([{ path: 'a.ts', text: missingCount }]).some(
      (item) => item.rule === 'I18N_PLURAL_SHAPE',
    ),
  );
  assert.ok(
    checkMessageCatalogs([{ path: 'a.ts', text: threeParts }]).some(
      (item) => item.rule === 'I18N_PLURAL_SHAPE',
    ),
  );
});

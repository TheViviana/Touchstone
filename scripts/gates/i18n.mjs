import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const CJK = /[\u4e00-\u9fff]/;
const PLACEHOLDER = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;
const PREVIEW_LIMIT = 40;
const LITERAL_KINDS = new Set([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
  ts.SyntaxKind.JsxText,
]);

function scriptKindFor(fileName) {
  return fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
}

function isCjkLiteralNode(node) {
  return LITERAL_KINDS.has(node.kind) && CJK.test(node.text ?? '');
}

function previewOf(text) {
  const collapsed = (text ?? '').replace(/\s+/g, ' ').trim();
  if (collapsed.length <= PREVIEW_LIMIT) return collapsed;
  return `${collapsed.slice(0, PREVIEW_LIMIT)}…`;
}

/** 单文件 AST 扫描：返回中文字面量节点（字符串/无插值模板/模板片段/JSX 文本，注释不计）及行号。 */
export function findCjkLiteralsInText(text, fileName = 'file.tsx') {
  const sourceFile = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKindFor(fileName),
  );
  const found = [];
  const visit = (node) => {
    if (isCjkLiteralNode(node)) {
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
      found.push({ line, preview: previewOf(node.text), text: node.text ?? '' });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

/** 单文件 AST 统计中文字面量节点数（兼容既有调用）。 */
export function countCjkLiteralsInText(text, fileName = 'file.tsx') {
  return findCjkLiteralsInText(text, fileName).length;
}

/** 零容忍检查：给定 UI 源文件列表，任一文件检出中文字面量即报 I18N_UI_CJK。 */
export function checkUiFiles(files) {
  const violations = [];
  for (const file of files) {
    for (const item of findCjkLiteralsInText(file.text, file.path)) {
      violations.push({
        rule: 'I18N_UI_CJK',
        detail: `${file.path}:${item.line} ${item.preview}`,
      });
    }
  }
  return violations;
}

function readUiSourceFiles(root) {
  const base = join(root, 'src', 'ui');
  const files = [];
  const walk = (dir) => {
    let stat;
    try {
      stat = statSync(dir);
    } catch {
      return;
    }
    if (!stat.isDirectory()) return;
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules') continue;
      const full = join(dir, name);
      const entry = statSync(full);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(ts|tsx)$/.test(name)) continue;
      if (/\.test\.(ts|tsx)$/.test(name)) continue;
      const rel = relative(root, full).replaceAll('\\', '/');
      if (rel.startsWith('src/ui/i18n/')) continue;
      files.push({ path: rel, text: readFileSync(full, 'utf8') });
    }
  };
  walk(base);
  files.sort((a, b) => a.path.localeCompare(b.path));
  return files;
}

/** 扫描 `src/ui/**` 非测试源码（排除 `src/ui/i18n/**`），返回扫描文件数与零容忍违规。 */
export function scanUiFiles(root) {
  const files = readUiSourceFiles(root);
  return { fileCount: files.length, violations: checkUiFiles(files) };
}

function unwrapExpression(expression) {
  let current = expression;
  while (
    current &&
    (ts.isParenthesizedExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isSatisfiesExpression(current) ||
      ts.isTypeAssertionExpression(current) ||
      ts.isNonNullExpression(current))
  ) {
    current = current.expression;
  }
  return current;
}

function exportedObjectLiterals(sourceFile) {
  const result = [];
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const modifiers = statement.modifiers ?? [];
    if (!modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue;
    for (const declaration of statement.declarationList.declarations) {
      const init = unwrapExpression(declaration.initializer);
      if (init && ts.isObjectLiteralExpression(init)) result.push(init);
    }
  }
  return result;
}

function propertyKey(property) {
  const name = property.name;
  if (ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) return name.text;
  if (ts.isIdentifier(name) || ts.isNumericLiteral(name)) return name.text;
  return null;
}

function literalText(node) {
  const value = unwrapExpression(node);
  if (value && (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value))) {
    return value.text;
  }
  return null;
}

function placeholders(text) {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((match) => match[1]))].sort();
}

function rowViolations(path, key, initializer) {
  const violations = [];
  const array = unwrapExpression(initializer);
  if (!array || !ts.isArrayLiteralExpression(array) || array.elements.length !== 3) {
    violations.push({ rule: 'I18N_ROW_SHAPE', detail: `${path} ${key}` });
    return violations;
  }
  const columns = [];
  for (const element of array.elements) {
    const text = literalText(element);
    if (text === null) {
      violations.push({ rule: 'I18N_ROW_SHAPE', detail: `${path} ${key}` });
      return violations;
    }
    columns.push(text);
  }
  if (columns.some((text) => text.trim().length === 0)) {
    violations.push({ rule: 'I18N_EMPTY', detail: `${path} ${key}` });
  }
  const sets = columns.map((text) => placeholders(text).join(','));
  if (sets.some((set) => set !== sets[0])) {
    violations.push({ rule: 'I18N_PLACEHOLDER_MISMATCH', detail: `${path} ${key}` });
  }
  const en = columns[2];
  if (en.includes('|')) {
    const parts = en.split('|');
    if (parts.length !== 2 || !parts.every((part) => part.includes('{count}'))) {
      violations.push({ rule: 'I18N_PLURAL_SHAPE', detail: `${path} ${key}` });
    }
  }
  return violations;
}

/** 校验文案目录源文件：重复 key、行形态、空列、占位符一致与英文复数形态。 */
export function checkMessageCatalogs(files) {
  const violations = [];
  const seen = new Map();
  for (const file of files) {
    const sourceFile = ts.createSourceFile(
      file.path,
      file.text,
      ts.ScriptTarget.Latest,
      true,
      scriptKindFor(file.path),
    );
    for (const object of exportedObjectLiterals(sourceFile)) {
      for (const property of object.properties) {
        if (!ts.isPropertyAssignment(property)) continue;
        const key = propertyKey(property);
        if (key === null) continue;
        if (seen.has(key)) {
          violations.push({
            rule: 'I18N_DUPLICATE_KEY',
            detail: `${key} (${seen.get(key)} / ${file.path})`,
          });
        } else {
          seen.set(key, file.path);
        }
        violations.push(...rowViolations(file.path, key, property.initializer));
      }
    }
  }
  return violations;
}

function readMessageCatalogFiles(root) {
  const dir = join(root, 'src/kernel/i18n/messages');
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    names = [];
  }
  return names
    .filter((name) => name.endsWith('.ts') && name !== 'index.ts' && !/\.test\.ts$/.test(name))
    .sort()
    .map((name) => ({
      path: `src/kernel/i18n/messages/${name}`,
      text: readFileSync(join(dir, name), 'utf8'),
    }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  const scanned = scanUiFiles(root);
  const files = readMessageCatalogFiles(root);
  const violations = [...scanned.violations, ...checkMessageCatalogs(files)];
  if (violations.length > 0) {
    for (const item of violations) process.stderr.write(`${item.rule} ${item.detail}\n`);
    process.exit(1);
  }
  process.stdout.write(`i18n: ok (ui files ${scanned.fileCount}, messages ${files.length})\n`);
}

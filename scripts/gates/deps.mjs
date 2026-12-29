import { readFileSync, readdirSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join, posix, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

export const LAYERS = ['kernel', 'ports', 'adapters', 'services', 'ui', 'theme'];
const ALIASES = {
  '@kernel': 'kernel',
  '@ports': 'ports',
  '@adapters': 'adapters',
  '@services': 'services',
  '@ui': 'ui',
  '@theme': 'theme',
};

export const ALLOWED = {
  kernel: new Set(['kernel']),
  ports: new Set(['kernel', 'ports']),
  adapters: new Set(['kernel', 'ports', 'adapters']),
  services: new Set(['kernel', 'ports', 'services']),
  ui: new Set(['kernel', 'services', 'ui', 'theme']),
  theme: new Set(['theme']),
};

const EXTERNAL_DENY = {
  kernel: /^(react|react-dom|@tauri-apps\/|node:)/,
  ports: /^(react|react-dom|@tauri-apps\/|node:)/,
  adapters: /^$/,
  services: /^(react|react-dom|@tauri-apps\/|node:)/,
  ui: /^(@tauri-apps\/|node:)/,
  theme: /^$/,
};

// 零 IO 层：不得直接接触 Node 内置模块（kernel 零 IO；services 只认 kernel + ports；
// ui 组件不直接读文件）。EXTERNAL_DENY 已拦 `node:` 前缀，这里补拦裸写的 `fs` / `path` 等，
// 以及 `fs/promises` 这类子路径，避免 `node:fs` 被拦而 `fs` 放行的绕过。
export const IO_FREE_LAYERS = ['kernel', 'ports', 'services', 'ui'];
const BUILTIN_MODULES = new Set(builtinModules.filter((name) => !name.startsWith('node:')));

export function isBareNodeBuiltin(specifier) {
  if (typeof specifier !== 'string') return false;
  if (specifier.startsWith('node:') || specifier.startsWith('.')) return false;
  return BUILTIN_MODULES.has(specifier.split('/')[0]);
}

// 跨层相对导入只能经目标层公开出口（index），否则视为绕过层契约。
function isPublicIndex(resolved, target) {
  const root = `src/${target}`;
  return (
    resolved === root ||
    resolved === `${root}/index` ||
    resolved === `${root}/index.ts` ||
    resolved === `${root}/index.tsx`
  );
}

function sorted(values) {
  return [...values].sort();
}

export function matrixFromAllowed(allowed = ALLOWED) {
  return LAYERS.map((layer) => ({ layer, allowed: sorted(allowed[layer] ?? [layer]) }));
}

export function matrixFromEslintConfig(config) {
  const denied = new Map(LAYERS.map((layer) => [layer, new Set()]));
  const entries = (Array.isArray(config) ? config : [config]).flat(Infinity);
  for (const entry of entries) {
    if (!entry?.files || !entry.rules) continue;
    const files = Array.isArray(entry.files) ? entry.files : [entry.files];
    const rule = entry.rules['no-restricted-imports'];
    if (!Array.isArray(rule) || rule[0] !== 'error') continue;
    for (const layer of LAYERS) {
      if (!files.some((pattern) => String(pattern).startsWith(`src/${layer}/`))) continue;
      const patterns = rule[1]?.patterns ?? [];
      for (const pattern of patterns) {
        const groups = Array.isArray(pattern.group) ? pattern.group : [pattern.group];
        for (const group of groups) {
          const name = String(group).replace(/^@/, '');
          if (LAYERS.includes(name)) denied.get(layer).add(name);
        }
      }
    }
  }
  return LAYERS.map((layer) => ({
    layer,
    allowed: sorted([
      layer,
      ...LAYERS.filter((other) => other !== layer && !denied.get(layer).has(other)),
    ]),
  }));
}

export function matrixFromDocs(text) {
  const splitRow = (line) =>
    line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());
  const rows = String(text)
    .split('\n')
    .filter((line) => line.trim().startsWith('|'))
    .map(splitRow);
  const headerIndex = rows.findIndex((cells) => cells.slice(1).join(',') === LAYERS.join(','));
  if (headerIndex < 0) return [];
  const columns = rows[headerIndex].slice(1);
  return rows
    .slice(headerIndex + 1)
    .filter((cells) => cells.length === columns.length + 1 && LAYERS.includes(cells[0]))
    .map((cells) => ({
      layer: cells[0],
      allowed: sorted(
        columns.filter((column, index) => {
          const cell = cells[index + 1];
          return cell === '✓' || (cell === '—' && column === cells[0]);
        }),
      ),
    }));
}

export function checkMatrixConsistency({ allowed = ALLOWED, eslintConfig, docsText }) {
  const expected = matrixFromAllowed(allowed);
  const violations = [];
  const compare = (source, actual) => {
    if (actual.length === 0) {
      violations.push({ source, layer: '*', rule: 'matrix-missing' });
      return;
    }
    for (const want of expected) {
      const got = actual.find((item) => item.layer === want.layer);
      if (!got) {
        violations.push({ source, layer: want.layer, rule: 'row-missing' });
        continue;
      }
      if (got.allowed.join(',') !== want.allowed.join(',')) {
        violations.push({
          source,
          layer: want.layer,
          rule: `matrix-drift ${got.allowed.join('+') || 'none'} != ${want.allowed.join('+')}`,
        });
      }
    }
  };
  if (eslintConfig !== undefined) compare('eslint', matrixFromEslintConfig(eslintConfig));
  if (docsText !== undefined) compare('docs', matrixFromDocs(docsText));
  return violations;
}

export function layerOf(filePath) {
  const match = filePath.replaceAll('\\', '/').match(/^src\/([^/]+)\//);
  if (!match) return null;
  return LAYERS.includes(match[1]) ? match[1] : null;
}

export function checkLayerImports(files) {
  const violations = [];
  for (const file of files) {
    if (isExempt(file.path)) continue;
    const layer = layerOf(file.path);
    if (!layer) continue;
    for (const specifier of file.imports) {
      const aliased = Object.keys(ALIASES).find(
        (alias) => specifier === alias || specifier.startsWith(`${alias}/`),
      );
      if (aliased) {
        if (specifier !== aliased) {
          violations.push({ path: file.path, specifier, rule: 'deep-import' });
          continue;
        }
        const target = ALIASES[aliased];
        if (!ALLOWED[layer].has(target)) {
          violations.push({ path: file.path, specifier, rule: `${layer}!->${target}` });
        }
        continue;
      }
      if (specifier.startsWith('.')) {
        const resolved = posix.normalize(posix.join(posix.dirname(file.path), specifier));
        const target = layerOf(resolved);
        if (target && target !== layer) {
          if (!ALLOWED[layer].has(target)) {
            violations.push({ path: file.path, specifier, rule: `${layer}!->${target}` });
          } else if (!isPublicIndex(resolved, target)) {
            violations.push({ path: file.path, specifier, rule: 'deep-import' });
          }
        }
        continue;
      }
      if (
        EXTERNAL_DENY[layer]?.test(specifier) ||
        (IO_FREE_LAYERS.includes(layer) && isBareNodeBuiltin(specifier))
      ) {
        violations.push({ path: file.path, specifier, rule: `${layer}!->external` });
      }
    }
  }
  return violations;
}

function isExempt(filePath) {
  return (
    filePath === 'src/main.tsx' ||
    /\.test\.(ts|tsx)$/.test(filePath) ||
    filePath.startsWith('src/test/') ||
    filePath.startsWith('tests/')
  );
}

const IMPORT_PATTERN =
  /(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"]/g;

export function importsOf(text) {
  const found = [];
  for (const match of text.matchAll(IMPORT_PATTERN)) {
    found.push(match[1] ?? match[2] ?? match[3]);
  }
  return found;
}

export function collectSourceFiles(root) {
  const results = [];
  walk(join(root, 'src'), root, results);
  return results;
}

function walk(dir, root, results) {
  let stat;
  try {
    stat = statSync(dir);
  } catch {
    return;
  }
  if (!stat.isDirectory()) return;
  for (const name of readdirSync(dir)) {
    if (['node_modules', 'dist', 'coverage'].includes(name)) continue;
    const full = join(dir, name);
    const entry = statSync(full);
    if (entry.isDirectory()) {
      walk(full, root, results);
      continue;
    }
    if (!/\.(ts|tsx)$/.test(name)) continue;
    results.push({
      path: relative(root, full).replaceAll('\\', '/'),
      imports: importsOf(readFileSync(full, 'utf8')),
    });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  const violations = checkLayerImports(collectSourceFiles(root));
  if (violations.length > 0) {
    for (const item of violations) {
      process.stderr.write(`DEP_VIOLATION ${item.path} ${item.specifier} ${item.rule}\n`);
    }
    process.exit(1);
  }

  const eslintConfig = (await import(pathToFileURL(join(root, 'eslint.config.js')).href)).default;
  const docsText = readFileSync(join(root, 'docs/02-MODULES.md'), 'utf8');
  const drift = checkMatrixConsistency({ eslintConfig, docsText });
  if (drift.length > 0) {
    for (const item of drift) {
      process.stderr.write(`MATRIX_DRIFT ${item.source} ${item.layer} ${item.rule}\n`);
    }
    process.exit(1);
  }
  process.stdout.write('deps: ok\n');
}

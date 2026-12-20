import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const LAYERS = ['kernel', 'ports', 'adapters', 'services', 'ui', 'theme'];
const ALIASES = {
  '@kernel': 'kernel',
  '@ports': 'ports',
  '@adapters': 'adapters',
  '@services': 'services',
  '@ui': 'ui',
  '@theme': 'theme',
};

const ALLOWED = {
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
  services: /^(react|react-dom|@tauri-apps\/)/,
  ui: /^@tauri-apps\//,
  theme: /^$/,
};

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
        if (target && target !== layer && !ALLOWED[layer].has(target)) {
          violations.push({ path: file.path, specifier, rule: `${layer}!->${target}` });
        }
        continue;
      }
      if (EXTERNAL_DENY[layer]?.test(specifier)) {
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
  /(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

export function importsOf(text) {
  const found = [];
  for (const match of text.matchAll(IMPORT_PATTERN)) {
    found.push(match[1] ?? match[2]);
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
  process.stdout.write('deps: ok\n');
}

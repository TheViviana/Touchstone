import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const GENERATOR_KEYS = ['ContentProducer', 'ProduceID', 'ReservedCode', 'AIGC'];
const GENERATOR_FOOTER = ['内容由AI生成', 'AI生成，仅供参考'];

export function checkDocPurity(files) {
  const violations = [];
  for (const file of files) {
    const head = file.text.split('\n').slice(0, 20).join('\n');
    if (GENERATOR_KEYS.some((key) => new RegExp(`^${key}\\s*:`, 'm').test(head))) {
      violations.push({ path: file.path, reason: 'generator-metadata' });
      continue;
    }
    if (GENERATOR_FOOTER.some((marker) => file.text.includes(marker))) {
      violations.push({ path: file.path, reason: 'generator-footer' });
    }
  }
  return violations;
}

export function checkDocReferences(root) {
  const missing = [];
  for (const file of collectMarkdown(root)) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\]\((?!https?:\/\/|#|mailto:|computer:\/\/)([^)]+)\)/g)) {
      const target = match[1].split('#')[0].trim();
      if (!target) continue;
      const resolved = normalize(join(dirname(file), target));
      if (!existsSync(resolved)) {
        missing.push({ path: relative(root, file), target });
      }
    }
  }
  return missing;
}

function collectMarkdown(root) {
  const results = [];
  walk(root, root, results, 0);
  return results;
}

function walk(dir, root, results, depth) {
  if (depth > 5) return;
  let stat;
  try {
    stat = statSync(dir);
  } catch {
    return;
  }
  if (!stat.isDirectory()) return;
  for (const name of readdirSync(dir)) {
    if (['node_modules', '.git', 'dist', 'coverage'].includes(name)) continue;
    const full = join(dir, name);
    const entry = statSync(full);
    if (entry.isDirectory()) {
      walk(full, root, results, depth + 1);
    } else if (name.endsWith('.md')) {
      results.push(full);
    }
  }
}

export function checkDocs(root) {
  const files = collectMarkdown(root).map((file) => ({
    path: relative(root, file),
    text: readFileSync(file, 'utf8'),
  }));
  return {
    missing: checkDocReferences(root),
    impure: checkDocPurity(files),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  const { missing, impure } = checkDocs(root);
  if (missing.length > 0 || impure.length > 0) {
    for (const item of missing) {
      process.stderr.write(`DOC_MISSING ${item.path} -> ${item.target}\n`);
    }
    for (const item of impure) {
      process.stderr.write(`DOC_IMPURE ${item.path} ${item.reason}\n`);
    }
    process.exit(1);
  }
  process.stdout.write('docs: ok\n');
}

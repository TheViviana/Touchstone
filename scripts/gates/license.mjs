import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const ALLOWED = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  '0BSD',
  'Unlicense',
  'CC0-1.0',
  'Python-2.0',
  'BlueOak-1.0.0',
  'CC-BY-4.0',
  'Zlib',
]);

function isAllowed(license) {
  const expression = license.trim();
  if (ALLOWED.has(expression)) return true;
  const orParts = expression.split(/\s+OR\s+/i);
  if (orParts.length > 1) return orParts.some((part) => isAllowed(part));
  const andParts = expression.split(/\s+AND\s+/i);
  if (andParts.length > 1) return andParts.every((part) => isAllowed(part));
  return ALLOWED.has(expression.replace(/[()]/g, '').trim());
}

export function checkLicenses(data) {
  const violations = [];
  for (const [license, packages] of Object.entries(data)) {
    if (isAllowed(license)) continue;
    for (const pkg of packages) {
      violations.push({ license, name: pkg.name, version: pkg.version ?? '' });
    }
  }
  return violations;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = spawnSync('pnpm', ['licenses', 'list', '--json'], {
    encoding: 'utf8',
    cwd: process.cwd(),
  });
  if (result.status !== 0) {
    process.stderr.write(result.stderr || 'license: pnpm licenses list failed\n');
    process.exit(result.status ?? 1);
  }
  let data;
  try {
    data = JSON.parse(result.stdout || '{}');
  } catch {
    process.stderr.write('license: cannot parse pnpm licenses output\n');
    process.exit(1);
  }
  const violations = checkLicenses(data);
  if (violations.length > 0) {
    for (const item of violations) {
      process.stderr.write(`LICENSE_DENIED ${item.name}@${item.version} ${item.license}\n`);
    }
    process.exit(1);
  }
  process.stdout.write('license: ok\n');
}

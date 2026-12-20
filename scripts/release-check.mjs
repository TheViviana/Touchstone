import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const final = process.argv.includes('--release');
const problems = [];

if (!/^\d+\.\d+\.\d+$/.test(pkg.version)) {
  problems.push(`版本号不是语义化版本：${pkg.version}`);
}

if (!existsSync(join(root, 'dist/index.html'))) {
  problems.push('缺少 dist/index.html，请先跑 pnpm build');
}

if (final) {
  const releaseNotes = join(root, 'docs/releases', `${pkg.version}.md`);
  if (!existsSync(releaseNotes)) {
    problems.push(`缺少发布说明：docs/releases/${pkg.version}.md`);
  }
  const changelog = readFileSync(join(root, 'docs/ChangeLog.md'), 'utf8');
  if (!changelog.includes(pkg.version)) {
    problems.push(`docs/ChangeLog.md 未记录版本 ${pkg.version}`);
  }
}

if (problems.length > 0) {
  for (const problem of problems) process.stderr.write(`RELEASE_CHECK ${problem}\n`);
  process.exit(1);
}

process.stdout.write(`release-check: ok (${pkg.version})\n`);

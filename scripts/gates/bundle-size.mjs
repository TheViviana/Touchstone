import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CONFIG = JSON.parse(
  readFileSync(new URL('../../config/quality-gates.json', import.meta.url), 'utf8'),
);

export const LIMITS = {
  jsTotalGzip: CONFIG.bundle.jsTotalGzipBytes,
  cssTotalGzip: CONFIG.bundle.cssTotalGzipBytes,
  jsChunkGzip: CONFIG.bundle.jsChunkGzipBytes,
};

export function measureAssets(dir) {
  const assets = { js: [], css: [] };
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return assets;
  }
  for (const name of entries) {
    const full = join(dir, name);
    if (!statSync(full).isFile()) continue;
    if (name.endsWith('.js')) {
      assets.js.push({ name, gzip: gzipSync(readFileSync(full)).length });
    } else if (name.endsWith('.css')) {
      assets.css.push({ name, gzip: gzipSync(readFileSync(full)).length });
    }
  }
  return assets;
}

export function missingAssetKinds(assets) {
  const missing = [];
  if (assets.js.length === 0) missing.push('js');
  if (assets.css.length === 0) missing.push('css');
  return missing;
}

export function checkAssets(assets, limits = LIMITS) {
  const violations = [];
  const jsTotal = assets.js.reduce((sum, item) => sum + item.gzip, 0);
  const cssTotal = assets.css.reduce((sum, item) => sum + item.gzip, 0);
  if (jsTotal > limits.jsTotalGzip) {
    violations.push({ kind: 'js-total', actual: jsTotal, limit: limits.jsTotalGzip });
  }
  if (cssTotal > limits.cssTotalGzip) {
    violations.push({ kind: 'css-total', actual: cssTotal, limit: limits.cssTotalGzip });
  }
  for (const item of assets.js) {
    if (item.gzip > limits.jsChunkGzip) {
      violations.push({
        kind: 'js-chunk',
        name: item.name,
        actual: item.gzip,
        limit: limits.jsChunkGzip,
      });
    }
  }
  return { violations, jsTotal, cssTotal };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const assets = measureAssets(join(process.cwd(), 'dist/assets'));
  const missing = missingAssetKinds(assets);
  if (missing.length > 0) {
    process.stderr.write(
      `BUNDLE_MISSING ${missing.join(',')}：dist/assets 缺少构建产物，请先运行 pnpm build\n`,
    );
    process.exit(1);
  }
  const result = checkAssets(assets);
  if (result.violations.length > 0) {
    for (const item of result.violations) {
      process.stderr.write(
        `BUNDLE_LIMIT ${item.kind}${item.name ? ` ${item.name}` : ''} ${item.actual} > ${item.limit}\n`,
      );
    }
    process.exit(1);
  }
  process.stdout.write(
    `bundle-size: ok (js gzip ${result.jsTotal} B, css gzip ${result.cssTotal} B)\n`,
  );
}

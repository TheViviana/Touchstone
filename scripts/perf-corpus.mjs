#!/usr/bin/env node
/** 生成 10 万块合成性能语料（ADR 0066）；语料不入库，默认写 `.touchstone-bench/perf-100k`。 */
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCorpusCli } from './bench/generate-corpus.mjs';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

function formatBytes(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function main() {
  const argv = process.argv.slice(2);
  const json = argv.includes('--json');
  const result = await runCorpusCli(
    argv.filter((arg) => arg !== '--json'),
    repoRoot,
  );
  const shownRoot = relative(repoRoot, result.root) || result.root;
  const human =
    `perf:corpus root=${shownRoot} index=${result.relativeIndexDir} ${result.summary}\n` +
    `perf:corpus vectors.bin=${result.bytes.vectors} B (${formatBytes(result.bytes.vectors)}) ` +
    `chunks.jsonl=${result.bytes.chunks} B (${formatBytes(result.bytes.chunks)}) ` +
    `manifest.json=${result.bytes.manifest} B 总=${formatBytes(result.bytes.total)}\n` +
    `perf:corpus sampleNorm=${result.sampleNorm.toFixed(6)} fingerprint=${result.fingerprint}\n` +
    `指纹复算一致=${result.fingerprintMatches ? 'true' : 'false'}\n`;
  if (json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }
  process.stdout.write(human);
}

main().catch((error) => {
  process.stderr.write(`perf:corpus: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(2);
});

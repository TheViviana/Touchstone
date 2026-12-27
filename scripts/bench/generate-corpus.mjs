/** 合成 10 万块语料生成器（ADR 0066）：确定性、无外部依赖、不入库。 */
import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { endianness } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import {
  SYNTHETIC_MODEL,
  chunkIdFor,
  defaultChunkConfigFingerprint,
  fillSyntheticVector,
  fnv1a64,
  syntheticVector,
} from './synthetic-embed.mjs';

export const DEFAULT_CORPUS_OPTIONS = {
  chunks: 100_000,
  dim: 1024,
  docs: 500,
};

const BUILT_AT = '2026-12-27T00:00:00.000Z';
const BATCH_CHUNKS = 256;
const PHRASES = [
  '全量备份每周执行一次，增量备份每日执行一次。',
  '恢复演练每季度进行一次，并记录每次恢复耗时。',
  '快照保留四周，过期快照由巡检任务自动清理。',
  '索引重建完成后核对块数与向量维度，确认无漂移。',
  '检索链路包含 BM25 与向量双路召回，再按默认融合排序。',
  '发布前执行完整性对账，确认文档、索引与磁盘三方一致。',
  '归档文件按日期分区存储，目录结构与清单保持同步。',
  '校验和写入清单后复核一次，避免静默损坏。',
];

/** 语料摘要文案：与 `perf:corpus` 打印、门禁断言保持同一口径。 */
export function corpusSummary(options) {
  return `chunks=${options.chunks} dim=${options.dim} docs=${options.docs} chunksPerDoc=${options.chunks / options.docs}`;
}

export function resolveCorpusOptions(overrides = {}) {
  const options = {
    chunks: overrides.chunks ?? DEFAULT_CORPUS_OPTIONS.chunks,
    dim: overrides.dim ?? DEFAULT_CORPUS_OPTIONS.dim,
    docs: overrides.docs ?? DEFAULT_CORPUS_OPTIONS.docs,
  };
  for (const key of ['chunks', 'dim', 'docs']) {
    const value = options[key];
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error(`语料参数 ${key} 必须是正整数：${String(value)}`);
    }
  }
  if (options.dim > 16384) throw new Error(`语料维度超过索引上限 16384：${options.dim}`);
  if (options.chunks % options.docs !== 0) {
    throw new Error(`chunks=${options.chunks} 必须能被 docs=${options.docs} 整除`);
  }
  return options;
}

export function chunkTextFor(docIndex, chunkIndex) {
  const title = `备份策略 性能语料 第${docIndex + 1}篇`;
  const section = `第${chunkIndex + 1}节`;
  const phraseA = PHRASES[(docIndex * 17 + chunkIndex * 31) % PHRASES.length];
  const phraseB = PHRASES[(docIndex * 7 + chunkIndex * 13 + 3) % PHRASES.length];
  const text = `${title} ${section}：${phraseA}${phraseB}`;
  return { title, section, text };
}

function isAllowedRoot(outDir, repoRoot) {
  const benchRoot = resolve(repoRoot, '.touchstone-bench');
  const target = resolve(outDir);
  const underBench = target === benchRoot || target.startsWith(`${benchRoot}${sep}`);
  const base = target.split(sep).pop() ?? '';
  const underTmp = /^touchstone-perf-(?:corpus|foundation)-/.test(base);
  return underBench || underTmp;
}

export function assertCorpusOutDir(outDir, repoRoot, force = false) {
  if (!isAllowedRoot(outDir, repoRoot)) {
    throw new Error(`输出目录必须落在 .touchstone-bench/ 或 mkdtemp 临时目录下：${outDir}`);
  }
  const target = resolve(outDir);
  if (existsSync(target) && readdirSync(target).length > 0 && !force) {
    throw new Error(`输出目录非空，拒绝覆盖（加 --force 才清空重建）：${target}`);
  }
  if (force && existsSync(target)) rmSync(target, { recursive: true, force: true });
  return target;
}

async function hashVectors(path, rawManifest, ids) {
  const hash = createHash('sha256');
  hash.update(rawManifest);
  hash.update(ids.join('\n'));
  const { createReadStream } = await import('node:fs');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

/**
 * 生成 `.touchstone/index/{manifest.json,chunks.jsonl,vectors.bin}` 到 `outDir`。
 * manifest 的 fingerprint 按 `rag_index.rs::validate_staging` 同算法计算并复算自检。
 */
export async function generateCorpus({
  outDir,
  repoRoot,
  options: overrides = {},
  force = false,
} = {}) {
  if (!outDir) throw new Error('缺少 outDir');
  const options = resolveCorpusOptions(overrides);
  const target = assertCorpusOutDir(outDir, repoRoot, force);
  if (endianness() !== 'LE') throw new Error('仅支持小端平台生成 vectors.bin');
  const indexDir = join(target, '.touchstone', 'index');
  mkdirSync(indexDir, { recursive: true });

  const chunksPerDoc = options.chunks / options.docs;
  const chunksPath = join(indexDir, 'chunks.jsonl');
  const vectorsPath = join(indexDir, 'vectors.bin');
  const chunksFd = openSync(chunksPath, 'w');
  const vectorsFd = openSync(vectorsPath, 'w');
  const batchBytes = new Float32Array(options.dim * BATCH_CHUNKS);
  const batchBuffer = Buffer.from(batchBytes.buffer, batchBytes.byteOffset, batchBytes.byteLength);
  let batchFill = 0;
  const ids = [];
  const docs = [];

  try {
    for (let docIndex = 0; docIndex < options.docs; docIndex += 1) {
      const docId = `perf-doc-${String(docIndex + 1).padStart(4, '0')}`;
      const title = `备份策略 性能语料 第${docIndex + 1}篇`;
      const lines = [];
      const docTexts = [];
      let offset = 0;
      for (let ordinal = 0; ordinal < chunksPerDoc; ordinal += 1) {
        const { section, text } = chunkTextFor(docIndex, ordinal);
        const id = chunkIdFor(docId, ordinal, text);
        ids.push(id);
        docTexts.push(text);
        const embedText = `${title}\n${section}\n${text}`;
        fillSyntheticVector(embedText, batchBytes, batchFill * options.dim, options.dim);
        batchFill += 1;
        if (batchFill === BATCH_CHUNKS) {
          writeSync(vectorsFd, batchBuffer.subarray(0, batchFill * options.dim * 4));
          batchFill = 0;
        }
        lines.push(
          JSON.stringify({
            id,
            docId,
            noteId: null,
            title,
            section,
            text,
            start: offset,
            end: offset + text.length,
            ordinal,
            hash: fnv1a64(text),
          }),
        );
        offset += text.length + 1;
      }
      writeSync(chunksFd, `${lines.join('\n')}\n`);
      docs.push({
        docId,
        noteId: null,
        title,
        contentHash: fnv1a64(docTexts.join('\n')),
        chunks: chunksPerDoc,
        tombstone: false,
      });
    }
    if (batchFill > 0) {
      writeSync(vectorsFd, batchBuffer.subarray(0, batchFill * options.dim * 4));
    }
  } finally {
    closeSync(chunksFd);
    closeSync(vectorsFd);
  }

  const model = options.dim === 1024 ? SYNTHETIC_MODEL : `synthetic-hash-${options.dim}`;
  const manifestBase = {
    version: 1,
    indexVersion: '1',
    model,
    dim: options.dim,
    chunkCount: options.chunks,
    docCount: options.docs,
    builtAt: BUILT_AT,
    fingerprint: '',
    chunkConfig: defaultChunkConfigFingerprint(),
    docs,
  };
  const rawEmpty = JSON.stringify(manifestBase, null, 2);
  const fingerprint = (await hashVectors(vectorsPath, rawEmpty, ids)).slice(0, 16);
  const manifest = { ...manifestBase, fingerprint };
  const manifestPath = join(indexDir, 'manifest.json');
  const tempManifest = `${manifestPath}.tmp-${process.pid}`;
  writeFileSync(tempManifest, `${JSON.stringify(manifest, null, 2)}\n`);
  renameSync(tempManifest, manifestPath);

  const recheck = (await hashVectors(vectorsPath, rawEmpty, ids)).slice(0, 16);
  const fingerprintMatches = recheck === manifest.fingerprint;
  if (!fingerprintMatches) throw new Error('manifest 指纹复算不一致');
  const sample = syntheticVector(chunkTextFor(0, 0).text, options.dim);
  let sampleNorm = 0;
  for (const value of sample) sampleNorm += value * value;
  sampleNorm = Math.sqrt(sampleNorm);
  if (Math.abs(sampleNorm - 1) > 1e-3) throw new Error(`抽样向量模长异常：${sampleNorm}`);

  const vectorsBytes = statSync(vectorsPath).size;
  const chunksBytes = statSync(chunksPath).size;
  const manifestBytes = statSync(manifestPath).size;
  return {
    root: target,
    indexDir,
    summary: corpusSummary(options),
    options,
    builtAt: BUILT_AT,
    fingerprint: manifest.fingerprint,
    fingerprintMatches,
    sampleNorm,
    bytes: {
      manifest: manifestBytes,
      chunks: chunksBytes,
      vectors: vectorsBytes,
      total: manifestBytes + chunksBytes + vectorsBytes,
    },
    relativeIndexDir: relative(repoRoot ?? target, indexDir),
  };
}

/** CLI 解析 `--out/--chunks/--dim/--docs/--force`，返回生成结果。 */
export async function runCorpusCli(argv, repoRoot) {
  const args = [...argv];
  const options = {};
  let outDir = null;
  let force = false;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--force') {
      force = true;
    } else if (arg === '--out') {
      outDir = resolve(repoRoot, args[++index] ?? '');
    } else if (arg === '--chunks' || arg === '--dim' || arg === '--docs') {
      const value = Number(args[++index]);
      options[arg.slice(2)] = value;
    } else {
      throw new Error(`未知参数：${arg}（支持 --out/--force/--chunks/--dim/--docs）`);
    }
  }
  const target = outDir ?? resolve(repoRoot, '.touchstone-bench', 'perf-100k');
  return generateCorpus({ outDir: target, repoRoot, options, force });
}

/** 供测试/调试使用：读取 manifest 与抽样首块向量模长。 */
export function inspectCorpus(root) {
  const indexDir = join(root, '.touchstone', 'index');
  const manifest = JSON.parse(readFileSync(join(indexDir, 'manifest.json'), 'utf8'));
  const firstLine = readFileSync(join(indexDir, 'chunks.jsonl'), 'utf8').split('\n')[0];
  return { manifest, firstChunk: JSON.parse(firstLine ?? '{}') };
}

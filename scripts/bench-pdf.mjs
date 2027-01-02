import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { createServer } from 'vite';

const exec = promisify(execFile);
const ROOT = process.cwd();
const DEFAULT_SAMPLES = '.touchstone-bench/raw';
const RESULTS_DIR = 'docs/benchmarks/results';
const PDF_MIN_CHARS = 0.995;
const REFLOW_END_PUNCT = /[。！？；：.!?;:,，、）)」』”’"\]】》→…]$/u;
const REFLOW_HEADING_SCALE = 1.15;
const REFLOW_HEADING_MAX_CHARS = 80;
const REFLOW_INTRALINE_MAX_RATIO = 2.05;
const REFLOW_SNIPPET_CHARS = 10;

function parseArgs(argv) {
  const options = {
    set: 'real',
    engine: 'both',
    samples: DEFAULT_SAMPLES,
    out: null,
    sample: null,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === '--help' || flag === '-h') {
      options.help = true;
      continue;
    }
    const value = argv[index + 1];
    if (value === undefined) throw new Error(`参数缺少取值：${flag}`);
    if (flag === '--set') options.set = value;
    else if (flag === '--engine') options.engine = value;
    else if (flag === '--samples') options.samples = value;
    else if (flag === '--out') options.out = value;
    else if (flag === '--sample') options.sample = value;
    else throw new Error(`未知参数：${flag}`);
    index += 1;
  }
  if (!['builtin', 'mineru', 'both', 'preflight'].includes(options.engine)) {
    throw new Error(`--engine 只接受 builtin / mineru / both / preflight：${options.engine}`);
  }
  if (!['real', 'distributable'].includes(options.set)) {
    throw new Error(`--set 只接受 real / distributable：${options.set}`);
  }
  return options;
}

function usage() {
  return [
    '用法：pnpm bench:pdf [--set real|distributable] [--engine builtin|mineru|both|preflight]',
    '                     [--samples <目录>] [--sample <文件名>] [--out <结果路径>]',
    '',
    '样本只从 --samples 读取，默认 .touchstone-bench/raw（本机真实样本，不入库）。',
    '结果按 docs/benchmarks/pdf-engine-ab.md §五 的字段写 docs/benchmarks/results/。',
    'MinerU 侧需要本机 mineru-kit（TOUCHSTONE_MINERU_BIN 或 PATH）；缺失时记入 failures，不静默跳过。',
    '判定见 §六：结构三项与标题不得低于内置结果、字符比例不低于 0.995；段落顺序拿不到时判为 needs-confirmation。',
  ].join('\n');
}

async function loadModules() {
  const server = await createServer({
    root: ROOT,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true },
  });
  const load = (specifier) => server.ssrLoadModule(specifier);
  const [pdf, builtin, mineru, counts, probe] = await Promise.all([
    load('/src/adapters/importers/pdf.ts'),
    load('/src/adapters/importers/pdf-builtin-engine.ts'),
    load('/src/adapters/importers/mineru/client.ts'),
    load('/src/kernel/markdown-count.ts'),
    load('/src/adapters/importers/mineru/probe.ts'),
  ]);
  return { server, pdf, builtin, mineru, counts, probe };
}

const nodeIo = {
  ensureDir: (path) => mkdir(path, { recursive: true }),
  removeDir: (path) => rm(path, { recursive: true, force: true }),
  async listFiles(dir) {
    const entries = await readdir(dir, { withFileTypes: true, recursive: true });
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name));
  },
  readText: (path) => readFile(path, 'utf8'),
  readBytes: (path) => readFile(path),
  async extractArchive(archive, dest) {
    await mkdir(dest, { recursive: true });
    await exec('unzip', ['-q', '-o', archive, '-d', dest]);
  },
};

async function nodeRun({ bin, args, cwd, env, timeoutMs }) {
  // 桥在这一层把工作区相对路径解析成绝对路径，并把相对 cwd 落到工作区根上；
  // 应用里由 Rust 进程桥做同样的事，这里保持一致，避免子进程在临时目录里找不到原件。
  const base = process.cwd();
  const workdir = cwd ? resolve(base, cwd) : base;
  const resolvedArgs = args.map((arg, index) =>
    args[0] === 'parse' && index === 1 ? resolve(base, arg) : arg,
  );
  if (process.env.BENCH_PDF_DEBUG) {
    process.stderr.write(`bench: run ${bin} ${resolvedArgs.join(' ')} cwd=${workdir}\n`);
  }
  try {
    const { stdout, stderr } = await exec(bin, [...resolvedArgs], {
      cwd: workdir,
      env: { ...process.env, ...env },
      timeout: timeoutMs ?? 600_000,
      maxBuffer: 32 * 1024 * 1024,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const stderr = error.stderr ?? String(error.message ?? error);
    if (process.env.BENCH_PDF_DEBUG) {
      process.stderr.write(`bench: run 失败码 ${error.code}\n${stderr.slice(-1500)}\n`);
    }
    return {
      code: typeof error.code === 'number' ? error.code : 1,
      stdout: error.stdout ?? '',
      stderr,
    };
  }
}

async function sha256(path) {
  return createHash('sha256')
    .update(await readFile(path))
    .digest('hex');
}

function ratio(output, source) {
  return source === 0 ? 1 : Number((output / source).toFixed(4));
}

const ORDER_SHINGLE_CHARS = 24;
const ORDER_SHINGLE_STEP = 8;
const ORDER_MIN_COVERAGE = 0.95;
const ORDER_MIN_IN_ORDER = 0.98;

/** 最长不减子序列：重复内容会让"逐点比较位置"误判，用 LNDS 衡量还能保持先后关系的切片比例。 */
function longestNonDecreasing(values) {
  const tails = [];
  for (const value of values) {
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (tails[middle] <= value) low = middle + 1;
      else high = middle;
    }
    if (low === tails.length) tails.push(value);
    else tails[low] = value;
  }
  return tails.length;
}

/** 去掉空白与标点、做 NFKC（内置结果里会出现「⼈」这类兼容表意字），只留可比较的字面内容。 */
function normalizeForOrder(markdown) {
  return markdown.normalize('NFKC').replace(/[^\p{Script=Han}A-Za-z0-9]/gu, '');
}

/**
 * §六第 4 条：两个引擎的分行宽度不同（内置按视觉行断段、MinerU 合并整块），逐段指纹无法对齐。
 * 改为按固定长度切片（shingle）比较两件事：
 *   coverage —— 基线切片有多少能在候选文本里找到（内容有没有丢）；
 *   inOrder  —— 找到的切片按候选位置做 LNDS，衡量还有多少保持原有先后（顺序有没有乱）。
 * 两项都要过线才算 orderMatch=true；找不到任何切片时记 null，不假装通过。
 */
function orderOf(baselineMarkdown, candidateMarkdown) {
  const baseline = normalizeForOrder(baselineMarkdown);
  const candidate = normalizeForOrder(candidateMarkdown);
  const firstAt = new Map();
  for (let offset = 0; offset + ORDER_SHINGLE_CHARS <= candidate.length; offset += 1) {
    const key = candidate.slice(offset, offset + ORDER_SHINGLE_CHARS);
    if (!firstAt.has(key)) firstAt.set(key, offset);
  }

  let total = 0;
  const positions = [];
  for (
    let offset = 0;
    offset + ORDER_SHINGLE_CHARS <= baseline.length;
    offset += ORDER_SHINGLE_STEP
  ) {
    total += 1;
    const position = firstAt.get(baseline.slice(offset, offset + ORDER_SHINGLE_CHARS));
    if (position !== undefined) positions.push(position);
  }

  if (total === 0 || positions.length === 0) {
    return { source: total, matched: 0, coverage: 0, inOrder: null, orderMatch: null };
  }
  const coverage = Number((positions.length / total).toFixed(4));
  const inOrder = Number((longestNonDecreasing(positions) / positions.length).toFixed(4));
  return {
    source: total,
    matched: positions.length,
    coverage,
    inOrder,
    orderMatch: coverage >= ORDER_MIN_COVERAGE && inOrder >= ORDER_MIN_IN_ORDER,
  };
}

/** 复刻 pdf.ts 的 textItem 与 pdf-layout.ts 的 groupLines，供基准独立度量几何，不回写业务口径。 */
function reflowTextItem(value) {
  if (typeof value !== 'object' || value === null) return null;
  const item = value;
  if (typeof item.str !== 'string') return null;
  const transform = Array.isArray(item.transform) ? item.transform.map(Number) : [];
  return {
    text: item.str,
    x: transform[4] ?? 0,
    y: transform[5] ?? 0,
    width: typeof item.width === 'number' ? item.width : 0,
    height: typeof item.height === 'number' ? item.height : 0,
  };
}

function reflowGroupLines(items) {
  const visible = [...items]
    .filter((item) => item.text.trim() !== '')
    .sort((left, right) => right.y - left.y || left.x - right.x);
  const rows = [];
  for (const item of visible) {
    const current = rows.at(-1);
    const tolerance = Math.max(2, item.height * 0.5);
    if (current && Math.abs((current[0]?.y ?? 0) - item.y) <= tolerance) current.push(item);
    else rows.push([item]);
  }
  const lines = [];
  const pushSegment = (segment) => {
    if (segment.length === 0) return;
    const first = segment[0];
    lines.push({
      text: segment
        .map((item) => item.text.trim())
        .join(' ')
        .trim(),
      size: Math.max(...segment.map((item) => item.height)),
      y: first.y,
      x: first.x,
      right: Math.max(...segment.map((item) => item.x + item.width)),
    });
  };
  for (const row of rows) {
    row.sort((left, right) => left.x - right.x);
    let segment = [];
    let end = Number.NEGATIVE_INFINITY;
    for (const item of row) {
      if (segment.length > 0 && item.x - end > Math.max(18, item.height * 1.5)) {
        pushSegment(segment);
        segment = [];
        end = Number.NEGATIVE_INFINITY;
      }
      segment.push(item);
      end = Math.max(end, item.x + item.width);
    }
    pushSegment(segment);
  }
  return lines;
}

const geometryCache = new Map();

async function loadPdfGeometry(pdfPath) {
  if (geometryCache.has(pdfPath)) return geometryCache.get(pdfPath);
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({
    data: await readPdfBytes(pdfPath),
    useSystemFonts: true,
  }).promise;
  const pages = [];
  const weights = new Map();
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    const items = content.items.map(reflowTextItem).filter((item) => item !== null);
    for (const item of items) {
      const chars = item.text.replace(/\s/g, '').length;
      weights.set(item.height, (weights.get(item.height) ?? 0) + chars);
    }
    pages.push(reflowGroupLines(items));
  }
  let baseline = 0;
  let best = -1;
  for (const [size, weight] of weights) {
    if (weight > best) {
      best = weight;
      baseline = size;
    }
  }
  const geometry = { pages, baseline };
  geometryCache.set(pdfPath, geometry);
  return geometry;
}

/**
 * 段内折行切断率（不作门槛，记录值）：源 PDF 页内相邻且同左缘/段内行距的行对中，
 * 上一行不以句末标点结尾、且输出任意一行没有同时包含上一行末 10 字与下一行首 10 字的比例。
 */
function reflowMetricsOf(geometry, markdown) {
  const outputLines = markdown.split(/\r?\n/).map((line) => line.replace(/\s+/gu, ''));
  let intraPairs = 0;
  let brokenPairs = 0;
  const isHeading = (line) =>
    line.size >= geometry.baseline * REFLOW_HEADING_SCALE &&
    line.text.length <= REFLOW_HEADING_MAX_CHARS;
  for (const lines of geometry.pages) {
    const ordered = [...lines].sort((left, right) => right.y - left.y || left.x - right.x);
    for (let index = 1; index < ordered.length; index += 1) {
      const prev = ordered[index - 1];
      const next = ordered[index];
      if (isHeading(prev) || isHeading(next)) continue;
      const size = Math.max(prev.size, next.size);
      const dx = next.x - prev.x;
      const dy = prev.y - next.y;
      if (Math.abs(dx) > Math.max(size * 0.3, 3)) continue;
      if (dy / size > REFLOW_INTRALINE_MAX_RATIO) continue;
      intraPairs += 1;
      if (REFLOW_END_PUNCT.test(prev.text.trim())) continue;
      const tail = prev.text.replace(/\s+/gu, '').slice(-REFLOW_SNIPPET_CHARS);
      const head = next.text.replace(/\s+/gu, '').slice(0, REFLOW_SNIPPET_CHARS);
      const joined =
        tail.length > 0 &&
        head.length > 0 &&
        outputLines.some((line) => line.includes(tail) && line.includes(head));
      if (!joined) brokenPairs += 1;
    }
  }
  return {
    intraPairs,
    brokenPairs,
    rate: intraPairs === 0 ? 0 : Number((brokenPairs / intraPairs).toFixed(4)),
  };
}

function metricsOf(countMarkdown, result) {
  const output = countMarkdown(result.markdown);
  const source = result.source ?? {};
  return {
    chars: {
      source: source.chars ?? 0,
      output: output.chars,
      ratio: ratio(output.chars, source.chars ?? 0),
    },
    tables: { source: source.tables ?? 0, output: output.tables },
    tableRows: { source: source.tableRows ?? 0, output: output.tableRows },
    tableCells: { source: source.tableCells ?? 0, output: output.tableCells },
    headings: { source: source.headings ?? 0, output: output.headings },
    images: {
      source: source.images ?? 0,
      output: output.images,
      unmeasured: (source.images ?? 0) === 0 && output.images === 0,
    },
    orderMatch: null,
    paragraphOrder: null,
    paragraphReflow: null,
  };
}

/** §六 硬门槛：可行门槛先判；段落顺序不可得则判 needs-confirmation，不用"人工确认"抬成 pass。 */
function judge(metrics, baseline, warnings) {
  const problems = [];
  const builtinTablesUnmeasured = baseline.tables.source === 0;
  if (!builtinTablesUnmeasured) {
    for (const key of ['tables', 'tableRows', 'tableCells']) {
      if (metrics[key].output < baseline[key].output) {
        problems.push(`${key} 下降：${metrics[key].output} < 内置 ${baseline[key].output}`);
      }
    }
  }
  if (metrics.headings.output < baseline.headings.output) {
    problems.push(`标题数下降：${metrics.headings.output} < 内置 ${baseline.headings.output}`);
  }
  if (metrics.chars.ratio < PDF_MIN_CHARS) {
    problems.push(`字符覆盖率 ${metrics.chars.ratio} < ${PDF_MIN_CHARS}`);
  }
  if (metrics.orderMatch === false) {
    const order = metrics.paragraphOrder;
    problems.push(
      `段落顺序/内容与内置不一致：覆盖 ${order.coverage}（需 ≥${ORDER_MIN_COVERAGE}）、有序 ${order.inOrder}（需 ≥${ORDER_MIN_IN_ORDER}）`,
    );
  }
  if (problems.length > 0) return 'fail';
  if (metrics.orderMatch === null) {
    warnings.push('段落顺序未测：两引擎没有可对齐的共享段落，orderMatch 记为 null');
    return 'needs-confirmation';
  }
  return 'pass';
}

async function collectSamples(options) {
  const dir = resolve(ROOT, options.samples);
  let names;
  try {
    names = (await readdir(dir)).filter((name) => /\.pdf$/i.test(name)).sort();
  } catch {
    throw new Error(`样本目录不存在或不可读：${dir}（真实样本只放本机，不入库）`);
  }
  if (options.sample) names = names.filter((name) => name === options.sample);
  if (names.length === 0) {
    throw new Error(`样本目录 ${dir} 里没有 PDF${options.sample ? `：${options.sample}` : ''}`);
  }
  return names.map((name) => join(dir, name));
}

async function readPdfBytes(path) {
  // pdfjs 拒绝 Node 的 Buffer，必须给普通 Uint8Array。
  return new Uint8Array(await readFile(path));
}

async function measureBuiltin(modules, pdfPath) {
  const importer = modules.pdf.createPdfImporter({ readBytes: readPdfBytes });
  const engine = modules.builtin.createBuiltinPdfEngine(importer);
  const startedAt = Date.now();
  const result = await engine.parse({ path: pdfPath, sha256: await sha256(pdfPath) });
  return { result, durationMs: Date.now() - startedAt };
}

async function measurePreflight(modules, pdfPath) {
  const importer = modules.pdf.createPdfImporter({ readBytes: readPdfBytes });
  const engine = modules.builtin.createBuiltinPdfEngine(importer);
  const startedAt = Date.now();
  const result = await engine.preflight({ path: pdfPath, sha256: await sha256(pdfPath) });
  return { result, durationMs: Date.now() - startedAt };
}

async function measureMineru(modules, pdfPath) {
  const workspace = join(tmpdir(), `touchstone-bench-${process.pid}-${Date.now()}`);
  const originals = join(workspace, 'inbox/originals');
  await mkdir(originals, { recursive: true });
  await copyFile(pdfPath, join(originals, basename(pdfPath)));

  const previous = process.cwd();
  process.chdir(workspace);
  try {
    const configuredBin = process.env.TOUCHSTONE_MINERU_BIN;
    const engine = modules.mineru.createMineruPdfEngine({
      run: nodeRun,
      io: nodeIo,
      configuredBin,
      env: process.env,
      mode: 'pipeline',
      probe: () =>
        modules.probe.probeMineru({
          run: nodeRun,
          configuredBin,
          env: process.env,
          exists: async (path) => {
            try {
              await stat(path);
              return true;
            } catch {
              return false;
            }
          },
        }),
    });
    const available = await engine.isAvailable();
    if (!available.available)
      throw new Error(`MinerU 不可用：${available.reason ?? '未找到 mineru-kit'}`);
    const startedAt = Date.now();
    const result = await engine.parse({
      path: `inbox/originals/${basename(pdfPath)}`,
      sha256: await sha256(pdfPath),
    });
    return { result, durationMs: Date.now() - startedAt, version: available.version };
  } finally {
    process.chdir(previous);
    await rm(workspace, { recursive: true, force: true });
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const samples = await collectSamples(options);
  const modules = await loadModules();
  const engines = options.engine === 'both' ? ['builtin', 'mineru'] : [options.engine];
  const generatedAt = new Date().toISOString();
  const date = generatedAt.slice(0, 10);

  try {
    const reference = new Map();
    if (engines.includes('mineru')) {
      for (const pdfPath of samples) {
        try {
          const measured = await measureBuiltin(modules, pdfPath);
          reference.set(pdfPath, {
            metrics: metricsOf(modules.counts.countMarkdown, measured.result),
            markdown: measured.result.markdown,
          });
        } catch (error) {
          process.stderr.write(`bench: builtin 基准失败 ${basename(pdfPath)}：${error.message}\n`);
        }
      }
    }

    for (const engineId of engines) {
      const payload = {
        generatedAt,
        set: options.set,
        engine: {
          id: engineId,
          version: engineId === 'preflight' ? '2.0.0' : 'unknown',
          mode:
            engineId === 'mineru' ? 'pipeline' : engineId === 'preflight' ? 'preflight' : 'layout',
        },
        files: [],
        failures: [],
      };

      for (const pdfPath of samples) {
        const name = basename(pdfPath);
        try {
          if (engineId === 'preflight') {
            const measured = await measurePreflight(modules, pdfPath);
            payload.files.push({
              name,
              sha256: await sha256(pdfPath),
              preflight: { ...measured.result, durationMs: measured.durationMs },
              verdict: measured.result.recommended,
              durationMs: measured.durationMs,
            });
            process.stdout.write(
              `bench: preflight ${name} ${measured.durationMs}ms pages=${measured.result.pages} route=${measured.result.recommended} reason=${measured.result.reason}\n`,
            );
            continue;
          }
          const measured =
            engineId === 'builtin'
              ? await measureBuiltin(modules, pdfPath)
              : await measureMineru(modules, pdfPath);
          const metrics = metricsOf(modules.counts.countMarkdown, measured.result);
          metrics.paragraphReflow = reflowMetricsOf(
            await loadPdfGeometry(pdfPath),
            measured.result.markdown,
          );
          const warnings = [...(measured.result.warnings ?? [])];
          const limitations = [...(measured.result.limitations ?? [])];
          const baseline = reference.get(pdfPath);
          if (engineId === 'mineru' && baseline) {
            metrics.paragraphOrder = orderOf(baseline.markdown, measured.result.markdown);
            metrics.orderMatch = metrics.paragraphOrder.orderMatch;
          }
          const verdict =
            engineId === 'mineru' && baseline
              ? judge(metrics, baseline.metrics, warnings)
              : 'reference';
          if (measured.version) payload.engine.version = measured.version;
          payload.files.push({
            name,
            pages: null,
            sha256: await sha256(pdfPath),
            metrics,
            verdict,
            warnings,
            limitations,
            durationMs: measured.durationMs,
            peakMemoryMb: null,
          });
          process.stdout.write(
            `bench: ${engineId} ${name} ${measured.durationMs}ms verdict=${verdict}\n`,
          );
        } catch (error) {
          payload.failures.push({ name, reason: String(error.message ?? error) });
          process.stderr.write(`bench: ${engineId} ${name} 失败：${error.message ?? error}\n`);
        }
      }

      const outPath = options.out
        ? resolve(ROOT, options.out)
        : join(ROOT, RESULTS_DIR, `${date}-${engineId}.json`);
      await mkdir(dirname(outPath), { recursive: true });
      await writeFile(outPath, `${JSON.stringify(payload, null, 2)}\n`);
      process.stdout.write(
        `bench: 写结果 ${outPath}（样本 ${payload.files.length}、失败 ${payload.failures.length}）\n`,
      );
    }
  } finally {
    await modules.server.close();
  }
}

main().catch((error) => {
  process.stderr.write(`bench: ${error.message ?? error}\n`);
  process.exit(1);
});

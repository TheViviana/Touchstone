/**
 * 内置检索引擎的只读 HTTP 桥。
 *
 * ADR 0045 之后默认检索引擎是 `builtin`（跑在应用进程内，没有 HTTP 端点），
 * 而 `scripts/rag-regression.mjs --live` 与 `scripts/perf-rag.mjs` 都是对着
 * `POST ${TOUCHSTONE_RAG_URL}/search` 取证，导致 builtin 的 live 证据无法生成。
 * 本脚本用 src 下的真实模块在 Node 里把工作区 `custom-documents` 建成内存索引，
 * 对外暴露旧桥兼容的只读接口（`/health`、`/docs`、`POST /search`、`POST /reload`），
 * 让 live 检索取证与隔离烟雾都指向它跑出真实证据，不再需要本机 RAG2 桥。
 *
 * ADR 0066 起另支持 `--index-dir <path>` 直接只读加载预建索引三件套
 * （`manifest.json` / `chunks.jsonl` / `vectors.bin`，与 `--workspace`/`--docs-dir` 互斥），
 * 以及 `--synthetic-embed` 用确定性哈希单位向量生成查询嵌入（不访问网络，需配 `--index-dir`）；
 * `/health` 标 `source: "index" | "docs"` 与 `embed: "synthetic" | "endpoint"`（`--no-embed` 为 `none`）。
 * 不带新参数时默认档位、输出与检索结果保持原样。
 *
 * 只读：不写索引文件、不改工作区；检索链路（切块 / BM25 / 向量 / 融合）不在这里重写。
 */
import { createServer as createHttpServer } from 'node:http';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer as createViteServer } from 'vite';
import { readDocuments, readIndexDir } from './bench/bridge-sources.mjs';
import { createSyntheticEmbedding } from './bench/synthetic-embed.mjs';

/** 刻意避开生产桥 8010：两个端口同时可用时不能互相顶掉。 */
const DEFAULT_PORT = 8011;
const DEFAULT_DOCS_DIR = 'custom-documents';
const DEFAULT_LLM_URL = 'http://127.0.0.1:8000';
const DEFAULT_EMBED_MODEL = 'bge-m3';
const MAX_TOPN = 200;
const MAX_BODY_BYTES = 256 * 1024;
/**
 * 与 `src/adapters/tauri/app-config.ts` 的 LEGACY_ENDPOINTS 对齐：
 * 桥只是把应用的默认检索口径搬到 Node，不另造一套阈值。
 */
const RETRIEVAL_DEFAULTS = {
  topK: 8,
  pool: 40,
  minScore: 0,
  rerank: false,
  budgetChars: 6000,
  maxSubQueries: 3,
};

/** 参数类错误统一映射成 400：与「检索失败」的 500 分开，方便调用方区分自己的问题和服务端问题。 */
class BadRequest extends Error {}

function errorText(error) {
  return error instanceof Error ? error.message : String(error);
}

/** 空白串等同「未配置」，继续往下回落，避免 `FOO=` 把默认值顶掉。 */
function firstNonEmpty(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return null;
}

function usage() {
  return [
    '用法：node scripts/rag-builtin-bridge.mjs [选项]',
    '',
    '内置检索引擎（ADR 0045，rag_engine=builtin）的只读 HTTP 桥：',
    '加载 src 下真实模块把 <workspace>/<docs-dir>/*.json 建成内存索引，',
    '对外暴露旧桥兼容只读接口（/health、/docs、POST /search、POST /reload），',
    '供 rag-regression.mjs / perf-rag.mjs / test-live.mjs 与隔离烟雾取证。',
    '',
    '选项：',
    `  --port <n>          监听端口，默认 ${DEFAULT_PORT}（刻意避开生产桥 8010）`,
    '  --workspace <path>  工作区根目录，默认当前目录',
    `  --docs-dir <path>   发布文档目录，默认 ${DEFAULT_DOCS_DIR}（相对 --workspace）`,
    '  --llm-url <url>     OpenAI 兼容端点（取嵌入）；默认 TOUCHSTONE_LLM_URL，其次 ' +
      DEFAULT_LLM_URL,
    '  --embed-model <n>   嵌入模型名；默认 TOUCHSTONE_EMBED_MODEL，其次 --model，其次 ' +
      DEFAULT_EMBED_MODEL,
    '  --model <n>         旧脚本沿用写法，只作为 --embed-model 的回落值',
    '  --no-embed          只建 BM25 索引，完全跳过嵌入请求（向量检索为空）',
    '  --index-dir <path>  直接读取预建索引目录（manifest.json/chunks.jsonl/vectors.bin）；与 --workspace/--docs-dir 互斥',
    '  --synthetic-embed   查询嵌入用确定性哈希单位向量（不访问网络）；仅能与 --index-dir 同用',
    '  --rerank-model <n>  启用可选重排（调用 {llm-url}/v1/rerank）；默认关闭，与 rag_rerank 一致',
    '  --embed-batch-size <n> 嵌入批量大小，默认 16；仅大语料基准时可调大（向量结果不变）',
    '  -h, --help          打印本帮助',
    '',
    '接口：',
    '  POST /search  {"query":"备份","topn":8} → {"hits":[{doc,chunk_id,text,score}]}',
    '  GET  /docs    → {"docs":[{docId,noteId,title}]}',
    '  POST /reload  → 重新读取文档/索引目录并在内存中重建，返回 {"reloaded":true, ...health}',
    '  GET  /health  → {"ok":true,"engine":"builtin","strategy":"builtin","drift":false,"docs":N,"chunks":N,"dim":D,"mode":"vector+bm25"|"bm25","source":"index"|"docs","embed":"synthetic"|"endpoint"}',
    '',
    '示例（离线 BM25 取证）：',
    '  node scripts/rag-builtin-bridge.mjs --no-embed --workspace /tmp/ws',
    '  TOUCHSTONE_RAG_URL=http://127.0.0.1:8011 node scripts/rag-regression.mjs --live --engine builtin',
  ].join('\n');
}

function parseOptions(argv) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      allowPositionals: false,
      options: {
        port: { type: 'string' },
        workspace: { type: 'string' },
        'docs-dir': { type: 'string' },
        'llm-url': { type: 'string' },
        'embed-model': { type: 'string' },
        model: { type: 'string' },
        'no-embed': { type: 'boolean' },
        'index-dir': { type: 'string' },
        'synthetic-embed': { type: 'boolean' },
        'rerank-model': { type: 'string' },
        'embed-batch-size': { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    throw new Error(`参数解析失败：${errorText(error)}（用 --help 看用法）`, { cause: error });
  }
  if (values.help) return { help: true };

  const port = values.port === undefined ? DEFAULT_PORT : Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`--port 必须是 1–65535 的整数：${values.port}`);
  }
  const workspace = resolve(process.cwd(), values.workspace ?? '.');
  const docsDirArg = values['docs-dir'] ?? DEFAULT_DOCS_DIR;
  const embedBatchSize =
    values['embed-batch-size'] === undefined ? 16 : Number(values['embed-batch-size']);
  if (!Number.isInteger(embedBatchSize) || embedBatchSize < 1) {
    throw new Error(`--embed-batch-size 必须是正整数：${values['embed-batch-size']}`);
  }
  const indexDirArg = values['index-dir'];
  if (
    indexDirArg !== undefined &&
    (values.workspace !== undefined || values['docs-dir'] !== undefined)
  ) {
    throw new Error('--index-dir 与 --workspace/--docs-dir 互斥，请只选一种索引来源');
  }
  const syntheticEmbed = Boolean(values['synthetic-embed']);
  if (syntheticEmbed && indexDirArg === undefined) {
    throw new Error('--synthetic-embed 需要同时指定 --index-dir（查询向量必须与预建索引同维度）');
  }
  return {
    help: false,
    port,
    workspace,
    docsDir: isAbsolute(docsDirArg) ? docsDirArg : join(workspace, docsDirArg),
    indexDir: indexDirArg === undefined ? null : resolve(process.cwd(), indexDirArg),
    syntheticEmbed,
    llmUrl: firstNonEmpty(values['llm-url'], process.env.TOUCHSTONE_LLM_URL) ?? DEFAULT_LLM_URL,
    embedModel:
      firstNonEmpty(values['embed-model'], process.env.TOUCHSTONE_EMBED_MODEL, values.model) ??
      DEFAULT_EMBED_MODEL,
    noEmbed: Boolean(values['no-embed']),
    rerankModel: firstNonEmpty(values['rerank-model'], process.env.TOUCHSTONE_RERANK_MODEL),
    embedBatchSize,
  };
}

function normalizeVector(vector) {
  let norm = 0;
  for (const value of vector) norm += value * value;
  const length = Math.sqrt(norm);
  if (length === 0) return vector.slice();
  return vector.map((value) => value / length);
}

/** Vite 的 ssrLoadModule 让脚本直接用 src 下的 TS 源码：别名由 vite.config.ts 解析。 */
async function loadModules() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const vite = await createViteServer({
    root,
    logLevel: 'error',
    appType: 'custom',
    // 一次性 SSR 加载不需要 HMR 的 WebSocket 服务；关掉它才不会和正在运行的
    // dev server 抢 24678 端口，也不会在终端里刷一条与本次取证无关的端口冲突错误。
    server: { middlewareMode: true, ws: false },
  });
  const load = (specifier) => vite.ssrLoadModule(specifier);
  const [chunk, manifest, types, hash, text, memoryIndex, keyword, embedding, rerank, retrieval] =
    await Promise.all([
      load('/src/kernel/rag/chunk.ts'),
      load('/src/kernel/rag/manifest.ts'),
      load('/src/kernel/rag/types.ts'),
      load('/src/kernel/rag/hash.ts'),
      load('/src/kernel/rag/text.ts'),
      load('/src/adapters/memory/rag-index.ts'),
      load('/src/adapters/rag/builtin/keyword.ts'),
      load('/src/adapters/rag/builtin/embedding.ts'),
      load('/src/adapters/rag/builtin/rerank.ts'),
      load('/src/services/retrieval-service.ts'),
    ]);
  return {
    vite,
    chunk,
    manifest,
    types,
    hash,
    text,
    memoryIndex,
    keyword,
    embedding,
    rerank,
    retrieval,
  };
}

/**
 * 取嵌入并提交内存向量索引。失败即抛错：静默退化成 BM25 会让 live 证据
 * 看起来通过、实际少了向量召回，`--no-embed` 必须由使用者显式选择。
 */
async function buildVectorIndex(options, modules, docs, chunks) {
  const embedding = modules.embedding.createOpenAiEmbedding({
    baseUrl: options.llmUrl,
    model: options.embedModel,
    batchSize: options.embedBatchSize,
  });
  let embedded;
  try {
    embedded = await embedding.embed({
      texts: chunks.map((chunk) => modules.text.chunkIndexText(chunk)),
    });
  } catch (error) {
    throw new Error(
      `嵌入失败（模型 ${options.embedModel}，端点 ${options.llmUrl}）：${errorText(error)}\n` +
        '  处理办法：确认 --llm-url / TOUCHSTONE_LLM_URL 指向可用的 OpenAI 兼容端点（/v1/embeddings），' +
        '或显式加 --no-embed 只跑 BM25（向量检索为空）。',
      { cause: error },
    );
  }
  if (embedded.vectors.length !== chunks.length) {
    throw new Error(
      `嵌入条数不一致：块 ${chunks.length}，返回 ${embedded.vectors.length}；请检查端点是否按输入顺序返回`,
    );
  }

  const chunkOptions = modules.types.DEFAULT_CHUNK_OPTIONS;
  const vectorIndex = modules.memoryIndex.createMemoryVectorIndex();
  const chunkCounts = new Map();
  for (const chunk of chunks) {
    chunkCounts.set(chunk.docId, (chunkCounts.get(chunk.docId) ?? 0) + 1);
  }
  const manifest = modules.manifest.buildManifest({
    model: embedded.model,
    dim: embedded.dim,
    fingerprint: '',
    builtAt: new Date().toISOString(),
    chunks,
    docs: docs.map((doc) => ({
      docId: doc.docId,
      noteId: doc.noteId,
      title: doc.title,
      contentHash: modules.hash.fnv1a64(doc.text),
      chunks: chunkCounts.get(doc.docId) ?? 0,
      tombstone: false,
    })),
    chunkConfig: modules.manifest.chunkConfigFingerprint(chunkOptions),
  });
  const vectors = [];
  for (const vector of embedded.vectors) vectors.push(...normalizeVector(vector));
  await vectorIndex.commit({ manifest, chunks, vectors: Float32Array.from(vectors) });
  return { embedding, vectorIndex, dim: embedded.dim, model: embedded.model };
}

/**
 * `--no-embed` 时内存向量索引是空的，`createRetrievalService` 会走 `empty-index`
 * 直接返回零命中、把 BM25 命中一起吞掉，所以这一档只跑 kernel 的 BM25 单路。
 */
async function searchHits(state, query, topn) {
  if (state.retrieval) {
    const outcome = await state.retrieval.search(query, { topK: topn });
    return outcome.hits.map((hit) => ({
      doc: hit.doc,
      chunk_id: hit.chunk_id,
      text: hit.text,
      score: hit.score ?? 0,
    }));
  }
  return state.keyword.search(query, topn).map(({ chunk, score }) => ({
    doc: chunk.title,
    chunk_id: chunk.id,
    text: chunk.text,
    score,
  }));
}

function parseSearchRequest(raw) {
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new BadRequest('请求体不是合法 JSON，应形如 {"query":"备份","topn":8}');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new BadRequest('请求体必须是 JSON 对象，应形如 {"query":"备份","topn":8}');
  }
  const query = typeof body.query === 'string' ? body.query.trim() : '';
  if (query === '') throw new BadRequest('`query` 必须是非空字符串');
  let topn = RETRIEVAL_DEFAULTS.topK;
  if (body.topn !== undefined) {
    const valid =
      typeof body.topn === 'number' &&
      Number.isInteger(body.topn) &&
      body.topn >= 1 &&
      body.topn <= MAX_TOPN;
    if (!valid) throw new BadRequest(`\`topn\` 必须是 1–${MAX_TOPN} 的整数`);
    topn = body.topn;
  }
  return { query, topn };
}

function sendJson(res, status, payload) {
  const body = `${JSON.stringify(payload)}\n`;
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    const parts = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        rejectBody(new BadRequest(`请求体超过 ${MAX_BODY_BYTES} 字节上限`));
        req.destroy();
        return;
      }
      parts.push(chunk);
    });
    req.on('end', () => resolveBody(Buffer.concat(parts).toString('utf8')));
    req.on('error', (error) => rejectBody(error));
  });
}

async function handle(req, res, state) {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, state.health());
      return;
    }
    if (req.method === 'GET' && url.pathname === '/docs') {
      sendJson(res, 200, {
        docs: state.docs.map((doc) => ({
          docId: doc.docId,
          noteId: doc.noteId,
          title: doc.title,
        })),
      });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/search') {
      const { query, topn } = parseSearchRequest(await readBody(req));
      sendJson(res, 200, { hits: await searchHits(state, query, topn) });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/reload') {
      await state.reload();
      sendJson(res, 200, { reloaded: true, ...state.health() });
      return;
    }
    sendJson(res, 404, {
      error: `未知路径：${req.method} ${url.pathname}（只支持 GET /health、GET /docs、POST /search、POST /reload）`,
    });
  } catch (error) {
    if (error instanceof BadRequest) {
      sendJson(res, 400, { error: error.message });
      return;
    }
    const message = errorText(error);
    process.stderr.write(
      `rag-builtin-bridge: 处理 ${req.method} ${url.pathname} 失败：${message}\n`,
    );
    sendJson(res, 500, { error: `检索失败：${message}` });
  }
}

function listen(server, port) {
  return new Promise((resolveListen, rejectListen) => {
    const onError = (error) => {
      rejectListen(
        new Error(
          error?.code === 'EADDRINUSE'
            ? `端口 ${port} 已被占用：换一个 --port，或先停掉占用该端口的进程`
            : `监听失败：${errorText(error)}`,
        ),
      );
    };
    server.once('error', onError);
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', onError);
      resolveListen();
    });
  });
}

async function createState(options, modules) {
  let docs = [];
  let chunks = [];
  let source = 'docs';
  let loaded = null;
  if (options.indexDir) {
    loaded = await readIndexDir(options.indexDir, modules);
    chunks = loaded.chunks;
    source = 'index';
  } else {
    const loadedDocs = await readDocuments(options.docsDir);
    docs = loadedDocs.docs;
    if (loadedDocs.emptyBodies.length > 0) {
      process.stderr.write(
        `rag-builtin-bridge: 跳过 ${loadedDocs.emptyBodies.length} 个正文为空的发布文档：${loadedDocs.emptyBodies.join('、')}\n`,
      );
    }
    const chunkOptions = modules.types.DEFAULT_CHUNK_OPTIONS;
    for (const doc of docs) {
      chunks.push(
        ...modules.chunk.chunkDocument({
          ...chunkOptions,
          docId: doc.docId,
          noteId: doc.noteId,
          title: doc.title,
          text: doc.text,
        }),
      );
    }
    if (chunks.length === 0) {
      throw new Error(
        `没有可索引的块：${options.docsDir} 下文档 ${docs.length} 篇（检查 pageContent 是否有正文）`,
      );
    }
  }

  const keyword = modules.keyword.createKernelKeywordIndex();
  keyword.build(chunks);

  const state = {
    keyword,
    retrieval: null,
    dim: 0,
    mode: 'bm25',
    model: null,
    source,
    embed: options.noEmbed ? 'none' : options.syntheticEmbed ? 'synthetic' : 'endpoint',
  };
  const rerank = options.rerankModel
    ? modules.rerank.createOpenAiRerank({
        baseUrl: options.llmUrl,
        model: options.rerankModel,
      })
    : undefined;
  if (options.indexDir) {
    const model = loaded.manifest.model;
    if (!options.noEmbed) {
      const vectorIndex = modules.memoryIndex.createMemoryVectorIndex();
      await vectorIndex.commit({
        manifest: loaded.manifest,
        chunks,
        vectors: loaded.vectors,
      });
      const embedding = options.syntheticEmbed
        ? createSyntheticEmbedding(loaded.manifest.dim, model)
        : modules.embedding.createOpenAiEmbedding({
            baseUrl: options.llmUrl,
            model: options.embedModel,
            batchSize: options.embedBatchSize,
          });
      state.dim = loaded.manifest.dim;
      state.mode = 'vector+bm25';
      state.model = model;
      state.retrieval = modules.retrieval.createRetrievalService({
        embedding,
        vectorIndex,
        keyword,
        ...(rerank ? { rerank } : {}),
        settings: () => ({ ...RETRIEVAL_DEFAULTS, rerank: Boolean(options.rerankModel) }),
        engine: () => 'builtin',
        model,
      });
    } else {
      state.model = model;
    }
  } else {
    state.model = options.noEmbed ? null : options.embedModel;
    if (!options.noEmbed) {
      const built = await buildVectorIndex(options, modules, docs, chunks);
      state.dim = built.dim;
      state.mode = 'vector+bm25';
      state.model = built.model;
      state.retrieval = modules.retrieval.createRetrievalService({
        embedding: built.embedding,
        vectorIndex: built.vectorIndex,
        keyword,
        ...(rerank ? { rerank } : {}),
        settings: () => ({ ...RETRIEVAL_DEFAULTS, rerank: Boolean(options.rerankModel) }),
        engine: () => 'builtin',
        model: built.model,
      });
    }
  }
  state.docs = options.indexDir
    ? (loaded?.manifest.docs ?? []).map((doc) => ({
        docId: doc.docId,
        noteId: doc.noteId,
        title: doc.title,
      }))
    : docs;
  state.health = () => ({
    ok: true,
    engine: 'builtin',
    strategy: 'builtin',
    drift: false,
    docs: state.docs.length,
    chunks: chunks.length,
    dim: state.dim,
    mode: state.mode,
    source: state.source,
    embed: state.embed,
    model: state.model,
    rerank: options.rerankModel ?? null,
  });
  const reload = async () => {
    Object.assign(state, await createState(options, modules), { reload });
  };
  state.reload = reload;
  return state;
}

async function serve(options, modules) {
  const state = await createState(options, modules);
  const initial = state.health();
  const server = createHttpServer((req, res) => {
    handle(req, res, state).catch((error) => {
      process.stderr.write(`rag-builtin-bridge: 未捕获的请求错误：${errorText(error)}\n`);
      if (!res.headersSent) sendJson(res, 500, { error: errorText(error) });
    });
  });
  await listen(server, options.port);

  const modelLabel = options.noEmbed ? '未使用（--no-embed）' : state.model;
  const sourceLabel = options.indexDir
    ? `索引目录 ${options.indexDir}`
    : `文档目录 ${options.docsDir}`;
  process.stdout.write(
    `rag-builtin-bridge: 监听 http://127.0.0.1:${options.port} ｜ ${sourceLabel} ｜ ` +
      `文档 ${initial.docs} ｜ 块 ${initial.chunks} ｜ 模式 ${initial.mode} ｜ 源 ${initial.source} ｜ ` +
      `嵌入方式 ${initial.embed} ｜ 嵌入模型 ${modelLabel} ｜ 重排 ${options.rerankModel ?? '未启用'}\n`,
  );

  let stopping = false;
  const shutdown = (signal) => {
    if (stopping) return;
    stopping = true;
    process.stdout.write(`rag-builtin-bridge: 收到 ${signal}，关闭服务\n`);
    server.closeAllConnections?.();
    server.close();
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  await new Promise((resolveClose) => server.once('close', resolveClose));
}

async function main() {
  const options = parseOptions(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const modules = await loadModules();
  try {
    await serve(options, modules);
  } finally {
    await modules.vite.close();
  }
}

main().catch((error) => {
  process.stderr.write(`rag-builtin-bridge: ${errorText(error)}\n`);
  process.exit(1);
});

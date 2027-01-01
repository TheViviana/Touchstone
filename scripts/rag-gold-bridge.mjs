/**
 * 金样端到端测量桥：把 `builtin` 引擎的检索 + 生成 + 引用整条链路暴露成 `/ask`。
 *
 * 背景（见 docs/reviews/2026-12-26-rag-accuracy-review.md）：出厂默认引擎是
 * `builtin`，但 `scripts/rag-builtin-bridge.mjs` 只有 `/health` 与 `/search`，
 * 答案级评测却只能打外部 RAG2 的 `/ask`。结果是「测的不是用户实际跑的」。
 *
 * 本桥不重写链路：直接加载 src 下的 `createRetrievalService` 与
 * `createBuiltinCitationSource`，只替换三件环境相关的东西——
 * 语料来源（Crucible Markdown 目录，而不是工作区发布 JSON）、
 * 嵌入/聊天端点、进程内 HTTP 外壳。生成温度固定 0，评测不靠调用方记得传。
 *
 * 只读：不写工作区、不写索引；索引只在内存里，进程退出即消失。
 *
 * 接口：
 *   GET  /health → {ok,engine,tier,docs,chunks,dim,embedModel,chatModel,temperature,rankMode,locale,crossLingual}
 *   POST /search {"query":"…","topn":8} → {hits:[{doc,chunk_id,text,score}],variants:[{query,source}],translateMs,warnings}
 *   POST /ask    {"query":"…","locale":"en"} → {answer,citations,trace_id,hits,abstained,elapsedMs,locale}
 *                （`locale` 可选，缺省用 `--locale`，默认 zh-Hans；对齐产品界面语言传给引用源）
 * 跨语言检索见 docs/proposals/2027-01-01-en-crosslingual-retrieval.md（`--cross-lingual` 开启，默认关闭）。
 */
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer as createViteServer } from 'vite';

const DEFAULT_PORT = 8014;
const DEFAULT_LLM_URL = 'http://127.0.0.1:8000';
const DEFAULT_EMBED_MODEL = 'bge-m3-mlx-4bit';
const DEFAULT_TEMPERATURE = 0;
const MAX_BODY_BYTES = 256 * 1024;
const SUPPORTED_LOCALES = ['zh-Hans', 'zh-Hant', 'en'];
const DEFAULT_LOCALE = 'zh-Hans';

const RETRIEVAL_DEFAULTS = {
  topK: 8,
  pool: 40,
  minScore: 0,
  rerank: false,
  rankMode: 'fast',
  budgetChars: 6000,
  maxSubQueries: 3,
};

class BadRequest extends Error {}

/**
 * 对齐产品实际调用：英文/繁体界面下 `ChatView` 每次问答都会把界面 `locale`
 * 传给 `ask.stream`，内置引用源据此换系统提示词并追加输出语言指令。
 * 桥默认仍是产品缺省 `zh-Hans`；显式传 `--locale` 或 `/ask` 的 `locale` 才切换。
 */
export function resolveLocale(value, label) {
  if (value === undefined || value === null || value === '') return DEFAULT_LOCALE;
  if (typeof value !== 'string' || !SUPPORTED_LOCALES.includes(value)) {
    throw new BadRequest(`${label} 只能是 ${SUPPORTED_LOCALES.join(' / ')}`);
  }
  return value;
}

function errorText(error) {
  return error instanceof Error ? error.message : String(error);
}

function firstNonEmpty(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return null;
}

function usage() {
  return [
    '用法：node scripts/rag-gold-bridge.mjs --corpus <dir> [选项]',
    '',
    '内置引擎（rag_engine=builtin）的金样端到端测量桥：内存索引 + POST /ask。',
    '',
    '选项：',
    `  --corpus <dir>       Markdown 语料根目录（必填，或 TOUCHSTONE_GOLD_CORPUS）`,
    `  --port <n>           监听端口，默认 ${DEFAULT_PORT}（避开 8010/8011）`,
    `  --llm-url <url>      OpenAI 兼容端点，默认 ${DEFAULT_LLM_URL}`,
    `  --embed-model <n>    嵌入模型，默认 ${DEFAULT_EMBED_MODEL}`,
    '  --chat-model <n>     生成模型（必填，或 TOUCHSTONE_CHAT_MODEL）',
    '  --api-key <key>      Bearer key（或 TOUCHSTONE_LLM_API_KEY）',
    `  --temperature <n>    生成温度，默认 ${DEFAULT_TEMPERATURE}（评测固定，避免复现漂移）`,
    '  --max-tokens <n>     生成上限，默认 1024',
    '  --topn <n>           检索 topK，默认 8',
    '  --min-score <n>      最低分，默认 0（与出厂一致）',
    '  --rank-mode <m>      排序模式：fast（默认，特征融合）/ rrf（旧名次融合）',
    '  --rerank-url <url>   启用重排的 base URL（如 http://127.0.0.1:8000/v1 或 http://127.0.0.1:8000，自动拼 /v1/rerank；勿传完整 …/v1/rerank 端点）；默认关闭（与出厂 rag_rerank=false 一致）',
    '  --rerank-model <n>   重排模型名（仅 --rerank-url 设置时生效），默认 local-rerank',
    '  --rerank-cap <n>     实验性：每次重排只送前 n 篇候选；默认 0（不截断）',
    '  --rerank-timeout-ms <n> 重排请求超时，默认 15000（与适配器默认一致）',
    '  --rerank-api-key <key> 重排端点 Bearer key（或 TOUCHSTONE_RERANK_API_KEY；默认复用 --api-key）',
    '  --tier <name>        档位标签：baseline（默认）/ fast / deep，仅写入结果便于对比',
    `  --locale <name>      问答输出语言：${SUPPORTED_LOCALES.join(' / ')}，默认 ${DEFAULT_LOCALE}（与产品缺省一致）；` +
      '英文/繁体评测用 en / zh-Hant 对齐界面语言',
    '  --cross-lingual      开启跨语言检索：非中文问句并跑一条中文子查询（默认关闭，与产品出厂 rag_cross_lingual=false 一致）',
    '  --translate-model <n> 跨语言子查询翻译模型；缺省复用 --chat-model（产品侧为默认对话模型）',
    '  --embed-batch-size <n> 嵌入批量，默认 16',
    '  -h, --help           打印帮助',
  ].join('\n');
}

export function parseOptions(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      corpus: { type: 'string' },
      port: { type: 'string' },
      'llm-url': { type: 'string' },
      'embed-model': { type: 'string' },
      'chat-model': { type: 'string' },
      'api-key': { type: 'string' },
      temperature: { type: 'string' },
      'max-tokens': { type: 'string' },
      topn: { type: 'string' },
      'min-score': { type: 'string' },
      tier: { type: 'string' },
      locale: { type: 'string' },
      'cross-lingual': { type: 'boolean' },
      'translate-model': { type: 'string' },
      'rank-mode': { type: 'string' },
      'rerank-url': { type: 'string' },
      'rerank-model': { type: 'string' },
      'rerank-cap': { type: 'string' },
      'rerank-timeout-ms': { type: 'string' },
      'rerank-api-key': { type: 'string' },
      'embed-batch-size': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
    allowUnknown: false,
  });
  const port = Number(values.port ?? DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new BadRequest('port 非法');
  const corpus = firstNonEmpty(values.corpus, process.env.TOUCHSTONE_GOLD_CORPUS);
  if (!corpus) throw new BadRequest('缺少 --corpus（或 TOUCHSTONE_GOLD_CORPUS）');
  const chatModel = firstNonEmpty(values['chat-model'], process.env.TOUCHSTONE_CHAT_MODEL);
  if (!chatModel) throw new BadRequest('缺少 --chat-model（或 TOUCHSTONE_CHAT_MODEL）');
  const temperature = Number(values.temperature ?? DEFAULT_TEMPERATURE);
  if (!Number.isFinite(temperature) || temperature < 0) throw new BadRequest('temperature 非法');
  const topn = Number(values.topn ?? RETRIEVAL_DEFAULTS.topK);
  const minScore = Number(values['min-score'] ?? RETRIEVAL_DEFAULTS.minScore);
  const rankMode = firstNonEmpty(values['rank-mode'], RETRIEVAL_DEFAULTS.rankMode);
  if (rankMode !== 'fast' && rankMode !== 'rrf')
    throw new BadRequest('--rank-mode 只能是 fast / rrf');
  const rerankCap = Number(values['rerank-cap'] ?? 0);
  if (!Number.isInteger(rerankCap) || rerankCap < 0)
    throw new BadRequest('--rerank-cap 必须是非负整数');
  const rerankTimeoutMs = Number(values['rerank-timeout-ms'] ?? 15_000);
  if (!Number.isFinite(rerankTimeoutMs) || rerankTimeoutMs <= 0)
    throw new BadRequest('--rerank-timeout-ms 必须是正数');
  return {
    corpus: resolve(corpus),
    port,
    llmUrl: firstNonEmpty(values['llm-url'], process.env.TOUCHSTONE_LLM_URL, DEFAULT_LLM_URL),
    embedModel: firstNonEmpty(
      values['embed-model'],
      process.env.TOUCHSTONE_EMBED_MODEL,
      DEFAULT_EMBED_MODEL,
    ),
    chatModel,
    apiKey: firstNonEmpty(values['api-key'], process.env.TOUCHSTONE_LLM_API_KEY),
    temperature,
    maxTokens: Number(values['max-tokens'] ?? 1024),
    topn,
    minScore,
    rankMode,
    rerankUrl: firstNonEmpty(values['rerank-url'], process.env.TOUCHSTONE_RERANK_URL),
    rerankModel:
      firstNonEmpty(values['rerank-model'], process.env.TOUCHSTONE_RERANK_MODEL) ?? 'local-rerank',
    rerankCap,
    rerankTimeoutMs,
    rerankApiKey: firstNonEmpty(
      values['rerank-api-key'],
      process.env.TOUCHSTONE_RERANK_API_KEY,
      values['api-key'],
      process.env.TOUCHSTONE_LLM_API_KEY,
    ),
    tier: firstNonEmpty(values.tier, 'baseline'),
    locale: resolveLocale(firstNonEmpty(values.locale), '--locale'),
    crossLingual: values['cross-lingual'] === true,
    translateModel: firstNonEmpty(values['translate-model']) ?? chatModel,
    embedBatchSize: Number(values['embed-batch-size'] ?? 16),
  };
}

async function listMarkdown(root, base = root, out = []) {
  for (const entry of await readdir(base, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = join(base, entry.name);
    if (entry.isDirectory()) await listMarkdown(root, full, out);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      out.push(relative(root, full).split('\\').join('/'));
    }
  }
  return out.sort();
}

async function loadCorpus(root) {
  const paths = await listMarkdown(root);
  const docs = [];
  for (const path of paths) {
    const text = await readFile(join(root, path), 'utf8');
    if (text.trim() === '') continue;
    // docId / title 都用相对路径：引用文档名与金样的 doc 字段同口径。
    docs.push({ docId: path, noteId: path, title: path, text });
  }
  return docs;
}

function normalizeVector(vector) {
  let norm = 0;
  for (const value of vector) norm += value * value;
  const length = Math.sqrt(norm);
  if (length === 0) return vector.slice();
  return vector.map((value) => value / length);
}

export async function loadModules() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const vite = await createViteServer({
    root,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, ws: false },
  });
  const load = (specifier) => vite.ssrLoadModule(specifier);
  const [
    chunk,
    manifest,
    types,
    hash,
    text,
    memoryIndex,
    keyword,
    embedding,
    rerank,
    service,
    translate,
  ] = await Promise.all([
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
    load('/src/kernel/translate.ts'),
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
    service,
    translate,
  };
}

/** 嵌入适配器不带鉴权头，用 fetch 包装注入；不把 key 写进日志或响应。 */
function authFetch(apiKey) {
  return (input, init = {}) =>
    fetch(input, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
      },
    });
}

function chatEndpoint(options) {
  return `${options.llmUrl.replace(/\/$/, '').replace(/\/v1$/i, '')}/v1/chat/completions`;
}
function chatHeaders(options) {
  return {
    'content-type': 'application/json',
    ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
  };
}

/** 跨语言中文子查询翻译（同产品提示词 / 温度 0 / 8 s 超时；失败、超时、空译文返回 null 交检索服务降级）。 */
function createQueryTranslator(options, modules) {
  const endpoint = chatEndpoint(options);
  const model = options.translateModel ?? options.chatModel;
  return async (text, target) => {
    const prompt = modules.translate.buildTranslatePrompt(text, target, 'zh-Hans');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: chatHeaders(options),
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0,
          max_tokens: 256,
          stream: false,
        }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) return null;
      const data = await response.json();
      const content = data?.choices?.[0]?.message?.content;
      return typeof content === 'string' && content.trim() !== '' ? content.trim() : null;
    } catch {
      return null;
    }
  };
}
function createChatPort(options) {
  const endpoint = chatEndpoint(options);
  async function complete(messages) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: chatHeaders(options),
      body: JSON.stringify({
        model: options.chatModel,
        messages,
        temperature: options.temperature,
        max_tokens: options.maxTokens,
        stream: false,
      }),
      signal: AbortSignal.timeout(180_000),
    });
    if (!response.ok) {
      throw new Error(`聊天端点返回 ${response.status}：${(await response.text()).slice(0, 200)}`);
    }
    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new Error('聊天端点响应缺少 choices[0].message.content');
    return content;
  }
  return {
    chat: async ({ messages }) => ({ content: await complete(messages) }),
    async *stream({ messages }) {
      yield await complete(messages);
    },
  };
}

export async function buildState(options, modules) {
  const docs = await loadCorpus(options.corpus);
  if (docs.length === 0) throw new Error(`语料目录没有 Markdown：${options.corpus}`);
  const chunkOptions = modules.types.DEFAULT_CHUNK_OPTIONS;
  const chunks = [];
  for (const doc of docs) {
    chunks.push(...modules.chunk.chunkDocument({ ...chunkOptions, ...doc }));
  }
  const keyword = modules.keyword.createKernelKeywordIndex();
  keyword.build(chunks);

  const embedding = modules.embedding.createOpenAiEmbedding({
    baseUrl: options.llmUrl,
    model: options.embedModel,
    batchSize: options.embedBatchSize,
    fetch: authFetch(options.apiKey),
  });
  const embedded = await embedding.embed({
    texts: chunks.map((chunk) => modules.text.chunkIndexText(chunk)),
  });
  if (embedded.vectors.length !== chunks.length) {
    throw new Error(`嵌入条数不一致：块 ${chunks.length}，返回 ${embedded.vectors.length}`);
  }
  const chunkCounts = new Map();
  for (const chunk of chunks) chunkCounts.set(chunk.docId, (chunkCounts.get(chunk.docId) ?? 0) + 1);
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
  const vectorIndex = modules.memoryIndex.createMemoryVectorIndex();
  await vectorIndex.commit({ manifest, chunks, vectors: Float32Array.from(vectors) });

  // 重排默认关闭：只有显式传入 --rerank-url（spike/实验）才装配，行为与出厂一致。
  let rerankPort;
  if (options.rerankUrl) {
    const base = modules.rerank.createOpenAiRerank({
      baseUrl: options.rerankUrl,
      model: options.rerankModel,
      ...(options.rerankApiKey ? { apiKey: options.rerankApiKey } : {}),
      ...(options.rerankTimeoutMs ? { timeoutMs: options.rerankTimeoutMs } : {}),
    });
    rerankPort =
      options.rerankCap > 0
        ? {
            rerank: (input) => {
              const documents = input.documents.slice(0, options.rerankCap);
              return base.rerank({
                ...input,
                documents,
                topN: Math.min(input.topN ?? documents.length, documents.length),
              });
            },
          }
        : base;
  }

  const translateQuery = createQueryTranslator(options, modules);
  const retrieval = modules.service.createRetrievalService({
    embedding,
    vectorIndex,
    keyword,
    ...(rerankPort ? { rerank: rerankPort } : {}),
    translateQuery,
    settings: () => ({
      ...RETRIEVAL_DEFAULTS,
      topK: options.topn,
      minScore: options.minScore,
      rankMode: options.rankMode,
      crossLingual: options.crossLingual === true,
      ...(options.rerankUrl ? { rerank: true } : {}),
    }),
    engine: () => 'builtin',
    model: embedded.model,
  });
  const citationSource = modules.service.createBuiltinCitationSource({
    retrieval,
    chat: createChatPort(options),
  });
  return {
    docs,
    chunks,
    retrieval,
    citationSource,
    dim: embedded.dim,
    model: embedded.model,
    tier: options.tier,
    options,
  };
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(payload);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new BadRequest('请求体过大');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new BadRequest('请求体不是合法 JSON');
  }
}

function publicHits(hits) {
  return hits.map((hit) => ({
    doc: hit.doc,
    chunk_id: hit.chunk_id,
    text: hit.text,
    score: hit.score,
    ...(hit.section ? { section: hit.section } : {}),
  }));
}

async function handle(req, res, state) {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (req.method === 'GET' && url.pathname === '/health') {
    sendJson(res, 200, {
      ok: true,
      engine: 'builtin',
      tier: state.tier,
      docs: state.docs.length,
      chunks: state.chunks.length,
      dim: state.dim,
      embedModel: state.model,
      chatModel: state.options.chatModel,
      temperature: state.options.temperature,
      rankMode: state.options.rankMode,
      locale: state.options.locale,
      crossLingual: state.options.crossLingual === true,
      corpus: state.options.corpus,
    });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/search') {
    const body = await readJson(req);
    if (typeof body.query !== 'string' || body.query.trim() === '') {
      throw new BadRequest('query 必须是非空字符串');
    }
    const topn = Number(body.topn ?? state.options.topn);
    if (!Number.isInteger(topn) || topn < 1 || topn > 200) throw new BadRequest('topn 非法');
    const started = Date.now();
    const outcome = await state.retrieval.search(body.query, { topK: topn });
    sendJson(res, 200, {
      hits: publicHits(outcome.hits),
      no_evidence: outcome.no_evidence,
      abstain_reason: outcome.abstain_reason,
      variants: outcome.variants ?? [],
      translateMs: outcome.translateMs ?? null,
      warnings: outcome.warnings,
      elapsedMs: Date.now() - started,
    });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/ask') {
    const body = await readJson(req);
    if (typeof body.query !== 'string' || body.query.trim() === '') {
      throw new BadRequest('query 必须是非空字符串');
    }
    const started = Date.now();
    const locale =
      body.locale === undefined ? state.options.locale : resolveLocale(body.locale, 'locale');
    const outcome = await state.retrieval.search(body.query);
    const answer = await state.citationSource.ask(body.query, { locale });
    sendJson(res, 200, {
      ...answer,
      hits: publicHits(outcome.hits),
      abstained: outcome.no_evidence,
      abstain_reason: outcome.abstain_reason,
      tier: state.tier,
      locale,
      elapsedMs: Date.now() - started,
    });
    return;
  }
  throw new BadRequest(`未知路径：${req.method} ${url.pathname}`);
}

function listen(server, port) {
  return new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolveListen());
  });
}

async function main() {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const options = parseOptions(process.argv.slice(2));
  const modules = await loadModules();
  try {
    const state = await buildState(options, modules);
    const server = createServer((req, res) => {
      handle(req, res, state).catch((error) => {
        const status = error instanceof BadRequest ? 400 : 500;
        process.stderr.write(`rag-gold-bridge: ${errorText(error)}\n`);
        if (!res.headersSent) sendJson(res, status, { error: errorText(error) });
      });
    });
    await listen(server, options.port);
    process.stdout.write(
      `rag-gold-bridge: http://127.0.0.1:${options.port} ｜ 语料 ${state.docs.length} 篇 ｜ ` +
        `块 ${state.chunks.length} ｜ ${state.dim} 维 ｜ 嵌入 ${state.model} ｜ ` +
        `生成 ${options.chatModel} ｜ 温度 ${options.temperature} ｜ 语言 ${options.locale} ｜ 档位 ${state.tier}\n`,
    );
    const shutdown = () => {
      server.closeAllConnections?.();
      server.close();
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    await new Promise((resolveClose) => server.once('close', resolveClose));
  } finally {
    await modules.vite.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`rag-gold-bridge: ${errorText(error)}\n`);
    process.exit(1);
  });
}

#!/usr/bin/env node
/**
 * 隔离烟雾：临时目录 + 端口 8011 上跑通「重建 → 重载 → 校验 → 检索 → 撤回」。
 *
 * 硬约束（R8）：生产桥 8010 与生产 chunks 文件零写入；桥的索引、章节、审计与反馈路径
 * 全部指到本次临时目录。oMLX 可用时用 RAG2 的 index_build 生成带向量的索引，
 * 不可用时降级为 BM25（脚本自建最小 JSONL），并在输出里写明实际模式。
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8011;
const PROD_PORT = 8010;
const HOST = '127.0.0.1';
const TOOLS = process.env.TOUCHSTONE_RAG_TOOLS ?? '';
const PYTHON = process.env.TOUCHSTONE_PYTHON ?? 'python3';
const LLM_URL = (process.env.TOUCHSTONE_LLM_URL ?? 'http://127.0.0.1:8000/v1').replace(/\/$/, '');

const BASE_TITLE = '砚/烟雾/隔离烟雾.md';
const NEW_TITLE = '砚/烟雾/隔离烟雾新增.md';
const QUERY = '备份策略';

function fail(message) {
  process.stderr.write(`smoke: ${message}\n`);
  process.exitCode = 1;
}

function assertIsolated() {
  const configured = process.env.TOUCHSTONE_RAG_URL ?? '';
  if (configured.includes(`:${PROD_PORT}`)) {
    throw new Error(`TOUCHSTONE_RAG_URL 指向生产端口 ${PROD_PORT}，隔离烟雾拒绝运行`);
  }
  if (!TOOLS.trim()) {
    throw new Error(
      '未配置 TOUCHSTONE_RAG_TOOLS：请指向 RAG2 工具目录（需含 index_build.py 与 rag_bridge.py）',
    );
  }
  if (!existsSync(join(TOOLS, 'index_build.py')) || !existsSync(join(TOOLS, 'rag_bridge.py'))) {
    throw new Error(`RAG2 工具目录缺少 index_build.py / rag_bridge.py：${TOOLS}`);
  }
}

function docOf(title, body) {
  return {
    id: `kb-smoke-${title.length}`,
    url: 'touchstone://note/note-smoke',
    title,
    docAuthor: 'Touchstone',
    description: '由砚发布的已审核笔记',
    docSource: 'touchstone:v1',
    chunkSource: '',
    published: '2026/12/23 09:00:00',
    wordCount: body.length,
    token_count_estimate: Math.ceil(body.length * 1.4),
    pageContent: body,
  };
}

const BASE_BODY =
  '# 隔离烟雾\n\n砚 Touchstone 的隔离烟雾文档。\n\n## 备份策略\n\n每周日全量备份，保留四周。\n';
const NEW_BODY = '# 隔离烟雾新增\n\n## 增量备份\n\n每日增量备份，保留七天。\n';

function writeDocs(docsDir, names) {
  mkdirSync(docsDir, { recursive: true });
  const entries = [
    ['smoke-base.json', BASE_TITLE, BASE_BODY],
    ['smoke-new.json', NEW_TITLE, NEW_BODY],
  ];
  for (const [file, title, body] of entries) {
    const path = join(docsDir, file);
    if (names.includes(file))
      writeFileSync(path, `${JSON.stringify(docOf(title, body), null, 2)}\n`);
    else if (existsSync(path)) unlinkSync(path);
  }
}

/** BM25 降级：index_build 的 --no-embed 只打印统计不写文件，这里自建最小 JSONL。 */
function writeBm25Index(outFile, sectionsOut, docs) {
  const rows = docs.flatMap((doc) => {
    const paragraphs = doc.pageContent.split(/\n{2,}/).filter((part) => part.trim());
    return paragraphs.map((text, index) => ({
      id: `${doc.title}#${index}`,
      title: doc.title,
      docSource: '',
      chunkSource: `${doc.title}#${index}`,
      text: text.trim(),
      section: text.trim().startsWith('#')
        ? text
            .trim()
            .split('\n')[0]
            .replace(/^#+\s*/, '')
        : '',
      chunk_index: index,
    }));
  });
  writeFileSync(outFile, rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
  writeFileSync(sectionsOut, '');
}

function buildIndex({ docsDir, outFile, sectionsOut, manifestFile, mode }) {
  const docs = [docOf(BASE_TITLE, BASE_BODY)];
  if (existsSync(join(docsDir, 'smoke-new.json'))) docs.push(docOf(NEW_TITLE, NEW_BODY));
  if (mode === 'bm25') {
    writeBm25Index(outFile, sectionsOut, docs);
    writeFileSync(
      manifestFile,
      `${JSON.stringify({ version: 'smoke-bm25', chunks: docs.length }, null, 2)}\n`,
    );
    return;
  }
  const run = spawnSync(
    PYTHON,
    [
      join(TOOLS, 'index_build.py'),
      '--docs-dir',
      docsDir,
      '--out',
      outFile,
      '--sections-out',
      sectionsOut,
      '--manifest',
      manifestFile,
      '--no-incremental',
    ],
    { encoding: 'utf8' },
  );
  if (run.status !== 0) {
    throw new Error(`index_build 失败（exit ${run.status}）：${(run.stderr ?? '').trim()}`);
  }
}

async function probeLlm() {
  try {
    const response = await fetch(`${LLM_URL}/models`, {
      headers: { authorization: `Bearer ${process.env.OMLX_API_KEY ?? '0000'}` },
      signal: AbortSignal.timeout(2000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function request(path, init = {}) {
  return fetch(`http://${HOST}:${PORT}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...init.headers },
    signal: AbortSignal.timeout(30_000),
  });
}

async function waitForBridge(timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await request('/health');
      if (response.ok) return;
    } catch {
      // 端口还没起来，继续等。
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`桥在 ${timeoutMs}ms 内没有就绪：${HOST}:${PORT}`);
}

async function reload() {
  const response = await request('/reload', { method: 'POST' });
  const payload = await response.json();
  if (!response.ok || payload.reloaded !== true) {
    throw new Error(`/reload 失败：${JSON.stringify(payload)}`);
  }
}

async function health() {
  const payload = await (await request('/health')).json();
  if (typeof payload.drift !== 'boolean') throw new Error('/health 缺少 drift');
  return payload;
}

async function search(query) {
  const response = await request('/search', {
    method: 'POST',
    body: JSON.stringify({ query, topn: 5 }),
  });
  const payload = await response.json();
  return Array.isArray(payload.hits) ? payload.hits : [];
}

async function docs() {
  const payload = await (await request('/docs')).json();
  return Array.isArray(payload.docs) ? payload.docs : [];
}

async function stopBridge(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  const exited = await Promise.race([
    new Promise((resolve) => child.once('exit', () => resolve(true))),
    new Promise((resolve) => setTimeout(() => resolve(false), 5000)),
  ]);
  if (!exited) child.kill('SIGKILL');
}

async function main() {
  assertIsolated();

  const root = mkdtempSync(join(tmpdir(), 'touchstone-smoke-'));
  const docsDir = join(root, 'docs');
  const outFile = join(root, 'chunks.jsonl');
  const sectionsOut = join(root, 'sections.jsonl');
  const manifestFile = join(root, 'chunks.jsonl.manifest.json');
  let bridge = null;

  try {
    const mode = (await probeLlm()) ? 'embed' : 'bm25';
    writeDocs(docsDir, ['smoke-base.json']);
    buildIndex({ docsDir, outFile, sectionsOut, manifestFile, mode });

    bridge = spawn(
      PYTHON,
      [
        join(TOOLS, 'rag_bridge.py'),
        '--port',
        String(PORT),
        '--chunks',
        outFile,
        '--bm25-cov-min',
        '0',
        '--bm25-rel',
        '0',
        '--vec-min-score',
        '0',
        '--vec-min-score-zh',
        '0',
      ],
      {
        env: {
          ...process.env,
          BRIDGE_SECTIONS_PATH: sectionsOut,
          BRIDGE_AUDIT_PATH: join(root, 'ask_audit.jsonl'),
          BRIDGE_FEEDBACK_PATH: join(root, 'ask_feedback.jsonl'),
        },
        stdio: ['ignore', 'ignore', 'pipe'],
      },
    );
    bridge.stderr.on('data', (chunk) => process.stderr.write(`[bridge] ${chunk}`));

    await waitForBridge();
    await reload();
    const initial = await health();
    if (initial.drift) throw new Error('初始索引已漂移');

    writeDocs(docsDir, ['smoke-base.json', 'smoke-new.json']);
    buildIndex({ docsDir, outFile, sectionsOut, manifestFile, mode });
    await reload();
    const afterPublish = await health();
    if (afterPublish.drift) throw new Error('发布后 /health.drift=true');
    const hits = await search(QUERY);
    if (hits.length < 1) throw new Error(`/search 无命中：${QUERY}`);
    const listed = await docs();
    if (!listed.some((doc) => doc.title === NEW_TITLE)) {
      throw new Error(`/docs 缺少新文档：${NEW_TITLE}`);
    }

    writeDocs(docsDir, ['smoke-base.json']);
    buildIndex({ docsDir, outFile, sectionsOut, manifestFile, mode });
    await reload();
    const afterWithdraw = await docs();
    const withdrawOk = !afterWithdraw.some((doc) => doc.title === NEW_TITLE);
    if (!withdrawOk) throw new Error(`撤回后 /docs 仍有：${NEW_TITLE}`);

    process.stdout.write(`smoke: mode=${mode}\n`);
    process.stdout.write(`smoke: drift=${afterPublish.drift}\n`);
    process.stdout.write(`smoke: search_hits=${hits.length}\n`);
    process.stdout.write(`smoke: withdraw_ok=${withdrawOk}\n`);
    process.stdout.write('smoke: ok\n');
  } finally {
    await stopBridge(bridge);
    rmSync(root, { recursive: true, force: true });
  }
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});

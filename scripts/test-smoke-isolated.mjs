#!/usr/bin/env node
/**
 * 隔离烟雾：在临时工作区 + 固定端口 8011 上，用内置引擎的只读 HTTP 桥跑通
 * 「重建 → 重载 → 校验 → 检索 → 撤回」。
 *
 * 不依赖 RAG2、AnythingLLM、Python 或 oMLX：固定 `--no-embed`（BM25），
 * 只读临时目录，不触碰生产 8010 与真实工作区。
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOST = '127.0.0.1';
const PORT = 8011;
const BRIDGE = fileURLToPath(new URL('./rag-builtin-bridge.mjs', import.meta.url));
const BASE_TITLE = '每日备份策略';
const BASE_QUERY = 'BACKUP-POLICY-ALPHA';
const NEW_TITLE = '星舰发射窗口';
const NEW_QUERY = 'ZEPHYR-9';
const BASE_DOC = {
  id: 'smoke-base',
  title: BASE_TITLE,
  url: 'touchstone://note/smoke-base',
  pageContent: `${BASE_QUERY}：生产数据库每天全量备份一次，并保留最近三十天的快照以便恢复。`,
};
const NEW_DOC = {
  id: 'smoke-new',
  title: NEW_TITLE,
  url: 'touchstone://note/smoke-new',
  pageContent: `${NEW_QUERY}：星舰发射窗口定在周四凌晨，推进剂加注在倒计时四十分钟开始。`,
};

function assertIsolated() {
  const configured = process.env.TOUCHSTONE_RAG_URL ?? '';
  if (configured.includes(':8010')) {
    throw new Error(`隔离烟雾拒绝连接生产桥 8010（当前 TOUCHSTONE_RAG_URL=${configured}）`);
  }
  if ((process.env.TOUCHSTONE_RAG_TOOLS ?? '') !== '') {
    throw new Error('隔离烟雾已完全内置，不再接受 TOUCHSTONE_RAG_TOOLS；请移除该环境变量后重试');
  }
}

function docPath(dir, name) {
  return join(dir, `${name}.json`);
}

function writeDoc(dir, name, doc) {
  writeFileSync(docPath(dir, name), JSON.stringify(doc), 'utf8');
}

function startBridge(workspace) {
  const child = spawn(
    process.execPath,
    [BRIDGE, '--workspace', workspace, '--port', String(PORT), '--no-embed'],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const exited = new Promise((resolve) => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });
  return {
    child,
    exited,
    stderr: () => stderr,
    stop: async () => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      child.kill('SIGTERM');
      const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
      await exited;
      clearTimeout(timer);
    },
  };
}

async function requestJson(path, init) {
  const response = await fetch(`http://${HOST}:${PORT}${path}`, {
    ...init,
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      `${init?.method ?? 'GET'} ${path} 返回 ${response.status}：${JSON.stringify(body)}`,
    );
  }
  return body;
}

async function waitForHealth(bridge) {
  const deadline = Date.now() + 60000;
  let lastError;
  while (Date.now() < deadline) {
    if (bridge.child.exitCode !== null) {
      throw new Error(`内置桥提前退出（code=${bridge.child.exitCode}）：${bridge.stderr()}`);
    }
    try {
      return await requestJson('/health');
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  throw new Error(
    `等待内置桥就绪超时：${lastError instanceof Error ? lastError.message : lastError}`,
  );
}

async function search(query) {
  return (
    await requestJson('/search', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, topn: 8 }),
    })
  ).hits;
}

async function run(root) {
  const docsDir = join(root, 'custom-documents');
  mkdirSync(docsDir);
  writeDoc(docsDir, 'smoke-base', BASE_DOC);

  const bridge = startBridge(root);
  try {
    const initial = await waitForHealth(bridge);
    if (initial.drift !== false)
      throw new Error(`初始 drift 应为 false：${JSON.stringify(initial)}`);
    if (initial.docs !== 1) throw new Error(`初始文档数应为 1：${JSON.stringify(initial)}`);
    if (initial.mode !== 'bm25')
      throw new Error(`隔离烟雾应为 bm25 模式：${JSON.stringify(initial)}`);
    const initialDocs = await requestJson('/docs');
    if (!initialDocs.docs?.some((doc) => doc.title === BASE_TITLE)) {
      throw new Error(`/docs 缺少基线文档：${JSON.stringify(initialDocs)}`);
    }

    // 发布新文档 → 重载 → 校验清单与检索
    writeDoc(docsDir, 'smoke-new', NEW_DOC);
    const reloaded = await requestJson('/reload', { method: 'POST' });
    if (reloaded.reloaded !== true || reloaded.drift !== false || reloaded.docs !== 2) {
      throw new Error(`重载结果不符合预期：${JSON.stringify(reloaded)}`);
    }
    const publishedDocs = await requestJson('/docs');
    if (!publishedDocs.docs?.some((doc) => doc.title === NEW_TITLE)) {
      throw new Error(`重载后 /docs 缺少新文档：${JSON.stringify(publishedDocs)}`);
    }
    const hits = await search(BASE_QUERY);
    if (hits.length < 1 || hits[0].doc !== BASE_TITLE) {
      throw new Error(`基线检索命中异常：${JSON.stringify(hits)}`);
    }
    const newHits = await search(NEW_QUERY);
    if (newHits.length < 1 || newHits[0].doc !== NEW_TITLE) {
      throw new Error(`新文档检索命中异常：${JSON.stringify(newHits)}`);
    }

    // 撤回新文档 → 重载 → 校验清单、检索与基线仍可用
    unlinkSync(docPath(docsDir, 'smoke-new'));
    const withdrawn = await requestJson('/reload', { method: 'POST' });
    if (withdrawn.reloaded !== true || withdrawn.drift !== false || withdrawn.docs !== 1) {
      throw new Error(`撤回重载结果不符合预期：${JSON.stringify(withdrawn)}`);
    }
    const afterDocs = await requestJson('/docs');
    if (afterDocs.docs?.some((doc) => doc.title === NEW_TITLE)) {
      throw new Error(`撤回后 /docs 仍包含新文档：${JSON.stringify(afterDocs)}`);
    }
    if ((await search(NEW_QUERY)).length !== 0) {
      throw new Error('撤回后新文档仍可被检索');
    }
    if ((await search(BASE_QUERY)).length < 1) {
      throw new Error('撤回后基线文档检索不可用');
    }
    return { mode: initial.mode, drift: false, search_hits: hits.length, withdraw_ok: true };
  } finally {
    await bridge.stop();
  }
}

async function main() {
  assertIsolated();
  const root = mkdtempSync(join(tmpdir(), 'touchstone-smoke-'));
  try {
    const result = await run(root);
    console.log(`smoke: mode=${result.mode}`);
    console.log(`smoke: drift=${result.drift}`);
    console.log(`smoke: search_hits=${result.search_hits}`);
    console.log(`smoke: withdraw_ok=${result.withdraw_ok}`);
    console.log('smoke: ok');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`smoke: 失败：${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});

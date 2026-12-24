import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const health = {
  chunks: 2,
  drift: false,
  chunks_file_fp: 'fp1',
  loaded_fp: 'fp1',
  strategy: 'bm25_first+vector_fallback',
};

const hit = { doc: 'kb-demo', chunk_id: 'c1', text: '固定文本', score: 0.9 };

function send(response, status, payload) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(payload));
}

export function startFakeRag({ port = 0 } = {}) {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (request.method === 'GET' && url.pathname === '/health') {
      send(response, 200, health);
      return;
    }
    if (request.method === 'GET' && url.pathname === '/docs') {
      send(response, 200, { docs: [{ doc: 'kb-demo', title: '演示文档' }] });
      return;
    }
    if (request.method === 'POST' && url.pathname === '/search') {
      send(response, 200, { hits: [hit] });
      return;
    }
    if (request.method === 'POST' && url.pathname === '/ask') {
      send(response, 200, { answer: '固定回答', citations: [hit] });
      return;
    }
    if (request.method === 'POST' && url.pathname === '/reload') {
      send(response, 200, { ok: true });
      return;
    }
    if (request.method === 'POST' && url.pathname === '/verify') {
      send(response, 200, { ok: true });
      return;
    }
    if (request.method === 'POST' && url.pathname === '/feedback') {
      send(response, 200, { ok: true });
      return;
    }
    if (url.pathname === '/slow') {
      setTimeout(() => send(response, 200, { ok: true }), 200);
      return;
    }
    send(response, 404, { error: 'not_found' });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startFakeRag({ port: 8011 });
  process.stdout.write(`fake rag: ${url}\n`);
}

/**
 * 有状态的假桥：`/docs`、`/search`、`/ask` 都读同一份文档清单，供隔离烟雾断言
 * 「发布后召回 / 撤回后不再召回」。文档清单由调用方（模拟 index_build 的 runner）替换。
 */
export function startFakeRagStateful({ port = 0, docs = [] } = {}) {
  let documents = docs.map((doc) => ({ title: doc.title, text: doc.text ?? '' }));
  let reloadFails = false;

  const hits = () =>
    documents.map((doc) => ({
      doc: doc.title,
      chunk_id: `c-${doc.title}`,
      title: doc.title,
      text: doc.text,
      rr_score: 0.9,
    }));

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (request.method === 'GET' && url.pathname === '/health') {
      send(response, 200, {
        chunks: documents.length,
        drift: false,
        chunks_file_fp: 'fp-smoke',
        loaded_fp: 'fp-smoke',
        strategy: 'bm25_first+vector_fallback',
      });
      return;
    }
    if (request.method === 'GET' && url.pathname === '/docs') {
      send(response, 200, { docs: documents.map((doc) => ({ doc: doc.title, title: doc.title })) });
      return;
    }
    if (request.method === 'POST' && url.pathname === '/search') {
      send(response, 200, { hits: hits() });
      return;
    }
    if (request.method === 'POST' && url.pathname === '/ask') {
      send(response, 200, {
        answer: documents.length > 0 ? '固定回答' : '没有找到相关内容',
        citations: hits(),
        trace_id: 'trace-smoke',
      });
      return;
    }
    if (request.method === 'POST' && url.pathname === '/reload') {
      if (reloadFails) {
        reloadFails = false;
        send(response, 200, { ok: false, reloaded: false, loaded_fp: 'fp-stale' });
        return;
      }
      send(response, 200, { ok: true, reloaded: true, loaded_fp: 'fp-smoke' });
      return;
    }
    if (request.method === 'POST' && (url.pathname === '/verify' || url.pathname === '/feedback')) {
      send(response, 200, { ok: true });
      return;
    }
    send(response, 404, { error: 'not_found' });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        setDocs(next) {
          documents = next.map((doc) => ({ title: doc.title, text: doc.text ?? '' }));
        },
        failNextReload() {
          reloadFails = true;
        },
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

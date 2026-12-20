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

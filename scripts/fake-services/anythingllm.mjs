import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

export function startFakeAnythingLlm({ port = 0 } = {}) {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    response.writeHead(200, { 'content-type': 'application/json' });
    if (url.pathname === '/api/v1/health') {
      response.end(JSON.stringify({ ok: true, service: 'anythingllm' }));
      return;
    }
    if (url.pathname.endsWith('/update-embeddings')) {
      response.end(JSON.stringify({ success: true }));
      return;
    }
    response.end(JSON.stringify({ ok: true }));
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
  const { url } = await startFakeAnythingLlm({ port: 8013 });
  process.stdout.write(`fake anythingllm: ${url}\n`);
}

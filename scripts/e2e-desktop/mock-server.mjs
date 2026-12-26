import http from 'node:http';

/** 本地确定性 mock 嵌入/模型服务：固定端口、固定 16 维向量，不依赖真实模型与外网。 */
export const MOCK_PORT = 18765;
export const MOCK_MODEL = 'mock-chat';
export const MOCK_EMBED_MODEL = 'mock-embed';
export const MOCK_ANSWER = '每周做一次全量备份，增量每日一次。';

export function vectorFor(text) {
  const vector = Array.from({ length: 16 }, () => 0);
  for (const char of String(text)) {
    const code = char.codePointAt(0) ?? 0;
    vector[code % vector.length] += 1;
  }
  if (vector.every((value) => value === 0)) vector[0] = 1;
  return vector;
}

function sendJson(response, value, status = 200) {
  const body = JSON.stringify(value);
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(body);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

function handle(request, response, rawBody) {
  const url = new URL(request.url ?? '/', `http://127.0.0.1:${MOCK_PORT}`);
  if (request.method === 'GET' && url.pathname === '/health') {
    sendJson(response, { ok: true });
    return true;
  }
  if (request.method === 'GET' && (url.pathname === '/v1/models' || url.pathname === '/models')) {
    sendJson(response, { data: [{ id: MOCK_MODEL }, { id: MOCK_EMBED_MODEL }] });
    return true;
  }
  if (
    request.method === 'POST' &&
    (url.pathname === '/v1/embeddings' || url.pathname === '/embeddings')
  ) {
    let payload;
    try {
      payload = JSON.parse(rawBody || '{}');
    } catch {
      sendJson(response, { error: 'invalid embeddings payload' }, 400);
      return true;
    }
    const texts = Array.isArray(payload.input)
      ? payload.input.map(String)
      : [String(payload.input ?? '')];
    sendJson(response, {
      object: 'list',
      model: payload.model ?? MOCK_EMBED_MODEL,
      data: texts.map((text, index) => ({ index, embedding: vectorFor(text) })),
    });
    return true;
  }
  if (request.method === 'POST' && url.pathname === '/v1/rerank') {
    sendJson(response, { results: [] });
    return true;
  }
  if (
    request.method === 'POST' &&
    (url.pathname === '/v1/chat/completions' || url.pathname === '/chat/completions')
  ) {
    let payload;
    try {
      payload = JSON.parse(rawBody || '{}');
    } catch {
      sendJson(response, { error: 'invalid chat payload' }, 400);
      return true;
    }
    const model = payload.model ?? MOCK_MODEL;
    if (payload.stream !== true) {
      sendJson(response, { model, choices: [{ message: { content: MOCK_ANSWER } }] });
      return true;
    }
    const head = MOCK_ANSWER.slice(0, 5);
    const tail = MOCK_ANSWER.slice(5);
    const frames = [head, tail]
      .filter((text) => text !== '')
      .map(
        (text) => `data: ${JSON.stringify({ model, choices: [{ delta: { content: text } }] })}\n\n`,
      )
      .join('');
    response.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
    response.end(`${frames}data: [DONE]\n\n`);
    return true;
  }
  return false;
}

export async function startMockServer() {
  const server = http.createServer((request, response) => {
    void readBody(request)
      .then((rawBody) => {
        if (!handle(request, response, rawBody)) {
          sendJson(response, { error: `unhandled ${request.method} ${request.url}` }, 404);
        }
      })
      .catch((error) => sendJson(response, { error: String(error) }, 500));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(MOCK_PORT, '127.0.0.1', () => resolve());
  });
  return {
    port: MOCK_PORT,
    close: () =>
      new Promise((resolve) => {
        // 应用（reqwest）会保留 keep-alive 连接；只调 server.close() 会一直等连接自然断开，
        // 导致 node 进程挂住、CI 步超时。close 后强制断开全部连接。
        server.close(() => resolve());
        server.closeAllConnections?.();
      }),
  };
}

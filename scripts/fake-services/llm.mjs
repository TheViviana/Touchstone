import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

export function startFakeLlm({ port = 0, apiKey = 'test-key' } = {}) {
  const server = createServer((request, response) => {
    if (request.headers.authorization !== `Bearer ${apiKey}`) {
      response.writeHead(401, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: 'unauthorized' }));
      return;
    }
    if (request.method === 'GET' && request.url === '/v1/models') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({
          data: [{ id: 'embed-model' }, { id: 'fake-chat' }, { id: 'vision-model' }],
        }),
      );
      return;
    }
    if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
      response.writeHead(404, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: 'not_found' }));
      return;
    }

    let raw = '';
    request.on('data', (chunk) => {
      raw += chunk;
    });
    request.on('end', () => {
      let body;
      try {
        body = JSON.parse(raw || '{}');
      } catch {
        response.writeHead(400, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ error: 'invalid_json' }));
        return;
      }

      if (body.stream) {
        response.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        });
        response.write('data: {"choices":[{"delta":{"content":"固定"}}]}\n\n');
        response.write('data: {"choices":[{"delta":{"content":"回答"}}]}\n\n');
        response.end('data: [DONE]\n\n');
        return;
      }

      // 受控工具调用契约：带 tools 且还没有工具回填时，先要求调用 search_notes；
      // 收到 tool 角色消息后返回基于工具结果的固定回答。
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const lastRole = messages.at(-1)?.role;
      if (Array.isArray(body.tools) && body.tools.length > 0 && lastRole !== 'tool') {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(
          JSON.stringify({
            model: body.model ?? 'fake',
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'call-fake-1',
                      type: 'function',
                      function: { name: 'search_notes', arguments: '{"query":"自由"}' },
                    },
                  ],
                },
              },
            ],
            usage: { prompt_tokens: 1, completion_tokens: 2 },
          }),
        );
        return;
      }
      if (Array.isArray(body.tools) && body.tools.length > 0 && lastRole === 'tool') {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(
          JSON.stringify({
            model: body.model ?? 'fake',
            choices: [{ message: { content: '根据工具结果回答 [1]' } }],
            usage: { prompt_tokens: 1, completion_tokens: 2 },
          }),
        );
        return;
      }
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({
          model: body.model ?? 'fake',
          choices: [{ message: { content: '固定回答' } }],
          usage: { prompt_tokens: 1, completion_tokens: 2 },
        }),
      );
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        apiKey,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startFakeLlm({ port: 8012 });
  process.stdout.write(`fake llm: ${url}\n`);
}

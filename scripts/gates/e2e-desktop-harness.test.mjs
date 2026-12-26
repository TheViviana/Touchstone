import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { MOCK_PORT, startMockServer } from '../e2e-desktop/mock-server.mjs';
import { WebDriverClient } from '../e2e-desktop/webdriver.mjs';

test('mock-server.close 不被应用 keep-alive 连接挂住', async () => {
  const mock = await startMockServer();
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  await new Promise((resolve, reject) => {
    const request = http.get(
      { host: '127.0.0.1', port: MOCK_PORT, path: '/health', agent },
      (response) => {
        response.resume();
        response.on('end', resolve);
      },
    );
    request.on('error', reject);
  });
  let timer;
  try {
    await Promise.race([
      mock.close(),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('mock.close 超时：仍被 keep-alive 连接挂住')),
          1500,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
    agent.destroy();
  }
});

test('WebDriver 单条命令带超时，驱动不响应时不会无限等待', async () => {
  const sockets = [];
  const server = http.createServer((request, response) => {
    sockets.push(response);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const client = new WebDriverClient(`http://127.0.0.1:${port}`, 'sess');
  const started = Date.now();
  try {
    await assert.rejects(() => client.request('GET', client.path('/screenshot'), undefined, 150));
    assert.ok(Date.now() - started < 2000);
  } finally {
    server.closeAllConnections?.();
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
  }
});

import { expect, test, vi } from 'vitest';
import { createEgressGuard } from './egress-guard';

function mockFetch() {
  return vi.fn(async (input: string, init?: RequestInit) => {
    void input;
    void init;
    return response();
  });
}

function response(): Response {
  return new Response('{}', { status: 200 });
}

test('开关关闭或请求无 body 时原样透传，不计数', async () => {
  const base = mockFetch();
  let enabled = false;
  const guard = createEgressGuard({ fetch: base, enabled: () => enabled });

  await guard.fetch('http://x/v1/chat', { method: 'POST', body: '{"a":"x@y.com"}' });
  await guard.fetch('http://x/v1/models');
  enabled = true;
  await guard.fetch('http://x/v1/models', { method: 'POST' });

  expect(base).toHaveBeenCalledTimes(3);
  expect(base.mock.calls[0]?.[1]?.body).toBe('{"a":"x@y.com"}');
  expect(guard.stats().total).toBe(0);
});

test('开启后对 JSON 请求体的字符串值遮蔽并累计统计，保留其余字段', async () => {
  const base = mockFetch();
  const guard = createEgressGuard({ fetch: base, enabled: () => true });

  const init: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'demo',
      temperature: 0.1,
      messages: [{ role: 'user', content: '邮箱 a@b.com，手机 13800138000，IP 10.0.0.1' }],
    }),
  };
  await guard.fetch('http://x/v1/chat', init);

  const sent = JSON.parse(String(base.mock.calls[0]?.[1]?.body));
  expect(sent.model).toBe('demo');
  expect(sent.temperature).toBe(0.1);
  expect(sent.messages[0].content).toBe('邮箱 [邮箱]，手机 [手机号]，IP [IPv4]');
  // 原始 init 不被篡改
  expect(JSON.parse(String(init.body)).messages[0].content).toContain('a@b.com');
  expect(guard.stats()).toEqual({
    counts: { email: 1, phone: 1, ipv4: 1, secret: 0 },
    total: 3,
  });
});

test('非 JSON 字符串与二进制请求体直接透传，无命中时不重写 body', async () => {
  const base = mockFetch();
  const guard = createEgressGuard({ fetch: base, enabled: () => true });

  await guard.fetch('http://x/v1/audio', { method: 'POST', body: 'plain a@b.com' });
  const bytes = new Uint8Array([1, 2, 3]);
  await guard.fetch('http://x/v1/upload', { method: 'POST', body: bytes });
  const cleanInit: RequestInit = { method: 'POST', body: '{"a":"无敏感内容"}' };
  await guard.fetch('http://x/v1/chat', cleanInit);

  expect(base.mock.calls[0]?.[1]?.body).toBe('plain a@b.com');
  expect(base.mock.calls[1]?.[1]?.body).toBe(bytes);
  expect(base.mock.calls[2]?.[1]).toBe(cleanInit);
  expect(guard.stats().total).toBe(0);
});

test('未注入 fetch 时回落到 globalThis.fetch', async () => {
  const fake = vi.fn(async () => response());
  vi.stubGlobal('fetch', fake);
  try {
    const guard = createEgressGuard({ enabled: () => true });
    await guard.fetch('http://x/v1/models');
    expect(fake).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});

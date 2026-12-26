import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startFakeRag } from '../../scripts/fake-services/rag.mjs';
import { startFakeLlm } from '../../scripts/fake-services/llm.mjs';
import { startFakeAnythingLlm } from '../../scripts/fake-services/anythingllm.mjs';

let rag;
let llm;
let anythingllm;

before(async () => {
  rag = await startFakeRag();
  llm = await startFakeLlm({ apiKey: 'test-key' });
  anythingllm = await startFakeAnythingLlm();
});

after(async () => {
  await Promise.all([rag.close(), llm.close(), anythingllm.close()]);
});

test('RAG /health 固定漂移字段', async () => {
  const response = await fetch(`${rag.url}/health`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.chunks, 2);
  assert.equal(body.drift, false);
  assert.equal(body.chunks_file_fp, body.loaded_fp);
});

test('RAG /search、/docs、/ask、/reload', async () => {
  const search = await (await fetch(`${rag.url}/search`, { method: 'POST' })).json();
  assert.equal(search.hits.length, 1);
  assert.equal(search.hits[0].doc, 'kb-demo');
  assert.equal(search.hits[0].chunk_id, 'c1');

  const docs = await (await fetch(`${rag.url}/docs`)).json();
  assert.deepEqual(
    docs.docs.map((item) => item.doc),
    ['kb-demo'],
  );

  const ask = await (await fetch(`${rag.url}/ask`, { method: 'POST' })).json();
  assert.equal(ask.answer, '固定回答');
  assert.equal(ask.citations[0].doc, 'kb-demo');

  const reload = await (await fetch(`${rag.url}/reload`, { method: 'POST' })).json();
  assert.equal(reload.ok, true);
});

test('RAG 慢响应可被 AbortSignal 中断', async () => {
  await assert.rejects(fetch(`${rag.url}/slow`, { signal: AbortSignal.timeout(10) }));
});

test('oMLX 缺少鉴权返回 401，携带密钥返回固定回答', async () => {
  const unauthorized = await fetch(`${llm.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages: [] }),
  });
  assert.equal(unauthorized.status, 401);

  const authorized = await fetch(`${llm.url}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${llm.apiKey}` },
    body: JSON.stringify({ model: 'fake', messages: [{ role: 'user', content: '你好' }] }),
  });
  assert.equal(authorized.status, 200);
  const body = await authorized.json();
  assert.equal(body.choices[0].message.content, '固定回答');
});

test('AnythingLLM 健康检查可用', async () => {
  const response = await fetch(`${anythingllm.url}/api/v1/health`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ok, true);
});

test('oMLX 工具调用契约：先返回 tool_calls，回填 tool 消息后给最终回答', async () => {
  const request = (messages) =>
    fetch(`${llm.url}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${llm.apiKey}`,
      },
      body: JSON.stringify({
        model: 'fake-chat',
        messages,
        tools: [
          {
            type: 'function',
            function: { name: 'search_notes', parameters: { type: 'object' } },
          },
        ],
      }),
    }).then((response) => response.json());

  const first = await request([{ role: 'user', content: '自由是什么' }]);
  const call = first.choices[0].message.tool_calls[0];
  assert.equal(call.type, 'function');
  assert.equal(call.function.name, 'search_notes');
  assert.deepEqual(JSON.parse(call.function.arguments), { query: '自由' });

  const second = await request([
    { role: 'user', content: '自由是什么' },
    { role: 'assistant', content: '', tool_calls: [call] },
    { role: 'tool', tool_call_id: call.id, name: 'search_notes', content: '{"ok":true}' },
  ]);
  assert.equal(second.choices[0].message.content, '根据工具结果回答 [1]');
});

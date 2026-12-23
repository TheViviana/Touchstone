import { expect, test } from 'vitest';
import { LEGACY_ENDPOINTS, resolveServiceEndpoints } from './app-config';

test('配置值优先于 Vite 变量，四项各自独立生效', () => {
  const endpoints = resolveServiceEndpoints(
    {
      rag_url: 'http://127.0.0.1:9101',
      llm_url: 'http://127.0.0.1:9102',
      rag_tools_dir: '/opt/rag/tools',
      rag_python: '/opt/venv/bin/python',
    },
    {
      VITE_TOUCHSTONE_RAG_URL: 'http://127.0.0.1:9201',
      VITE_TOUCHSTONE_LLM_URL: 'http://127.0.0.1:9202',
      VITE_TOUCHSTONE_RAG_TOOLS: '/vite/tools',
      VITE_TOUCHSTONE_PYTHON: 'python3.12',
    },
  );

  expect(endpoints).toEqual({
    ragUrl: 'http://127.0.0.1:9101',
    llmUrl: 'http://127.0.0.1:9102',
    ragToolsDir: '/opt/rag/tools',
    ragPython: '/opt/venv/bin/python',
  });
});

test('没有配置时 Vite 变量接手，改环境变量会改变结果', () => {
  const first = resolveServiceEndpoints(null, {
    VITE_TOUCHSTONE_RAG_URL: 'http://127.0.0.1:9201',
    VITE_TOUCHSTONE_LLM_URL: 'http://127.0.0.1:9202',
    VITE_TOUCHSTONE_RAG_TOOLS: '/vite/tools',
    VITE_TOUCHSTONE_PYTHON: 'python3.12',
  });
  const second = resolveServiceEndpoints(null, {
    VITE_TOUCHSTONE_RAG_URL: 'http://127.0.0.1:9301',
  });

  expect(first.ragToolsDir).toBe('/vite/tools');
  expect(first.ragPython).toBe('python3.12');
  expect(first.ragUrl).toBe('http://127.0.0.1:9201');
  expect(second.ragUrl).toBe('http://127.0.0.1:9301');
});

test('配置与 Vite 变量都缺省时回落到审计前的旧默认值', () => {
  expect(resolveServiceEndpoints(undefined, {})).toEqual({
    ragUrl: LEGACY_ENDPOINTS.ragUrl,
    llmUrl: LEGACY_ENDPOINTS.llmUrl,
    ragToolsDir: LEGACY_ENDPOINTS.ragToolsDir,
    ragPython: LEGACY_ENDPOINTS.ragPython,
  });
});

test('空白串与非法类型视为未配置，继续往下一层回落', () => {
  const endpoints = resolveServiceEndpoints(
    { rag_url: '   ', llm_url: 42, rag_tools_dir: '', rag_python: null },
    { VITE_TOUCHSTONE_RAG_URL: 'http://127.0.0.1:9201', VITE_TOUCHSTONE_PYTHON: '  ' },
  );

  expect(endpoints.ragUrl).toBe('http://127.0.0.1:9201');
  expect(endpoints.llmUrl).toBe(LEGACY_ENDPOINTS.llmUrl);
  expect(endpoints.ragToolsDir).toBe(LEGACY_ENDPOINTS.ragToolsDir);
  expect(endpoints.ragPython).toBe(LEGACY_ENDPOINTS.ragPython);
});

test('值两侧空白被裁掉，避免拼进 argv 时变成非法路径', () => {
  const endpoints = resolveServiceEndpoints({
    rag_url: ' http://127.0.0.1:9101 ',
    rag_python: ' python3 ',
  });

  expect(endpoints.ragUrl).toBe('http://127.0.0.1:9101');
  expect(endpoints.ragPython).toBe('python3');
});

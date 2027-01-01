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
    llmModel: '',
    ragEmbedModel: 'bge-m3-mlx-4bit',
    ragChunkMaxChars: 700,
    ragChunkMinChars: 150,
    ragChunkOverlap: 110,
    ragSectionMaxChars: 1800,
    ragEngine: 'builtin',
    ragTopn: 8,
    ragPool: 40,
    ragMinScore: 0,
    ragRerank: false,
    ragRerankModel: 'bge-reranker-v2-m3',
    ragCrossLingual: false,
    ragContextual: 'off',
    privacyRedact: false,
    assistantMemory: 'keyword',
    ragSelfCheck: 'off',
    agentTools: false,
    routeChatModel: '',
    routeWritingModel: '',
    routeTranslateModel: '',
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
    ragToolsDir: '',
    ragPython: LEGACY_ENDPOINTS.ragPython,
    llmModel: '',
    ragEmbedModel: 'bge-m3-mlx-4bit',
    ragChunkMaxChars: 700,
    ragChunkMinChars: 150,
    ragChunkOverlap: 110,
    ragSectionMaxChars: 1800,
    ragEngine: 'builtin',
    ragTopn: 8,
    ragPool: 40,
    ragMinScore: 0,
    ragRerank: false,
    ragRerankModel: 'bge-reranker-v2-m3',
    ragCrossLingual: false,
    ragContextual: 'off',
    privacyRedact: false,
    assistantMemory: 'keyword',
    ragSelfCheck: 'off',
    agentTools: false,
    routeChatModel: '',
    routeWritingModel: '',
    routeTranslateModel: '',
  });
});

test('空白串与非法类型视为未配置，继续往下一层回落', () => {
  const endpoints = resolveServiceEndpoints(
    { rag_url: '   ', llm_url: 42, rag_tools_dir: '', rag_python: null },
    { VITE_TOUCHSTONE_RAG_URL: 'http://127.0.0.1:9201', VITE_TOUCHSTONE_PYTHON: '  ' },
  );

  expect(endpoints.ragUrl).toBe('http://127.0.0.1:9201');
  expect(endpoints.llmUrl).toBe(LEGACY_ENDPOINTS.llmUrl);
  expect(endpoints.ragToolsDir).toBe('');
  expect(endpoints.ragPython).toBe(LEGACY_ENDPOINTS.ragPython);
});

test('跨语言检索开关只认布尔 true，缺省关闭', () => {
  expect(resolveServiceEndpoints(null, {}).ragCrossLingual).toBe(false);
  expect(resolveServiceEndpoints({ rag_cross_lingual: true }).ragCrossLingual).toBe(true);
  expect(resolveServiceEndpoints({ rag_cross_lingual: 'true' }).ragCrossLingual).toBe(false);
  expect(resolveServiceEndpoints({ rag_cross_lingual: 1 }).ragCrossLingual).toBe(false);
});

test('值两侧空白被裁掉，避免拼进 argv 时变成非法路径', () => {
  const endpoints = resolveServiceEndpoints({
    rag_url: ' http://127.0.0.1:9101 ',
    rag_python: ' python3 ',
  });

  expect(endpoints.ragUrl).toBe('http://127.0.0.1:9101');
  expect(endpoints.ragPython).toBe('python3');
});

test('模型与 AnythingLLM 兼容索引参数从配置读取，非法数字回落推荐默认值', () => {
  const endpoints = resolveServiceEndpoints({
    llm_model: ' 中文主力MoE-日常对话/Agent ',
    rag_embed_model: ' bge-m3 ',
    rag_chunk_max_chars: 900.7,
    rag_chunk_min_chars: 0,
    rag_chunk_overlap: 'bad',
    rag_section_max_chars: 2400,
  });
  expect(endpoints.llmModel).toBe('中文主力MoE-日常对话/Agent');
  expect(endpoints.ragEmbedModel).toBe('bge-m3');
  expect(endpoints.ragChunkMaxChars).toBe(900);
  expect(endpoints.ragChunkMinChars).toBe(150);
  expect(endpoints.ragChunkOverlap).toBe(110);
  expect(endpoints.ragSectionMaxChars).toBe(2400);
});

test('检索引擎配置只接受 builtin/external/off，其余回落 builtin', () => {
  expect(resolveServiceEndpoints({ rag_engine: 'external' }).ragEngine).toBe('external');
  expect(resolveServiceEndpoints({ rag_engine: 'off' }).ragEngine).toBe('off');
  expect(resolveServiceEndpoints({ rag_engine: 'unknown' }).ragEngine).toBe('builtin');
});

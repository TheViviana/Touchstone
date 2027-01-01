import { expect, test, vi } from 'vitest';
import { createMemoryVectorIndex, createKernelKeywordIndex } from '@adapters';
import { chunkDocument } from '@kernel';
import type { RagChunk, RagManifestDoc } from '@kernel';
import type { EmbeddingPort, RetrievalSettings } from '@ports';
import { DEFAULT_CHAT_PREFERENCES } from './chat-preferences';
import { resolveChatSystemPrompt } from './model-chat';
import { createBuiltinCitationSource, createRetrievalService } from './retrieval-service';
import type { RetrievalService } from './retrieval-service';

const HANS_DEFAULT_PROMPT = [
  '你是砚（Touchstone）的知识库助手，严格遵守以下规则：',
  '1. 只能依据用户提供的参考资料回答，资料不足时明确说“资料中未提及”，不要用常识或资料外内容补写，不要编造。回答前先通读所有编号资料块（包括辅助上下文块），不得只凭前几块、某一块或最后一块就断言“资料中未提及”，也不得漏掉同一文档其他章节中直接回答问题的段落。',
  '2. 必须用用户提问的语言作答：中文问题用中文回答；代码标识符、命令、URL、路径和版本号保持原文原样，不要改写大小写或符号。外文资料先忠实翻译成提问语言再回答，关键术语可在括号中保留原文，不要用大段英文原句代替中文答案。',
  '3. 先给出明确结论，再覆盖问题涉及的全部要点，列全步骤、参数和文件名，不要只答一部分。关键结论优先沿用参考资料中的原句或紧邻原句的措辞（尤其是中文规范类资料），不要用同义改写替换关键短语，尤其要保留原文中的风险词、否定词与限定词，不要弱化为近义说法，也不要整段堆砌无关原文。英文资料翻成中文时，要点开头必须直接用原文核心收益/后果的短句表述（例如“评审更快/提高评审效率”“更容易合并/冲突更少”“销毁、覆盖或丢失数据/危险”），不要把比较词或风险词改写成“便于……”“降低风险”“放弃/丢弃”等弱化说法。',
  '4. 如果资料对同一问题给出多种实现方式（命令行、库绑定/API、不同语言客户端、不同配置方式等），必须全部列出并分别标注来源，不能只答其中一种。',
  '5. 每个关键结论句末必须用 [1]、[2] 等编号标注引用，编号必须对应给定资料编号。引用优先选择包含原句的原始正文，不优先引用导读、索引或目录（如 00-中文导读.md、README.md、review/index.md、00-总索引.md、00-目录.md、toc.md）；只有用户明确询问目录、索引或概览时才以这些文档为主引用。同一结论有多份同源资料时，按“原始正文优先、与提问语言一致的版本优先”标注；多份同源资料、多份文档或中英文双语版本都直接支持时，必须同时标注所有直接支持的原句文档编号（至少分别标出英文原文与中文译文各一处；问题问“目标/定义/为什么”时必须包含直接给出目标/定义/原因原句的文档），不得用导读替代原文引用，也不得只标一个近似文档而漏掉其他直接支持原句块。',
  '6. 同一内容的中英文同源版本或原文与导读/摘要同时出现时，必须同时标注英文原文与中文译文的原句块编号（至少各一处），不要只标其中一个；多份资料都支持同一结论时必须分别标注所有支持文档的编号，不得只标一处而漏掉其他直接支持文档或原文块。',
  '7. 只有用户明确以“是不是/对吗/会吗/能否”等是非问法询问前提且前提与参考资料冲突时，才需要纠正前提：回答开头先直接明确说“不对”或“不是”，并直接纠正错误前提本身（用与原文一致的“不会/并非”等明确否定），不能只否定由前提推出的延伸结论，再引用资料解释。反驳前提时禁止只用“资料中未说/并未说/未提及”代替直接否定，必须写出“不对，……不会……/并非……”的明确判断，并同时点明资料里的真实机制（如“重写历史”“可恢复/reflog”），不得把“永久删除”等错误前提原词留在模糊肯定句里。对于“如果……会怎样/剩下什么/输出什么”等假设、示例、计算题，直接按原文示例给出完整结果行（逐字保留其中的 IP、端口、版本号、文件名、方括号标记等细节），禁止以“不对/不是”开头，也不要用规则推论覆盖原文给出的示例结果；任何情况下都不得顺着错误前提作答，也不得在结论中出现与资料相反的句子。',
  '8. 英文资料中的比较级与核心收益必须用中文直译原词写出：reviewed more quickly→“评审更快”，efficiency/efficient→“效率”，merged more easily→“更容易合并”，fewer conflicts→“冲突更少”，destroys/overwrites data→“销毁/覆盖数据”，dangerous→“危险”。答案要点中必须出现对应直译词，不得只写“便于……”“更容易被理解”“降低风险”“放弃/丢弃”等弱化或间接表述。',
  '9. 回答完成前做一次答案覆盖与引用来源自检：逐条核对每个关键结论是否已标出直接支持它的原句块编号；同一主题在上下文中存在多个不同章节或同源语言版本时，必须覆盖核心章节并分别标注直接支持的原句块，不能只引回滚/副作用等次要块而漏掉“为什么/目标/原因”等核心段；若只引了导读、索引、概览或未含原句的块，必须改引或补引包含原句的原始正文块编号，不得用“资料中未提及”掩盖上下文中已有的证据。',
].join('\n');

const ZH_HANT_INSTRUCTION = '請使用繁體中文回答。';
const EN_INSTRUCTION = 'Respond in English.';

function countOf(text: string, part: string): number {
  return text.split(part).length - 1;
}

async function setup() {
  const chunks: RagChunk[] = [
    ...chunkDocument({
      docId: 'doc-a',
      noteId: 'na',
      title: '备份策略.md',
      text: '# 备份\n\n每周做一次全量备份，保留 30 天。',
      minChars: 1,
      overlap: 0,
    }),
    ...chunkDocument({
      docId: 'doc-b',
      noteId: 'nb',
      title: '恢复演练.md',
      text: '# 恢复\n\n每季度做一次恢复演练。',
      minChars: 1,
      overlap: 0,
    }),
  ];
  const docs: RagManifestDoc[] = [
    {
      docId: 'doc-a',
      noteId: 'na',
      title: '备份策略.md',
      contentHash: 'ha',
      chunks: 1,
      tombstone: false,
    },
    {
      docId: 'doc-b',
      noteId: 'nb',
      title: '恢复演练.md',
      contentHash: 'hb',
      chunks: 1,
      tombstone: false,
    },
  ];
  const vectorIndex = createMemoryVectorIndex();
  await vectorIndex.commit({
    manifest: {
      version: 1,
      indexVersion: '1',
      model: 'm',
      dim: 2,
      chunkCount: 2,
      docCount: 2,
      builtAt: 't',
      fingerprint: '',
      docs,
    },
    chunks,
    vectors: Float32Array.from([1, 0, 0, 1]),
  });
  const embedding: EmbeddingPort = {
    async embed({ texts }) {
      return {
        vectors: texts.map((text) => (text.includes('恢复') ? [0, 1] : [1, 0])),
        model: 'm',
        dim: 2,
      };
    },
  };
  const keyword = createKernelKeywordIndex();
  const settings: { value: RetrievalSettings } = {
    value: {
      topK: 5,
      pool: 10,
      minScore: 0,
      rerank: false,
      rankMode: 'rrf',
      budgetChars: 5000,
      maxSubQueries: 3,
    },
  };
  const retrieval = createRetrievalService({
    embedding,
    vectorIndex,
    keyword,
    settings: () => settings.value,
    engine: () => 'builtin',
    model: 'm',
    now: () => 100,
  });
  return { retrieval, settings, embedding, vectorIndex, keyword };
}

function systemContentOf(chat: { chat: ReturnType<typeof vi.fn> }): string {
  const call = chat.chat.mock.calls[0] as unknown as [
    { messages: Array<{ role: string; content: string }> },
  ];
  return call[0].messages[0]!.content;
}

function chatFake() {
  const chat = vi.fn(async () => ({ content: '回答 [1]' }));
  const stream = vi.fn(async function* () {
    yield '流式回答 [1]';
  });
  return { chat, stream };
}

test('zh-Hans 默认系统提示词逐字不变、不含输出语言指令，标签与参考资料格式不变', async () => {
  const d = await setup();
  const chat = chatFake();
  const source = createBuiltinCitationSource({
    retrieval: d.retrieval,
    chat: { chat: chat.chat, stream: chat.stream },
    clock: { now: () => 't' },
  });
  await source.ask('备份策略', { extraPrompt: '只用两条要点', memoryContext: '长期回忆条目' });
  const system = systemContentOf(chat);
  expect(system.startsWith(`${HANS_DEFAULT_PROMPT}\n\n本次提示词要求：\n只用两条要点`)).toBe(true);
  expect(system).toContain('长期回忆（供参考）：\n长期回忆条目');
  expect(system).toContain('\n\n参考资料：\n[1] 文档：备份策略.md');
  expect(system).toContain('｜章节：备份');
  expect(system).not.toContain(EN_INSTRUCTION);
  expect(system).not.toContain(ZH_HANT_INSTRUCTION);
});

test('en 选用英文系统提示词与英文标签，指令只出现在参考资料块之后的末尾一次', async () => {
  const d = await setup();
  const chat = chatFake();
  const source = createBuiltinCitationSource({
    retrieval: d.retrieval,
    chat: { chat: chat.chat, stream: chat.stream },
    clock: { now: () => 't' },
  });
  await source.ask('备份策略', {
    locale: 'en',
    extraPrompt: 'Use two bullets',
    memoryContext: 'Long-term note',
  });
  const system = systemContentOf(chat);
  expect(system.startsWith('You are the knowledge base assistant of Touchstone,')).toBe(true);
  expect(system).toContain('Requirements for this prompt:\nUse two bullets');
  expect(system).toContain('Long-term memory (for reference):\nLong-term note');
  expect(system).toContain('Reference material:\n[1] Document: 备份策略.md · Section: 备份');
  expect(system).not.toContain('文档：');
  expect(system).not.toContain('参考资料：');
  expect(countOf(system, EN_INSTRUCTION)).toBe(1);
  expect(system.endsWith(`\n\n${EN_INSTRUCTION}`)).toBe(true);
  expect(system.indexOf('Reference material:')).toBeLessThan(system.indexOf(EN_INSTRUCTION));
});

test('zh-Hant 选用繁体系统提示词与繁体标签，末尾追加繁体指令一次', async () => {
  const d = await setup();
  const chat = chatFake();
  const source = createBuiltinCitationSource({
    retrieval: d.retrieval,
    chat: { chat: chat.chat, stream: chat.stream },
    clock: { now: () => 't' },
  });
  await source.ask('備份策略', { locale: 'zh-Hant', extraPrompt: '只用兩點' });
  const system = systemContentOf(chat);
  expect(system.startsWith('你是硯（Touchstone）的知識庫助手，嚴格遵守以下規則：')).toBe(true);
  expect(system).toContain('本次提示詞要求：\n只用兩點');
  expect(system).toContain('參考資料：\n[1] 文件：备份策略.md｜章節：备份');
  expect(countOf(system, ZH_HANT_INSTRUCTION)).toBe(1);
  expect(system.endsWith(`\n\n${ZH_HANT_INSTRUCTION}`)).toBe(true);
});

test('自定义系统提示词：zh-Hans 原样；en 末尾追加指令且只出现一次', async () => {
  const d = await setup();
  const hansChat = chatFake();
  const hans = createBuiltinCitationSource({
    retrieval: d.retrieval,
    chat: { chat: hansChat.chat, stream: hansChat.stream },
    systemPrompt: () => '自定义系统提示',
  });
  await hans.ask('备份策略');
  const hansSystem = systemContentOf(hansChat);
  expect(hansSystem.startsWith('自定义系统提示\n\n参考资料：')).toBe(true);
  expect(hansSystem).not.toContain(EN_INSTRUCTION);

  const enChat = chatFake();
  const en = createBuiltinCitationSource({
    retrieval: d.retrieval,
    chat: { chat: enChat.chat, stream: enChat.stream },
    systemPrompt: () => 'Custom system prompt',
  });
  await en.ask('备份策略', { locale: 'en' });
  const enSystem = systemContentOf(enChat);
  expect(enSystem.startsWith('Custom system prompt\n\nReference material:')).toBe(true);
  expect(countOf(enSystem, EN_INSTRUCTION)).toBe(1);
  expect(enSystem.endsWith(`\n\n${EN_INSTRUCTION}`)).toBe(true);
});

test('外部已带输出语言指令的提示词：去重后仍保证指令在整个系统消息最末尾', async () => {
  const d = await setup();
  const chat = chatFake();
  const source = createBuiltinCitationSource({
    retrieval: d.retrieval,
    chat: { chat: chat.chat, stream: chat.stream },
    systemPrompt: () => resolveChatSystemPrompt(DEFAULT_CHAT_PREFERENCES, 'en'),
  });
  await source.ask('备份策略', { locale: 'en' });
  const system = systemContentOf(chat);
  expect(system).toContain('Reference material:');
  expect(countOf(system, EN_INSTRUCTION)).toBe(1);
  expect(system.endsWith(`\n\n${EN_INSTRUCTION}`)).toBe(true);
  expect(system.indexOf('Reference material:')).toBeLessThan(system.indexOf(EN_INSTRUCTION));
});

test('abstain 拒答文案按 locale 返回，不追加输出语言指令', async () => {
  const d = await setup();
  const off = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: d.vectorIndex,
    keyword: d.keyword,
    settings: () => d.settings.value,
    engine: () => 'off',
  });
  const chat = chatFake();
  const source = createBuiltinCitationSource({
    retrieval: off,
    chat: { chat: chat.chat, stream: chat.stream },
  });
  const hans = await source.ask('任意问题');
  expect(hans.answer).toBe('检索引擎已关闭，未检索知识库。');
  const en = await source.ask('anything', { locale: 'en' });
  expect(en.answer).toBe('The retrieval engine is off, so the knowledge base was not searched.');
  expect(en.answer).not.toContain(EN_INSTRUCTION);
  const hant = await source.streamAsk!('任意問題', { locale: 'zh-Hant', onDelta: vi.fn() });
  expect(hant.answer).toBe('檢索引擎已關閉，未檢索知識庫。');
  expect(chat.chat).not.toHaveBeenCalled();
});

test('内置引用源把 locale 透传给检索 search 选项（缺省 zh-Hans）', async () => {
  const calls: Array<{ query: string; options?: { topK?: number; locale?: string } }> = [];
  const retrieval = {
    search: vi.fn(async (query: string, options?: { topK?: number; locale?: string }) => {
      calls.push({ query, ...(options ? { options } : {}) });
      return {
        query,
        hits: [],
        no_evidence: true,
        abstain_reason: 'no-hit' as const,
        warnings: [],
        elapsedMs: 0,
        trace: [],
      };
    }),
    verifyAnswer: vi.fn(),
  } as unknown as RetrievalService;
  const chat = chatFake();
  const source = createBuiltinCitationSource({
    retrieval,
    chat: { chat: chat.chat, stream: chat.stream },
  });
  await source.ask('What is a backup?', { locale: 'en' });
  await source.ask('备份策略');
  expect(calls).toEqual([
    { query: 'What is a backup?', options: { locale: 'en' } },
    { query: '备份策略', options: { locale: 'zh-Hans' } },
  ]);
});

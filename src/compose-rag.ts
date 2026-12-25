import {
  createAnythingLlmPublisher,
  createKernelKeywordIndex,
  createMemoryPublishLock,
  createMemoryPublishStorage,
  createMemoryVectorIndex,
  createOmlxAdapter,
  createOpenAiEmbedding,
  createOpenAiRerank,
  createRag2Adapter,
  createRagMaintenance,
  createTauriProgramRunner,
  createTauriPublishLock,
  createTauriPublishStorage,
  createTauriVectorIndex,
} from '@adapters';
import type { FetchLike, FsPort, InvokeFn, ServiceEndpoints } from '@adapters';
import type { PromptVariableValues } from '@kernel';
import type { Clock, IdGenerator, NoteRepository } from '@ports';
import {
  createAskService,
  createBuiltinRagBundle,
  createIndexMaintenance,
  createIndexService,
  createKnowledgeService,
  createModelAwareCitationSource,
  createNoteCitationLocator,
  createPublishPipeline,
  createRagAdminService,
  createRetrievalService,
  resolveChatSystemPrompt,
  syncIndexedDocuments,
} from '@services';
import type { ChatPreferencesStore, WorkspaceStore } from '@services';

/** 检索与发布共享的宿主能力与配置：装配点只在 compose.ts 读一次配置。 */
export interface RagStackInput {
  invoke: InvokeFn;
  fs: FsPort | null;
  endpoints: ServiceEndpoints;
  clock: Clock;
  ids: IdGenerator;
  repository: NoteRepository;
  workspace: WorkspaceStore;
  workspaceRoot: string;
  ragOutFile: string;
  /** 出网统一走 Rust 桥；浏览器预览不注入，退回原生 fetch。 */
  fetchOptions: { fetch?: FetchLike };
  /** 运行态模型地址：设置页保存后立即生效，不重启。 */
  runtimeConfig: { llmUrl: string; llmModel: string };
  /** 对话生成偏好由组合根注入，问答与引用共用同一份实例。 */
  chatPreferences: ChatPreferencesStore;
  promptContext: () => PromptVariableValues;
}

/**
 * 检索与发布栈（ADR 0045 / 0028）：内置检索引擎为默认档位，external 仅过渡期兼容旧 8010 桥。
 * 发布链路顺序固定：锁 → 预检（/health + oMLX）→ 写入 → 重建 → 重载 → 校验。
 */
export async function buildRagStack(input: RagStackInput) {
  const {
    invoke,
    fs,
    endpoints,
    clock,
    ids,
    repository,
    workspace,
    workspaceRoot,
    ragOutFile,
    fetchOptions,
    runtimeConfig,
    chatPreferences,
    promptContext,
  } = input;

  const publishStorage = fs ? createTauriPublishStorage({ fs }) : createMemoryPublishStorage();
  if (fs) {
    // 已进入索引但还没有笔记文件的历史文档（AnythingLLM custom-documents）同步成可编辑笔记；
    // 不覆盖已有笔记，失败不阻断启动。
    void syncIndexedDocuments({ storage: publishStorage, repository, clock, ids })
      .then(() => workspace.load())
      .catch(() => undefined);
  }
  const publisher = createAnythingLlmPublisher({ storage: publishStorage, clock });
  const omlx = createOmlxAdapter({
    baseUrl: endpoints.llmUrl,
    ...(endpoints.llmModel ? { model: endpoints.llmModel } : {}),
    getBaseUrl: () => runtimeConfig.llmUrl,
    getModel: () => runtimeConfig.llmModel,
    ...fetchOptions,
  });

  // 检索引擎档位（ADR 0045）：builtin 默认；external 仅过渡期兼容旧 8010 桥；off 关闭检索。
  const ragEngine = endpoints.ragEngine;
  const rebuildInput = {
    docsDir: workspaceRoot ? `${workspaceRoot}/custom-documents` : 'custom-documents',
    outFile: ragOutFile,
    manifestFile: `${ragOutFile}.manifest.json`,
    // `Prompt.md` 6.6：单次重建超时 180s。
    timeoutMs: 180_000,
  };

  const chunkOptions = () => ({
    maxChars: endpoints.ragChunkMaxChars,
    minChars: endpoints.ragChunkMinChars,
    overlap: endpoints.ragChunkOverlap,
    sectionMaxChars: endpoints.ragSectionMaxChars,
  });
  const retrievalSettings = () => ({
    topK: endpoints.ragTopn,
    pool: endpoints.ragPool,
    minScore: endpoints.ragMinScore,
    rerank: endpoints.ragRerank,
    budgetChars: 6000,
    maxSubQueries: 3,
  });
  const embedding = createOpenAiEmbedding({
    baseUrl: endpoints.llmUrl,
    model: endpoints.ragEmbedModel,
    ...fetchOptions,
  });
  const vectorIndex = fs ? createTauriVectorIndex({ invoke, fs }) : createMemoryVectorIndex();
  const keywordIndex = createKernelKeywordIndex();
  const rerank = createOpenAiRerank({
    baseUrl: endpoints.llmUrl,
    model: endpoints.ragRerankModel,
    ...fetchOptions,
  });
  const indexService = createIndexService({
    storage: publishStorage,
    embedding,
    vectorIndex,
    clock,
    model: endpoints.ragEmbedModel,
    chunkOptions,
  });
  const retrieval = createRetrievalService({
    embedding,
    vectorIndex,
    keyword: keywordIndex,
    rerank,
    settings: retrievalSettings,
    engine: () => ragEngine,
    model: endpoints.ragEmbedModel,
  });
  const chatPort = {
    chat: (chatInput: Parameters<typeof omlx.chat>[0]) => omlx.chat(chatInput),
    stream: (streamInput: Parameters<typeof omlx.stream>[0]) => omlx.stream(streamInput),
  };
  const builtinRag = createBuiltinRagBundle({
    retrieval,
    chat: chatPort,
    health: async () => {
      const status = await vectorIndex.status();
      return {
        chunks: status.chunks,
        drift: status.drift,
        chunks_file_fp: status.chunksFileFp,
        loaded_fp: status.loadedFp,
        strategy: status.strategy,
        dim: status.dim,
        index_version: status.indexVersion,
        built_at: status.builtAt,
        last_error: status.lastError,
        load_ms: status.loadMs,
      };
    },
    docs: async () => (await indexService.docs()).map((doc) => doc.title),
    reload: async () => {
      const status = await indexService.reload();
      return { reloaded: true, loadedFp: status.loadedFp };
    },
    clock,
    systemPrompt: () => resolveChatSystemPrompt(chatPreferences.load()),
    promptContext,
  });

  const externalRag =
    ragEngine === 'external'
      ? createRag2Adapter({ baseUrl: endpoints.ragUrl, ...fetchOptions })
      : null;
  const maintenance = externalRag
    ? createRagMaintenance({
        // 浏览器预览没有外部进程：重建视为本地演示索引成功，真实重建只在 Tauri 走 run_job。
        runner: fs
          ? createTauriProgramRunner(invoke)
          : {
              run: async () => ({ exitCode: 0, stdout: 'browser-preview', stderr: '' }),
            },
        build: {
          command: endpoints.ragPython,
          args: [`${endpoints.ragToolsDir}/index_build.py`],
          tailArgs: [
            '--model',
            endpoints.ragEmbedModel,
            '--max-chars',
            String(endpoints.ragChunkMaxChars),
            '--min-chars',
            String(endpoints.ragChunkMinChars),
            '--overlap',
            String(endpoints.ragChunkOverlap),
            '--section-max-chars',
            String(endpoints.ragSectionMaxChars),
          ],
        },
        bridge: {
          async health() {
            const health = await externalRag.health();
            return {
              chunks: health.chunks,
              drift: health.drift,
              chunksFileFp: health.chunks_file_fp,
              loadedFp: health.loaded_fp,
            };
          },
          async reload() {
            const result = await externalRag.reload();
            return { reloaded: result.ok, loadedFp: '' };
          },
          async docs() {
            return (await externalRag.docs()).map((title) => ({ title, chunks: 0 }));
          },
        },
      })
    : createIndexMaintenance(indexService, { timeoutMs: rebuildInput.timeoutMs });

  // 问答：默认内置检索 + 引用；external 过渡期走旧桥 `/ask`。
  // 用户选了具体模型时，两者都经模型感知引用源：先检索原文再直连当前模型服务生成（ADR 0038）。
  const citationSource = externalRag
    ? createModelAwareCitationSource({
        rag: externalRag,
        model: omlx,
        retrieval: externalRag,
        prefs: () => chatPreferences.load(),
        promptContext,
      })
    : createModelAwareCitationSource({
        rag: builtinRag.citationSource,
        model: omlx,
        retrieval: {
          search: (query, options) => builtinRag.knowledgeSource.search(query, options),
        },
        prefs: () => chatPreferences.load(),
        promptContext,
      });
  const ask = createAskService({
    rag: citationSource,
    notes: repository,
    locator: createNoteCitationLocator({ notes: repository, log: publisher }),
    clock,
    promptContext,
  });
  const ragAdmin = createRagAdminService({
    maintenance,
    rebuild: externalRag
      ? rebuildInput
      : { ...rebuildInput, docsDir: 'custom-documents', outFile: '', manifestFile: '' },
  });
  const publish = createPublishPipeline({
    lock: fs ? createTauriPublishLock(invoke) : createMemoryPublishLock(),
    publisher,
    log: publisher,
    storage: publishStorage,
    maintenance,
    rebuild: rebuildInput,
    llm: omlx,
  });

  const rag = externalRag ?? builtinRag.rag;
  const knowledge = createKnowledgeService({
    source: externalRag ?? builtinRag.knowledgeSource,
  });

  return {
    publishStorage,
    publisher,
    omlx,
    ragEngine,
    rag,
    knowledge,
    ask,
    ragAdmin,
    publish,
  };
}

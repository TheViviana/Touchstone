import {
  createAnythingLlmPublisher,
  createKernelKeywordIndex,
  createMemoryPublishLock,
  createMemoryPublishStorage,
  createMemoryVectorIndex,
  createOmlxAdapter,
  createOmlxContextGenerator,
  createOmlxClaimJudge,
  createOmlxToolChat,
  createOpenAiEmbedding,
  createOpenAiRerank,
  createRag2Adapter,
  createRagMaintenance,
  createTauriProgramRunner,
  createTauriPublishLock,
  createTauriPublishStorage,
  createTauriVectorIndex,
  createTranslateChat,
} from '@adapters';
import type { FetchLike, FsPort, InvokeFn, ServiceEndpoints } from '@adapters';
import { DEFAULT_LOCALE } from '@kernel';
import type { Locale, PromptVariableValues } from '@kernel';
import type { Clock, IdGenerator, ImportStore, NoteRepository } from '@ports';
import {
  createAnswerCheckService,
  createAskService,
  createBuiltinRagBundle,
  createIndexMaintenance,
  createIndexService,
  createKnowledgeService,
  createDraftWriter,
  createModelAwareCitationSource,
  createNoteCitationLocator,
  createPublishPipeline,
  createQueryTranslator,
  createRagAdminService,
  createToolLoop,
  createRetrievalService,
  rebuildIndex,
  reloadIndex,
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
  runtimeConfig: { llmUrl: string; llmModel: string; agentTools?: boolean };
  /** 草稿写入只走导入存储的 staging/；未注入时 propose_note 不可确认写入。 */
  importStore?: ImportStore;
  /** 对话生成偏好由组合根注入，问答与引用共用同一份实例。 */
  chatPreferences: ChatPreferencesStore;
  promptContext: () => PromptVariableValues;
  /** 当前界面语言来源：系统提示词与输出语言指令按当前语言生成；缺省回落简体。 */
  locale?: () => Locale;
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
    locale: localeSource,
    importStore,
  } = input;
  const currentLocale = (): Locale => localeSource?.() ?? DEFAULT_LOCALE;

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
    // 出厂默认快排：确定性特征融合，不依赖 6s 级的重排模型。
    rankMode: 'fast' as const,
    budgetChars: 6000,
    maxSubQueries: 3,
    // 跨语言检索：英文实验期设置项，出厂关闭（缺省即今日行为）。
    crossLingual: endpoints.ragCrossLingual ?? false,
  });
  // 跨语言子查询翻译：assist 栈在 rag 栈之后构造，无法复用其 translateChat，这里自建一份；
  // 仅 `crossLingual` 开启且问句非中文时才会被检索服务调用。
  const translateQuery = createQueryTranslator(
    createTranslateChat({
      baseUrl: endpoints.llmUrl,
      getBaseUrl: () => runtimeConfig.llmUrl,
      getModel: () => runtimeConfig.llmModel,
      ...fetchOptions,
    }),
  );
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
  const contextGenerator = createOmlxContextGenerator(omlx);
  const indexService = createIndexService({
    storage: publishStorage,
    embedding,
    vectorIndex,
    clock,
    model: endpoints.ragEmbedModel,
    chunkOptions,
    contextual: {
      mode: () => endpoints.ragContextual,
      generator: contextGenerator,
    },
  });
  const retrieval = createRetrievalService({
    embedding,
    vectorIndex,
    keyword: keywordIndex,
    rerank,
    settings: retrievalSettings,
    engine: () => ragEngine,
    model: endpoints.ragEmbedModel,
    translateQuery,
  });
  const chatPort = {
    chat: (chatInput: Parameters<typeof omlx.chat>[0]) => omlx.chat(chatInput),
    stream: (streamInput: Parameters<typeof omlx.stream>[0]) => omlx.stream(streamInput),
    streamEvents: (streamInput: Parameters<typeof omlx.streamEvents>[0]) =>
      omlx.streamEvents(streamInput),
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
    systemPrompt: () => resolveChatSystemPrompt(chatPreferences.load(), currentLocale()),
    // 选中允许通用回答的技能时改用通用对话提示词（保留自定义系统提示词，ADR 0091）。
    generalSystemPrompt: () =>
      resolveChatSystemPrompt({ ...chatPreferences.load(), chatMode: 'chat' }, currentLocale()),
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

  // 删除已发布/历史索引文档后，按剩余 custom-documents 增量重建并重载：
  // 删除只会减少文档，旧向量直接复用，不需要重新嵌入；但索引必须重建才能从
  // manifest / 检索块中移除已删文章，避免「知识库索引与原文检索」残留标题。
  const syncIndex = async (): Promise<void> => {
    await rebuildIndex(maintenance, rebuildInput);
    await reloadIndex(maintenance);
  };

  // 启动时纠正历史残留：若内置索引仍留有已不存在的发布文档（或旧墓碑/孤儿块），
  // 增量重建一次并重载；仅处理「索引多出文档」，不替未发布文档补建索引。
  const reconcileBuiltinIndex = async (): Promise<void> => {
    const loaded = await vectorIndex.load();
    if (!loaded) return;
    const files = await publishStorage.list('custom-documents');
    const publishedIds = new Set(
      files
        .filter((file) => file.toLowerCase().endsWith('.json'))
        .map((file) => file.replace(/\.json$/i, '')),
    );
    const staleDoc = loaded.manifest.docs.some(
      (doc) => doc.tombstone || !publishedIds.has(doc.docId),
    );
    const orphanChunk = loaded.chunks.some((chunk) => !publishedIds.has(chunk.docId));
    if (!staleDoc && !orphanChunk) return;
    await syncIndex();
  };
  if (fs && !externalRag) {
    await reconcileBuiltinIndex().catch((error: unknown) => {
      console.warn('[rag] 启动索引对账失败，索引残留将在下次同步/重试时收敛：', error);
    });
  }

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
  const answerCheck = createAnswerCheckService({
    judge: createOmlxClaimJudge(omlx),
    clock,
    mode: () => endpoints.ragSelfCheck,
  });
  const locator = createNoteCitationLocator({ notes: repository, log: publisher });
  const knowledgeSource = externalRag ?? builtinRag.knowledgeSource;
  // 受控工具调用（ADR 0055）：默认关闭；仅在设置 agent_tools 打开时由 AskService 启用。
  const toolLoop = createToolLoop({
    chat: createOmlxToolChat(omlx),
    executors: {
      async search(query, topK) {
        const hits = await knowledgeSource.search(query, { topK });
        const docs = [...new Set(hits.map((hit) => hit.doc))];
        const targets = locator.locateMany
          ? await locator.locateMany(docs)
          : await Promise.all(docs.map((doc) => locator.locate(doc)));
        const noteIdByDoc = new Map(
          docs.map((doc, index) => [doc, targets[index]?.noteId ?? null]),
        );
        return hits.map((hit) => ({
          doc: hit.doc,
          chunkId: hit.chunk_id,
          text: hit.text,
          ...(hit.section ? { section: hit.section } : {}),
          ...(typeof hit.rr_score === 'number' ? { rrScore: hit.rr_score } : {}),
          noteId: noteIdByDoc.get(hit.doc) ?? null,
        }));
      },
      async readPassage(noteId, offset, length) {
        try {
          const note = await repository.read(noteId);
          return {
            title: note.title,
            text: note.body.slice(offset, offset + length),
            offset,
            total: note.body.length,
          };
        } catch {
          return null;
        }
      },
      async listPublished() {
        return (await publisher.list()).map((record) => ({
          title: record.publishedTitle,
          noteId: record.noteId,
          publishedAt: record.publishedAt,
        }));
      },
    },
  });
  const confirmDraft = importStore
    ? createDraftWriter({ store: importStore, clock, ids })
    : undefined;
  const ask = createAskService({
    rag: citationSource,
    notes: repository,
    locator,
    clock,
    promptContext,
    agentTools: () => runtimeConfig.agentTools === true,
    toolLoop,
    ...(confirmDraft ? { confirmDraft } : {}),
    ...(endpoints.ragSelfCheck !== 'off'
      ? {
          verify: (input: Parameters<typeof answerCheck.check>[0]) => answerCheck.check(input),
          verifyMode: () => endpoints.ragSelfCheck,
        }
      : {}),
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
    source: knowledgeSource,
  });

  return {
    publishStorage,
    publisher,
    omlx,
    embedding,
    ragEngine,
    rag,
    knowledge,
    ask,
    ragAdmin,
    publish,
    syncIndex,
  };
}

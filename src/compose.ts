import {
  createAnythingLlmPublisher,
  createBrowserKeyValueStore,
  createBuiltinPdfEngine,
  createKernelKeywordIndex,
  createMemoryVectorIndex,
  createOpenAiEmbedding,
  createOpenAiRerank,
  createTauriVectorIndex,
  createEpubImporter,
  createHtmlImporter,
  createImporterRegistry,
  createMarkdownCleaner,
  createMarkdownImporter,
  createMemoryDatabaseMaintenance,
  createMemoryGenerationStore,
  createMemoryImportStore,
  createMemoryJobQueue,
  createMemoryPanoramaStore,
  createMemoryPromptPackStore,
  createMemoryNoteRepository,
  createMemoryPublishLock,
  createMemoryPublishStorage,
  createMemoryTranslationStore,
  createOmlxAdapter,
  createOmlxPanoramaModel,
  createOmlxWritingModel,
  createOnlineTranslate,
  createPdfImporter,
  createRag2Adapter,
  createRagMaintenance,
  createTauriConfigStore,
  createTauriDatabaseMaintenance,
  createTranslateChat,
  createTauriFileDrop,
  createTauriFilePicker,
  createTauriFileWatcher,
  createTauriExternalOpener,
  createTauriFs,
  createTauriGenerationStore,
  createTauriHttpFetch,
  createTauriImportStore,
  createTauriJobQueue,
  createTauriNoteRepository,
  createTauriPanoramaStore,
  createTauriPdfEngines,
  createTauriProgramRunner,
  createTauriPromptPackStore,
  createTauriPublishLock,
  createTauriPublishStorage,
  createTauriSecretStore,
  createTauriTranslationStore,
  resolveServiceEndpoints,
  startWindowDrag,
} from '@adapters';
import type { AppConfigPayload, InvokeFn, ServiceEndpoints, ViteEndpointsEnv } from '@adapters';
import type { AppConfigValues } from '@ports';
import { buildPromptVariableValues } from '@kernel';
import { createMediaServices } from './compose-media';
import {
  BUILTIN_MODULE_MANIFESTS,
  configureLocalStoreBackend,
  createAssetResolver,
  createAskService,
  createAttachmentService,
  createBuiltinRagBundle,
  createCleanService,
  createDiagnosticsService,
  createImportService,
  createIndexMaintenance,
  createIndexService,
  createKnowledgeService,
  createModelAwareCitationSource,
  loadChatPreferences,
  createModuleRegistry,
  createNoteCitationLocator,
  createPanoramaService,
  createPublishPipeline,
  applyRoutingFromConfig,
  createRagAdminService,
  createRetrievalService,
  loadModelRouting,
  profileStore,
  resolveChatSystemPrompt,
  createSettingsService,
  createStagingService,
  createTranslateService,
  createWorkspaceStore,
  createWritingService,
  syncIndexedDocuments,
} from '@services';
import type { AppProps } from '@ui';

/**
 * 组合根工厂的输入：宿主能力（是否 Tauri、invoke）、构建期环境变量与浏览器预览的
 * 内存源文件都由 `main.tsx` 或测试显式注入，工厂自身不读全局 `import.meta.env`/`window`。
 */
export interface ComposeDeps {
  isTauri: boolean;
  invoke: InvokeFn;
  env: ViteEndpointsEnv;
  memorySources?: Record<string, string>;
}

export interface ComposedApp {
  props: AppProps;
  endpoints: ServiceEndpoints;
  workspaceRoot: string;
}

/**
 * 唯一生产装配点：桌面端走 Tauri 适配器与 Rust HTTP 桥，浏览器预览退回内存仓储与原生 fetch。
 * 抽成工厂后 `tests/wiring/compose.test.ts` 可直接覆盖两条装配分支，而不必只断言字符串。
 */
export async function composeApp(deps: ComposeDeps): Promise<ComposedApp> {
  const { isTauri, invoke, env, memorySources } = deps;
  // 存储后端在装配最开始注入：资料库、偏好、路由等模块级 store 读取时都已就绪。
  configureLocalStoreBackend(createBrowserKeyValueStore());
  const clock = { now: () => new Date().toISOString() };
  const ids = { next: (prefix: string) => `${prefix}-${crypto.randomUUID()}` };

  const fs = isTauri ? createTauriFs(invoke) : null;
  const repository = fs
    ? createTauriNoteRepository({ fs, clock })
    : createMemoryNoteRepository([], clock);
  const watcher = fs ? createTauriFileWatcher({ fs }) : undefined;

  // 服务地址由配置驱动：Tauri 分支启动时读一次 config_load（config.toml + TOUCHSTONE_* 环境变量），
  // 浏览器预览没有宿主，只用 Vite 变量与审计前的旧默认值；anythingllm_url 暂无消费方，不在此解析。
  let appConfig: AppConfigPayload | null = null;
  if (isTauri) {
    try {
      appConfig = ((await invoke('config_load')) as AppConfigPayload | null) ?? null;
    } catch {
      appConfig = null;
    }
  }
  const endpoints = resolveServiceEndpoints(appConfig, env);
  applyRoutingFromConfig(endpoints);
  const configStore = isTauri ? createTauriConfigStore(invoke) : undefined;
  // 设置里保存后立即同步到运行态：模型地址、默认模型、模型路由都不需要重启。
  const runtimeConfig = { llmUrl: endpoints.llmUrl, llmModel: endpoints.llmModel };
  // SettingsService 回调拿到的是适配器换算后的 camelCase 值，不是 Rust 蛇形负载。
  const onConfigSaved = (saved: AppConfigValues): void => {
    if (saved.llmUrl.trim() !== '') runtimeConfig.llmUrl = saved.llmUrl.trim();
    runtimeConfig.llmModel = saved.llmModel.trim();
    applyRoutingFromConfig(saved);
  };
  // 桌面端出网只走 Rust 受约束命令（ADR 0028）：WebView 不再直接 fetch，改 rag_url / llm_url 无需重建 CSP；
  // 浏览器预览没有宿主，保持 globalThis.fetch 回落。
  const bridgeFetch = isTauri ? createTauriHttpFetch({ invoke }) : undefined;
  const fetchOptions = bridgeFetch ? { fetch: bridgeFetch } : {};

  // 导入链路：原件留存 → 导入器 → 覆盖报告 → 暂存；staging 只读回读结果并守闸门。
  // 任务记录写 state.db 与 .touchstone/jobs/*.jsonl，界面只读最近若干条。
  const importStore = fs
    ? createTauriImportStore({ fs, invoke })
    : createMemoryImportStore(memorySources ? { sources: memorySources } : {});
  const jobs = fs ? createTauriJobQueue(invoke) : createMemoryJobQueue({ clock, ids });
  const pdfImporter = createPdfImporter({ readBytes: (path) => importStore.readBytes(path) });
  const markdownImporter = createMarkdownImporter({
    readText: (path) => importStore.readText(path),
  });
  const htmlImporter = createHtmlImporter({ readText: (path) => importStore.readText(path) });
  const epubImporter = createEpubImporter({ readBytes: (path) => importStore.readBytes(path) });
  const markdownCleaner = createMarkdownCleaner();
  const builtinPdfEngine = createBuiltinPdfEngine(pdfImporter);
  // 引擎档位来自配置（pdf_engine），复用上面读到的 config，不再二次 invoke；读不到就保持 builtin。
  const pdfEngines = fs
    ? createTauriPdfEngines({ builtin: builtinPdfEngine, fs, invoke, config: appConfig })
    : null;
  void pdfEngines?.ready;
  const imports = createImportService({
    store: importStore,
    registry: createImporterRegistry([markdownImporter, htmlImporter, epubImporter, pdfImporter]),
    clock,
    ids,
    jobs,
    ...(pdfEngines ? { pdfEngines: pdfEngines.selection } : {}),
  });
  const staging = createStagingService({
    imports,
    importStore,
    repository,
    clock,
    cleaner: markdownCleaner,
  });
  // 手写链路：新建时记录保真基线，进入审核前由用户核对。
  const cleaning = createCleanService({ importStore, repository, clock });

  // 阅读区图片与附件：图片走 object URL 缓存，粘贴图片落到 attachments/<sha256>。
  const assets = createAssetResolver({ readBytes: (path) => importStore.readBytes(path) });
  const attachments = createAttachmentService({ store: importStore });

  // 删除守卫与发布面板读同一份 publish-log；publisher 在下方创建，回调用时才解引用。
  const workspace = createWorkspaceStore({
    repository,
    clock,
    ids,
    watcher,
    baseline: cleaning,
    publishRecords: () => publisher.list(),
  });
  void workspace.load();

  /**
   * 发布链路（唯一生产组装点）：锁 → 预检（/health + oMLX）→ 写入 → 重建 → 重载 → 校验。
   * - 锁：Tauri 侧独占创建 `.touchstone/locks/publish.lock`（Rust 写 PID），浏览器预览用内存锁。
   * - 存储：`custom-documents` 与 `publish-log` 在浏览器预览里只存在内存，不触碰生产目录。
   * - 重建：工作区发布目录 → `.touchstone/rag/chunks.jsonl`；脚本目录与解释器同样来自配置。
   */
  const RAG_TOOLS_DIR = endpoints.ragToolsDir;
  const RAG_PYTHON = endpoints.ragPython;
  const RAG_INDEX_ARGS = [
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
  ];
  let workspaceRoot = '';
  if (isTauri) {
    try {
      const resolved = await invoke('workspace_resolve');
      workspaceRoot = typeof resolved === 'string' ? resolved : '';
    } catch {
      workspaceRoot = '';
    }
  }
  if (isTauri && workspaceRoot) {
    await invoke('fs_ensure_dir', { path: '.touchstone/rag' }).catch(() => undefined);
  }
  const ragOutFile = workspaceRoot
    ? `${workspaceRoot}/.touchstone/rag/chunks.jsonl`
    : '.touchstone/rag/chunks.jsonl';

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
  const promptContext = () =>
    buildPromptVariableValues({
      userName: profileStore.get().name,
      workspace: workspaceRoot,
      noteTitle: workspace.getSnapshot().active?.title ?? '',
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
    chat: (input: Parameters<typeof omlx.chat>[0]) => omlx.chat(input),
    stream: (input: Parameters<typeof omlx.stream>[0]) => omlx.stream(input),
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
    systemPrompt: () => resolveChatSystemPrompt(loadChatPreferences()),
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
          command: RAG_PYTHON,
          args: [`${RAG_TOOLS_DIR}/index_build.py`],
          tailArgs: RAG_INDEX_ARGS,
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
        prefs: loadChatPreferences,
        promptContext,
      })
    : createModelAwareCitationSource({
        rag: builtinRag.citationSource,
        model: omlx,
        retrieval: {
          search: (query, options) => builtinRag.knowledgeSource.search(query, options),
        },
        prefs: loadChatPreferences,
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

  // 本地凭据存储只在桌面宿主可用（ADR 0036）：Key 只写入 Rust 侧，由 HTTP 出口注入 Bearer。
  const secrets = isTauri ? createTauriSecretStore(invoke) : undefined;
  const settings = secrets
    ? createSettingsService({
        secrets,
        ...(configStore ? { config: configStore } : {}),
        // 设置页与对话模型切换器都通过这里读取 /v1/models；之前漏接导致下拉永远为空。
        llmModels: () => omlx.listModels(),
        onConfigSaved,
      })
    : undefined;

  // 翻译：联网模式走公开翻译端点（Google 优先、MyMemory 兜底），AI 模式复用 oMLX 流式端点；
  // 桌面端在 AI 模式开始前校验 Key 是否已保存，未配置直接提示而不发请求。
  // 译文落盘到 translations/<note-id>/<lang>.md 与对齐映射（ADR 0032）：Tauri 走原子写盘，预览走内存。
  const translationStore = fs ? createTauriTranslationStore(fs) : createMemoryTranslationStore();
  const onlineTranslate = createOnlineTranslate(fetchOptions);
  const translateChat = createTranslateChat({
    baseUrl: endpoints.llmUrl,
    getBaseUrl: () => runtimeConfig.llmUrl,
    getModel: () => loadModelRouting().translate || runtimeConfig.llmModel,
    ...fetchOptions,
  });
  const translate = createTranslateService({
    online: onlineTranslate,
    chat: translateChat,
    store: translationStore,
    clock,
    ...(secrets ? { secrets } : {}),
  });

  // AI 写作：提示词包在 prompts/<id>.yaml，生成记录在 .touchstone/generations/；
  // 生成只返回差异提案，界面点「接受写入」才更新正文。
  const writing = createWritingService({
    packs: fs ? createTauriPromptPackStore(fs) : createMemoryPromptPackStore(),
    model: createOmlxWritingModel(omlx),
    generations: fs ? createTauriGenerationStore(fs) : createMemoryGenerationStore(),
    ...(secrets ? { secrets } : {}),
    routeModel: () => loadModelRouting().writing,
    promptContext,
  });
  const { image, speech, stt } = createMediaServices({
    isTauri,
    invoke,
    llmUrl: runtimeConfig.llmUrl,
    attachments,
    ...(configStore ? { config: configStore } : {}),
  });

  // 内置模块注册表（ADR 0035）：清单只校验注入的入口表，不加载外部脚本；设置页展示解析结果。
  const moduleRegistry = createModuleRegistry({
    manifests: BUILTIN_MODULE_MANIFESTS,
    entries: {
      'importer.markdown': () => markdownImporter,
      'importer.html': () => htmlImporter,
      'importer.epub': () => epubImporter,
      'importer.pdf': () => pdfImporter,
      'cleaner.clean': () => markdownCleaner,
      'translator.online': () => onlineTranslate,
      'translator.omlx': () => translateChat,
      'rag.provider': () => rag,
    },
  });

  // 设置与诊断（ADR 0035）：聚合三个服务健康（内置检索引擎或兼容旧桥 / oMLX / MinerU）、索引漂移、路径、
  // 日志位置与模块清单；数据库重建桌面端调 Rust `db_rebuild_from_markdown`，预览走内存计数。
  const diagnostics = createDiagnosticsService({
    workspacePath: workspaceRoot || '.',
    logsPath: workspaceRoot ? `${workspaceRoot}/.touchstone/jobs` : '.touchstone/jobs',
    rag: { health: () => rag.health() },
    ragLabel:
      ragEngine === 'external'
        ? 'RAG2 桥'
        : ragEngine === 'off'
          ? '检索（已关闭）'
          : '内置检索引擎',
    llm: { probe: () => omlx.probe() },
    ...(pdfEngines
      ? {
          mineru: {
            status: async () => {
              const status = await pdfEngines.ready;
              if (status.mode === 'builtin') {
                return { status: 'off' as const, detail: '未启用（使用内置解析器）' };
              }
              return status.mineruAvailable
                ? { status: 'ok' as const, detail: `MinerU 可用（${status.mode}）` }
                : {
                    status: 'warn' as const,
                    detail: `MinerU 不可用：${status.reason ?? '未探测到'}`,
                  };
            },
          },
        }
      : {}),
    database: fs
      ? createTauriDatabaseMaintenance(invoke)
      : createMemoryDatabaseMaintenance(repository),
    modules: moduleRegistry,
    clock,
  });

  // 项目全景（ADR 0035）：只读已发布知识 + 可选 oMLX 推断（带 note_id 引用、失败降级），
  // 快照落 projects/<id>/panorama.json 与 panorama.md；另存为笔记写 staging + 保真基线。
  const panorama = createPanoramaService({
    notes: repository,
    publishLog: publisher,
    store: fs ? createTauriPanoramaStore(fs) : createMemoryPanoramaStore(),
    model: createOmlxPanoramaModel(omlx),
    staging: importStore,
    baseline: cleaning,
    ids,
    clock,
  });

  // Tauri 的窗口拖放由运行时接管，HTML5 drop 收不到文件，只能在原生侧订阅。
  const fileDrop = fs ? createTauriFileDrop() : undefined;
  const picker = fs ? createTauriFilePicker() : undefined;

  return {
    endpoints,
    workspaceRoot,
    props: {
      store: workspace,
      staging,
      cleaning,
      jobs,
      fileDrop,
      picker,
      ask,
      knowledge,
      publish,
      translate,
      writing,
      diagnostics,
      panorama,
      ragAdmin,
      image,
      speech,
      stt,
      ...(settings ? { settings } : {}),
      onDragStart: isTauri ? startWindowDrag : undefined,
      onOpenExternal: isTauri
        ? (url: string) => {
            void createTauriExternalOpener(invoke)(url).catch(() => undefined);
          }
        : (url: string) => {
            globalThis.open?.(url, '_blank', 'noopener,noreferrer');
          },
      resolveAsset: (path) => assets.resolve(path),
      onAttachImage: async (file) =>
        attachments.save({
          name: file.name,
          mediaType: file.type,
          bytes: new Uint8Array(await file.arrayBuffer()),
        }),
    },
  };
}

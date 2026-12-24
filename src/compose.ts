import {
  createAnythingLlmPublisher,
  createBuiltinPdfEngine,
  createEpubImporter,
  createHtmlImporter,
  createImporterRegistry,
  createMarkdownCleaner,
  createMarkdownImporter,
  createMemoryGenerationStore,
  createMemoryImportStore,
  createMemoryJobQueue,
  createMemoryPromptPackStore,
  createMemoryNoteRepository,
  createMemoryPublishLock,
  createMemoryPublishStorage,
  createMemoryTranslationStore,
  createOmlxAdapter,
  createOmlxWritingModel,
  createOnlineTranslate,
  createPdfImporter,
  createRag2Adapter,
  createRagMaintenance,
  createTranslateChat,
  createTauriFileDrop,
  createTauriFilePicker,
  createTauriFileWatcher,
  createTauriFs,
  createTauriGenerationStore,
  createTauriHttpFetch,
  createTauriImportStore,
  createTauriJobQueue,
  createTauriNoteRepository,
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
import {
  createAssetResolver,
  createAskService,
  createAttachmentService,
  createCleanService,
  createImportService,
  createKnowledgeService,
  createNoteCitationLocator,
  createPublishPipeline,
  createSettingsService,
  createStagingService,
  createTranslateService,
  createWorkspaceStore,
  createWritingService,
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
  const builtinPdfEngine = createBuiltinPdfEngine(pdfImporter);
  // 引擎档位来自配置（pdf_engine），复用上面读到的 config，不再二次 invoke；读不到就保持 builtin。
  const pdfEngines = fs
    ? createTauriPdfEngines({ builtin: builtinPdfEngine, fs, invoke, config: appConfig })
    : null;
  void pdfEngines?.ready;
  const imports = createImportService({
    store: importStore,
    registry: createImporterRegistry([
      createMarkdownImporter({ readText: (path) => importStore.readText(path) }),
      createHtmlImporter({ readText: (path) => importStore.readText(path) }),
      createEpubImporter({ readBytes: (path) => importStore.readBytes(path) }),
      pdfImporter,
    ]),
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
    cleaner: createMarkdownCleaner(),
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

  // 问答与发布共用同一 RAG2 桥（8010 是生产端口，测试不得写入）；引用映射在发布链路之后组装。
  const rag = createRag2Adapter({ baseUrl: endpoints.ragUrl, ...fetchOptions });

  /**
   * 发布链路（唯一生产组装点）：锁 → 预检（/health + oMLX）→ 写入 → 重建 → 重载 → 校验。
   * - 锁：Tauri 侧独占创建 `.touchstone/locks/publish.lock`（Rust 写 PID），浏览器预览用内存锁。
   * - 存储：`custom-documents` 与 `publish-log` 在浏览器预览里只存在内存，不触碰生产目录。
   * - 重建：工作区发布目录 → `.touchstone/rag/chunks.jsonl`；脚本目录与解释器同样来自配置。
   */
  const RAG_TOOLS_DIR = endpoints.ragToolsDir;
  const RAG_PYTHON = endpoints.ragPython;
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
  const publisher = createAnythingLlmPublisher({ storage: publishStorage, clock });
  const maintenance = createRagMaintenance({
    // 浏览器预览没有外部进程：重建视为本地演示索引成功，真实重建只在 Tauri 走 run_job。
    runner: fs
      ? createTauriProgramRunner(invoke)
      : {
          run: async () => ({ exitCode: 0, stdout: 'browser-preview', stderr: '' }),
        },
    build: { command: RAG_PYTHON, args: [`${RAG_TOOLS_DIR}/index_build.py`] },
    bridge: {
      async health() {
        const health = await rag.health();
        return {
          chunks: health.chunks,
          drift: health.drift,
          chunksFileFp: health.chunks_file_fp,
          loadedFp: health.loaded_fp,
        };
      },
      async reload() {
        const result = await rag.reload();
        return { reloaded: result.ok, loadedFp: '' };
      },
      async docs() {
        return (await rag.docs()).map((title) => ({ title, chunks: 0 }));
      },
    },
  });
  const omlx = createOmlxAdapter({ baseUrl: endpoints.llmUrl, ...fetchOptions });
  const publish = createPublishPipeline({
    lock: fs ? createTauriPublishLock(invoke) : createMemoryPublishLock(),
    publisher,
    log: publisher,
    storage: publishStorage,
    maintenance,
    rebuild: {
      docsDir: workspaceRoot ? `${workspaceRoot}/custom-documents` : 'custom-documents',
      outFile: ragOutFile,
      manifestFile: `${ragOutFile}.manifest.json`,
      // `Prompt.md` 6.6：单次重建超时 180s。
      timeoutMs: 180_000,
    },
    llm: omlx,
  });

  // 问答：桥的 `/ask` 默认 SSE 流式；引用 doc 是发布标题，经 publish-log 的当前/历史标题反查笔记，
  // 查不到就是历史文档（只标注，不伪造回跳），版本提示用发布记录里冻结的 contentHash。
  const ask = createAskService({
    rag,
    notes: repository,
    locator: createNoteCitationLocator({ notes: repository, log: publisher }),
    clock,
  });

  const knowledge = createKnowledgeService({ source: rag });

  // 系统钥匙串只在桌面宿主可用（ADR 0030）：Key 只写入 Rust 侧，由 HTTP 出口注入 Bearer。
  const secrets = isTauri ? createTauriSecretStore(invoke) : undefined;
  const settings = secrets ? createSettingsService({ secrets }) : undefined;

  // 翻译：联网模式走公开翻译端点（Google 优先、MyMemory 兜底），AI 模式复用 oMLX 流式端点；
  // 桌面端在 AI 模式开始前校验 Key 是否已保存，未配置直接提示而不发请求。
  // 译文落盘到 translations/<note-id>/<lang>.md 与对齐映射（ADR 0032）：Tauri 走原子写盘，预览走内存。
  const translationStore = fs ? createTauriTranslationStore(fs) : createMemoryTranslationStore();
  const translate = createTranslateService({
    online: createOnlineTranslate(fetchOptions),
    chat: createTranslateChat({ baseUrl: endpoints.llmUrl, ...fetchOptions }),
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
      ...(settings ? { settings } : {}),
      onDragStart: isTauri ? startWindowDrag : undefined,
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

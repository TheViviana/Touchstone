import {
  createBrowserKeyValueStore,
  createKeyValueChatHistoryStore,
  createKeyValueConceptRecordStore,
  createMemoryNoteRepository,
  createTauriChatHistoryStore,
  createTauriConceptRecordStore,
  createTauriConfigStore,
  createEgressGuard,
  createTauriExternalOpener,
  createTauriFileDrop,
  createTauriFilePicker,
  createTauriFileWatcher,
  createTauriFs,
  createTauriHttpFetch,
  createTauriMemoryRecordStore,
  createTauriVerdictRecordStore,
  createKeyValueMemoryRecordStore,
  createKeyValueVerdictRecordStore,
  createMemoryConfigStore,
  createMemorySecretStore,
  createTauriNoteRepository,
  resolveServiceEndpoints,
  startWindowDrag,
} from '@adapters';
import type { AppConfigPayload, InvokeFn, ServiceEndpoints, ViteEndpointsEnv } from '@adapters';
import type { AppConfigValues } from '@ports';
import { buildPromptVariableValues } from '@kernel';
import {
  createAssistantStores,
  createChatPreferences,
  createConceptNotesService,
  createLocaleStore,
  createModelRouting,
  createNoteLifecycle,
  createWorkspaceStore,
} from '@services';
import type { NoteLifecycle } from '@services';
import type { AppProps } from '@ui';
import { buildAssistStack } from './compose-assist';
import { buildImportStack } from './compose-import';
import { buildRagStack } from './compose-rag';

/**
 * 组合根工厂的输入：宿主能力（是否 Tauri、invoke）、构建期环境变量与浏览器预览的
 * 内存源文件都由 `main.tsx` 或测试显式注入，工厂自身不读全局 `import.meta.env`/`window`。
 */
export interface ComposeDeps {
  isTauri: boolean;
  invoke: InvokeFn;
  env: ViteEndpointsEnv;
  memorySources?: Record<string, string>;
  /** 浏览器预览/E2E 可控开启内置工具循环（无 Tauri 配置存储时的测试入口）。 */
  memoryAgentTools?: boolean;
  /** 浏览器预览/E2E 可控开启内存设置（配置 + 凭据），供首次配置向导完成真实保存链路（T4 · E2）。 */
  memorySettings?: boolean;
}

export interface ComposedApp {
  props: AppProps;
  endpoints: ServiceEndpoints;
  workspaceRoot: string;
}

/**
 * 唯一生产装配点：桌面端走 Tauri 适配器与 Rust HTTP 桥，浏览器预览退回内存仓储与原生 fetch。
 * 装配按链路拆到 `compose-import` / `compose-rag` / `compose-assist`，本文件只负责顺序与共享状态：
 * 配置 → 仓储 → 导入 → 工作区 → 检索与发布 → 外围服务。
 * 抽成工厂后 `tests/wiring/compose.test.ts` 可直接覆盖两条装配分支，而不必只断言字符串。
 */
export async function composeApp(deps: ComposeDeps): Promise<ComposedApp> {
  const { isTauri, invoke, env, memorySources, memoryAgentTools, memorySettings } = deps;
  // 本机存储实例只在这里创建一次：资料库、对话偏好与模型路由共用同一后端，
  // 但各自是独立实例，测试与预览壳可以另建一套而互不覆盖（ADR 0049）。
  const keyValue = createBrowserKeyValueStore();
  const fs = isTauri ? createTauriFs(invoke) : null;
  // 长期回忆以工作区 `assistant/memories.json` 为真相（ADR 0054）：首次载入会迁移旧 KV 数据。
  const memoryRecords = fs
    ? createTauriMemoryRecordStore(fs)
    : createKeyValueMemoryRecordStore(keyValue);
  // 结论检验记录同样属于用户内容，落工作区 `.touchstone/verdicts/records.json`（ADR 0084）。
  const verdictRecordStore = fs
    ? createTauriVerdictRecordStore(fs)
    : createKeyValueVerdictRecordStore(keyValue);
  const locale = createLocaleStore(keyValue);
  const assistant = createAssistantStores(keyValue, {
    recordStore: memoryRecords,
    verdictRecordStore,
    locale: () => locale.get(),
  });
  const chatPreferences = createChatPreferences(keyValue);
  const modelRouting = createModelRouting(keyValue);
  const services = { assistant, chatPreferences, modelRouting, locale };
  const clock = { now: () => new Date().toISOString() };
  const ids = { next: (prefix: string) => `${prefix}-${crypto.randomUUID()}` };

  // 概念解释与对话历史都是用户内容（ADR 0048）：桌面端写工作区文件，
  // 浏览器预览退回 localStorage 键，保证刷新后仍在、旧版概念数据能就地迁移。
  const concepts = createConceptNotesService({
    store: fs ? createTauriConceptRecordStore(fs) : createKeyValueConceptRecordStore(keyValue),
    legacy: keyValue,
  });
  const chatHistory = fs
    ? createTauriChatHistoryStore(fs)
    : createKeyValueChatHistoryStore(keyValue);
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
  const resolvedEndpoints = resolveServiceEndpoints(appConfig, env);
  const endpoints = memoryAgentTools
    ? { ...resolvedEndpoints, agentTools: true }
    : resolvedEndpoints;
  // 只有真正读到配置（或浏览器预览无宿主）时才用配置刷新路由镜像；
  // Tauri 下 config_load 失败时不能拿默认空路由覆盖本机已保存的路由。
  if (!isTauri || appConfig !== null) modelRouting.applyFromConfig(endpoints);
  const configStore = isTauri ? createTauriConfigStore(invoke) : undefined;
  // 设置里保存后立即同步到运行态：模型地址、默认模型、模型路由都不需要重启。
  const runtimeConfig = {
    llmUrl: endpoints.llmUrl,
    llmModel: endpoints.llmModel,
    privacyRedact: endpoints.privacyRedact,
    assistantMemory: endpoints.assistantMemory,
    agentTools: endpoints.agentTools,
  };
  // SettingsService 回调拿到的是适配器换算后的 camelCase 值，不是 Rust 蛇形负载。
  const onConfigSaved = (saved: AppConfigValues): void => {
    if (saved.llmUrl.trim() !== '') runtimeConfig.llmUrl = saved.llmUrl.trim();
    runtimeConfig.llmModel = saved.llmModel.trim();
    runtimeConfig.privacyRedact = saved.privacyRedact;
    runtimeConfig.assistantMemory = saved.assistantMemory;
    runtimeConfig.agentTools = saved.agentTools;
    modelRouting.applyFromConfig(saved);
  };
  // 桌面端出网只走 Rust 受约束命令（ADR 0028）：WebView 不再直接 fetch，改 rag_url / llm_url 无需重建 CSP；
  // 浏览器预览没有宿主，保持 globalThis.fetch 回落。
  const bridgeFetch = isTauri ? createTauriHttpFetch({ invoke }) : undefined;
  // 本地隐私网关包在所有出网适配器最外层（ADR 0053）：不论 RAG/模型/AI 服务地址，统一受开关控制。
  const egressGuard = createEgressGuard({
    ...(bridgeFetch ? { fetch: bridgeFetch } : {}),
    enabled: () => runtimeConfig.privacyRedact,
  });
  const fetchOptions = { fetch: egressGuard.fetch };

  // 导入链路：staging 只读回读结果并守闸门；删除守卫与发布面板共读同一份 publish-log。
  const imports = buildImportStack({
    isTauri,
    invoke,
    fs,
    ...(memorySources ? { memorySources } : {}),
    appConfig,
    repository,
    clock,
    ids,
  });
  // 发布记录来源：工作区要先于检索链路建好，用一个可后置赋值的引用承接，
  // 避免闭包指向尚未初始化的 const（TDZ）；未装配完成时删除守卫按"读不到记录"拒绝删除。
  let publisher: Awaited<ReturnType<typeof buildRagStack>>['publisher'] | null = null;
  let noteLifecycle: NoteLifecycle | null = null;
  let withdrawPublished: ((noteId: string) => Promise<void>) | null = null;
  const workspace = createWorkspaceStore({
    repository,
    clock,
    ids,
    watcher,
    baseline: imports.cleaning,
    publishRecords: () => {
      if (!publisher) throw new Error('发布链路尚未装配，无法确认发布状态');
      return publisher.list();
    },
    lifecycle: () => noteLifecycle,
    withdraw: async (noteId) => {
      if (!withdrawPublished) throw new Error('发布链路尚未装配，无法撤回发布');
      await withdrawPublished(noteId);
    },
  });
  void workspace.load();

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

  const promptContext = () =>
    buildPromptVariableValues({
      userName: assistant.profileStore.get().name,
      workspace: workspaceRoot,
      noteTitle: workspace.getSnapshot().active?.title ?? '',
    });

  // 检索与发布链路（ADR 0045 / 0028）：内置引擎为默认档位，发布走锁 + 预检 + 重建 + 校验。
  const ragStack = await buildRagStack({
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
    locale: () => locale.get(),
    importStore: imports.importStore,
  });
  publisher = ragStack.publisher;
  // 向量召回复用检索链路的 oMLX 嵌入端口；开关实时读设置，嵌入失败自动回退关键词。
  assistant.memoryStore.configureRecall({
    mode: () => runtimeConfig.assistantMemory,
    embedding: ragStack.embedding,
  });
  await assistant.memoryStore.ready();
  await assistant.verdictRecords.ready();
  withdrawPublished = async (noteId) => {
    await ragStack.publish.withdraw(noteId);
  };
  // 删除清理需要发布器与导入存储同时就绪：放在 RAG 栈之后回填，避免循环依赖。
  noteLifecycle = createNoteLifecycle({
    repository,
    importStore: imports.importStore,
    concepts,
    verdictRecords: assistant.verdictRecords,
    publisher: ragStack.publisher,
    syncIndex: ragStack.syncIndex,
  });

  // 外围服务（ADR 0035 / 0036）：设置、翻译、写作、媒体、诊断与项目全景。
  const assist = buildAssistStack({
    isTauri,
    invoke,
    fs,
    workspaceRoot,
    clock,
    ids,
    runtimeConfig,
    fetchOptions,
    configStore,
    ...(memorySettings && !isTauri
      ? {
          previewSettings: {
            config: createMemoryConfigStore(),
            secrets: createMemorySecretStore(),
          },
        }
      : {}),
    repository,
    promptContext,
    onConfigSaved,
    imports,
    rag: ragStack,
    cleaning: imports.cleaning,
    modelRouting,
    privacyStats: () => egressGuard.stats(),
  });

  // Tauri 的窗口拖放由运行时接管，HTML5 drop 收不到文件，只能在原生侧订阅。
  const fileDrop = fs ? createTauriFileDrop() : undefined;
  const picker = fs ? createTauriFilePicker() : undefined;

  return {
    endpoints,
    workspaceRoot,
    props: {
      services,
      store: workspace,
      staging: imports.staging,
      cleaning: imports.cleaning,
      jobs: imports.jobs,
      fileDrop,
      picker,
      ask: ragStack.ask,
      knowledge: ragStack.knowledge,
      publish: ragStack.publish,
      translate: assist.translate,
      writing: assist.writing,
      diagnostics: assist.diagnostics,
      desktop: isTauri,
      panorama: assist.panorama,
      ragAdmin: ragStack.ragAdmin,
      image: assist.image,
      speech: assist.speech,
      stt: assist.stt,
      concepts,
      chatHistory,
      ...(assist.settings ? { settings: assist.settings } : {}),
      ...(assist.updater ? { updater: assist.updater } : {}),
      onDragStart: isTauri ? startWindowDrag : undefined,
      onOpenExternal: isTauri
        ? (url: string) => {
            void createTauriExternalOpener(invoke)(url).catch(() => undefined);
          }
        : (url: string) => {
            globalThis.open?.(url, '_blank', 'noopener,noreferrer');
          },
      resolveAsset: (path) => imports.assets.resolve(path),
      onAttachImage: async (file) =>
        imports.attachments.save({
          name: file.name,
          mediaType: file.type,
          bytes: new Uint8Array(await file.arrayBuffer()),
        }),
    },
  };
}

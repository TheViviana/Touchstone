import {
  createMemoryDatabaseMaintenance,
  createMemoryGenerationStore,
  createMemoryPanoramaStore,
  createMemoryPromptPackStore,
  createMemoryTranslationStore,
  createOmlxPanoramaModel,
  createOmlxWritingModel,
  createOnlineTranslate,
  createTauriDatabaseBackups,
  createTauriDatabaseMaintenance,
  createTauriDbRecovery,
  createTauriDiagnosticsExport,
  createTauriIntegrityCheck,
  createTauriTrash,
  createTauriGenerationStore,
  createTauriPanoramaStore,
  createTauriPromptPackStore,
  createTauriSecretStore,
  createTauriTranslationStore,
  createTauriUpdater,
  createTranslateChat,
} from '@adapters';
import type { FetchLike, FsPort, InvokeFn } from '@adapters';
import type {
  AppConfigStore,
  AppConfigValues,
  Clock,
  IdGenerator,
  NoteRepository,
  SecretStore,
} from '@ports';
import { translate as translateText } from '@kernel';
import type { Locale, PrivacyStats, PromptVariableValues } from '@kernel';
import {
  BUILTIN_MODULE_MANIFESTS,
  createDiagnosticsService,
  createModuleRegistry,
  createPanoramaService,
  createSettingsService,
  createTranslateService,
  createUpdaterService,
  createWritingService,
} from '@services';
import type { CleanService, ModelRoutingStore } from '@services';
import { readStartupUpdateCheck } from './ui/settings/prefs';
import { createMediaServices } from './compose-media';
import type { buildImportStack } from './compose-import';
import type { buildRagStack } from './compose-rag';

type ImportStack = ReturnType<typeof buildImportStack>;
type RagStack = Awaited<ReturnType<typeof buildRagStack>>;

/** 外围服务：设置、翻译、写作、图片/语音/听写、诊断与项目全景。 */
export interface AssistStackInput {
  isTauri: boolean;
  invoke: InvokeFn;
  fs: FsPort | null;
  workspaceRoot: string;
  clock: Clock;
  ids: IdGenerator;
  runtimeConfig: { llmUrl: string; llmModel: string };
  fetchOptions: { fetch?: FetchLike };
  configStore: AppConfigStore | undefined;
  /** 浏览器预览显式开启 memorySettings 时的内存设置存储（T4 · E2）；默认不注入。 */
  previewSettings?: { config: AppConfigStore; secrets: SecretStore };
  repository: NoteRepository;
  promptContext: () => PromptVariableValues;
  onConfigSaved: (saved: AppConfigValues) => void;
  imports: ImportStack;
  rag: RagStack;
  cleaning: CleanService;
  /** 模型路由由组合根注入：翻译与写作各自取自己的路由模型。 */
  modelRouting: ModelRoutingStore;
  /** 本地隐私网关统计（ADR 0053）；未注入时诊断不显示该行。 */
  privacyStats?: () => PrivacyStats;
}

/**
 * 设置与诊断（ADR 0035）：聚合三个服务健康（内置检索引擎或兼容旧桥 / oMLX / MinerU）、索引漂移、路径、
 * 日志位置与模块清单；数据库重建桌面端调 Rust `db_rebuild_from_markdown`，预览走内存计数。
 * 翻译、写作与媒体生成同属「外围能力」，缺 Key 只降级对应入口，不影响阅读与发布。
 */
export function buildAssistStack(input: AssistStackInput) {
  const {
    isTauri,
    invoke,
    fs,
    workspaceRoot,
    clock,
    ids,
    runtimeConfig,
    fetchOptions,
    configStore,
    repository,
    promptContext,
    onConfigSaved,
    imports,
    rag,
    cleaning,
    modelRouting,
  } = input;
  const { omlx, publisher, ragEngine } = input.rag;

  // 本地凭据存储只在桌面宿主可用（ADR 0036）：Key 只写入 Rust 侧，由 HTTP 出口注入 Bearer；
  // 浏览器预览仅在显式开启 memorySettings 时注入内存实现（E2E 首次配置向导走真实保存链路）。
  const secrets = isTauri ? createTauriSecretStore(invoke) : input.previewSettings?.secrets;
  const resolvedConfigStore = configStore ?? input.previewSettings?.config;
  const settings = secrets
    ? createSettingsService({
        secrets,
        ...(resolvedConfigStore ? { config: resolvedConfigStore } : {}),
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
    baseUrl: runtimeConfig.llmUrl,
    getBaseUrl: () => runtimeConfig.llmUrl,
    getModel: () => modelRouting.load().translate || runtimeConfig.llmModel,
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
    routeModel: () => modelRouting.load().writing,
    promptContext,
  });
  const { image, speech, stt } = createMediaServices({
    isTauri,
    invoke,
    llmUrl: runtimeConfig.llmUrl,
    attachments: imports.attachments,
    ...(resolvedConfigStore ? { config: resolvedConfigStore } : {}),
  });

  // 内置模块注册表（ADR 0035）：清单只校验注入的入口表，不加载外部脚本；设置页展示解析结果。
  const moduleRegistry = createModuleRegistry({
    manifests: BUILTIN_MODULE_MANIFESTS,
    entries: {
      'importer.markdown': () => imports.markdownImporter,
      'importer.html': () => imports.htmlImporter,
      'importer.epub': () => imports.epubImporter,
      'importer.pdf': () => imports.pdfImporter,
      'cleaner.clean': () => imports.markdownCleaner,
      'translator.online': () => onlineTranslate,
      'translator.omlx': () => translateChat,
      'rag.provider': () => rag.rag,
    },
  });

  const diagnostics = createDiagnosticsService({
    workspacePath: workspaceRoot || '.',
    logsPath: workspaceRoot ? `${workspaceRoot}/.touchstone/jobs` : '.touchstone/jobs',
    rag: { health: () => rag.rag.health() },
    ragLabel: (locale: Locale) =>
      ragEngine === 'external'
        ? translateText(locale, 'settings.diagnostics.service.rag.nameExternal')
        : ragEngine === 'off'
          ? translateText(locale, 'settings.diagnostics.service.rag.nameOff')
          : translateText(locale, 'settings.diagnostics.service.rag.name'),
    llm: { probe: () => omlx.probe() },
    ...(imports.pdfEngines
      ? {
          mineru: {
            status: async (locale: Locale = 'zh-Hans') => {
              const status = await imports.pdfEngines!.ready;
              if (status.mode === 'builtin') {
                return {
                  status: 'off' as const,
                  detail: translateText(locale, 'settings.diagnostics.service.mineru.builtin'),
                };
              }
              return status.mineruAvailable
                ? {
                    status: 'ok' as const,
                    detail: translateText(locale, 'settings.diagnostics.service.mineru.available', {
                      info: `${status.mode}${status.mineruVersion ? ` · v${status.mineruVersion}` : ''}`,
                    }),
                  }
                : {
                    status: 'warn' as const,
                    detail: translateText(
                      locale,
                      'settings.diagnostics.service.mineru.unavailable',
                      {
                        reason:
                          status.reason ??
                          translateText(
                            locale,
                            'settings.diagnostics.service.mineru.reasonUnknown',
                          ),
                      },
                    ),
                  };
            },
          },
        }
      : {}),
    database: fs
      ? createTauriDatabaseMaintenance(invoke)
      : createMemoryDatabaseMaintenance(repository),
    ...(fs
      ? {
          exporter: createTauriDiagnosticsExport(invoke),
          integrity: createTauriIntegrityCheck(invoke),
          trash: createTauriTrash(invoke),
          dbBackups: createTauriDatabaseBackups(invoke),
          dbRecovery: createTauriDbRecovery(invoke),
        }
      : {}),
    modules: moduleRegistry,
    clock,
    ...(input.privacyStats ? { privacyStats: input.privacyStats } : {}),
  });

  // 应用更新（ADR 0075）：桌面端经 Rust updater 命令；启动检查偏好由界面 prefs.ts 唯一持有，默认关。
  const updater = isTauri
    ? createUpdaterService({
        port: createTauriUpdater(invoke),
        startupCheck: { get: () => readStartupUpdateCheck() },
      })
    : undefined;

  // 项目全景（ADR 0035）：只读已发布知识 + 可选 oMLX 推断（带 note_id 引用、失败降级），
  // 快照落 projects/<id>/panorama.json 与 panorama.md；另存为笔记写 staging + 保真基线。
  const panorama = createPanoramaService({
    notes: repository,
    publishLog: publisher,
    store: fs ? createTauriPanoramaStore(fs) : createMemoryPanoramaStore(),
    model: createOmlxPanoramaModel(omlx),
    staging: imports.importStore,
    baseline: cleaning,
    ids,
    clock,
  });

  return {
    secrets,
    settings,
    translate,
    writing,
    image,
    speech,
    stt,
    diagnostics,
    panorama,
    updater,
  };
}

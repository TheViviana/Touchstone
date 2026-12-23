import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import {
  createAnythingLlmPublisher,
  createBuiltinPdfEngine,
  createEpubImporter,
  createHtmlImporter,
  createImporterRegistry,
  createMarkdownImporter,
  createMemoryImportStore,
  createMemoryJobQueue,
  createMemoryNoteRepository,
  createMemoryPublishLock,
  createMemoryPublishStorage,
  createOmlxAdapter,
  createOnlineTranslate,
  createPdfImporter,
  createRag2Adapter,
  createRagMaintenance,
  createTranslateChat,
  createTauriFileDrop,
  createTauriFilePicker,
  createTauriFileWatcher,
  createTauriFs,
  createTauriImportStore,
  createTauriJobQueue,
  createTauriNoteRepository,
  createTauriPdfEngines,
  createTauriProgramRunner,
  createTauriPublishLock,
  createTauriPublishStorage,
  resolveServiceEndpoints,
  startWindowDrag,
} from '@adapters';
import type { AppConfigPayload } from '@adapters';
import {
  createAssetResolver,
  createAskService,
  createAttachmentService,
  createCleanService,
  createImportService,
  createNoteCitationLocator,
  createPublishPipeline,
  createStagingService,
  createTranslateService,
  createWorkspaceStore,
} from '@services';
import { App } from '@ui';
import './styles/tokens.css';
import './styles/app.css';

const root = document.getElementById('root');
if (!root) throw new Error('缺少 #root 容器');

// 滚动条默认透明，滚动时短暂浮现：卡片内滚动区各自滚动，不常驻轨道。
let scrollTimer: number | undefined;
document.addEventListener(
  'scroll',
  () => {
    document.documentElement.dataset.scrolling = 'true';
    window.clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(() => {
      delete document.documentElement.dataset.scrolling;
    }, 700);
  },
  true,
);

const clock = { now: () => new Date().toISOString() };
const ids = { next: (prefix: string) => `${prefix}-${crypto.randomUUID()}` };
const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

// 平台标记：macOS 的交通灯画在 Overlay 标题栏上，顶栏卡需要让出 72px。只做标记，不做能力判断。
document.documentElement.dataset.os = navigator.userAgent.includes('Mac') ? 'mac' : 'other';

const fs = isTauri ? createTauriFs() : null;
const repository = fs
  ? createTauriNoteRepository({ fs, clock })
  : createMemoryNoteRepository([], clock);
const watcher = fs ? createTauriFileWatcher({ fs }) : undefined;

// 服务地址由配置驱动：Tauri 分支启动时读一次 config_load（config.toml + TOUCHSTONE_* 环境变量），
// 浏览器预览没有宿主，只用 Vite 变量与审计前的旧默认值；anythingllm_url 暂无消费方，不在此解析。
const appConfig = isTauri ? await invoke<AppConfigPayload>('config_load').catch(() => null) : null;
const endpoints = resolveServiceEndpoints(appConfig, import.meta.env);

// 浏览器预览用内存源文件驱动导入（E2E 假宿主通过窗口全局注入），不读真实文件系统。
interface SourceWindow {
  __TOUCHSTONE_SOURCES__?: Record<string, string>;
}
const memorySources = (window as unknown as SourceWindow).__TOUCHSTONE_SOURCES__;

// 导入链路：原件留存 → 导入器 → 覆盖报告 → 暂存；staging 只读回读结果并守闸门。
// 任务记录写 state.db 与 .touchstone/jobs/*.jsonl，界面只读最近若干条。
const importStore = fs
  ? createTauriImportStore({ fs })
  : createMemoryImportStore(memorySources ? { sources: memorySources } : {});
const jobs = fs ? createTauriJobQueue() : createMemoryJobQueue({ clock, ids });
const pdfImporter = createPdfImporter({ readBytes: (path) => importStore.readBytes(path) });
const builtinPdfEngine = createBuiltinPdfEngine(pdfImporter);
// 引擎档位来自配置（pdf_engine），复用上面读到的 config，不再二次 invoke；读不到就保持 builtin。
const pdfEngines = fs
  ? createTauriPdfEngines({ builtin: builtinPdfEngine, fs, config: appConfig })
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
const staging = createStagingService({ imports, importStore, repository, clock });
// 手写链路：新建时记录保真基线，进入审核前由用户核对。
const cleaning = createCleanService({ importStore, repository, clock });

// 阅读区图片与附件：图片走 object URL 缓存，粘贴图片落到 attachments/<sha256>。
const assets = createAssetResolver({ readBytes: (path) => importStore.readBytes(path) });
const attachments = createAttachmentService({ store: importStore });

const workspace = createWorkspaceStore({ repository, clock, ids, watcher, baseline: cleaning });
void workspace.load();

// 问答与发布共用同一 RAG2 桥（8010 是生产端口，测试不得写入）；引用映射在发布链路之后组装。
const rag = createRag2Adapter({ baseUrl: endpoints.ragUrl });

/**
 * 发布链路（唯一生产组装点）：锁 → 预检（/health + oMLX）→ 写入 → 重建 → 重载 → 校验。
 * - 锁：Tauri 侧独占创建 `.touchstone/locks/publish.lock`（Rust 写 PID），浏览器预览用内存锁。
 * - 存储：`custom-documents` 与 `publish-log` 在浏览器预览里只存在内存，不触碰生产目录。
 * - 重建：工作区发布目录 → `.touchstone/rag/chunks.jsonl`；脚本目录与解释器同样来自配置。
 */
const RAG_TOOLS_DIR = endpoints.ragToolsDir;
const RAG_PYTHON = endpoints.ragPython;
const workspaceRoot = isTauri ? await invoke<string>('workspace_resolve').catch(() => '') : '';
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
    ? createTauriProgramRunner()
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
const publish = createPublishPipeline({
  lock: fs ? createTauriPublishLock() : createMemoryPublishLock(),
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
  llm: createOmlxAdapter({ baseUrl: endpoints.llmUrl }),
});

// 问答：桥的 `/ask` 默认 SSE 流式；引用 doc 是发布标题，经 publish-log 的当前/历史标题反查笔记，
// 查不到就是历史文档（只标注，不伪造回跳），版本提示用发布记录里冻结的 contentHash。
const ask = createAskService({
  rag,
  notes: repository,
  locator: createNoteCitationLocator({ notes: repository, log: publisher }),
  clock,
});

// 翻译：联网模式走公开翻译端点（Google 优先、MyMemory 兜底），AI 模式复用 oMLX 流式端点。
const translate = createTranslateService({
  online: createOnlineTranslate(),
  chat: createTranslateChat({ baseUrl: endpoints.llmUrl }),
});

// Tauri 的窗口拖放由运行时接管，HTML5 drop 收不到文件，只能在原生侧订阅。
const fileDrop = fs ? createTauriFileDrop() : undefined;
const picker = fs ? createTauriFilePicker() : undefined;

// 系统标题栏隐藏后，顶栏拖拽区按下时调原生 startDragging；浏览器预览没有窗口可拖。

createRoot(root).render(
  <StrictMode>
    <App
      store={workspace}
      staging={staging}
      cleaning={cleaning}
      jobs={jobs}
      fileDrop={fileDrop}
      picker={picker}
      ask={ask}
      publish={publish}
      translate={translate}
      onDragStart={isTauri ? startWindowDrag : undefined}
      resolveAsset={(path) => assets.resolve(path)}
      onAttachImage={async (file) =>
        attachments.save({
          name: file.name,
          mediaType: file.type,
          bytes: new Uint8Array(await file.arrayBuffer()),
        })
      }
    />
  </StrictMode>,
);

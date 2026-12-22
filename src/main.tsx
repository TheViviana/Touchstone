import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  createBuiltinPdfEngine,
  createEpubImporter,
  createHtmlImporter,
  createImporterRegistry,
  createMarkdownImporter,
  createMemoryImportStore,
  createMemoryJobQueue,
  createMemoryNoteRepository,
  createPdfImporter,
  createRag2Adapter,
  createTauriFileDrop,
  createTauriFileWatcher,
  createTauriFs,
  createTauriImportStore,
  createTauriJobQueue,
  createTauriNoteRepository,
  createTauriPdfEngines,
  startWindowDrag,
} from '@adapters';
import {
  createAssetResolver,
  createAskService,
  createAttachmentService,
  createCleanService,
  createImportService,
  createStagingService,
  createWindowService,
  createWorkspaceStore,
} from '@services';
import { createPublishIdentity } from '@kernel';
import { App } from '@ui';
import './styles/tokens.css';
import './styles/app.css';

const root = document.getElementById('root');
if (!root) throw new Error('缺少 #root 容器');

const windowService = createWindowService({ startDragging: startWindowDrag });
const clock = { now: () => new Date().toISOString() };
const ids = { next: (prefix: string) => `${prefix}-${crypto.randomUUID()}` };
const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const fs = isTauri ? createTauriFs() : null;
const repository = fs
  ? createTauriNoteRepository({ fs, clock })
  : createMemoryNoteRepository([], clock);
const watcher = fs ? createTauriFileWatcher({ fs }) : undefined;

// 导入链路：原件留存 → 导入器 → 覆盖报告 → 暂存；staging 只读回读结果并守闸门。
// 任务记录写 state.db 与 .touchstone/jobs/*.jsonl，界面只读最近若干条。
const importStore = fs ? createTauriImportStore({ fs }) : createMemoryImportStore();
const jobs = fs ? createTauriJobQueue() : createMemoryJobQueue({ clock, ids });
const pdfImporter = createPdfImporter({ readBytes: (path) => importStore.readBytes(path) });
const builtinPdfEngine = createBuiltinPdfEngine(pdfImporter);
// 引擎档位来自配置（pdf_engine），启动时异步读入；读不到就保持 builtin。
const pdfEngines = fs ? createTauriPdfEngines({ builtin: builtinPdfEngine, fs }) : null;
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

// 问答：RAG2 桥给答案与引用；引用 doc 是发布标题，按发布身份反查笔记，
// 查不到就是历史文档（只标注，不伪造回跳）。8010 是生产端口，测试不得写入。
const rag = createRag2Adapter({ baseUrl: 'http://127.0.0.1:8010' });
const ask = createAskService({
  rag,
  notes: repository,
  locator: {
    async locate(publishedTitle) {
      for (const meta of await repository.list()) {
        const note = await repository.read(meta.id);
        if (createPublishIdentity(note).publishedTitle === publishedTitle) {
          return { noteId: note.id, contentHash: note.rag.contentHash };
        }
      }
      return null;
    },
  },
  clock,
});

// Tauri 的窗口拖放由运行时接管，HTML5 drop 收不到文件，只能在原生侧订阅。
const fileDrop = fs ? createTauriFileDrop() : undefined;

createRoot(root).render(
  <StrictMode>
    <App
      store={workspace}
      onDragStart={windowService.startDragging}
      staging={staging}
      cleaning={cleaning}
      jobs={jobs}
      fileDrop={fileDrop}
      ask={ask}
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

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  createMemoryNoteRepository,
  createTauriFileWatcher,
  createTauriFs,
  createTauriNoteRepository,
  startWindowDrag,
} from '@adapters';
import { createWindowService, createWorkspaceStore } from '@services';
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

const workspace = createWorkspaceStore({ repository, clock, ids, watcher });
void workspace.load();

createRoot(root).render(
  <StrictMode>
    <App store={workspace} onDragStart={windowService.startDragging} />
  </StrictMode>,
);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  createMemoryNoteRepository,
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

const repository = isTauri
  ? createTauriNoteRepository({ fs: createTauriFs(), clock })
  : createMemoryNoteRepository([], clock);

const workspace = createWorkspaceStore({ repository, clock, ids });
void workspace.load();

createRoot(root).render(
  <StrictMode>
    <App store={workspace} onDragStart={windowService.startDragging} />
  </StrictMode>,
);

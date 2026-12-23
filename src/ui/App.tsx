import { useState } from 'react';
import type { AskService } from '@services';
import { createChatSessionStore } from '@services';
import { ChatView } from './chat/ChatView';
import { navigate, useAppRoute } from './router';
import { LeftNav } from './shell/LeftNav';
import { TitleBar } from './shell/TitleBar';
import { useTheme } from './shell/useTheme';
import { WorkspaceView, type WorkspaceViewProps } from './WorkspaceView';

export interface AppProps extends WorkspaceViewProps {
  /** 标题栏拖拽：Tauri 走原生 startDragging，浏览器留空。 */
  onDragStart?: () => Promise<void>;
  /** 组合根注入的问答服务；未注入时对话视图显示未接入提示。 */
  ask?: AskService;
}

const chatClock = { now: () => new Date().toISOString() };
const chatIds = { next: (prefix: string) => `${prefix}-${crypto.randomUUID()}` };

/**
 * 应用壳（P0）：标题栏 + 左侧导航 + 路由视图；不引入路由依赖，刷新由 hash 保持。
 * 本轮开放工作台与对话，知识库给占位说明（P3 接入）。
 */
export function App({ store, ask, onDragStart, ...workspaceProps }: AppProps) {
  const route = useAppRoute();
  const [theme, toggleTheme] = useTheme();
  const [notice, setNotice] = useState('');
  const [sessions] = useState(() => createChatSessionStore({ clock: chatClock, ids: chatIds }));

  return (
    <div className="app-shell">
      <TitleBar
        status="M3 · 发布与流式问答"
        onDragStart={onDragStart}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
      <div className="app-body">
        <LeftNav route={route} />
        {route === 'chat' && ask ? (
          <ChatView
            ask={ask}
            sessions={sessions}
            onNotice={setNotice}
            onOpenNote={(id) => {
              void store.open(id).then(() => {
                navigate('workspace');
                setNotice('');
              });
            }}
          />
        ) : route === 'chat' ? (
          <section className="route-placeholder" aria-label="对话">
            <p className="empty-hint">问答服务未接入：无法连接 RAG 桥。</p>
          </section>
        ) : route === 'knowledge' ? (
          <section className="route-placeholder" aria-label="知识库">
            <p className="empty-hint">
              发布记录与索引健康将在下一阶段开放；当前可在工作台的笔记详情发布或撤回。
            </p>
          </section>
        ) : (
          <WorkspaceView {...workspaceProps} store={store} />
        )}
      </div>
      {route === 'chat' && (
        <footer className="app-statusbar">
          <span>对话 · 已发布知识库</span>
          <span>{notice || '答案与引用来自 RAG 桥'}</span>
        </footer>
      )}
    </div>
  );
}

export default App;

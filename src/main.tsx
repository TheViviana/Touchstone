import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { composeApp } from './compose';
import { App, AppErrorBoundary, CrashFallback } from '@ui';
import './styles/tokens.css';
import './styles/app.css';
import './styles/features/app-fallback.css';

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

const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

// 平台标记：macOS 的交通灯画在 Overlay 标题栏上，顶栏卡需要让出 72px。只做标记，不做能力判断。
document.documentElement.dataset.os = navigator.userAgent.includes('Mac') ? 'mac' : 'other';

// 浏览器预览用内存源文件驱动导入（E2E 假宿主通过窗口全局注入），不读真实文件系统。
interface SourceWindow {
  __TOUCHSTONE_SOURCES__?: Record<string, string>;
  __TOUCHSTONE_AGENT_TOOLS__?: boolean;
  __TOUCHSTONE_MEMORY_SETTINGS__?: boolean;
}
const memorySources = (window as unknown as SourceWindow).__TOUCHSTONE_SOURCES__;
const memoryAgentTools = (window as unknown as SourceWindow).__TOUCHSTONE_AGENT_TOOLS__ === true;
const memorySettings = (window as unknown as SourceWindow).__TOUCHSTONE_MEMORY_SETTINGS__ === true;

// 组合根只负责宿主探测与挂载；装配细节全部在 compose.ts，由测试直接调用工厂覆盖两条分支。
// 诊断导出仅桌面端可用：浏览器预览无宿主，不传则降级 UI 不展示导出入口。
const onExportDiagnostics = isTauri
  ? (): void => {
      void invoke('diagnostics_export').catch(() => undefined);
    }
  : undefined;

try {
  const composed = await composeApp({
    isTauri,
    invoke,
    env: import.meta.env,
    memorySources,
    memoryAgentTools,
    memorySettings,
  });

  createRoot(root).render(
    <StrictMode>
      <AppErrorBoundary onExportDiagnostics={onExportDiagnostics}>
        <App {...composed.props} />
      </AppErrorBoundary>
    </StrictMode>,
  );
} catch (error) {
  console.error('[main] 应用装配失败：', error);
  createRoot(root).render(
    <CrashFallback
      error={error instanceof Error ? error : new Error(String(error))}
      onExportDiagnostics={onExportDiagnostics}
    />,
  );
}

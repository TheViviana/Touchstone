import { useSyncExternalStore } from 'react';

/** 一级视图：与 `Prompt.md` 9.7 的三视图一致。 */
export type AppRoute = 'workspace' | 'chat' | 'knowledge';

const ROUTES: readonly AppRoute[] = ['workspace', 'chat', 'knowledge'];

/** 解析 hash；未知值一律回工作台，避免脏链接把界面留在空白页。 */
export function parseRoute(hash: string): AppRoute {
  const value = hash.replace(/^#\/?/, '').split('?')[0] ?? '';
  return ROUTES.find((route) => route === value) ?? 'workspace';
}

export function routeHash(route: AppRoute): string {
  return `#/${route}`;
}

/** 切视图只改 hash，保留浏览器历史与刷新落点。 */
export function navigate(route: AppRoute): void {
  const next = routeHash(route);
  if (window.location.hash !== next) window.location.hash = next;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function getSnapshot(): string {
  return window.location.hash;
}

/** 订阅 hash 变化；不引入路由依赖（运行时只允许 react/react-dom）。 */
export function useAppRoute(): AppRoute {
  return parseRoute(useSyncExternalStore(subscribe, getSnapshot, getSnapshot));
}

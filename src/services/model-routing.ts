import { readRawValue, writeRawValue } from './local-store';

/**
 * 模型路由（ADR 0046）：对话 / 写作 / 翻译各自可选模型，留空跟随默认模型。
 * 配置真源在 config.toml 的 route_*_model；界面保存后由设置服务同步到本运行时存储，
 * 服务层同步读取，切换后无需重启即可生效。
 */
export type ModelRouteTask = 'chat' | 'writing' | 'translate';

export interface ModelRouting {
  chat: string;
  writing: string;
  translate: string;
}

const KEY = 'touchstone.model.routing';

const EMPTY: ModelRouting = { chat: '', writing: '', translate: '' };

function normalize(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function loadModelRouting(): ModelRouting {
  try {
    const raw = readRawValue(KEY);
    if (!raw) return { ...EMPTY };
    const parsed = JSON.parse(raw) as Partial<ModelRouting> | null;
    return {
      chat: normalize(parsed?.chat),
      writing: normalize(parsed?.writing),
      translate: normalize(parsed?.translate),
    };
  } catch {
    return { ...EMPTY };
  }
}

export function saveModelRouting(next: Partial<ModelRouting>): ModelRouting {
  const previous = loadModelRouting();
  const merged: ModelRouting = {
    chat: next.chat === undefined ? previous.chat : normalize(next.chat),
    writing: next.writing === undefined ? previous.writing : normalize(next.writing),
    translate: next.translate === undefined ? previous.translate : normalize(next.translate),
  };
  try {
    writeRawValue(KEY, JSON.stringify(merged));
  } catch {
    // 隐私模式等场景写不进存储时保持内存态（本次会话仍生效）。
  }
  return merged;
}

/** 路由模型优先，未配置时回退默认模型（可能为空串，由底层自动选择）。 */
export function effectiveModel(task: ModelRouteTask, fallback: string): string {
  const routed = loadModelRouting()[task];
  return routed !== '' ? routed : fallback.trim();
}

export function applyRoutingFromConfig(config: {
  routeChatModel?: string;
  routeWritingModel?: string;
  routeTranslateModel?: string;
}): ModelRouting {
  return saveModelRouting({
    chat: config.routeChatModel ?? '',
    writing: config.routeWritingModel ?? '',
    translate: config.routeTranslateModel ?? '',
  });
}

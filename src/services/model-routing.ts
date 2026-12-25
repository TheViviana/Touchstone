import type { KeyValueStore } from '@ports';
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

export interface ModelRoutingStore {
  load(): ModelRouting;
  save(next: Partial<ModelRouting>): ModelRouting;
  /** 路由模型优先，未配置时回退默认模型（可能为空串，由底层自动选择）。 */
  effective(task: ModelRouteTask, fallback: string): string;
  applyFromConfig(config: {
    routeChatModel?: string;
    routeWritingModel?: string;
    routeTranslateModel?: string;
  }): ModelRouting;
}

export function createModelRouting(backend: KeyValueStore): ModelRoutingStore {
  // 写盘失败（隐私模式/配额满）时的会话内真源；写盘成功或从配置刷新成功后清空，回落到存储。
  let session: ModelRouting | null = null;

  function readStored(): ModelRouting {
    try {
      const raw = readRawValue(backend, KEY);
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

  const store: ModelRoutingStore = {
    load(): ModelRouting {
      return { ...(session ?? readStored()) };
    },
    save(next: Partial<ModelRouting>): ModelRouting {
      const previous = store.load();
      const merged: ModelRouting = {
        chat: next.chat === undefined ? previous.chat : normalize(next.chat),
        writing: next.writing === undefined ? previous.writing : normalize(next.writing),
        translate: next.translate === undefined ? previous.translate : normalize(next.translate),
      };
      if (writeRawValue(backend, KEY, JSON.stringify(merged))) {
        session = null;
      } else {
        // 隐私模式等场景写不进存储时保持内存态（本次会话仍生效），写盘恢复后回到存储真源。
        session = { ...merged };
      }
      return merged;
    },
    effective(task: ModelRouteTask, fallback: string): string {
      const routed = store.load()[task];
      return routed !== '' ? routed : fallback.trim();
    },
    applyFromConfig(config): ModelRouting {
      return store.save({
        chat: config.routeChatModel ?? '',
        writing: config.routeWritingModel ?? '',
        translate: config.routeTranslateModel ?? '',
      });
    },
  };
  return store;
}

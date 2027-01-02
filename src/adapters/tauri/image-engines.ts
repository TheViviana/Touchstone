import type { ImageEngineMode, ImageEngineSelection, ImageParseEngine } from '@ports';
import type { AppConfigPayload } from './app-config';
import { normalizePdfEngineMode } from './pdf-engines';

export interface ImageEngineStatus {
  mode: ImageEngineMode;
  mineruAvailable: boolean;
  reason?: string;
}

export interface ImageEngineBootstrap {
  selection: ImageEngineSelection;
  /** 读完配置后完成；读不到配置就停在 builtin。 */
  ready: Promise<ImageEngineStatus>;
}

/**
 * 图片引擎装配：`image_engine` 枚举外一律回 builtin；`mineru` 图片通道在 B5 接入，
 * 当前没有外部实现时由服务层按三档规则报错或回退并写 warning。
 */
export function createTauriImageEngines(options: {
  builtin: ImageParseEngine;
  /** 组合根已读过的配置（`null` 表示读取失败）。 */
  config?: AppConfigPayload | null;
  mineru?: ImageParseEngine;
}): ImageEngineBootstrap {
  let mode: ImageEngineMode = 'builtin';
  const selection: ImageEngineSelection = {
    get mode() {
      return mode;
    },
    builtin: options.builtin,
    ...(options.mineru ? { mineru: options.mineru } : {}),
  };

  const ready = (async (): Promise<ImageEngineStatus> => {
    await Promise.resolve();
    const config = options.config ?? {};
    mode = normalizePdfEngineMode(config.image_engine);
    return { mode, mineruAvailable: false };
  })();

  return { selection, ready };
}

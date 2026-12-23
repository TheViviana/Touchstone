import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { toTouchstoneError } from '@kernel';
import type { PdfEngineMode, PdfEngineSelection, PdfParseEngine } from '@ports';
import { createMineruPdfEngine } from '../importers/mineru/client';
import type { AppConfigPayload } from './app-config';
import { createTauriMineruIo, createTauriMineruProbe, createTauriMineruRunner } from './mineru';
import type { FsPort, InvokeFn } from './fs';

export interface PdfEngineStatus {
  mode: PdfEngineMode;
  mineruAvailable: boolean;
  reason?: string;
}

export interface PdfEngineBootstrap {
  selection: PdfEngineSelection;
  /** 读完配置并探测外部引擎后完成；读不到配置就停在 builtin。 */
  ready: Promise<PdfEngineStatus>;
}

/** 枚举外的一律回 builtin：配置写错不能变成"偷偷用外部引擎"。 */
export function normalizePdfEngineMode(value: unknown): PdfEngineMode {
  return value === 'mineru' || value === 'auto' ? value : 'builtin';
}

/**
 * 应用内 PDF 引擎装配：配置异步读入，读到之前 `mode` 保持 builtin；
 * `auto`/`mineru` 只决定是否用外部引擎，内置引擎永远保留作兜底。
 */
export function createTauriPdfEngines(options: {
  builtin: PdfParseEngine;
  fs: FsPort;
  invoke?: InvokeFn;
  /** 组合根已读过的配置（`null` 表示读取失败）；给了就不再额外 invoke 一次。 */
  config?: AppConfigPayload | null;
}): PdfEngineBootstrap {
  const invoke = options.invoke ?? (tauriInvoke as unknown as InvokeFn);
  let configuredBin = '';

  const mineru = createMineruPdfEngine({
    run: createTauriMineruRunner(invoke),
    io: createTauriMineruIo({ fs: options.fs, invoke }),
    probe: createTauriMineruProbe(invoke, () => configuredBin),
    mode: 'pipeline',
  });

  let mode: PdfEngineMode = 'builtin';
  const selection: PdfEngineSelection = {
    get mode() {
      return mode;
    },
    builtin: options.builtin,
    mineru,
  };

  const readConfig = async (): Promise<AppConfigPayload> =>
    'config' in options
      ? ((options.config ?? {}) as AppConfigPayload)
      : ((await invoke('config_load')) as AppConfigPayload);

  const ready = (async (): Promise<PdfEngineStatus> => {
    try {
      const config = await readConfig();
      if (typeof config?.mineru_bin === 'string') configuredBin = config.mineru_bin;
      mode = normalizePdfEngineMode(config?.pdf_engine);
      if (mode === 'builtin') return { mode, mineruAvailable: false };
      const availability = await mineru.isAvailable();
      return {
        mode,
        mineruAvailable: availability.available,
        ...(availability.reason ? { reason: availability.reason } : {}),
      };
    } catch (error) {
      return {
        mode,
        mineruAvailable: false,
        reason: toTouchstoneError(error).message,
      };
    }
  })();

  return { selection, ready };
}

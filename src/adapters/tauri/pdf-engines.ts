import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { toTouchstoneError } from '@kernel';
import type { PdfEngineMode, PdfEngineSelection, PdfParseEngine } from '@ports';
import {
  DEFAULT_MINERU_OCR_MODE,
  DEFAULT_MINERU_TIER,
  MINERU_OCR_MODES,
  MINERU_TIERS,
  createMineruPdfEngine,
  type MineruOcrMode,
  type MineruTier,
} from '../importers/mineru/client';
import type { AppConfigPayload } from './app-config';
import { createTauriMineruIo, createTauriMineruProbe, createTauriMineruRunner } from './mineru';
import type { FsPort, InvokeFn } from './fs';

export interface PdfEngineStatus {
  mode: PdfEngineMode;
  mineruAvailable: boolean;
  /** 探测通过时带版本，供设置页与诊断展示（不自动联网检查升级）。 */
  mineruVersion?: string;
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

/** MinerU 档位：枚举外回落到 standard，不让坏配置把档位传给 CLI。 */
export function normalizeMineruTier(value: unknown): MineruTier {
  return typeof value === 'string' && (MINERU_TIERS as readonly string[]).includes(value)
    ? (value as MineruTier)
    : DEFAULT_MINERU_TIER;
}

/** MinerU 运行方式：只有明确配置 official 且显式授权上传才启用 --remote。 */
export function normalizeMineruMode(value: unknown): 'local' | 'official' {
  return value === 'official' ? 'official' : 'local';
}

/** OCR 模式：枚举外回落到 ocr（质量优先）。 */
export function normalizeMineruOcrMode(value: unknown): MineruOcrMode {
  return typeof value === 'string' && (MINERU_OCR_MODES as readonly string[]).includes(value)
    ? (value as MineruOcrMode)
    : DEFAULT_MINERU_OCR_MODE;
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
  let tier: MineruTier = DEFAULT_MINERU_TIER;
  let ocrMode: MineruOcrMode = DEFAULT_MINERU_OCR_MODE;
  let remote = false;

  const mineru = createMineruPdfEngine({
    run: createTauriMineruRunner(invoke),
    io: createTauriMineruIo({ fs: options.fs, invoke }),
    probe: createTauriMineruProbe(invoke, () => configuredBin),
    // 配置异步读入；engine 每次 parse 才读取当前值，读到后已更新。
    get tier() {
      return tier;
    },
    get ocrMode() {
      return ocrMode;
    },
    get remote() {
      return remote;
    },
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
      tier = normalizeMineruTier(config?.mineru_tier);
      ocrMode = normalizeMineruOcrMode(config?.mineru_ocr_mode);
      const mineruMode = normalizeMineruMode(config?.mineru_mode);
      const consent = config?.mineru_upload_consent === true;
      remote = mineruMode === 'official' && consent;
      mode = normalizePdfEngineMode(config?.pdf_engine);
      if (mode === 'builtin') return { mode, mineruAvailable: false };
      if (mineruMode === 'official' && !consent) {
        return {
          mode,
          mineruAvailable: false,
          reason: 'Official MinerU API requires explicit consent to upload documents to mineru.net',
        };
      }
      const availability = await mineru.isAvailable();
      return {
        mode,
        mineruAvailable: availability.available,
        ...(availability.version ? { mineruVersion: availability.version } : {}),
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

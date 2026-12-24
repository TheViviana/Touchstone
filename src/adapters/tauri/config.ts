import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { toTouchstoneError } from '@kernel';
import type { AppConfigStore, AppConfigValues } from '@ports';
import { normalizeMineruOcrMode, normalizeMineruTier, normalizePdfEngineMode } from './pdf-engines';
import type { InvokeFn } from './fs';

const DEFAULT_CONFIG: AppConfigValues = {
  workspace: '',
  ragUrl: 'http://127.0.0.1:8010',
  llmUrl: 'http://127.0.0.1:8000',
  anythingllmUrl: 'http://127.0.0.1:3001',
  ragWorkspace: 'rag2',
  pdfEngine: 'builtin',
  mineruBin: '',
  mineruTier: 'standard',
  mineruOcrMode: 'ocr',
  mineruMode: 'local',
  mineruUploadConsent: false,
  ragToolsDir: '',
  ragPython: 'python3',
  llmModel: '',
  ragEmbedModel: 'bge-m3-mlx-4bit',
  ragChunkMaxChars: 700,
  ragChunkMinChars: 150,
  ragChunkOverlap: 110,
  ragSectionMaxChars: 1800,
};

function text(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function mineruMode(value: unknown): AppConfigValues['mineruMode'] {
  return value === 'official' ? 'official' : 'local';
}

function positiveInt(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.trunc(value)
    : fallback;
}

/** config_load/config_save 的 snake_case 负载 ↔ 界面层的 camelCase 配置。 */
export function configFromPayload(payload: unknown): AppConfigValues {
  const raw = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  return {
    workspace: text(raw.workspace, DEFAULT_CONFIG.workspace),
    ragUrl: text(raw.rag_url, DEFAULT_CONFIG.ragUrl),
    llmUrl: text(raw.llm_url, DEFAULT_CONFIG.llmUrl),
    anythingllmUrl: text(raw.anythingllm_url, DEFAULT_CONFIG.anythingllmUrl),
    ragWorkspace: text(raw.rag_workspace, DEFAULT_CONFIG.ragWorkspace),
    pdfEngine: normalizePdfEngineMode(raw.pdf_engine),
    mineruBin: text(raw.mineru_bin, DEFAULT_CONFIG.mineruBin),
    mineruTier: normalizeMineruTier(raw.mineru_tier),
    mineruOcrMode: normalizeMineruOcrMode(raw.mineru_ocr_mode),
    mineruMode: mineruMode(raw.mineru_mode),
    mineruUploadConsent: raw.mineru_upload_consent === true,
    ragToolsDir: text(raw.rag_tools_dir, DEFAULT_CONFIG.ragToolsDir),
    ragPython: text(raw.rag_python, DEFAULT_CONFIG.ragPython),
    llmModel: text(raw.llm_model, DEFAULT_CONFIG.llmModel),
    ragEmbedModel: text(raw.rag_embed_model, DEFAULT_CONFIG.ragEmbedModel),
    ragChunkMaxChars: positiveInt(raw.rag_chunk_max_chars, DEFAULT_CONFIG.ragChunkMaxChars),
    ragChunkMinChars: positiveInt(raw.rag_chunk_min_chars, DEFAULT_CONFIG.ragChunkMinChars),
    ragChunkOverlap: positiveInt(raw.rag_chunk_overlap, DEFAULT_CONFIG.ragChunkOverlap),
    ragSectionMaxChars: positiveInt(raw.rag_section_max_chars, DEFAULT_CONFIG.ragSectionMaxChars),
  };
}

export function configToPayload(values: AppConfigValues): Record<string, unknown> {
  return {
    workspace: values.workspace.trim(),
    rag_url: values.ragUrl.trim(),
    llm_url: values.llmUrl.trim(),
    anythingllm_url: values.anythingllmUrl.trim(),
    rag_workspace: values.ragWorkspace.trim(),
    pdf_engine: values.pdfEngine,
    mineru_bin: values.mineruBin.trim(),
    mineru_tier: values.mineruTier,
    mineru_ocr_mode: values.mineruOcrMode,
    mineru_mode: values.mineruMode,
    mineru_upload_consent: values.mineruUploadConsent,
    rag_tools_dir: values.ragToolsDir.trim(),
    rag_python: values.ragPython.trim(),
    llm_model: values.llmModel.trim(),
    rag_embed_model: values.ragEmbedModel.trim(),
    rag_chunk_max_chars: values.ragChunkMaxChars,
    rag_chunk_min_chars: values.ragChunkMinChars,
    rag_chunk_overlap: values.ragChunkOverlap,
    rag_section_max_chars: values.ragSectionMaxChars,
  };
}

/** 配置适配器：只读写 config.toml；环境变量覆盖字段由 Rust 保存时保留旧值。 */
export function createTauriConfigStore(
  invoke: InvokeFn = tauriInvoke as unknown as InvokeFn,
): AppConfigStore {
  async function call<T>(command: string, args: Record<string, unknown>): Promise<T> {
    try {
      return (await invoke(command, args)) as T;
    } catch (error) {
      throw toTouchstoneError(error, 'CONFIG_INVALID');
    }
  }

  return {
    async load() {
      return configFromPayload(await call<unknown>('config_load', {}));
    },

    async save(values) {
      return configFromPayload(
        await call<unknown>('config_save', { config: configToPayload(values) }),
      );
    },
  };
}

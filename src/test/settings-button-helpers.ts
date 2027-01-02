import type { AppConfigValues, DiagnosticsService, SettingsService } from '@services';
import { vi } from 'vitest';

export const CONFIG: AppConfigValues = {
  workspace: '/tmp/ws',
  ragUrl: 'http://127.0.0.1:8010',
  llmUrl: 'http://127.0.0.1:8000',
  anythingllmUrl: 'http://127.0.0.1:3001',
  ragWorkspace: 'rag2',
  pdfEngine: 'builtin',
  imageEngine: 'builtin',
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
  ragEngine: 'builtin',
  ragTopn: 8,
  ragPool: 40,
  ragMinScore: 0,
  ragRerank: false,
  ragRerankModel: 'bge-reranker-v2-m3',
  ragCrossLingual: false,
  ragContextual: 'off',
  privacyRedact: false,
  assistantMemory: 'keyword',
  ragSelfCheck: 'off',
  agentTools: false,
  imageUrl: '',
  imageModel: '',
  imageSize: '1024x1024',
  imageCount: 1,
  imageTimeoutMs: 120000,
  ttsUrl: '',
  ttsModel: '',
  ttsVoice: 'alloy',
  ttsSpeed: 1,
  ttsFormat: 'mp3',
  sttUrl: '',
  sttModel: '',
  routeChatModel: '',
  routeWritingModel: '',
  routeTranslateModel: '',
};

export function fakeSettings(
  options: {
    llm?: 'configured' | 'missing' | 'error';
    mineru?: 'configured' | 'missing' | 'error';
    config?: Partial<AppConfigValues>;
    saveError?: string;
    saveKeyError?: string;
    clearKeyError?: string;
    loadError?: string;
    models?: string[];
    modelsError?: string;
  } = {},
) {
  let llm = options.llm ?? 'missing';
  let mineru = options.mineru ?? 'missing';
  let loaded: AppConfigValues = { ...CONFIG, ...options.config };
  const settings: SettingsService = {
    llmKeyStatus: vi.fn(async () => {
      if (llm === 'error') throw new Error('读取 oMLX 凭据失败');
      return llm;
    }),
    saveLlmKey: vi.fn(async () => {
      if (options.saveKeyError) throw new Error(options.saveKeyError);
      llm = 'configured';
    }),
    clearLlmKey: vi.fn(async () => {
      if (options.clearKeyError) throw new Error(options.clearKeyError);
      llm = 'missing';
    }),
    mineruKeyStatus: vi.fn(async () => {
      if (mineru === 'error') throw new Error('读取 MinerU 凭据失败');
      return mineru;
    }),
    saveMineruKey: vi.fn(async () => {
      if (options.saveKeyError) throw new Error(options.saveKeyError);
      mineru = 'configured';
    }),
    clearMineruKey: vi.fn(async () => {
      if (options.clearKeyError) throw new Error(options.clearKeyError);
      mineru = 'missing';
    }),
    imageKeyStatus: vi.fn(async () => 'missing' as const),
    saveImageKey: vi.fn(async () => undefined),
    clearImageKey: vi.fn(async () => undefined),
    ttsKeyStatus: vi.fn(async () => 'missing' as const),
    saveTtsKey: vi.fn(async () => undefined),
    clearTtsKey: vi.fn(async () => undefined),
    sttKeyStatus: vi.fn(async () => 'missing' as const),
    saveSttKey: vi.fn(async () => undefined),
    clearSttKey: vi.fn(async () => undefined),
    loadConfig: vi.fn(async () => {
      if (options.loadError) throw new Error(options.loadError);
      return { ...loaded };
    }),
    saveConfig: vi.fn(async (values) => {
      if (options.saveError) throw new Error(options.saveError);
      loaded = { ...values };
      return { ...loaded };
    }),
    listLlmModels: vi.fn(async () => {
      if (options.modelsError) throw new Error(options.modelsError);
      return options.models ?? ['中文主力MoE-日常对话/Agent', 'embed-model'];
    }),
  };
  return settings;
}

export function diagnosticSnapshot() {
  return {
    services: [
      {
        id: 'rag' as const,
        name: 'RAG2 桥',
        status: 'ok' as const,
        detail: '已连接，索引一致（8 块）',
      },
      { id: 'llm' as const, name: 'oMLX', status: 'ok' as const, detail: '可用' },
      {
        id: 'mineru' as const,
        name: 'MinerU',
        status: 'off' as const,
        detail: '未启用（使用内置解析器）',
      },
    ],
    index: { chunks: 8, drift: false, detail: '索引一致（8 块）' },
    workspacePath: '/tmp/ws',
    logsPath: '/tmp/ws/.touchstone/jobs',
    modules: [],
    checkedAt: '2026-12-24T12:00:00+08:00',
  };
}

export function fakeDiagnostics(): DiagnosticsService {
  return {
    snapshot: vi.fn(async () => diagnosticSnapshot()),
    rebuildDatabase: vi.fn(async () => ({ notes: 1, versions: 1, skipped: [] })),
    exportBundle: vi.fn(async () => '/tmp/logs/diagnostics-demo.md'),
    checkIntegrity: vi.fn(async () => ({
      notesInDb: 1,
      filesOnDisk: 1,
      chunksInIndex: 1,
      missingFiles: [],
      unindexedFiles: [],
      staleChunks: [],
      truncated: false,
    })),
  };
}

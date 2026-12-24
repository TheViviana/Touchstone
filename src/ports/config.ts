/** 应用配置（config.toml）的可编辑字段；密钥不在这里，统一走 SecretStore。 */
export type AppConfigValues = {
  workspace: string;
  ragUrl: string;
  llmUrl: string;
  anythingllmUrl: string;
  ragWorkspace: string;
  pdfEngine: 'builtin' | 'mineru' | 'auto';
  mineruBin: string;
  mineruTier: 'flash' | 'basic' | 'standard' | 'advanced';
  mineruOcrMode: 'auto' | 'txt' | 'ocr';
  mineruMode: 'local' | 'official';
  mineruUploadConsent: boolean;
  ragToolsDir: string;
  ragPython: string;
  llmModel: string;
  ragEmbedModel: string;
  ragChunkMaxChars: number;
  ragChunkMinChars: number;
  ragChunkOverlap: number;
  ragSectionMaxChars: number;
};

export interface AppConfigStore {
  load(): Promise<AppConfigValues>;
  save(values: AppConfigValues): Promise<AppConfigValues>;
}

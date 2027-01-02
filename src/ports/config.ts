/** 应用配置（config.toml）的可编辑字段；密钥不在这里，统一走 SecretStore。 */
export type AppConfigValues = {
  workspace: string;
  ragUrl: string;
  llmUrl: string;
  anythingllmUrl: string;
  ragWorkspace: string;
  pdfEngine: 'builtin' | 'mineru' | 'auto';
  /** 图片文档引擎：builtin（macOS Vision，默认）/ auto / mineru（ADR 0083）。 */
  imageEngine: 'builtin' | 'mineru' | 'auto';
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
  /** 检索引擎：builtin（默认，内置）/ external（过渡期 RAG2 桥）/ off（关闭检索）。 */
  ragEngine: 'builtin' | 'external' | 'off';
  ragTopn: number;
  ragPool: number;
  ragMinScore: number;
  ragRerank: boolean;
  ragRerankModel: string;
  /** 跨语言检索：非中文问句并跑一条中文子查询（英文实验期开关，默认关闭）。 */
  ragCrossLingual: boolean;
  /** 上下文检索：off（默认）/ deterministic（确定性上下文行）/ model（模型生成，失败降级）。 */
  ragContextual: 'off' | 'deterministic' | 'model';
  /** 本地隐私网关：对外发送前遮蔽邮箱/手机号/IPv4/密钥形态串等（默认关闭）。 */
  privacyRedact: boolean;
  /** 长期回忆召回：off / keyword（默认，现有关键词）/ vector（向量优先，失败回退关键词）。 */
  assistantMemory: 'off' | 'keyword' | 'vector';
  /** 引用核验：off（默认）/ advisory（只提示与打标）/ blocking（核验失败禁止写入待验证）。 */
  ragSelfCheck: 'off' | 'advisory' | 'blocking';
  /** 受控工具调用：只开放内置只读工具，默认关闭（4a）。 */
  agentTools: boolean;
  /** 图像生成服务地址；空串表示跟随 llmUrl。 */
  imageUrl: string;
  /** 图像生成模型；空串表示自动发现。 */
  imageModel: string;
  imageSize: string;
  imageCount: number;
  imageTimeoutMs: number;
  /** 语音合成服务地址；空串表示跟随 llmUrl。 */
  ttsUrl: string;
  ttsModel: string;
  ttsVoice: string;
  ttsSpeed: number;
  ttsFormat: string;
  /** 语音转写服务地址；空串表示依次跟随 ttsUrl、llmUrl。 */
  sttUrl: string;
  /** 语音转写模型；空串表示自动发现。 */
  sttModel: string;
  /** 模型路由：空串表示跟随默认模型。 */
  routeChatModel: string;
  routeWritingModel: string;
  routeTranslateModel: string;
};

export interface AppConfigStore {
  load(): Promise<AppConfigValues>;
  save(values: AppConfigValues): Promise<AppConfigValues>;
}

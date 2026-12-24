/** 图像生成与语音合成的端口契约（ADR 0046）：适配器只管协议与错误映射，服务层管落盘与状态。 */

export interface ImageHttpResponse {
  status: number;
  contentType: string;
  text: string;
}

export interface ImageBinaryResponse {
  status: number;
  contentType: string;
  bytes: Uint8Array;
}

/** Tauri 适配器/浏览器预览注入的底层 HTTP 出口；URL 与鉴权都在 Rust 侧按配置读取。 */
export interface ImageTransport {
  models(signal?: AbortSignal): Promise<ImageHttpResponse>;
  generate(body: string, signal?: AbortSignal): Promise<ImageHttpResponse>;
  fetchImage(url: string, signal?: AbortSignal): Promise<ImageBinaryResponse>;
}

export interface ImageGenerateRequest {
  prompt: string;
  model?: string;
  size?: string;
  count?: number;
  signal?: AbortSignal;
}

export interface GeneratedImageDraft {
  mediaType: string;
  extension: string;
  bytes: Uint8Array;
  revisedPrompt?: string;
}

export interface ImageGenerationOutcome {
  model: string;
  images: GeneratedImageDraft[];
}

export interface MediaProbeResult {
  model: string;
  models: string[];
}

export interface ImageGenerationPort {
  listModels(signal?: AbortSignal): Promise<string[]>;
  probe(preferredModel?: string, signal?: AbortSignal): Promise<MediaProbeResult>;
  generate(request: ImageGenerateRequest): Promise<ImageGenerationOutcome>;
}

export interface SpeechSynthesisRequest {
  text: string;
  voice?: string;
  speed?: number;
  format?: string;
  model?: string;
  signal?: AbortSignal;
}

export interface SpeechAudio {
  bytes: Uint8Array;
  mediaType: string;
  format: string;
}

export interface SpeechPort {
  listModels(signal?: AbortSignal): Promise<string[]>;
  probe(preferredModel?: string, signal?: AbortSignal): Promise<MediaProbeResult>;
  synthesize(request: SpeechSynthesisRequest): Promise<SpeechAudio>;
}

export type SpeechHttpTransportResponse = ImageBinaryResponse;

export interface SpeechTransport {
  models(signal?: AbortSignal): Promise<ImageHttpResponse>;
  speech(body: string, signal?: AbortSignal): Promise<SpeechHttpTransportResponse>;
}

/** 语音转写（STT）：Tauri 适配器把音频编码成 base64 交给 Rust 构造 multipart，浏览器预览用 FormData。 */
export interface SttTransportRequest {
  model: string;
  filename: string;
  mediaType: string;
  audio: Uint8Array;
}

export interface SttTransport {
  models(signal?: AbortSignal): Promise<ImageHttpResponse>;
  transcribe(request: SttTransportRequest, signal?: AbortSignal): Promise<ImageHttpResponse>;
}

export interface SttTranscriptionRequest {
  audio: Uint8Array;
  mediaType?: string;
  filename?: string;
  model?: string;
  signal?: AbortSignal;
}

export interface SttTranscript {
  text: string;
  model: string;
}

export interface SttPort {
  listModels(signal?: AbortSignal): Promise<string[]>;
  probe(preferredModel?: string, signal?: AbortSignal): Promise<MediaProbeResult>;
  transcribe(request: SttTranscriptionRequest): Promise<SttTranscript>;
}

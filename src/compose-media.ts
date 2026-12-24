/** 组合根辅助：装配图像生成 / 语音合成服务（Tauri 走 Rust 出口，浏览器预览走 fetch，仅预览用途）。 */
import {
  createFetchImageTransport,
  createFetchSpeechTransport,
  createFetchSttTransport,
  createOpenAiImageAdapter,
  createOpenAiSpeechAdapter,
  createOpenAiSttAdapter,
  createTauriImageTransport,
  createTauriSpeechTransport,
  createTauriSttTransport,
} from '@adapters';
import type { InvokeFn } from '@adapters';
import { createImageService, createSpeechService, createSttService } from '@services';
import type { ImageService, SpeechService, SttService } from '@services';
import type { AppConfigStore } from '@ports';
import type { AttachmentService } from '@services';

export function createMediaServices(deps: {
  isTauri: boolean;
  invoke: InvokeFn;
  llmUrl: string;
  attachments: Pick<AttachmentService, 'save'>;
  config?: AppConfigStore;
}): { image: ImageService; speech: SpeechService; stt: SttService } {
  const imageTransport = deps.isTauri
    ? createTauriImageTransport({ invoke: deps.invoke as never })
    : createFetchImageTransport(deps.llmUrl);
  const speechTransport = deps.isTauri
    ? createTauriSpeechTransport({ invoke: deps.invoke as never })
    : createFetchSpeechTransport(deps.llmUrl);
  const sttTransport = deps.isTauri
    ? createTauriSttTransport({ invoke: deps.invoke as never })
    : createFetchSttTransport(deps.llmUrl);
  return {
    image: createImageService({
      port: createOpenAiImageAdapter({ transport: imageTransport }),
      attachments: deps.attachments,
      ...(deps.config ? { config: deps.config } : {}),
    }),
    speech: createSpeechService({
      port: createOpenAiSpeechAdapter({ transport: speechTransport }),
      ...(deps.config ? { config: deps.config } : {}),
    }),
    stt: createSttService({
      port: createOpenAiSttAdapter({ transport: sttTransport }),
      ...(deps.config ? { config: deps.config } : {}),
    }),
  };
}

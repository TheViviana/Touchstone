/** 语音转写服务（STT）：读取已保存的转写模型，校验录音后调用 OpenAI 兼容端口。 */
import { DEFAULT_LOCALE, TouchstoneError, toTouchstoneError, translate } from '@kernel';
import type { Locale } from '@kernel';
import type { AppConfigStore, SttPort, SttTranscript } from '@ports';

/** 单次录音硬上限：120 秒与 25MB 取先到者；超限提示先转写或缩短录音。 */
export const STT_MAX_RECORD_SECONDS = 120;
export const STT_MAX_AUDIO_BYTES = 25 * 1024 * 1024;

export interface SttService {
  listModels(): Promise<string[]>;
  probe(): Promise<{ model: string; models: string[] }>;
  transcribe(
    input: {
      audio: Uint8Array;
      mediaType?: string;
      filename?: string;
      signal?: AbortSignal;
    },
    locale?: Locale,
  ): Promise<SttTranscript>;
}

export interface SttServiceDeps {
  readonly port: SttPort;
  readonly config?: Pick<AppConfigStore, 'load'>;
}

export function createSttService(deps: SttServiceDeps): SttService {
  async function savedModel(): Promise<string> {
    try {
      return (await deps.config?.load())?.sttModel.trim() ?? '';
    } catch (error) {
      throw toTouchstoneError(error, 'CONFIG_INVALID');
    }
  }

  return {
    async listModels() {
      return deps.port.listModels();
    },

    async probe() {
      const model = await savedModel();
      return deps.port.probe(model || undefined);
    },

    async transcribe(input, locale = DEFAULT_LOCALE) {
      if (input.audio.length === 0) {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.runtime.stt.audioEmpty'),
        );
      }
      if (input.audio.length > STT_MAX_AUDIO_BYTES) {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.runtime.stt.audioTooLarge', {
            max: STT_MAX_AUDIO_BYTES / 1024 / 1024,
          }),
        );
      }
      const model = await savedModel();
      return deps.port.transcribe({
        audio: input.audio,
        ...(input.mediaType ? { mediaType: input.mediaType } : {}),
        ...(input.filename ? { filename: input.filename } : {}),
        ...(model ? { model } : {}),
        ...(input.signal ? { signal: input.signal } : {}),
      });
    },
  };
}

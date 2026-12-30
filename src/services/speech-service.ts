/** 语音合成服务（TTS）：合并已保存的语音/音色/语速/格式默认值并调用 OpenAI 兼容端口。 */
import { DEFAULT_LOCALE, TouchstoneError, toTouchstoneError, translate } from '@kernel';
import type { Locale } from '@kernel';
import type { AppConfigStore, SpeechAudio, SpeechPort } from '@ports';

export const TTS_VOICE_OPTIONS = [
  'alloy',
  'ash',
  'ballad',
  'coral',
  'echo',
  'fable',
  'nova',
  'onyx',
  'sage',
  'shimmer',
  'verse',
] as const;

export const TTS_FORMAT_OPTIONS = ['mp3', 'wav', 'opus', 'aac', 'flac', 'pcm'] as const;
export const TTS_SPEED_MIN = 0.25;
export const TTS_SPEED_MAX = 4;
/** 单次合成请求最多 4000 字；超长文本由界面按句分块后逐段合成。 */
export const SPEECH_REQUEST_MAX_CHARS = 4000;

export interface SpeechService {
  listModels(): Promise<string[]>;
  probe(): Promise<{ model: string; models: string[] }>;
  synthesize(
    input: {
      text: string;
      voice?: string;
      speed?: number;
      format?: string;
      signal?: AbortSignal;
    },
    locale?: Locale,
  ): Promise<SpeechAudio>;
}

export interface SpeechServiceDeps {
  readonly port: SpeechPort;
  readonly config?: Pick<AppConfigStore, 'load'>;
}

export function createSpeechService(deps: SpeechServiceDeps): SpeechService {
  async function loadSettings(): Promise<{
    model: string;
    voice: string;
    speed: number;
    format: string;
  }> {
    let model = '';
    let voice = 'alloy';
    let speed = 1;
    let format = 'mp3';
    if (deps.config) {
      try {
        const cfg = await deps.config.load();
        model = cfg.ttsModel.trim();
        voice = cfg.ttsVoice.trim() || voice;
        if (Number.isFinite(cfg.ttsSpeed) && cfg.ttsSpeed > 0) speed = cfg.ttsSpeed;
        format = cfg.ttsFormat.trim() || format;
      } catch (error) {
        throw toTouchstoneError(error, 'CONFIG_INVALID');
      }
    }
    return { model, voice, speed, format };
  }

  return {
    async listModels() {
      return deps.port.listModels();
    },

    async probe() {
      let model: string;
      try {
        model = (await deps.config?.load())?.ttsModel.trim() ?? '';
      } catch (error) {
        throw toTouchstoneError(error, 'CONFIG_INVALID');
      }
      return deps.port.probe(model || undefined);
    },

    async synthesize(input, locale = DEFAULT_LOCALE) {
      const text = input.text.trim();
      if (text === '') {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.runtime.speech.textEmpty'),
        );
      }
      if (text.length > SPEECH_REQUEST_MAX_CHARS) {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.runtime.speech.textTooLong', {
            max: SPEECH_REQUEST_MAX_CHARS,
          }),
        );
      }
      const saved = await loadSettings();
      const voice = (input.voice ?? saved.voice).trim() || 'alloy';
      const rawSpeed = input.speed ?? saved.speed;
      const speed = Math.min(
        TTS_SPEED_MAX,
        Math.max(TTS_SPEED_MIN, Number.isFinite(rawSpeed) ? rawSpeed : saved.speed),
      );
      const format = (input.format ?? saved.format).trim() || 'mp3';
      return deps.port.synthesize({
        text,
        voice,
        speed,
        format,
        ...(saved.model ? { model: saved.model } : {}),
        ...(input.signal ? { signal: input.signal } : {}),
      });
    },
  };
}

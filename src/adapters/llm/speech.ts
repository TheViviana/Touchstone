/** OpenAI 兼容语音合成适配器（ADR 0046）：`POST /v1/audio/speech` 返回二进制音频。 */
import { TouchstoneError, filterSpeechModels } from '@kernel';
import type {
  MediaProbeResult,
  SpeechAudio,
  SpeechPort,
  SpeechSynthesisRequest,
  SpeechTransport,
} from '@ports';
import { audioMediaType } from '../media-encode';
import { assertMediaStatus, mapMediaError, parseModelsPayload } from './media-errors';

const LABEL = 'Speech synthesis service';
const PAGE = 'Speech';

export interface OpenAiSpeechAdapterOptions {
  readonly transport: SpeechTransport;
}

export function createOpenAiSpeechAdapter(options: OpenAiSpeechAdapterOptions): SpeechPort {
  const transport = options.transport;

  async function listModels(signal?: AbortSignal): Promise<string[]> {
    try {
      const response = await transport.models(signal);
      assertMediaStatus(response.status, LABEL, PAGE);
      return parseModelsPayload(response.text, LABEL);
    } catch (error) {
      throw mapMediaError(error, LABEL, signal);
    }
  }

  function resolveModel(models: string[], preferred: string | undefined): string {
    const wanted = preferred?.trim() ?? '';
    if (wanted !== '') return wanted;
    const discovered = filterSpeechModels(models);
    if (discovered.length === 0) {
      throw new TouchstoneError(
        'LLM_UNAVAILABLE',
        `No speech model found in the service model list (${models.length} total); confirm the service supports /v1/audio/speech or run detection again in Settings`,
      );
    }
    return discovered[0]!;
  }

  async function probe(preferred?: string, signal?: AbortSignal): Promise<MediaProbeResult> {
    try {
      const models = await listModels(signal);
      const wanted = preferred?.trim() ?? '';
      if (wanted !== '') {
        if (!models.includes(wanted)) {
          throw new TouchstoneError(
            'LLM_UNAVAILABLE',
            `The connected models do not include "${wanted}"; click "Detect again" to choose from the list`,
          );
        }
        return { model: wanted, models };
      }
      return { model: resolveModel(models, ''), models: filterSpeechModels(models) };
    } catch (error) {
      throw mapMediaError(error, LABEL, signal);
    }
  }

  async function synthesize(request: SpeechSynthesisRequest): Promise<SpeechAudio> {
    const signal = request.signal;
    if (signal?.aborted) throw new TouchstoneError('CANCELLED', 'Cancelled');
    try {
      const models = await listModels(signal);
      const model = resolveModel(models, request.model);
      const format = (request.format ?? '').trim() || 'mp3';
      const voice = (request.voice ?? '').trim() || 'alloy';
      const speed =
        typeof request.speed === 'number' && Number.isFinite(request.speed) ? request.speed : 1;
      const body = JSON.stringify({
        model,
        input: request.text,
        voice,
        speed,
        response_format: format,
      });
      const response = await transport.speech(body, signal);
      assertMediaStatus(response.status, LABEL, PAGE);
      if (response.bytes.length === 0) {
        throw new TouchstoneError('LLM_UNAVAILABLE', 'Speech service returned no audio data');
      }
      return {
        bytes: response.bytes,
        mediaType: audioMediaType(format, response.contentType),
        format,
      };
    } catch (error) {
      throw mapMediaError(error, LABEL, signal);
    }
  }

  return { listModels, probe, synthesize };
}

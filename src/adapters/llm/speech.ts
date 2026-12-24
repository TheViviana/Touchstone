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

const LABEL = '语音合成服务';
const PAGE = '语音';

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
        `未在服务模型列表里发现语音模型（共 ${models.length} 个）；请确认服务支持 /v1/audio/speech，或在设置里重新检测`,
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
            `已连接的模型里没有「${wanted}」；请点击「重新检测」从列表中选择`,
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
    if (signal?.aborted) throw new TouchstoneError('CANCELLED', '已取消');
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
        throw new TouchstoneError('LLM_UNAVAILABLE', '语音服务未返回音频数据');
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

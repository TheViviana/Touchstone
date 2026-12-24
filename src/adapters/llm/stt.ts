/** OpenAI 兼容语音转写适配器（ADR 0046）：`POST /v1/audio/transcriptions`（multipart）返回 `{ text }`。 */
import { TouchstoneError, filterTranscribeModels } from '@kernel';
import type {
  MediaProbeResult,
  SttPort,
  SttTranscript,
  SttTranscriptionRequest,
  SttTransport,
} from '@ports';
import { assertMediaStatus, mapMediaError, parseModelsPayload } from './media-errors';

const LABEL = '语音转写服务';
const PAGE = '语音';

export interface OpenAiSttAdapterOptions {
  readonly transport: SttTransport;
}

function filenameFor(mediaType: string): string {
  const lower = mediaType.toLowerCase();
  if (lower.includes('mp4')) return 'audio.mp4';
  if (lower.includes('ogg') || lower.includes('opus')) return 'audio.ogg';
  if (lower.includes('wav')) return 'audio.wav';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'audio.mp3';
  return 'audio.webm';
}

function parseTranscript(text: string, model: string): SttTranscript {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new TouchstoneError('LLM_UNAVAILABLE', `${LABEL}返回的转写结果不是合法 JSON`);
  }
  const record = (parsed && typeof parsed === 'object' ? parsed : {}) as { text?: unknown };
  const value = typeof record.text === 'string' ? record.text.trim() : '';
  if (value === '') {
    throw new TouchstoneError(
      'LLM_UNAVAILABLE',
      '转写结果为空：没有识别到语音，请重试或换一段更清晰的录音',
    );
  }
  return { text: value, model };
}

export function createOpenAiSttAdapter(options: OpenAiSttAdapterOptions): SttPort {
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
    const discovered = filterTranscribeModels(models);
    if (discovered.length === 0) {
      throw new TouchstoneError(
        'LLM_UNAVAILABLE',
        `未在服务模型列表里发现转写模型（共 ${models.length} 个）；请确认服务支持 /v1/audio/transcriptions，或在设置里重新检测`,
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
      return { model: resolveModel(models, ''), models: filterTranscribeModels(models) };
    } catch (error) {
      throw mapMediaError(error, LABEL, signal);
    }
  }

  async function transcribe(request: SttTranscriptionRequest): Promise<SttTranscript> {
    const signal = request.signal;
    if (signal?.aborted) throw new TouchstoneError('CANCELLED', '已取消');
    if (request.audio.length === 0) {
      throw new TouchstoneError('STATE_INVALID', '录音为空，无法转写');
    }
    try {
      const models = await listModels(signal);
      const model = resolveModel(models, request.model);
      const mediaType = (request.mediaType ?? '').trim() || 'audio/webm';
      const filename = (request.filename ?? '').trim() || filenameFor(mediaType);
      const response = await transport.transcribe(
        { model, filename, mediaType, audio: request.audio },
        signal,
      );
      assertMediaStatus(response.status, LABEL, PAGE);
      return parseTranscript(response.text, model);
    } catch (error) {
      throw mapMediaError(error, LABEL, signal);
    }
  }

  return { listModels, probe, transcribe };
}

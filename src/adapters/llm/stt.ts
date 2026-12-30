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

const LABEL = 'Speech transcription service';
const PAGE = 'Speech';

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
    throw new TouchstoneError(
      'LLM_UNAVAILABLE',
      `${LABEL} returned a transcription result that is not valid JSON`,
    );
  }
  const record = (parsed && typeof parsed === 'object' ? parsed : {}) as { text?: unknown };
  const value = typeof record.text === 'string' ? record.text.trim() : '';
  if (value === '') {
    throw new TouchstoneError(
      'LLM_UNAVAILABLE',
      'Transcription is empty: no speech detected; retry or use a clearer recording',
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
        `No transcription model found in the service model list (${models.length} total); confirm the service supports /v1/audio/transcriptions or run detection again in Settings`,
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
      return { model: resolveModel(models, ''), models: filterTranscribeModels(models) };
    } catch (error) {
      throw mapMediaError(error, LABEL, signal);
    }
  }

  async function transcribe(request: SttTranscriptionRequest): Promise<SttTranscript> {
    const signal = request.signal;
    if (signal?.aborted) throw new TouchstoneError('CANCELLED', 'Cancelled');
    if (request.audio.length === 0) {
      throw new TouchstoneError('STATE_INVALID', 'Recording is empty; cannot transcribe');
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

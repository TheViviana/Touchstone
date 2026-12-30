/**
 * OpenAI 兼容图像生成适配器（ADR 0046）：`GET /v1/models` 发现图像模型，
 * `POST /v1/images/generations` 生成；同时接受 `b64_json` 与 `url` 两种返回。
 */
import { TouchstoneError, filterImageModels, pickMediaModel } from '@kernel';
import type {
  GeneratedImageDraft,
  ImageGenerationOutcome,
  ImageGenerationPort,
  ImageGenerateRequest,
  ImageTransport,
  MediaProbeResult,
} from '@ports';
import { detectImageType, decodeBase64 } from '../media-encode';
import { assertMediaStatus, mapMediaError, parseModelsPayload } from './media-errors';

const LABEL = 'Image generation service';
const PAGE = 'Image generation';

export interface OpenAiImageAdapterOptions {
  readonly transport: ImageTransport;
}

function parseImagesResponse(
  text: string,
): Array<{ b64?: unknown; url?: unknown; revisedPrompt?: unknown }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new TouchstoneError(
      'LLM_UNAVAILABLE',
      'Image service returned an unexpected response (not valid JSON)',
    );
  }
  const data =
    parsed && typeof parsed === 'object' ? (parsed as { data?: unknown }).data : undefined;
  if (!Array.isArray(data)) {
    throw new TouchstoneError(
      'LLM_UNAVAILABLE',
      'Image service returned an unexpected response (missing data array)',
    );
  }
  return data.map((item) => {
    const record = (item && typeof item === 'object' ? item : {}) as {
      b64_json?: unknown;
      url?: unknown;
      revised_prompt?: unknown;
    };
    return { b64: record.b64_json, url: record.url, revisedPrompt: record.revised_prompt };
  });
}

export function createOpenAiImageAdapter(options: OpenAiImageAdapterOptions): ImageGenerationPort {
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
    const picked = pickMediaModel(models, wanted, 'image');
    if (picked === '') {
      throw new TouchstoneError(
        'LLM_UNAVAILABLE',
        `No image model found in the service model list (${models.length} total); confirm the service supports /v1/images/generations or run detection again in Settings`,
      );
    }
    return picked;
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
      const discovered = filterImageModels(models);
      return { model: resolveModel(models, ''), models: discovered };
    } catch (error) {
      throw mapMediaError(error, LABEL, signal);
    }
  }

  async function generate(request: ImageGenerateRequest): Promise<ImageGenerationOutcome> {
    const signal = request.signal;
    if (signal?.aborted) throw new TouchstoneError('CANCELLED', 'Cancelled');
    try {
      const models = await listModels(signal);
      const model = resolveModel(models, request.model);
      const count = Math.min(4, Math.max(1, Math.trunc(request.count ?? 1)));
      const body = JSON.stringify({
        model,
        prompt: request.prompt,
        n: count,
        ...(request.size ? { size: request.size } : {}),
      });
      const response = await transport.generate(body, signal);
      assertMediaStatus(response.status, LABEL, PAGE);
      const items = parseImagesResponse(response.text);
      const images: GeneratedImageDraft[] = [];
      for (const item of items) {
        const revised = typeof item.revisedPrompt === 'string' ? item.revisedPrompt : undefined;
        if (typeof item.b64 === 'string' && item.b64.trim() !== '') {
          let bytes: Uint8Array;
          try {
            bytes = decodeBase64(item.b64);
          } catch {
            throw new TouchstoneError(
              'LLM_UNAVAILABLE',
              'The base64 image returned by the image service could not be decoded',
            );
          }
          if (bytes.length === 0) continue;
          const type = detectImageType(bytes);
          images.push({ ...type, bytes, ...(revised ? { revisedPrompt: revised } : {}) });
          continue;
        }
        if (typeof item.url === 'string' && item.url.trim() !== '') {
          const downloaded = await transport.fetchImage(item.url.trim(), signal);
          if (downloaded.status < 200 || downloaded.status >= 300) {
            throw new TouchstoneError(
              'LLM_UNAVAILABLE',
              `Failed to download the generated image (${downloaded.status}): confirm the image URL returned by the service is reachable`,
            );
          }
          if (downloaded.bytes.length === 0) continue;
          const type = detectImageType(downloaded.bytes, downloaded.contentType);
          images.push({
            ...type,
            bytes: downloaded.bytes,
            ...(revised ? { revisedPrompt: revised } : {}),
          });
        }
      }
      if (images.length === 0) {
        throw new TouchstoneError(
          'LLM_UNAVAILABLE',
          'Image service returned no image data (data is empty)',
        );
      }
      return { model, images };
    } catch (error) {
      throw mapMediaError(error, LABEL, signal);
    }
  }

  return { listModels, probe, generate };
}

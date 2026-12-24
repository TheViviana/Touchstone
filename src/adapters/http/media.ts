/** 浏览器预览用的媒体出口：直接 fetch 本地无鉴权服务，仅用于 `pnpm dev:web` 预览，不是桌面主路径。 */
import type {
  ImageBinaryResponse,
  ImageHttpResponse,
  ImageTransport,
  SpeechTransport,
  SttTransport,
} from '@ports';
import { decodeBase64 } from '../media-encode';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function apiUrl(baseUrl: string, path: string): string {
  const base = baseUrl.replace(/\/$/, '');
  const hasV1 = /\/v1$/i.test(base);
  const suffix = hasV1 ? path.replace(/^\/v1/, '') : path;
  return `${base}${suffix}`;
}

async function readText(response: Response): Promise<ImageHttpResponse> {
  return {
    status: response.status,
    contentType: response.headers.get('content-type') ?? '',
    text: await response.text(),
  };
}

async function readBinary(response: Response): Promise<ImageBinaryResponse> {
  return {
    status: response.status,
    contentType: response.headers.get('content-type') ?? '',
    bytes: new Uint8Array(await response.arrayBuffer()),
  };
}

export function createFetchImageTransport(baseUrl: string, fetcher?: FetchLike): ImageTransport {
  const load = fetcher ?? (globalThis.fetch as FetchLike);
  return {
    async models(signal) {
      return readText(await load(apiUrl(baseUrl, '/v1/models'), { signal }));
    },
    async generate(body, signal) {
      return readText(
        await load(apiUrl(baseUrl, '/v1/images/generations'), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
          signal,
        }),
      );
    },
    async fetchImage(url, signal) {
      return readBinary(await load(url, { signal }));
    },
  };
}

export function createFetchSpeechTransport(baseUrl: string, fetcher?: FetchLike): SpeechTransport {
  const load = fetcher ?? (globalThis.fetch as FetchLike);
  return {
    async models(signal) {
      return readText(await load(apiUrl(baseUrl, '/v1/models'), { signal }));
    },
    async speech(body, signal) {
      return readBinary(
        await load(apiUrl(baseUrl, '/v1/audio/speech'), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
          signal,
        }),
      );
    },
  };
}

/** 浏览器预览用的转写出口：用 FormData 上传音频，仅用于 `pnpm dev:web` 预览。 */
export function createFetchSttTransport(baseUrl: string, fetcher?: FetchLike): SttTransport {
  const load = fetcher ?? (globalThis.fetch as FetchLike);
  return {
    async models(signal) {
      return readText(await load(apiUrl(baseUrl, '/v1/models'), { signal }));
    },
    async transcribe(request, signal) {
      const form = new FormData();
      form.append('model', request.model);
      form.append('response_format', 'json');
      form.append(
        'file',
        new Blob([request.audio as unknown as BlobPart], { type: request.mediaType }),
        request.filename,
      );
      return readText(
        await load(apiUrl(baseUrl, '/v1/audio/transcriptions'), {
          method: 'POST',
          body: form,
          signal,
        }),
      );
    },
  };
}

export function decodeBase64Text(value: string): Uint8Array {
  return decodeBase64(value);
}

/** 模型列表过滤：从 OpenAI 兼容 `/v1/models` 中挑出图像 / 语音 / 语音转写模型，避免用户手填模型名。 */

const NON_MEDIA = /(embed|rerank|whisper|moderation|guard|vision-ocr|ocr)/i;
/** 转写模型不复用 NON_MEDIA（其中包含 whisper），单独排除嵌入/重排/审核类模型。 */
const NON_TRANSCRIBE = /(embed|rerank|moderation|guard|vision-ocr|ocr)/i;
const TRANSCRIBE_MODEL =
  /(whisper|transcribe|speech-?to-?text|stt|asr|parakeet|sensevoice|funasr|paraformer|canary|wav2vec)/i;
/** 合成模型单独排除；不能用宽泛的 SPEECH_MODEL，否则会误伤 sensevoice 与 speech-to-text。 */
const TTS_ONLY = /(tts|audio-?chat|cosyvoice|fish-?speech|chattts|kokoro|piper|melo-?tts|bark)/i;
const IMAGE_MODEL =
  /(image|dall-?e|flux|stable-?diffusion|stable-?image|sdxl|imagen|seedream|seededit|kolors|wanx|midjourney|qwen-image|recraft|ideogram|janus|playground-v)/i;
const SPEECH_MODEL =
  /(tts|speech|audio-?chat|voice|cosyvoice|fish-?speech|chattts|kokoro|piper|melo-?tts|bark)/i;

export function filterImageModels(models: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of models) {
    const model = raw.trim();
    if (model === '' || seen.has(model)) continue;
    if (NON_MEDIA.test(model) || SPEECH_MODEL.test(model)) continue;
    if (!IMAGE_MODEL.test(model)) continue;
    seen.add(model);
    result.push(model);
  }
  return result;
}

/** 语音转写模型：whisper / transcribe / asr 等，排除嵌入、重排与图像/合成模型。 */
export function filterTranscribeModels(models: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of models) {
    const model = raw.trim();
    if (model === '' || seen.has(model)) continue;
    if (NON_TRANSCRIBE.test(model) || IMAGE_MODEL.test(model) || TTS_ONLY.test(model)) {
      continue;
    }
    if (!TRANSCRIBE_MODEL.test(model)) continue;
    seen.add(model);
    result.push(model);
  }
  return result;
}

export function filterSpeechModels(models: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of models) {
    const model = raw.trim();
    if (model === '' || seen.has(model)) continue;
    if (NON_MEDIA.test(model) || IMAGE_MODEL.test(model)) continue;
    if (!SPEECH_MODEL.test(model)) continue;
    seen.add(model);
    result.push(model);
  }
  return result;
}

/** 配置的模型在列表里时优先；否则取过滤后的第一个；都没有返回空串。 */
export function pickMediaModel(
  models: readonly string[],
  preferred: string | undefined,
  kind: 'image' | 'speech' | 'transcribe',
): string {
  const filtered =
    kind === 'image'
      ? filterImageModels(models)
      : kind === 'speech'
        ? filterSpeechModels(models)
        : filterTranscribeModels(models);
  const wanted = preferred?.trim() ?? '';
  if (wanted !== '') {
    if (filtered.includes(wanted)) return wanted;
    if (filtered.length === 0 && models.some((model) => model.trim() === wanted)) return wanted;
  }
  return filtered[0] ?? '';
}

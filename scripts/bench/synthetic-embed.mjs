/**
 * 合成语料与内置桥共用的确定性嵌入（ADR 0066）：
 * 固定种子的 LCG 生成 dim 维向量并 L2 归一化，不访问网络、不依赖真实模型。
 * 同一输入（文本 + 维度）在语料生成器与桥查询端得到完全相同的单位向量。
 */
export const SYNTHETIC_MODEL = 'synthetic-hash-1024';
export const SYNTHETIC_DIM = 1024;

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const FNV_MASK = 0xffffffffffffffffn;

/** 与 `src/kernel/rag/hash.ts` 的 `fnv1a64` 同口径：64 位 FNV-1a 的 16 位十六进制串。 */
export function fnv1a64(text) {
  let hash = FNV_OFFSET;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= BigInt(text.charCodeAt(index));
    hash = (hash * FNV_PRIME) & FNV_MASK;
  }
  return hash.toString(16).padStart(16, '0');
}

/** 与 `src/kernel/rag/hash.ts` 的 `chunkIdFor` 同口径：`docId:ordinal:text` 的 FNV-1a 64。 */
export function chunkIdFor(docId, ordinal, text) {
  return fnv1a64(`${docId}:${ordinal}:${text}`);
}

/** 与 `src/kernel/rag/manifest.ts` 的默认切块配置指纹同口径（contextual=off）。 */
export function defaultChunkConfigFingerprint() {
  return fnv1a64(
    [
      'maxChars=700',
      'minChars=150',
      'overlap=110',
      'sectionMaxChars=1800',
      'embedText=title-section-text-v1',
    ].join('|'),
  );
}

function seedOf(text) {
  const high = Number.parseInt(fnv1a64(text).slice(0, 8), 16) >>> 0;
  return high === 0 ? 0x9e3779b9 : high;
}

/**
 * 把 `text` 的确定性单位向量写入 `target` 的 `offset` 起 `dim` 个槽位。
 * 两步法：先 LCG 填 [-1, 1)，再按 L2 范数归一化（写成 f32）。
 */
export function fillSyntheticVector(text, target, offset = 0, dim = target.length) {
  let state = seedOf(text);
  let norm = 0;
  for (let index = 0; index < dim; index += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const value = (state / 0xffffffff) * 2 - 1;
    target[offset + index] = value;
    norm += value * value;
  }
  const length = Math.sqrt(norm) || 1;
  for (let index = 0; index < dim; index += 1) {
    target[offset + index] /= length;
  }
  return target;
}

/** 新分配一个 dim 维确定性单位向量（Float32Array）。 */
export function syntheticVector(text, dim = SYNTHETIC_DIM) {
  return fillSyntheticVector(text, new Float32Array(dim), 0, dim);
}

/** `rag-builtin-bridge --synthetic-embed` 用的 EmbeddingPort 实现（与真实端口同一形状）。 */
export function createSyntheticEmbedding(dim, model = SYNTHETIC_MODEL) {
  return {
    async embed({ texts }) {
      return {
        vectors: texts.map((text) => Array.from(syntheticVector(text, dim))),
        dim,
        model,
      };
    },
  };
}

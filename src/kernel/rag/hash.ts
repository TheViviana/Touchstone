/**
 * 纯 TS 的 64 位 FNV-1a 哈希：kernel 零 IO、不能依赖 Node `crypto`，
 * 用于块 ID 与块文本哈希；同一输入在任何平台得到同一 16 位十六进制串。
 */
const OFFSET = 0xcbf29ce484222325n;
const PRIME = 0x100000001b3n;
const MASK = 0xffffffffffffffffn;

export function fnv1a64(text: string): string {
  let hash = OFFSET;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= BigInt(text.charCodeAt(index));
    hash = (hash * PRIME) & MASK;
  }
  return hash.toString(16).padStart(16, '0');
}

/** 块 ID：docId + 序号 + 文本的确定性哈希；重建幂等。 */
export function chunkIdFor(docId: string, ordinal: number, text: string): string {
  return fnv1a64(`${docId}:${ordinal}:${text}`);
}

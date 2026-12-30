import { TouchstoneError } from './errors';
import type { Note } from './note';

/**
 * 项目自有 UUIDv5 命名空间：2026-12-23 首次确定（uuidv5(DNS, 'touchstone.local')）。
 * 一旦有文档发布过就永不修改——改它等于把所有笔记的 doc_id 全部换掉，引用与回滚都会断。
 */
export const PUBLISH_NAMESPACE = 'df442ae9-0c6e-5849-8780-743ef99e913f';

/** 发布身份：只由笔记 ID 派生，标题与正文都不参与 ID 计算。 */
export interface PublishIdentity {
  noteId: string;
  docId: string;
  /** `custom-documents` 里 `id` 字段用的 UUIDv5 全值。 */
  docUuid: string;
  publishedTitle: string;
}

const TAG_ROOT = '砚';
const UNTAGGED = '未分类';
const UNTITLED = '未命名';
const MAX_SEGMENT = 80;
/** CJK 统一表意文字（含扩展 A 与兼容区）：逐字计数。 */
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g;
/** 文件名保留字符与路径分隔符统一替换成 `-`，避免发布标题逃出目录。 */
const UNSAFE = /[\\/:*?"<>|]/g;
const CONTROL_MIN = 0x20;
const DELETE = 0x7f;
const EDGE = /^[.\-\s]+|[.\-\s]+$/g;

function toBytes(text: string) {
  return new Uint8Array(new TextEncoder().encode(text));
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
}

/** SHA-1（RFC 3174）：UUIDv5 的命名派生必须是同步的，Web Crypto 只有异步 API。 */
function sha1(message: Uint8Array): Uint8Array {
  const bitLength = message.length * 8;
  const paddedLength = Math.ceil((message.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(message);
  padded[message.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(paddedLength - 4, bitLength >>> 0);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const words = new Int32Array(80);

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let index = 0; index < 16; index += 1) words[index] = view.getInt32(offset + index * 4);
    for (let index = 16; index < 80; index += 1) {
      const value = words[index - 3]! ^ words[index - 8]! ^ words[index - 14]! ^ words[index - 16]!;
      words[index] = (value << 1) | (value >>> 31);
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let index = 0; index < 80; index += 1) {
      let f: number;
      let k: number;
      if (index < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (index < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (index < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = ((((a << 5) | (a >>> 27)) + f + e + k + words[index]!) | 0) >>> 0;
      e = d;
      d = c;
      c = ((b << 30) | (b >>> 2)) >>> 0;
      b = a;
      a = temp | 0;
    }

    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
  }

  const digest = new Uint8Array(20);
  const output = new DataView(digest.buffer);
  output.setInt32(0, h0);
  output.setInt32(4, h1);
  output.setInt32(8, h2);
  output.setInt32(12, h3);
  output.setInt32(16, h4);
  return digest;
}

function uuidV5(namespace: string, name: string): string {
  const space = hexToBytes(namespace.replace(/-/g, ''));
  const suffix = toBytes(name);
  const input = new Uint8Array(space.length + suffix.length);
  input.set(space);
  input.set(suffix, space.length);

  const digest = sha1(input).slice(0, 16);
  digest[6] = (digest[6]! & 0x0f) | 0x50;
  digest[8] = (digest[8]! & 0x3f) | 0x80;
  const hex = bytesToHex(digest);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * 文档 ID 的 UUIDv5 全值。对上层暴露是给写入方填 `custom-documents` 的 `id` 字段；
 * 它不是 `Prompt.md` 8.4 的绑定符号（绑定符号是 `createPublishIdentity`）。
 */
export function docUuidFor(noteId: string): string {
  return uuidV5(PUBLISH_NAMESPACE, noteId);
}

/** `kb-` + UUIDv5 前 8 位：文档文件名与引用映射键；正文变化不换 ID。 */
export function docIdFor(noteId: string): string {
  return `kb-${docUuidFor(noteId).slice(0, 8)}`;
}

/** 控制字符（含换行与 DEL）逐个剔除：正则里写字面控制字符会被 lint 拒绝。 */
function dropControls(text: string): string {
  return [...text]
    .filter((char) => {
      const code = char.codePointAt(0)!;
      // 空白（含 tab/换行）保留给后续折叠，其余控制字符与 DEL 直接剔除。
      return code !== DELETE && (code >= CONTROL_MIN || char.trim() === '');
    })
    .join('');
}

function safeSegment(raw: string, fallback: string): string {
  const collapsed = dropControls(raw).normalize('NFC').replace(/\s+/g, ' ').trim();
  const replaced = collapsed.replace(UNSAFE, '-');
  const bounded = [...replaced].slice(0, MAX_SEGMENT).join('');
  const trimmed = bounded.replace(EDGE, '').trim();
  return trimmed || fallback;
}

/** 发布标题：`砚/<首个标签或未分类>/<安全标题>.md`，发布时冻结，改名走撤回重发。 */
export function publishedTitle(note: Note): string {
  const tag = safeSegment(note.tags[0] ?? '', UNTAGGED);
  // safeSegment 保证非空，且首尾点号已被剥掉，因此这里只需去掉可能残留的 `.md`。
  const title = safeSegment(note.title, UNTITLED).replace(/\.md$/i, '');
  return `${TAG_ROOT}/${tag}/${title}.md`;
}

/** 身份三件套一次算齐，避免调用方各自派生导致 docId 与 docUuid 不一致。 */
export function createPublishIdentity(note: Note): PublishIdentity {
  return {
    noteId: note.id,
    docId: docIdFor(note.id),
    docUuid: docUuidFor(note.id),
    publishedTitle: publishedTitle(note),
  };
}

/**
 * 计数口径（R5）：CJK 字符逐字计数；其余文本按空白分词计数。
 * 纯标点（如中文句号）在 CJK 被剔除后会成一个非空 token，这是该口径的已知行为。
 */
export function wordCount(body: string): number {
  const cjk = body.match(CJK)?.length ?? 0;
  const rest = body.replace(CJK, ' ');
  const words = rest.split(/\s+/).filter((token) => token.length > 0).length;
  return cjk + words;
}

/**
 * token 估算：`ceil(wordCount × 1.4)`。
 * 这是估算值，只为 AnythingLLM 的 `token_count_estimate` 字段服务，不引入 tokenizer 依赖。
 */
export function tokenCountEstimate(words: number): number {
  return Math.ceil(words * 1.4);
}

/** `published` 字段用本地时区 `YYYY/MM/DD HH:mm:ss`；非法时间显式报错，不产出空串。 */
export function formatPublishedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    throw new TouchstoneError('STATE_INVALID', `Invalid publish time: ${iso}`);
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** 正文哈希（SHA-256 小写十六进制）：只覆盖正文，不混入 frontmatter 与标题。 */
export async function contentHashOf(body: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', toBytes(body));
  return bytesToHex(new Uint8Array(digest));
}

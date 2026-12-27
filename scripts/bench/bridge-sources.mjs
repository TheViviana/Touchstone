/** 内置桥的两种索引来源（ADR 0066）：发布文档目录与预建索引目录。 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** 与 `src/services/index-service.ts` 的 `parseNoteId` 同口径：回跳地址里取笔记 ID。 */
export function parseNoteId(url) {
  if (typeof url !== 'string') return null;
  const match = /^touchstone:\/\/note\/(.+)$/.exec(url.trim());
  return match ? match[1] : null;
}

/**
 * 读发布文档。字段口径照 AnythingLLM 发布契约：`title` 是文档标题（命中里的 `doc`），
 * `pageContent` 是 Markdown 正文。正文为空的文档真实链路会切成 0 块，这里跳过并显式告警，
 * 不把「文件在但没内容」混进块数统计。
 */
export async function readDocuments(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    throw new Error(
      `发布目录不可读：${dir}\n  处理办法：用 --workspace 指向工作区根目录，或用 --docs-dir 指定目录名`,
    );
  }
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json'))
    .map((entry) => entry.name)
    .sort();

  const docs = [];
  const emptyBodies = [];
  for (const file of files) {
    const raw = await readFile(join(dir, file), 'utf8');
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(
        `发布文档不是合法 JSON：${join(dir, file)}\n  真实链路同样会拒绝该文件，这里不做静默跳过`,
      );
    }
    const record = typeof parsed === 'object' && parsed !== null ? parsed : {};
    const docId = file.replace(/\.json$/i, '');
    const title = typeof record.title === 'string' ? record.title.trim() : '';
    const text = typeof record.pageContent === 'string' ? record.pageContent : '';
    if (text.trim() === '') {
      emptyBodies.push(file);
      continue;
    }
    docs.push({
      docId,
      noteId: parseNoteId(record.url),
      title: title || docId,
      text,
    });
  }
  return { docs, emptyBodies };
}

/** 读取预建索引目录（与 Rust `rag_index.rs` 同目录契约），校验后供内存向量索引复建。 */
export async function readIndexDir(dir, modules) {
  const manifestRaw = await readFile(join(dir, 'manifest.json'), 'utf8');
  let manifest;
  try {
    manifest = JSON.parse(manifestRaw);
  } catch {
    throw new Error(`索引 manifest 不是合法 JSON：${join(dir, 'manifest.json')}`);
  }
  const validation = modules.manifest.validateManifest(manifest);
  if (!validation.ok) throw new Error(`索引 manifest 不合法：${validation.errors[0]}`);
  const chunksRaw = await readFile(join(dir, 'chunks.jsonl'), 'utf8');
  const chunks = [];
  for (const line of chunksRaw.split('\n')) {
    if (line.trim() === '') continue;
    chunks.push(JSON.parse(line));
  }
  if (chunks.length !== manifest.chunkCount) {
    throw new Error(
      `索引块数不一致：manifest=${manifest.chunkCount} chunks.jsonl=${chunks.length}`,
    );
  }
  const bytes = await readFile(join(dir, 'vectors.bin'));
  const count = manifest.chunkCount * manifest.dim;
  if (bytes.byteLength !== count * 4) {
    throw new Error(`索引向量字节数不一致：期望 ${count * 4}，实际 ${bytes.byteLength}`);
  }
  const vectors =
    bytes.byteOffset % 4 === 0
      ? new Float32Array(bytes.buffer, bytes.byteOffset, count)
      : new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  return { manifest, chunks, vectors };
}

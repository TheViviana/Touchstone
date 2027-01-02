import { attachmentPath, coveragePath } from '@kernel';
import type { CoverageReport, Note } from '@kernel';
import { TouchstoneError } from '@kernel';
import type { ImportRecord, ImportStore, RetainedOriginal } from '@ports';
import { sha256Hex } from '../sha256';

type MemoryFile = string | Uint8Array;

export interface MemoryImportStoreOptions {
  sources?: Record<string, MemoryFile>;
  /** 丢弃暂存稿时的落点时间戳；测试注入固定值，默认用当前时间。 */
  now?: () => string;
}

export interface MemoryImportStore extends ImportStore {
  readonly originals: string[];
  readonly trash: readonly { noteId: string; path: string }[];
  records(): ImportRecord[];
  staging(noteId: string): Note | undefined;
  staged(): Note[];
  coverage(noteId: string): CoverageReport | undefined;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encode(value: MemoryFile): Uint8Array {
  return typeof value === 'string' ? encoder.encode(value) : value;
}

export function createMemoryImportStore(options: MemoryImportStoreOptions = {}): MemoryImportStore {
  const now = options.now ?? (() => new Date().toISOString());
  const files = new Map<string, Uint8Array>(
    Object.entries(options.sources ?? {}).map(([path, value]) => [path, encode(value)]),
  );
  const originalPaths: string[] = [];
  const records: ImportRecord[] = [];
  const staged = new Map<string, Note>();
  const reports = new Map<string, CoverageReport>();
  const trashed: { noteId: string; path: string }[] = [];

  return {
    get originals() {
      return [...originalPaths];
    },

    get trash() {
      return [...trashed];
    },

    records() {
      return [...records];
    },

    staging(noteId) {
      return staged.get(noteId);
    },

    staged() {
      return [...staged.values()];
    },

    coverage(noteId) {
      return reports.get(noteId);
    },

    async retain({ sourcePath, extension }): Promise<RetainedOriginal> {
      const contents = files.get(sourcePath);
      if (contents === undefined) {
        throw new TouchstoneError(
          'IMPORT_PARSE_FAILED',
          `Source file is unreadable: ${sourcePath}`,
        );
      }
      const hash = await sha256Hex(contents);
      const path = `inbox/originals/${hash}${extension ? `.${extension}` : ''}`;
      const created = !files.has(path);
      if (created) {
        files.set(path, contents);
        originalPaths.push(path);
      }
      return { path, sha256: hash, created };
    },

    async readText(path) {
      const contents = files.get(path);
      if (contents === undefined) {
        throw new TouchstoneError('STATE_INVALID', `File not found: ${path}`);
      }
      return decoder.decode(contents);
    },

    async readBytes(path) {
      const contents = files.get(path);
      if (contents === undefined) {
        throw new TouchstoneError('STATE_INVALID', `File not found: ${path}`);
      }
      return new Uint8Array(contents);
    },

    async writeAttachment(asset) {
      const hash = await sha256Hex(asset.bytes);
      const path = attachmentPath({
        sha256: hash,
        name: asset.name,
        mediaType: asset.mediaType,
      });
      files.set(path, asset.bytes);
      return { path, sha256: hash };
    },

    async hashInputs(shas) {
      return sha256Hex(encoder.encode(shas.join('\n')));
    },

    async findRecordByHash(hash) {
      return records.find((record) => record.sha256 === hash) ?? null;
    },

    async writeRecord(record) {
      records.push(record);
    },

    async writeCoverage(report) {
      const path = coveragePath(report.noteId);
      files.set(path, encode(`${JSON.stringify(report, null, 2)}\n`));
      reports.set(report.noteId, report);
      return { path };
    },

    async writeStaging(note) {
      staged.set(note.id, note);
      return { hash: await sha256Hex(encoder.encode(note.body)) };
    },

    async readStaging(noteId) {
      return staged.get(noteId) ?? null;
    },

    async readCoverage(noteId) {
      return reports.get(noteId) ?? null;
    },

    async listStaging() {
      return [...staged.values()].sort((left, right) =>
        right.updatedAt.localeCompare(left.updatedAt),
      );
    },

    async discardStaging(noteId) {
      if (!staged.has(noteId)) {
        throw new TouchstoneError('STATE_INVALID', `Staging note not found: ${noteId}`);
      }
      const path = `.touchstone/trash/${now()}/staging-${noteId}.md`;
      trashed.push({ noteId, path });
      staged.delete(noteId);
      return path;
    },

    async findRecordByNoteId(noteId) {
      return records.find((record) => record.noteId === noteId) ?? null;
    },

    async purgeNote({ note, otherBodies }) {
      const mine = records.filter((record) => record.noteId === note.id);
      const others = records.filter((record) => record.noteId !== note.id);
      for (const record of mine) {
        const index = records.indexOf(record);
        if (index >= 0) records.splice(index, 1);
        if (others.some((other) => other.originalPath === record.originalPath)) continue;
        files.delete(record.originalPath);
        const at = originalPaths.indexOf(record.originalPath);
        if (at >= 0) originalPaths.splice(at, 1);
      }
      reports.delete(note.id);
      staged.delete(note.id);
      files.delete(coveragePath(note.id));
      const otherText = otherBodies.join('\n');
      for (const path of new Set(note.body.match(/attachments\/[A-Za-z0-9._-]+/g) ?? [])) {
        if (otherText.includes(path)) continue;
        files.delete(path);
      }
    },
  };
}

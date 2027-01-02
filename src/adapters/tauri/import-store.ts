import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { attachmentPath, coveragePath, toTouchstoneError, TouchstoneError } from '@kernel';
import type { CoverageReport, Note } from '@kernel';
import type { ImportRecord, ImportStore, RetainedOriginal } from '@ports';
import { sha256Hex } from '../sha256';
import type { FsPort, InvokeFn } from './fs';
import { parseNote, serializeNote } from './note-repository';

const RECORD_DIR = 'inbox/imports';
const encoder = new TextEncoder();

export function createTauriImportStore(deps: { fs: FsPort; invoke?: InvokeFn }): ImportStore {
  const { fs } = deps;
  const invoke = deps.invoke ?? (tauriInvoke as unknown as InvokeFn);

  async function readStaging(noteId: string): Promise<Note | null> {
    try {
      return parseNote(await fs.readText(`staging/${noteId}.md`));
    } catch {
      // 暂存文件缺失或 frontmatter 损坏都按"没有暂存"处理，进入审核会明确拒绝。
      return null;
    }
  }

  async function readRecords(): Promise<ImportRecord[]> {
    const entries = await fs.list(RECORD_DIR);
    const records: ImportRecord[] = [];
    for (const entry of entries) {
      if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue;
      try {
        records.push(JSON.parse(await fs.readText(entry.path)) as ImportRecord);
      } catch {
        // 损坏的导入记录不阻塞读取。
      }
    }
    return records;
  }

  return {
    async retain({ sourcePath, extension }) {
      try {
        return (await invoke('import_store_original', {
          sourcePath,
          extension,
        })) as RetainedOriginal;
      } catch (error) {
        throw toTouchstoneError(error, 'IMPORT_PARSE_FAILED');
      }
    },

    readText(path) {
      return fs.readText(path);
    },

    readBytes(path) {
      return fs.readBytes(path);
    },

    async writeAttachment(asset) {
      const sha256 = await sha256Hex(asset.bytes);
      const path = attachmentPath({ sha256, name: asset.name, mediaType: asset.mediaType });
      await fs.writeBytes(path, asset.bytes);
      return { path, sha256 };
    },

    async hashInputs(shas) {
      return sha256Hex(encoder.encode(shas.join('\n')));
    },

    async findRecordByHash(hash) {
      return (await readRecords()).find((record) => record.sha256 === hash) ?? null;
    },

    async writeRecord(record) {
      await fs.writeAtomic(
        `${RECORD_DIR}/${record.id}.json`,
        `${JSON.stringify(record, null, 2)}\n`,
      );
    },

    async writeCoverage(report) {
      const path = coveragePath(report.noteId);
      await fs.writeAtomic(path, `${JSON.stringify(report, null, 2)}\n`);
      return { path };
    },

    async writeStaging(note) {
      return fs.writeAtomic(`staging/${note.id}.md`, serializeNote(note));
    },

    async readStaging(noteId) {
      return readStaging(noteId);
    },

    async readCoverage(noteId) {
      try {
        return JSON.parse(await fs.readText(coveragePath(noteId))) as CoverageReport;
      } catch {
        return null;
      }
    },

    async listStaging() {
      const entries = await fs.list('staging');
      const notes: Note[] = [];
      for (const entry of entries) {
        if (entry.kind !== 'file' || !entry.name.endsWith('.md')) continue;
        try {
          notes.push(parseNote(await fs.readText(entry.path)));
        } catch {
          // 损坏的暂存稿不阻塞列表；打开它时会给出具体错误。
        }
      }
      return notes.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    },

    async discardStaging(noteId) {
      const note = await readStaging(noteId);
      if (!note) {
        throw new TouchstoneError('STATE_INVALID', `Staging note not found: ${noteId}`);
      }
      return fs.moveToTrash(`staging/${noteId}.md`);
    },

    async findRecordByNoteId(noteId) {
      return (await readRecords()).find((record) => record.noteId === noteId) ?? null;
    },

    async purgeNote({ note, otherBodies }) {
      const trashIfExists = async (path: string) => {
        const info = await fs.stat(path);
        if (info.exists && info.isFile) await fs.moveToTrash(path);
      };
      const records = await readRecords();
      const mine = records.filter((record) => record.noteId === note.id);
      const others = records.filter((record) => record.noteId !== note.id);
      for (const record of mine) {
        await trashIfExists(`${RECORD_DIR}/${record.id}.json`);
        if (others.some((other) => other.originalPath === record.originalPath)) continue;
        if (record.originalPath) await trashIfExists(record.originalPath);
      }
      await trashIfExists(coveragePath(note.id));
      await trashIfExists(`staging/${note.id}.md`);
      const otherText = otherBodies.join('\n');
      const attachments = new Set<string>(note.body.match(/attachments\/[A-Za-z0-9._-]+/g) ?? []);
      for (const path of attachments) {
        if (otherText.includes(path)) continue;
        await trashIfExists(path);
      }
    },
  };
}

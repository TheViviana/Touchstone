import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { attachmentPath, coveragePath, toTouchstoneError } from '@kernel';
import type { CoverageReport } from '@kernel';
import type { ImportRecord, ImportStore, RetainedOriginal } from '@ports';
import { sha256Hex } from '../sha256';
import type { FsPort, InvokeFn } from './fs';
import { parseNote, serializeNote } from './note-repository';

const RECORD_DIR = 'inbox/imports';

export function createTauriImportStore(deps: { fs: FsPort; invoke?: InvokeFn }): ImportStore {
  const { fs } = deps;
  const invoke = deps.invoke ?? (tauriInvoke as unknown as InvokeFn);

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

    async findRecordByHash(hash) {
      const entries = await fs.list(RECORD_DIR);
      for (const entry of entries) {
        if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue;
        try {
          const record = JSON.parse(await fs.readText(entry.path)) as ImportRecord;
          if (record.sha256 === hash) return record;
        } catch {
          // 损坏的导入记录不阻塞去重；重新导入会覆盖同名记录。
        }
      }
      return null;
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
      try {
        return parseNote(await fs.readText(`staging/${noteId}.md`));
      } catch {
        // 暂存文件缺失或 frontmatter 损坏都按"没有暂存"处理，进入审核会明确拒绝。
        return null;
      }
    },

    async readCoverage(noteId) {
      try {
        return JSON.parse(await fs.readText(coveragePath(noteId))) as CoverageReport;
      } catch {
        return null;
      }
    },
  };
}

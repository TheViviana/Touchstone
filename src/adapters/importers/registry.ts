import { TouchstoneError } from '@kernel';
import type { Importer, ImporterRegistry } from '@ports';

export function createImporterRegistry(importers: readonly Importer[]): ImporterRegistry {
  return {
    list: [...importers],

    find(path) {
      const importer = importers.find((candidate) => candidate.supports(path));
      if (!importer) {
        throw new TouchstoneError('IMPORT_UNSUPPORTED', `不支持的文件类型：${path}`);
      }
      return importer;
    },
  };
}

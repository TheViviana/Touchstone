/**
 * 内置模块注册表（services 层）：把导入器/清洗器/翻译器/RAG 提供者变成可校验的内置模块。
 * 只校验清单与入口表，不加载第三方 JSON 或外部脚本（`Prompt.md` 4.1 第 6 条、ADR 0035）：
 * - ID 必须合法且唯一（重复时保留首个，后续禁用）；
 * - kind 必须属于固定四类；
 * - entry 必须在注入的入口表中存在；
 * - 单个入口工厂抛错只禁用该模块并记录原因，其他模块保持启用。
 */
export const MODULE_KINDS = ['importer', 'cleaner', 'translator', 'rag-provider'] as const;
export type ModuleKind = (typeof MODULE_KINDS)[number];

export interface ModuleManifest {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly entry: string;
}

export interface ModuleStatus {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly entry: string;
  readonly enabled: boolean;
  readonly reason?: string;
}

/** 入口表：键是清单里的 `entry`，值是返回能力实现的工厂（延迟到解析时调用）。 */
export type ModuleEntryTable = Readonly<Record<string, () => unknown>>;

export interface ModuleRegistry {
  /** 解析全部模块并返回状态；结果缓存，重复调用不再触发入口工厂。 */
  list(): Promise<ModuleStatus[]>;
}

const ID_PATTERN = /^[a-z][a-z0-9-]*$/;

/** 当前版本内置的模块清单：四类能力共 8 个模块，entry 与组合根入口表键一一对应。 */
export const BUILTIN_MODULE_MANIFESTS: readonly ModuleManifest[] = [
  {
    id: 'importer-markdown',
    kind: 'importer',
    name: 'Markdown 导入器',
    entry: 'importer.markdown',
  },
  { id: 'importer-html', kind: 'importer', name: 'HTML 导入器', entry: 'importer.html' },
  { id: 'importer-epub', kind: 'importer', name: 'EPUB 导入器', entry: 'importer.epub' },
  { id: 'importer-pdf', kind: 'importer', name: 'PDF 导入器', entry: 'importer.pdf' },
  { id: 'cleaner-clean', kind: 'cleaner', name: 'clean 清洗器', entry: 'cleaner.clean' },
  { id: 'translator-online', kind: 'translator', name: '联网翻译器', entry: 'translator.online' },
  {
    id: 'translator-omlx',
    kind: 'translator',
    name: 'AI 翻译器（oMLX）',
    entry: 'translator.omlx',
  },
  { id: 'rag-provider-rag2', kind: 'rag-provider', name: 'RAG2 提供者', entry: 'rag.provider' },
];

interface PlannedModule {
  manifest: ModuleManifest;
  status: ModuleStatus;
}

function validate(
  manifest: ModuleManifest,
  seenIds: Set<string>,
  entries: ModuleEntryTable,
): string | null {
  if (!ID_PATTERN.test(manifest.id)) return `Invalid module ID: ${manifest.id}`;
  if (seenIds.has(manifest.id)) return `Duplicate module ID: ${manifest.id}`;
  if (!(MODULE_KINDS as readonly string[]).includes(manifest.kind)) {
    return `Unsupported module kind: ${manifest.kind}`;
  }
  if (!Object.prototype.hasOwnProperty.call(entries, manifest.entry)) {
    return `Entry not found: ${manifest.entry}`;
  }
  return null;
}

function baseStatus(manifest: ModuleManifest, reason: string | null): ModuleStatus {
  return reason === null
    ? {
        id: manifest.id,
        kind: manifest.kind,
        name: manifest.name,
        entry: manifest.entry,
        enabled: true,
      }
    : {
        id: manifest.id,
        kind: manifest.kind,
        name: manifest.name,
        entry: manifest.entry,
        enabled: false,
        reason,
      };
}

export function createModuleRegistry(deps: {
  readonly manifests: readonly ModuleManifest[];
  readonly entries: ModuleEntryTable;
}): ModuleRegistry {
  let cached: Promise<ModuleStatus[]> | null = null;

  async function resolve(): Promise<ModuleStatus[]> {
    const seen = new Set<string>();
    const planned: PlannedModule[] = deps.manifests.map((manifest) => {
      const reason = validate(manifest, seen, deps.entries);
      if (reason === null) seen.add(manifest.id);
      return { manifest, status: baseStatus(manifest, reason) };
    });

    const statuses: ModuleStatus[] = [];
    for (const item of planned) {
      if (!item.status.enabled) {
        statuses.push(item.status);
        continue;
      }
      const factory = deps.entries[item.manifest.entry];
      try {
        factory?.();
        statuses.push(item.status);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        statuses.push(baseStatus(item.manifest, `Failed to load: ${message}`));
      }
    }
    return statuses;
  }

  return {
    list() {
      cached ??= resolve();
      return cached;
    },
  };
}

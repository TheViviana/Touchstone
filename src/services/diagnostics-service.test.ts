import { expect, test, vi } from 'vitest';
import type { DatabaseMaintenance } from '@ports';
import { createDiagnosticsService, type DiagnosticsServiceDeps } from './diagnostics-service';
import { createModuleRegistry, type ModuleRegistry } from './module-registry';

function deps(overrides: Partial<DiagnosticsServiceDeps> = {}): DiagnosticsServiceDeps {
  const modules: ModuleRegistry = {
    list: async () => [
      {
        id: 'importer-markdown',
        kind: 'importer',
        name: 'Markdown 导入器',
        entry: 'importer.markdown',
        enabled: true,
      },
    ],
  };
  const database: DatabaseMaintenance = {
    rebuildFromMarkdown: vi.fn(async () => ({ notes: 3, versions: 3, skipped: [] })),
  };
  return {
    workspacePath: '/tmp/workspace',
    logsPath: '/tmp/workspace/.touchstone/jobs',
    rag: { health: vi.fn(async () => ({ chunks: 128, drift: false })) },
    llm: { probe: vi.fn(async () => undefined) },
    mineru: { status: vi.fn(async () => ({ status: 'ok' as const, detail: 'MinerU 可用' })) },
    database,
    modules,
    clock: { now: () => '2026-12-24T12:00:00+08:00' },
    ...overrides,
  };
}

test('回收站未注入时 list/restore/clear 明确报 STATE_INVALID，注入后委托端口', async () => {
  const preview = createDiagnosticsService(deps());
  await expect(preview.listTrash?.()).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(preview.restoreTrash?.('id-1')).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(preview.clearTrash?.()).rejects.toMatchObject({ code: 'STATE_INVALID' });

  const trash = {
    list: vi.fn(async () => [
      {
        id: '20261226T000000000-aaaaaaaa',
        originalPath: 'library/a.md',
        savedAt: '2026-12-26 00:00:00',
      },
    ]),
    restore: vi.fn(async (id: string) => ({ path: `library/${id}.md` })),
    clear: vi.fn(async () => 1),
  };
  const service = createDiagnosticsService(deps({ trash }));
  await expect(service.listTrash?.()).resolves.toHaveLength(1);
  await expect(service.restoreTrash?.('a')).resolves.toEqual({ path: 'library/a.md' });
  await expect(service.restoreTrash?.('../x')).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
  await expect(service.clearTrash?.()).resolves.toBe(1);
  expect(trash.clear).toHaveBeenCalledTimes(1);
});

test('快照聚合三个服务健康、索引漂移、路径、日志与模块清单', async () => {
  const service = createDiagnosticsService(deps());
  const snapshot = await service.snapshot();

  expect(snapshot.services.map((item) => [item.id, item.status, item.detail])).toEqual([
    ['rag', 'ok', '已连接，索引一致（128 块）'],
    ['llm', 'ok', '可用'],
    ['mineru', 'ok', 'MinerU 可用'],
  ]);
  expect(snapshot.index).toEqual({ chunks: 128, drift: false, detail: '索引一致（128 块）' });
  expect(snapshot.workspacePath).toBe('/tmp/workspace');
  expect(snapshot.logsPath).toBe('/tmp/workspace/.touchstone/jobs');
  expect(snapshot.modules).toHaveLength(1);
  expect(snapshot.checkedAt).toBe('2026-12-24T12:00:00+08:00');
});

test('索引漂移判为 warn；服务探测失败如实写原因而不抛错', async () => {
  const service = createDiagnosticsService(
    deps({
      rag: { health: vi.fn(async () => ({ chunks: 9, drift: true })) },
      llm: {
        probe: vi.fn(async () => {
          throw new Error('未配置 oMLX API Key');
        }),
      },
      mineru: {
        status: vi.fn(async () => ({ status: 'warn' as const, detail: 'MinerU 不可用：未安装' })),
      },
    }),
  );
  const snapshot = await service.snapshot();
  expect(snapshot.services[0]).toMatchObject({ id: 'rag', status: 'warn' });
  expect(snapshot.index).toMatchObject({ chunks: 9, drift: true });
  expect(snapshot.services[1]).toMatchObject({
    id: 'llm',
    status: 'warn',
    detail: '不可用：未配置 oMLX API Key',
  });
  expect(snapshot.services[2]).toMatchObject({ id: 'mineru', status: 'warn' });
});

test('RAG 不可达时索引未知；MinerU 未注入或探测抛错显示未启用/异常', async () => {
  const unreachable = createDiagnosticsService(
    deps({
      rag: {
        health: vi.fn(async () => {
          throw new Error('连接被拒绝');
        }),
      },
      mineru: undefined,
    }),
  );
  const snapshot = await unreachable.snapshot();
  expect(snapshot.services[0]).toMatchObject({
    id: 'rag',
    status: 'warn',
    detail: '无法连接：连接被拒绝',
  });
  expect(snapshot.index).toEqual({
    chunks: null,
    drift: null,
    detail: '无法读取索引状态：连接被拒绝',
  });
  expect(snapshot.services[2]).toEqual({
    id: 'mineru',
    name: 'MinerU',
    status: 'off',
    detail: '未启用（使用内置解析器）',
  });

  const failingMineru = createDiagnosticsService(
    deps({
      mineru: {
        status: vi.fn(async () => {
          throw '探针超时';
        }),
      },
    }),
  );
  const second = await failingMineru.snapshot();
  expect(second.services[2]).toMatchObject({
    id: 'mineru',
    status: 'warn',
    detail: '状态未知：探针超时',
  });
});

test('重建数据库透传适配器结果与错误', async () => {
  const rebuild = vi.fn(async () => ({
    notes: 2,
    versions: 2,
    skipped: [{ path: 'library/bad.md', reason: '笔记缺少 frontmatter' }],
  }));
  const service = createDiagnosticsService(deps({ database: { rebuildFromMarkdown: rebuild } }));
  await expect(service.rebuildDatabase()).resolves.toEqual({
    notes: 2,
    versions: 2,
    skipped: [{ path: 'library/bad.md', reason: '笔记缺少 frontmatter' }],
  });

  const broken = createDiagnosticsService(
    deps({
      database: {
        rebuildFromMarkdown: vi.fn(async () => {
          throw new Error('磁盘只读');
        }),
      },
    }),
  );
  await expect(broken.rebuildDatabase()).rejects.toThrow('磁盘只读');
});

test('模块清单来自注册表原样透传', async () => {
  const registry = createModuleRegistry({
    manifests: [{ id: 'x-importer', kind: 'importer', name: 'X', entry: 'missing' }],
    entries: {},
  });
  const service = createDiagnosticsService(deps({ modules: registry }));
  const snapshot = await service.snapshot();
  expect(snapshot.modules).toEqual([
    {
      id: 'x-importer',
      kind: 'importer',
      name: 'X',
      entry: 'missing',
      enabled: false,
      reason: 'Entry not found: missing',
    },
  ]);
});

test('导出诊断包走注入出口；未注入时给出明确错误', async () => {
  const exportBundle = vi.fn(async () => '/tmp/logs/diagnostics-demo.md');
  const service = createDiagnosticsService(deps({ exporter: { exportBundle } }));
  await expect(service.exportBundle()).resolves.toBe('/tmp/logs/diagnostics-demo.md');
  const preview = createDiagnosticsService(deps());
  await expect(preview.exportBundle()).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: 'Diagnostics export is not supported in this environment',
  });
});

test('注入隐私统计时快照带本次会话遮蔽计数，未注入时不出现', async () => {
  const withPrivacy = createDiagnosticsService(
    deps({
      privacyStats: () => ({
        counts: { email: 1, phone: 2, ipv4: 0, secret: 3 },
        total: 6,
      }),
    }),
  );
  expect((await withPrivacy.snapshot()).privacy).toEqual({
    counts: { email: 1, phone: 2, ipv4: 0, secret: 3 },
    total: 6,
  });
  const withoutPrivacy = createDiagnosticsService(deps());
  expect((await withoutPrivacy.snapshot()).privacy).toBeUndefined();
});

test('完整性对账走注入出口；未注入时给出明确错误', async () => {
  const report = {
    notesInDb: 2,
    filesOnDisk: 1,
    chunksInIndex: 3,
    missingFiles: ['library/gone.md'],
    unindexedFiles: [],
    staleChunks: [],
    truncated: false,
  };
  const check = vi.fn(async () => report);
  const service = createDiagnosticsService(deps({ integrity: { check } }));
  await expect(service.checkIntegrity()).resolves.toEqual(report);
  const preview = createDiagnosticsService(deps());
  await expect(preview.checkIntegrity()).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: 'Integrity check is not supported in this environment',
  });
});

test('数据库备份未注入时报 STATE_INVALID，注入后校验名称并委托', async () => {
  const preview = createDiagnosticsService(deps());
  await expect(preview.listDbBackups?.()).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(preview.restoreDbBackup?.('state-a.db')).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });

  const dbBackups = {
    list: vi.fn(async () => [
      {
        name: 'state-20261227-100000.db',
        kind: 'state',
        size: 100,
        modifiedAt: '2026-12-27 10:00:00',
      },
    ]),
    restore: vi.fn(async (name: string) => ({ restored: name, backupBefore: null })),
  };
  const service = createDiagnosticsService(deps({ dbBackups }));
  await expect(service.listDbBackups?.()).resolves.toHaveLength(1);
  await expect(service.restoreDbBackup?.('state-20261227-100000.db')).resolves.toEqual({
    restored: 'state-20261227-100000.db',
    backupBefore: null,
  });
  await expect(service.restoreDbBackup?.('../outside.db')).rejects.toMatchObject({
    code: 'FILE_ESCAPE',
  });
  await expect(service.restoreDbBackup?.('')).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
  expect(dbBackups.restore).toHaveBeenCalledTimes(1);
});

test('损坏恢复告知未注入时为 null，注入后透传状态', async () => {
  const preview = createDiagnosticsService(deps());
  await expect(preview.recoveryNotice?.()).resolves.toBeNull();
  const info = {
    quarantinedFile: 'corrupt-x.db',
    rebuiltNotes: 1,
    rebuiltVersions: 1,
    recoveredAt: '2026-12-27T10:00:00+08:00',
  };
  const service = createDiagnosticsService(
    deps({ dbRecovery: { status: vi.fn(async () => info) } }),
  );
  await expect(service.recoveryNotice?.()).resolves.toEqual(info);
});

test('完整性对账透传适配器抛出的原始错误', async () => {
  const service = createDiagnosticsService(
    deps({
      integrity: {
        check: vi.fn(async () => {
          throw new Error('数据库被占用');
        }),
      },
    }),
  );
  await expect(service.checkIntegrity()).rejects.toThrow('数据库被占用');
});

test('英文快照：服务名、索引与服务详情为英文并随 count 取复数', async () => {
  const service = createDiagnosticsService(deps());
  const snapshot = await service.snapshot('en');
  expect(snapshot.services.map((item) => [item.id, item.status, item.detail])).toEqual([
    ['rag', 'ok', 'Connected, index consistent (128 chunks)'],
    ['llm', 'ok', 'Available'],
    ['mineru', 'ok', 'MinerU 可用'],
  ]);
  expect(snapshot.services[0]?.name).toBe('Built-in retrieval engine');
  expect(snapshot.index).toEqual({
    chunks: 128,
    drift: false,
    detail: 'Index consistent (128 chunks)',
  });
});

test('英文快照：漂移、不可达、不可用、未启用与状态未知均本地化', async () => {
  const drift = createDiagnosticsService(
    deps({
      rag: { health: vi.fn(async () => ({ chunks: 1, drift: true })) },
      llm: {
        probe: vi.fn(async () => {
          throw new Error('missing key');
        }),
      },
      mineru: undefined,
    }),
  );
  const en = await drift.snapshot('en');
  expect(en.services[0]).toMatchObject({
    name: 'Built-in retrieval engine',
    status: 'warn',
    detail: 'Connected, index drifted (1 chunk)',
  });
  expect(en.index).toEqual({ chunks: 1, drift: true, detail: 'Index drifted (1 chunk)' });
  expect(en.services[1]).toMatchObject({ detail: 'Unavailable: missing key' });
  expect(en.services[2]).toMatchObject({ detail: 'Disabled (using built-in parser)' });

  const broken = createDiagnosticsService(
    deps({
      rag: {
        health: vi.fn(async () => {
          throw new Error('ECONNREFUSED');
        }),
      },
      mineru: {
        status: vi.fn(async () => {
          throw new Error('timeout');
        }),
      },
    }),
  );
  const failed = await broken.snapshot('en');
  expect(failed.services[0]).toMatchObject({
    name: 'Built-in retrieval engine',
    detail: 'Could not connect: ECONNREFUSED',
  });
  expect(failed.index).toEqual({
    chunks: null,
    drift: null,
    detail: 'Could not read index status: ECONNREFUSED',
  });
  expect(failed.services[2]).toMatchObject({ detail: 'Status unknown: timeout' });
});

test('繁體快照：默认服务名与索引详情为繁體中文', async () => {
  const service = createDiagnosticsService(deps());
  const snapshot = await service.snapshot('zh-Hant');
  expect(snapshot.services[0]).toMatchObject({
    name: '內建檢索引擎',
    detail: '已連線，索引一致（128 塊）',
  });
  expect(snapshot.index.detail).toBe('索引一致（128 塊）');
});

test('locale 透传：ragLabel 回调与 mineru.status 收到当前 locale', async () => {
  const ragLabel = vi.fn((locale: string) => `rag:${locale}`);
  const mineruStatus = vi.fn(async (locale?: string) => ({
    status: 'ok' as const,
    detail: `mineru:${locale ?? 'default'}`,
  }));
  const service = createDiagnosticsService(deps({ ragLabel, mineru: { status: mineruStatus } }));
  const snapshot = await service.snapshot('en');
  expect(ragLabel).toHaveBeenCalledWith('en');
  expect(mineruStatus).toHaveBeenCalledWith('en');
  expect(snapshot.services[0]).toMatchObject({ name: 'rag:en' });
  expect(snapshot.services[2]).toMatchObject({ detail: 'mineru:en' });
});

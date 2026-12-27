import { expect, test } from 'vitest';
import { BACKUP_FRESH_DAYS, BACKUP_FRESH_MS, buildHealthReport } from './health-report';
import type { HealthReportInput } from './health-report';

const NOW = '2026-12-27T00:00:00.000Z';

function baseInput(overrides: Partial<HealthReportInput> = {}): HealthReportInput {
  return {
    snapshot: {
      services: [
        { name: '内置检索引擎', status: 'ok' },
        { name: 'oMLX', status: 'ok' },
        { name: 'MinerU', status: 'off' },
      ],
      index: { drift: false },
    },
    integrity: {
      checked: true,
      failed: false,
      report: { missingFiles: [], unindexedFiles: [], staleChunks: [] },
    },
    recovery: { info: null, failed: false },
    backups: {
      entries: [{ kind: 'state', modifiedAt: '2026-12-26T00:00:00.000Z' }],
      failed: false,
    },
    updater: { info: { available: false }, failed: false },
    now: NOW,
    ...overrides,
  };
}

function itemOf(input: HealthReportInput, id: string) {
  return buildHealthReport(input).items.find((item) => item.id === id);
}

test('全部正常时 overall 为 ok，且六类条目齐全', () => {
  const report = buildHealthReport(baseInput());
  expect(report.overall).toBe('ok');
  expect(report.items.map((item) => item.id)).toEqual([
    'consistency',
    'recovery',
    'backups',
    'index',
    'services',
    'update',
  ]);
  expect(report.items.every((item) => item.status === 'ok')).toBe(true);
  expect(report.items.every((item) => item.action === undefined)).toBe(true);
});

test('数据库与笔记一致性：未检测 / 失败 / 不一致 / 一致', () => {
  const unchecked = itemOf(
    baseInput({ integrity: { checked: false, failed: false, report: null } }),
    'consistency',
  );
  expect(unchecked).toMatchObject({
    status: 'warn',
    summary: '还没做过体检',
    action: { kind: 'check-integrity' },
  });

  const failed = itemOf(
    baseInput({ integrity: { checked: true, failed: true, report: null } }),
    'consistency',
  );
  expect(failed).toMatchObject({ status: 'fail', action: { kind: 'check-integrity' } });

  const missingReport = itemOf(
    baseInput({ integrity: { checked: true, failed: false, report: null } }),
    'consistency',
  );
  expect(missingReport?.status).toBe('fail');

  const inconsistent = itemOf(
    baseInput({
      integrity: {
        checked: true,
        failed: false,
        report: {
          missingFiles: ['library/a.md'],
          unindexedFiles: ['library/b.md', 'library/c.md'],
          staleChunks: ['chunk-1'],
        },
      },
    }),
    'consistency',
  );
  expect(inconsistent).toMatchObject({
    status: 'warn',
    summary: '发现 4 处不一致',
    action: { kind: 'export' },
  });
});

test('损坏恢复：无记录正常、有记录注意并导出、查询失败异常', () => {
  expect(itemOf(baseInput(), 'recovery')).toMatchObject({ status: 'ok' });
  const recovered = itemOf(
    baseInput({
      recovery: { info: { quarantinedFile: 'corrupt-1.db' }, failed: false },
    }),
    'recovery',
  );
  expect(recovered).toMatchObject({ status: 'warn', action: { kind: 'export' } });
  expect(recovered?.summary).toContain('建议导出诊断包');
  expect(itemOf(baseInput({ recovery: { info: null, failed: true } }), 'recovery')?.status).toBe(
    'fail',
  );
});

test('备份：7 天边界、超过 7 天、无备份、仅损坏隔离、时间无效与读取失败', () => {
  expect(BACKUP_FRESH_DAYS).toBe(7);
  expect(BACKUP_FRESH_MS).toBe(7 * 24 * 60 * 60 * 1000);

  const exactlyBoundary = itemOf(
    baseInput({
      backups: {
        entries: [{ kind: 'state', modifiedAt: '2026-12-20T00:00:00.000Z' }],
        failed: false,
      },
    }),
    'backups',
  );
  expect(exactlyBoundary).toMatchObject({ status: 'ok', summary: '最新备份在 7 天内' });

  const justOver = itemOf(
    baseInput({
      backups: {
        entries: [{ kind: 'state', modifiedAt: '2026-12-19T23:59:59.999Z' }],
        failed: false,
      },
    }),
    'backups',
  );
  expect(justOver).toMatchObject({ status: 'warn', action: { kind: 'view-backups' } });
  expect(justOver?.summary).toContain('超过 7 天');

  const none = itemOf(baseInput({ backups: { entries: [], failed: false } }), 'backups');
  expect(none).toMatchObject({
    status: 'warn',
    summary: '还没有数据库备份',
    action: { kind: 'view-backups' },
  });

  const corruptOnly = itemOf(
    baseInput({
      backups: {
        entries: [{ kind: 'corrupt', modifiedAt: '2026-12-26T00:00:00.000Z' }],
        failed: false,
      },
    }),
    'backups',
  );
  expect(corruptOnly?.summary).toBe('还没有数据库备份');

  const invalidTime = itemOf(
    baseInput({
      backups: {
        entries: [
          { kind: 'state', modifiedAt: '' },
          { kind: 'state', modifiedAt: '不是时间' },
        ],
        failed: false,
      },
    }),
    'backups',
  );
  expect(invalidTime).toMatchObject({ status: 'warn', summary: '最新备份时间无法识别' });

  const invalidNow = itemOf(baseInput({ now: '无效时间' }), 'backups');
  expect(invalidNow).toMatchObject({ status: 'warn' });
  expect(invalidNow?.summary).toContain('当前时间无法识别');

  expect(itemOf(baseInput({ backups: { entries: [], failed: true } }), 'backups')?.status).toBe(
    'fail',
  );
});

test('索引漂移：一致正常、漂移注意并重建、未知与无快照注意', () => {
  expect(itemOf(baseInput(), 'index')).toMatchObject({ status: 'ok' });
  expect(
    itemOf(baseInput({ snapshot: { services: [], index: { drift: true } } }), 'index'),
  ).toMatchObject({ status: 'warn', action: { kind: 'rebuild-index' } });
  expect(
    itemOf(baseInput({ snapshot: { services: [], index: { drift: null } } }), 'index'),
  ).toMatchObject({ status: 'warn', action: { kind: 'refresh' } });
  expect(itemOf(baseInput({ snapshot: null }), 'index')).toMatchObject({
    status: 'warn',
    action: { kind: 'refresh' },
  });
});

test('服务健康：全部可用含未启用项正常、任一异常列出名称、无快照注意', () => {
  expect(itemOf(baseInput(), 'services')?.status).toBe('ok');
  const degraded = itemOf(
    baseInput({
      snapshot: {
        services: [
          { name: '内置检索引擎', status: 'ok' },
          { name: 'oMLX', status: 'warn' },
          { name: 'MinerU', status: 'warn' },
        ],
        index: { drift: false },
      },
    }),
    'services',
  );
  expect(degraded).toMatchObject({ status: 'warn', summary: '不可用：oMLX、MinerU' });
  expect(degraded?.action).toBeUndefined();
  expect(itemOf(baseInput({ snapshot: null }), 'services')).toMatchObject({
    status: 'warn',
    action: { kind: 'refresh' },
  });
});

test('更新与回滚：未注入时不出现；失败/无信息/曾回滚/有回滚候选注意；正常正常', () => {
  const withoutUpdater = buildHealthReport(baseInput({ updater: null }));
  expect(withoutUpdater.items.some((item) => item.id === 'update')).toBe(false);
  expect(withoutUpdater.overall).toBe('ok');

  expect(itemOf(baseInput({ updater: { info: null, failed: true } }), 'update')).toMatchObject({
    status: 'warn',
    action: { kind: 'check-update' },
  });
  expect(itemOf(baseInput({ updater: { info: null, failed: false } }), 'update')?.status).toBe(
    'warn',
  );
  const rolledBack = itemOf(
    baseInput({ updater: { info: { available: false, rolledBackTo: '0.4.0' }, failed: false } }),
    'update',
  );
  expect(rolledBack?.summary).toContain('0.4.0');
  expect(rolledBack?.status).toBe('warn');
  expect(
    itemOf(baseInput({ updater: { info: { available: true }, failed: false } }), 'update'),
  ).toMatchObject({ status: 'warn', summary: '存在上一版备份可回滚' });
  expect(itemOf(baseInput(), 'update')?.status).toBe('ok');
});

test('overall 取各项最差：warn 拉为注意，fail 拉为异常', () => {
  const warned = buildHealthReport(
    baseInput({ snapshot: { services: [], index: { drift: true } } }),
  );
  expect(warned.overall).toBe('warn');
  const failed = buildHealthReport(baseInput({ recovery: { info: null, failed: true } }));
  expect(failed.overall).toBe('fail');
});

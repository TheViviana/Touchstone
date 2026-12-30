import { expect, test, vi } from 'vitest';
import {
  createTauriDatabaseBackups,
  createTauriDatabaseMaintenance,
  createTauriDbRecovery,
} from './database';

test('调用 db_rebuild_from_markdown 并返回校验后的重建结果', async () => {
  const invoke = vi.fn(async () => ({
    notes: 4,
    versions: 4,
    skipped: [{ path: 'library/bad.md', reason: '笔记缺少 frontmatter' }],
  }));
  const maintenance = createTauriDatabaseMaintenance(invoke);
  await expect(maintenance.rebuildFromMarkdown()).resolves.toEqual({
    notes: 4,
    versions: 4,
    skipped: [{ path: 'library/bad.md', reason: '笔记缺少 frontmatter' }],
  });
  expect(invoke).toHaveBeenCalledWith('db_rebuild_from_markdown');
});

test('返回结构非法或 IPC 拒绝时映射为 STATE_INVALID', async () => {
  const malformed = createTauriDatabaseMaintenance(vi.fn(async () => ({ notes: 'x' })));
  await expect(malformed.rebuildFromMarkdown()).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: 'Invalid database rebuild result format',
  });

  const nullResult = createTauriDatabaseMaintenance(vi.fn(async () => null));
  await expect(nullResult.rebuildFromMarkdown()).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });

  const rejected = createTauriDatabaseMaintenance(
    vi.fn(async () => {
      throw { code: 'WORKSPACE_INVALID', message: '磁盘只读' };
    }),
  );
  await expect(rejected.rebuildFromMarkdown()).rejects.toMatchObject({
    code: 'WORKSPACE_INVALID',
    message: '磁盘只读',
  });
});

test('调用 db_list_backups / db_restore_backup 并校验返回结构', async () => {
  const invoke = vi.fn(async (command: string) => {
    if (command === 'db_list_backups') {
      return [
        {
          name: 'state-20261227-100000.db',
          kind: 'state',
          size: 4096,
          modifiedAt: '2026-12-27 10:00:00',
        },
        {
          name: 'corrupt-20261227T000000000Z.db',
          kind: 'corrupt',
          size: 12,
          modifiedAt: '2026-12-27 00:00:00',
        },
      ];
    }
    return { restored: 'state-20261227-100000.db', backupBefore: 'state-20261227-110000.db' };
  });
  const backups = createTauriDatabaseBackups(invoke);
  await expect(backups.list()).resolves.toHaveLength(2);
  await expect(backups.restore('state-20261227-100000.db')).resolves.toEqual({
    restored: 'state-20261227-100000.db',
    backupBefore: 'state-20261227-110000.db',
  });
  expect(invoke).toHaveBeenCalledWith('db_list_backups');
  expect(invoke).toHaveBeenCalledWith('db_restore_backup', { name: 'state-20261227-100000.db' });
});

test('备份列表/恢复结果非法映射 STATE_INVALID，IPC 错误码原样保留', async () => {
  await expect(
    createTauriDatabaseBackups(
      vi.fn(async () => [{ name: '', kind: 'state', size: 1, modifiedAt: 't' }]),
    ).list(),
  ).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: 'Invalid database backup list format',
  });
  await expect(
    createTauriDatabaseBackups(
      vi.fn(async () => [{ name: 'a.db', kind: 'other', size: 1, modifiedAt: 't' }]),
    ).list(),
  ).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(
    createTauriDatabaseBackups(vi.fn(async () => ({ restored: '', backupBefore: null }))).restore(
      'state-a.db',
    ),
  ).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: 'Invalid database restore result format',
  });
  await expect(
    createTauriDatabaseBackups(
      vi.fn(async () => ({ restored: 'state-a.db', backupBefore: 1 })),
    ).restore('state-a.db'),
  ).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(
    createTauriDatabaseBackups(
      vi.fn(async () => {
        throw { code: 'DB_RESTORE_FAILED', message: '校验失败' };
      }),
    ).restore('state-a.db'),
  ).rejects.toMatchObject({ code: 'DB_RESTORE_FAILED', message: '校验失败' });
});

test('db_recovery_status 支持无告知、有告知与非法结构', async () => {
  await expect(createTauriDbRecovery(vi.fn(async () => null)).status()).resolves.toBeNull();
  await expect(
    createTauriDbRecovery(
      vi.fn(async () => ({
        quarantinedFile: 'corrupt-x.db',
        rebuiltNotes: 2,
        rebuiltVersions: 2,
        recoveredAt: '2026-12-27T10:00:00+08:00',
      })),
    ).status(),
  ).resolves.toEqual({
    quarantinedFile: 'corrupt-x.db',
    rebuiltNotes: 2,
    rebuiltVersions: 2,
    recoveredAt: '2026-12-27T10:00:00+08:00',
  });
  await expect(
    createTauriDbRecovery(vi.fn(async () => ({ quarantinedFile: '', rebuiltNotes: 0 }))).status(),
  ).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: 'Invalid database recovery status format',
  });
  await expect(createTauriDbRecovery(vi.fn(async () => 'bad')).status()).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
});

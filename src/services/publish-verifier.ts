import type { Locale, Note } from '@kernel';
import { DEFAULT_LOCALE, TouchstoneError, docIdFor, translate } from '@kernel';
import type {
  MaintenanceHealth,
  ProgramOutput,
  PublishLog,
  PublishLogWriter,
  PublishRecord,
  PublishStorage,
  RagMaintenance,
  RagPublisher,
  RebuildInput,
} from '@ports';
import type { PublishService } from './publish-service';

/**
 * 重建索引：退出码非 0 或进程起不来一律 RAG_PUBLISH_FAILED。
 * 放在服务层而不是适配器，是因为"失败后不得 reload、必须回滚"属于发布事务的一部分。
 */
export async function rebuildIndex(
  maintenance: RagMaintenance,
  input: RebuildInput,
  locale: Locale = DEFAULT_LOCALE,
): Promise<ProgramOutput> {
  let output: ProgramOutput;
  try {
    output = await maintenance.rebuild(input);
  } catch (error) {
    throw new TouchstoneError(
      'RAG_PUBLISH_FAILED',
      translate(locale, 'service.staging.verify.rebuildSpawnFailed'),
      { cause: error },
    );
  }
  if (output.exitCode !== 0) {
    throw new TouchstoneError(
      'RAG_PUBLISH_FAILED',
      translate(locale, 'service.staging.verify.rebuildFailed', { exitCode: output.exitCode }),
      {
        cause: { exitCode: output.exitCode, stdout: output.stdout, stderr: output.stderr },
      },
    );
  }
  return output;
}

/** 桥拒绝重载同样是发布失败：磁盘索引已更新，进程里却还是旧的。 */
export async function reloadIndex(
  maintenance: RagMaintenance,
  locale: Locale = DEFAULT_LOCALE,
): Promise<{ reloaded: boolean; loadedFp: string }> {
  const result = await maintenance.reload();
  if (!result.reloaded) {
    throw new TouchstoneError(
      'RAG_PUBLISH_FAILED',
      translate(locale, 'service.staging.verify.reloadRejected'),
    );
  }
  return result;
}

export interface VerifyIndexDeps {
  maintenance: RagMaintenance;
  /** 期望出现在 `/docs` 的发布标题；不传则只校验漂移（首次发布回滚后无旧标题可查）。 */
  expectedTitle?: string;
  /** 期望该标题在 `/docs` 里存在还是不存在，缺省 `present`。 */
  expected?: 'present' | 'absent';
}

/**
 * 重载后的校验（R7）：`/health` 的 `drift=true` 一律视为失败；
 * `/docs` 里没有（或仍留着）该标题同样是失败。两种情况都抛 RAG_VERIFY_FAILED。
 */
export async function verifyIndex(
  deps: VerifyIndexDeps,
  locale: Locale = DEFAULT_LOCALE,
): Promise<MaintenanceHealth> {
  const health = await deps.maintenance.health();
  if (health.drift) {
    throw new TouchstoneError(
      'RAG_VERIFY_FAILED',
      translate(locale, 'service.staging.verify.drift', { chunks: health.chunks }),
      {
        cause: { chunksFileFp: health.chunksFileFp, loadedFp: health.loadedFp },
      },
    );
  }
  if (!deps.expectedTitle) return health;

  const docs = await deps.maintenance.docs();
  const present = docs.some((doc) => doc.title === deps.expectedTitle);
  const wantPresent = (deps.expected ?? 'present') === 'present';
  if (present !== wantPresent) {
    throw new TouchstoneError(
      'RAG_VERIFY_FAILED',
      wantPresent
        ? translate(locale, 'service.staging.verify.missingInDocs', {
            title: deps.expectedTitle,
          })
        : translate(locale, 'service.staging.verify.stillInDocs', {
            title: deps.expectedTitle,
          }),
    );
  }
  return health;
}

export interface RestoreDeps {
  storage: PublishStorage;
  log: PublishLog & PublishLogWriter;
  publisher: RagPublisher;
  /** 失败的那次发布记录。 */
  record: PublishRecord;
  /** 发布前的文档字节；null 表示本次是首次发布，回滚时直接删除新文件。 */
  previousBody: string | null;
  /** 发布前的记录；null 表示本次是首次发布，回滚时删掉记录。 */
  previousLog: PublishRecord | null;
}

/** 文本原子写：临时文件 + rename；失败时尽力清掉临时文件，不覆盖目标。 */
async function writeText(storage: PublishStorage, path: string, contents: string): Promise<void> {
  const temp = await storage.writeTemp(path, contents);
  try {
    await storage.rename(temp, path);
  } catch (error) {
    try {
      await storage.remove(temp);
    } catch {
      // 清理失败不覆盖真正的写入错误，目标文件仍是旧字节。
    }
    throw error;
  }
}

/** 把文档标记为不一致（`publish-log.status='failed'`）并抛 RAG_ROLLBACK_FAILED。 */
async function markInconsistent(
  deps: RestoreDeps,
  cause: unknown,
  locale: Locale = DEFAULT_LOCALE,
): Promise<never> {
  try {
    await deps.publisher.rollback(deps.record);
  } catch (markError) {
    throw new TouchstoneError(
      'RAG_ROLLBACK_FAILED',
      translate(locale, 'service.staging.verify.rollbackMarkFailed', {
        docId: deps.record.docId,
      }),
      { cause: { rollback: cause, mark: markError } },
    );
  }
  throw new TouchstoneError(
    'RAG_ROLLBACK_FAILED',
    translate(locale, 'service.staging.verify.rollbackFailed', { docId: deps.record.docId }),
    {
      cause,
    },
  );
}

/** 只做文件级恢复：旧文档字节与旧记录；恢复失败即回滚失败。 */
export async function restorePublishedDocument(
  deps: RestoreDeps,
  locale: Locale = DEFAULT_LOCALE,
): Promise<void> {
  try {
    if (deps.previousBody === null) {
      await deps.storage.remove(deps.record.docPath);
    } else {
      await writeText(deps.storage, deps.record.docPath, deps.previousBody);
    }
    if (deps.previousLog) {
      await deps.log.write(deps.previousLog);
    } else {
      await deps.log.remove(deps.record.docId);
    }
  } catch (error) {
    await markInconsistent(deps, error, locale);
  }
}

export interface RollbackPublishDeps extends RestoreDeps {
  maintenance: RagMaintenance;
  rebuild: RebuildInput;
}

/**
 * 回滚后 `/docs` 的期望值：文档是否该出现只看旧文档字节有没有被放回（`previousBody`），
 * 不能只看有没有旧记录——撤回后的记录仍在（status=withdrawn），但文档已移出，回滚也不会放回。
 */
function rollbackExpectation(
  deps: RestoreDeps,
): Pick<VerifyIndexDeps, 'expectedTitle' | 'expected'> {
  if (deps.previousBody !== null) {
    // 旧文档已放回；没有旧记录时（无主文档文件被放回）旧标题未知，只校验漂移。
    return deps.previousLog
      ? { expectedTitle: deps.previousLog.publishedTitle, expected: 'present' }
      : {};
  }
  return {
    expectedTitle: deps.previousLog?.publishedTitle ?? deps.record.publishedTitle,
    expected: 'absent',
  };
}

/**
 * 完整回滚：恢复旧文档与旧记录 → 重建 → 重载 → 按回滚后的旧状态校验。
 * 任一步失败都标记不一致并抛 RAG_ROLLBACK_FAILED（`Prompt.md` 6.6）。
 */
export async function rollbackPublish(
  deps: RollbackPublishDeps,
  locale: Locale = DEFAULT_LOCALE,
): Promise<void> {
  await restorePublishedDocument(deps, locale);
  try {
    await rebuildIndex(deps.maintenance, deps.rebuild, locale);
    await reloadIndex(deps.maintenance, locale);
    await verifyIndex(
      {
        maintenance: deps.maintenance,
        ...rollbackExpectation(deps),
      },
      locale,
    );
  } catch (error) {
    await markInconsistent(deps, error, locale);
  }
}

export interface PublishVerifierDeps {
  service: PublishService;
  log: PublishLog & PublishLogWriter;
  publisher: RagPublisher;
  storage: PublishStorage;
  maintenance: RagMaintenance;
  rebuild: RebuildInput;
  /** 发布事务的阶段回执：界面据此显示重建/重载/校验结果，不改变返回类型。 */
  observe?: (event: PublishStageEvent) => void;
}

/** 发布事务的阶段事件：只在对应阶段真正成功后发出。 */
export type PublishStageEvent =
  | { stage: 'rebuild'; exitCode: number }
  | { stage: 'reload'; reloaded: boolean; loadedFp: string }
  | { stage: 'verify'; drift: boolean; chunks: number };

export interface PublishVerifier {
  /** 发布事务：写文档 → 重建 → 重载 → 校验；失败按 R7 回滚后抛出原始错误码。 */
  publish(note: Note, locale?: Locale): Promise<PublishRecord>;
  /** 撤回事务：移出文档 → 重建 → 重载 → 校验文档已从 `/docs` 消失（重建失败不 reload）。 */
  withdraw(noteId: string, locale?: Locale): Promise<PublishRecord>;
}

export function createPublishVerifier(deps: PublishVerifierDeps): PublishVerifier {
  return {
    async publish(note, locale = DEFAULT_LOCALE) {
      const docId = docIdFor(note.id);
      const previousLog = await deps.log.read(docId);
      if (previousLog?.status === 'failed') {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.staging.verify.inconsistent', { docId }),
        );
      }
      const previousBody = previousLog ? await deps.storage.read(previousLog.docPath) : null;

      const record = await deps.service.publish(note, locale);
      const restore: RestoreDeps = {
        storage: deps.storage,
        log: deps.log,
        publisher: deps.publisher,
        record,
        previousBody,
        previousLog,
      };

      let rebuilt = false;
      try {
        const output = await rebuildIndex(deps.maintenance, deps.rebuild, locale);
        rebuilt = true;
        deps.observe?.({ stage: 'rebuild', exitCode: output.exitCode });
        const reloaded = await reloadIndex(deps.maintenance, locale);
        deps.observe?.({
          stage: 'reload',
          reloaded: reloaded.reloaded,
          loadedFp: reloaded.loadedFp,
        });
        const health = await verifyIndex(
          {
            maintenance: deps.maintenance,
            expectedTitle: record.publishedTitle,
          },
          locale,
        );
        deps.observe?.({ stage: 'verify', drift: health.drift, chunks: health.chunks });
        return record;
      } catch (error) {
        if (rebuilt) {
          await rollbackPublish(
            {
              ...restore,
              maintenance: deps.maintenance,
              rebuild: deps.rebuild,
            },
            locale,
          );
        } else {
          // R7：重建就没成功，不重试也不 reload，只把旧 JSON 放回去。
          await restorePublishedDocument(restore, locale);
        }
        throw error;
      }
    },

    async withdraw(noteId, locale = DEFAULT_LOCALE) {
      const docId = docIdFor(noteId);
      const previousLog = await deps.log.read(docId);
      if (previousLog?.status === 'failed') {
        throw new TouchstoneError(
          'STATE_INVALID',
          translate(locale, 'service.staging.verify.inconsistent', { docId }),
        );
      }
      const previousBody = previousLog ? await deps.storage.read(previousLog.docPath) : null;

      const record = await deps.service.withdraw(noteId, locale);
      const restore: RestoreDeps = {
        storage: deps.storage,
        log: deps.log,
        publisher: deps.publisher,
        record,
        previousBody,
        previousLog,
      };

      let rebuilt = false;
      try {
        const output = await rebuildIndex(deps.maintenance, deps.rebuild, locale);
        rebuilt = true;
        deps.observe?.({ stage: 'rebuild', exitCode: output.exitCode });
        const reloaded = await reloadIndex(deps.maintenance, locale);
        deps.observe?.({
          stage: 'reload',
          reloaded: reloaded.reloaded,
          loadedFp: reloaded.loadedFp,
        });
        const health = await verifyIndex(
          {
            maintenance: deps.maintenance,
            expectedTitle: record.publishedTitle,
            expected: 'absent',
          },
          locale,
        );
        deps.observe?.({ stage: 'verify', drift: health.drift, chunks: health.chunks });
        return record;
      } catch (error) {
        // 与发布对称：撤回后索引没跟上就恢复文档与记录并重建，不能让「原文已移出、索引还在」挂着。
        if (rebuilt) {
          await rollbackPublish(
            {
              ...restore,
              maintenance: deps.maintenance,
              rebuild: deps.rebuild,
            },
            locale,
          );
        } else {
          await restorePublishedDocument(restore, locale);
        }
        throw error;
      }
    },
  };
}

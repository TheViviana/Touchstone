import type { Locale, Note } from '@kernel';
import { DEFAULT_LOCALE, TouchstoneError, toTouchstoneError, translate } from '@kernel';
import type { MaintenanceHealth, PublishLease, PublishLock, RagMaintenance } from '@ports';

/** oMLX 探活面：`probe()` 成功即可用；401/403 由适配器映射成 LLM_AUTH_FAILED。 */
export interface LlmProbe {
  probe(): Promise<void>;
}

export interface PublishPreflightDeps {
  /** 桥的只读健康面：不可达或响应非法都视为发布失败。 */
  bridge: Pick<RagMaintenance, 'health'>;
  llm: LlmProbe;
}

/**
 * 固定顺序的第 1 步：先拿发布锁，再执行后续预检与写入（R13）。
 * 锁被占用时 `acquire` 抛 STATE_INVALID，任何写入都还没发生；无论成功失败都释放。
 * 释放失败不覆盖 `run` 的原始结果/异常：业务失败优先交给调用方定位，成功时释放失败照常上抛。
 */
export async function withPublishLock<T>(lock: PublishLock, run: () => Promise<T>): Promise<T> {
  const lease: PublishLease = await lock.acquire();
  let result: T | undefined;
  let failed = false;
  let failure: unknown;
  try {
    result = await run();
  } catch (error) {
    failed = true;
    failure = error;
  }

  try {
    await lease.release();
  } catch (error) {
    if (!failed) throw error;
    throw failure;
  }
  if (failed) throw failure;
  return result as T;
}

/**
 * 发布预检的第 2、3 步：RAG 桥 `/health` → oMLX 探活，任一失败都在写入前抛出。
 * - 桥不可达或 health 异常 → `RAG_PUBLISH_FAILED`
 * - oMLX 不可达 → `RAG_PUBLISH_FAILED` 且 `cause='LLM_UNAVAILABLE'`（`Prompt.md` 6.6 约定）
 * - oMLX 401/403 → 原样抛 `LLM_AUTH_FAILED`
 * 不新增错误码；漂移校验发生在重载之后，不在预检里重复判断。
 */
export async function checkPublishReady(
  deps: PublishPreflightDeps,
  locale: Locale = DEFAULT_LOCALE,
): Promise<MaintenanceHealth> {
  let health: MaintenanceHealth;
  try {
    health = await deps.bridge.health();
  } catch (error) {
    throw new TouchstoneError(
      'RAG_PUBLISH_FAILED',
      translate(locale, 'service.staging.preflight.bridgeUnavailable'),
      {
        cause: toTouchstoneError(error),
      },
    );
  }

  try {
    await deps.llm.probe();
  } catch (error) {
    const failure = toTouchstoneError(error);
    if (failure.code === 'LLM_AUTH_FAILED') throw failure;
    throw new TouchstoneError(
      'RAG_PUBLISH_FAILED',
      translate(locale, 'service.staging.preflight.llmUnavailable'),
      {
        cause: 'LLM_UNAVAILABLE',
      },
    );
  }

  return health;
}

/**
 * 生产组装点注入给发布服务的预检：签名与 `PublishServiceDeps.preflight` 对齐，
 * 由 `withPublishLock` 的调用方在拿到锁之后执行。
 */
export function createPublishPreflight(
  deps: PublishPreflightDeps,
): (note: Note, locale?: Locale) => Promise<void> {
  return async (_note, locale = DEFAULT_LOCALE) => {
    await checkPublishReady(deps, locale);
  };
}

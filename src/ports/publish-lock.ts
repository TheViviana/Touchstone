/** 发布锁租约：调用方必须在 `finally` 里释放，释放后其它发布才能进入。 */
export interface PublishLease {
  release(): Promise<void>;
}

/**
 * 单机单写者发布锁（`Prompt.md` 5.3 的 reviewed → published 守卫）：
 * 独占创建锁文件，已被占用时抛 `STATE_INVALID`，且必须先于任何写入执行。
 * 只保证单机单写者语义，不做分布式协调。
 */
export interface PublishLock {
  acquire(): Promise<PublishLease>;
}

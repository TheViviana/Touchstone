import type { Note } from '@kernel';
import type {
  PublishLock,
  PublishLog,
  PublishLogWriter,
  PublishRecord,
  PublishStatus,
  PublishStorage,
  RagMaintenance,
  RagPublisher,
  RebuildInput,
} from '@ports';
import { createPublishPreflight, withPublishLock } from './publish-preflight';
import type { LlmProbe } from './publish-preflight';
import { createPublishService } from './publish-service';
import { createPublishVerifier } from './publish-verifier';
import type { PublishStageEvent } from './publish-verifier';

/** 一次发布/撤回在三个控制点上拿到的结果；失败时后面的阶段保持 null。 */
export interface PublishSteps {
  rebuild: { exitCode: number } | null;
  reload: { reloaded: boolean; loadedFp: string } | null;
  verify: { drift: boolean; chunks: number } | null;
}

export interface PublishOutcome {
  action: 'publish' | 'withdraw';
  record: PublishRecord;
  steps: PublishSteps;
}

/** 界面只读的发布状态：下拉自 `publish-log`，不改笔记 frontmatter。 */
export interface PublishRecordView {
  noteId: string;
  docId: string;
  docUuid: string;
  docPath: string;
  publishedTitle: string;
  previousPublishedTitles: string[];
  contentHash: string;
  publishedAt: string;
  status: PublishStatus;
}

export interface PublishPipelineDeps {
  lock: PublishLock;
  publisher: RagPublisher;
  log: PublishLog & PublishLogWriter;
  storage: PublishStorage;
  maintenance: RagMaintenance;
  rebuild: RebuildInput;
  llm: LlmProbe;
}

export interface PublishPipeline {
  /** 发布事务：发布锁 → 预检（/health + oMLX）→ 写入 → 重建 → 重载 → 校验。 */
  publish(note: Note): Promise<PublishOutcome>;
  /** 撤回事务：发布锁 → 移出文档 → 重建 → 重载 → 校验 `/docs` 已消失。 */
  withdraw(noteId: string): Promise<PublishOutcome>;
  /** 发布记录（含已撤回与不一致），供界面标记列表与判断撤回入口。 */
  records(): Promise<PublishRecordView[]>;
}

function emptySteps(): PublishSteps {
  return { rebuild: null, reload: null, verify: null };
}

function applyStage(steps: PublishSteps, event: PublishStageEvent): void {
  if (event.stage === 'rebuild') {
    steps.rebuild = { exitCode: event.exitCode };
    return;
  }
  if (event.stage === 'reload') {
    steps.reload = { reloaded: event.reloaded, loadedFp: event.loadedFp };
    return;
  }
  steps.verify = { drift: event.drift, chunks: event.chunks };
}

function viewOf(record: PublishRecord): PublishRecordView {
  return {
    noteId: record.noteId,
    docId: record.docId,
    docUuid: record.docUuid,
    docPath: record.docPath,
    publishedTitle: record.publishedTitle,
    previousPublishedTitles: record.previousPublishedTitles,
    contentHash: record.contentHash,
    publishedAt: record.publishedAt,
    status: record.status,
  };
}

/**
 * 唯一生产组装点（R13/R15）：把发布锁、预检、发布服务与重建/重载/校验事务装在一起。
 * 预检在这里被注入 `createPublishService`，保证「锁 → /health → oMLX → 写入」的顺序不可绕过；
 * 单测断言的关键点就是这个注入一定存在。
 */
export function createPublishPipeline(deps: PublishPipelineDeps): PublishPipeline {
  const preflight = createPublishPreflight({ bridge: deps.maintenance, llm: deps.llm });
  const service = createPublishService({
    publisher: deps.publisher,
    log: deps.log,
    preflight,
  });

  let steps = emptySteps();
  const verifier = createPublishVerifier({
    service,
    publisher: deps.publisher,
    log: deps.log,
    storage: deps.storage,
    maintenance: deps.maintenance,
    rebuild: deps.rebuild,
    observe: (event) => applyStage(steps, event),
  });

  return {
    async publish(note) {
      steps = emptySteps();
      return withPublishLock(deps.lock, async () => {
        const record = await verifier.publish(note);
        return { action: 'publish' as const, record, steps };
      });
    },

    async withdraw(noteId) {
      steps = emptySteps();
      return withPublishLock(deps.lock, async () => {
        const record = await verifier.withdraw(noteId);
        return { action: 'withdraw' as const, record, steps };
      });
    },

    async records() {
      return (await deps.log.list()).map(viewOf);
    },
  };
}

/** 判断笔记当前能否发布：与发布服务同一准入集合（reviewed / published）。 */
export function canPublish(status: Note['status']): boolean {
  return status === 'reviewed' || status === 'published';
}

/** 发布状态对应的中文短语：界面与列表标记共用，避免两处文案漂移。 */
export function publishStatusLabel(status: PublishStatus): string {
  if (status === 'published') return '已发布';
  if (status === 'withdrawn') return '已撤回';
  return '不一致';
}

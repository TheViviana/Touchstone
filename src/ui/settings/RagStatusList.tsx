import type { KnowledgeStatus } from '@services';

/** 索引状态只读键值列表；从 RagPanel 拆出以保持单文件行数上限。 */
export function RagStatusList({ status }: { status: KnowledgeStatus }) {
  return (
    <dl className="settings-kv" data-testid="rag-status">
      <div>
        <dt>索引块数</dt>
        <dd>{status.chunks}</dd>
      </div>
      <div>
        <dt>向量维度</dt>
        <dd>{status.dim ?? '—'}</dd>
      </div>
      <div>
        <dt>索引版本</dt>
        <dd>{status.indexVersion || '—'}</dd>
      </div>
      <div>
        <dt>最近构建时间</dt>
        <dd>{status.builtAt || '—'}</dd>
      </div>
      <div>
        <dt>索引加载耗时</dt>
        <dd>{typeof status.loadMs === 'number' ? `${status.loadMs} ms` : '—'}</dd>
      </div>
      <div>
        <dt>上次错误</dt>
        <dd>{status.lastError || '无'}</dd>
      </div>
      <div>
        <dt>索引漂移</dt>
        <dd>{status.drift ? '有漂移' : '无漂移'}</dd>
      </div>
      <div>
        <dt>检索策略</dt>
        <dd>{status.strategy || '—'}</dd>
      </div>
      <div>
        <dt>已加载指纹</dt>
        <dd>{status.loadedFingerprint || '—'}</dd>
      </div>
      <div>
        <dt>磁盘指纹</dt>
        <dd>{status.chunksFingerprint || '—'}</dd>
      </div>
    </dl>
  );
}

import type { KnowledgeStatus } from '@services';
import { useT } from '../i18n/locale-context';

/** 索引状态只读键值列表；从 RagPanel 拆出以保持单文件行数上限。 */
export function RagStatusList({ status }: { status: KnowledgeStatus }) {
  const t = useT();
  return (
    <dl className="settings-kv" data-testid="rag-status">
      <div>
        <dt>{t('settings.rag.status.chunks')}</dt>
        <dd>{status.chunks}</dd>
      </div>
      <div>
        <dt>{t('settings.rag.status.dim')}</dt>
        <dd>{status.dim ?? '—'}</dd>
      </div>
      <div>
        <dt>{t('settings.rag.status.version')}</dt>
        <dd>{status.indexVersion || '—'}</dd>
      </div>
      <div>
        <dt>{t('settings.rag.status.builtAt')}</dt>
        <dd>{status.builtAt || '—'}</dd>
      </div>
      <div>
        <dt>{t('settings.rag.status.loadMs')}</dt>
        <dd>{typeof status.loadMs === 'number' ? `${status.loadMs} ms` : '—'}</dd>
      </div>
      <div>
        <dt>{t('settings.rag.status.lastError')}</dt>
        <dd>{status.lastError || t('settings.rag.status.none')}</dd>
      </div>
      <div>
        <dt>{t('settings.rag.status.drift')}</dt>
        <dd>
          {status.drift ? t('settings.rag.status.hasDrift') : t('settings.rag.status.noDrift')}
        </dd>
      </div>
      <div>
        <dt>{t('settings.rag.status.strategy')}</dt>
        <dd>{status.strategy || '—'}</dd>
      </div>
      <div>
        <dt>{t('settings.rag.status.loadedFp')}</dt>
        <dd>{status.loadedFingerprint || '—'}</dd>
      </div>
      <div>
        <dt>{t('settings.rag.status.diskFp')}</dt>
        <dd>{status.chunksFingerprint || '—'}</dd>
      </div>
    </dl>
  );
}

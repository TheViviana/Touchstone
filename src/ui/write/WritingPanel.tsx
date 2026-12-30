/**
 * AI 写作面板：编辑/校验/保存提示词包 YAML，生成后先看行级差异，点「接受写入」才回填正文。
 * 每次生成展示模型、提示词哈希、耗时与 token 估算（与 `.touchstone/generations/` 记录一致）。
 */
import { LOCALES, defaultPromptPackYaml } from '@kernel';
import type { PromptPackValidation } from '@kernel';
import type { WritingPackSummary, WritingProposal, WritingService } from '@services';
import { useEffect, useMemo, useState } from 'react';
import { AssistantContextBar } from '../assistant/AssistantContextBar';
import { buildExtraPrompt, selectedMemoryContext } from '../assistant/assistant-context';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { diffText } from '../staging/preview-diff';
import { ErrorBanner } from '../shell/ErrorBanner';
import { Icon } from '../shell/Icon';
import { useServices } from '../shell/services-context';

export interface WritingPanelProps {
  readonly service: WritingService;
  readonly noteId: string;
  readonly body: string;
  onAccept(text: string): void;
  onClose?(): void;
  onNotice?(message: string): void;
}

function validationText(validation: PromptPackValidation, t: ReturnType<typeof useT>): string {
  if (validation.ok && validation.pack) {
    return t('verdict.write.validationPassed', {
      name: validation.pack.name,
      version: validation.pack.version,
    });
  }
  return validation.errors.join(t('verdict.write.validationSeparator'));
}

export function WritingPanel({
  service,
  noteId,
  body,
  onAccept,
  onClose,
  onNotice,
}: WritingPanelProps) {
  const t = useT();
  const locale = useLocale();
  const { assistant } = useServices();
  const [packs, setPacks] = useState<WritingPackSummary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [yaml, setYaml] = useState(() => defaultPromptPackYaml(locale));
  const [loadingPacks, setLoadingPacks] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [promptId, setPromptId] = useState<string | null>(null);
  const [skillId, setSkillId] = useState<string | null>(null);
  const [proposal, setProposal] = useState<WritingProposal | null>(null);
  const [error, setError] = useState<ErrorDisplay | null>(null);
  const defaultPacks = useMemo(
    () => new Set(LOCALES.map((item) => defaultPromptPackYaml(item))),
    [],
  );

  // 语言切换时，若编辑区仍是任一语言的默认模板（用户未改过），同步为当前语言的默认包。
  useEffect(() => {
    setYaml((current) => (defaultPacks.has(current) ? defaultPromptPackYaml(locale) : current));
  }, [defaultPacks, locale]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const list = await service.listPacks(locale);
        if (cancelled) return;
        setPacks(list);
        const first = list[0];
        if (first) {
          setSelectedId(first.id);
          const raw = await service.loadPack(first.id);
          if (!cancelled) {
            if (raw === null) {
              setError({ message: t('verdict.write.packMissing', { id: first.id }) });
            } else {
              setYaml(raw);
            }
          }
        }
      } catch (reason) {
        if (!cancelled) {
          setError(errorDisplay(reason, t, 'verdict.write.error.packsLoad', locale));
        }
      } finally {
        if (!cancelled) setLoadingPacks(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [service, t, locale]);

  const validation = useMemo(() => service.validatePack(yaml, locale), [service, yaml, locale]);
  const diff = useMemo(
    () => (proposal ? diffText(proposal.original, proposal.proposal, 'markdown') : null),
    [proposal],
  );
  const canSave = validation.ok && !saving && !loadingPacks;
  const canGenerate =
    validation.ok && selectedId !== '' && body.trim() !== '' && !generating && !saving;

  async function refreshPacks(preferId: string) {
    try {
      const list = await service.listPacks(locale);
      setPacks(list);
      if (list.some((item) => item.id === preferId)) setSelectedId(preferId);
    } catch (reason) {
      setError(errorDisplay(reason, t, 'verdict.write.error.packRefresh', locale));
    }
  }

  async function handleSelect(id: string) {
    setSelectedId(id);
    setSaved(false);
    setError(null);
    setProposal(null);
    try {
      const raw = await service.loadPack(id);
      if (raw === null) {
        setError({ message: t('verdict.write.packMissing', { id }) });
        return;
      }
      setYaml(raw);
    } catch (reason) {
      setError(errorDisplay(reason, t, 'verdict.write.error.packLoad', locale));
    }
  }

  async function handleSave() {
    if (!validation.ok) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const result = await service.savePack(yaml, locale);
      setYaml(result.yaml);
      setSelectedId(result.pack.id);
      setSaved(true);
      setProposal(null);
      await refreshPacks(result.pack.id);
      onNotice?.(t('verdict.write.packSaved'));
    } catch (reason) {
      setError(errorDisplay(reason, t, 'verdict.write.error.packSave', locale));
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerate() {
    if (!canGenerate) return;
    setGenerating(true);
    setError(null);
    setProposal(null);
    try {
      const extraPrompt = buildExtraPrompt(assistant, 'editor', promptId, skillId, locale);
      const memoryContext = await selectedMemoryContext(
        assistant,
        'editor',
        instruction.trim() !== '' ? instruction : body.slice(0, 200),
      );
      const result = await service.generate(
        {
          noteId,
          body,
          packId: selectedId,
          ...(instruction.trim() !== '' ? { instruction: instruction.trim() } : {}),
          ...(extraPrompt ? { extraPrompt } : {}),
          ...(memoryContext ? { memoryContext } : {}),
        },
        locale,
      );
      setProposal(result);
      onNotice?.(t('verdict.write.generatedNotice'));
    } catch (reason) {
      setError(errorDisplay(reason, t, 'verdict.write.error.generate', locale));
    } finally {
      setGenerating(false);
    }
  }

  function handleAccept() {
    if (!proposal) return;
    const next = proposal.proposal;
    setProposal(null);
    onAccept(next);
  }

  return (
    <section className="writing-panel" aria-label={t('verdict.write.title')}>
      <div className="writing-panel__head">
        <strong>{t('verdict.write.title')}</strong>
        <span className="writing-panel__hint">{t('verdict.write.hint')}</span>
        {onClose && (
          <button
            type="button"
            className="button button--ghost button--icon"
            aria-label={t('verdict.write.close')}
            title={t('verdict.write.close')}
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        )}
      </div>

      <AssistantContextBar
        scope="editor"
        promptId={promptId}
        skillId={skillId}
        onPrompt={setPromptId}
        onSkill={setSkillId}
        disabled={generating}
      />

      <div className="writing-panel__row">
        <label className="writing-panel__label" htmlFor="writing-pack-select">
          {t('verdict.write.packLabel')}
        </label>
        <select
          id="writing-pack-select"
          className="input input--select"
          aria-label={t('verdict.write.packSelectAria')}
          value={selectedId}
          disabled={loadingPacks || packs.length === 0}
          onChange={(event) => void handleSelect(event.target.value)}
        >
          {packs.length === 0 && <option value="">{t('verdict.write.defaultPackOption')}</option>}
          {packs.map((pack) => (
            <option key={pack.id} value={pack.id}>
              {pack.name}
              {pack.valid ? '' : t('verdict.write.invalidPackSuffix')}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="button"
          aria-label={t('verdict.write.savePack')}
          disabled={!canSave}
          onClick={() => void handleSave()}
        >
          {saving ? t('verdict.write.saving') : t('verdict.write.savePack')}
        </button>
      </div>

      <textarea
        className="input writing-panel__yaml"
        aria-label={t('verdict.write.yamlAria')}
        spellCheck={false}
        rows={10}
        value={yaml}
        onChange={(event) => {
          setYaml(event.target.value);
          setSaved(false);
          setProposal(null);
        }}
      />
      <p
        className={`writing-panel__validation${validation.ok ? ' writing-panel__validation--ok' : ''}`}
        data-testid="pack-validation"
        role={validation.ok ? 'status' : 'alert'}
      >
        {validationText(validation, t)}
        {saved ? t('verdict.write.savedSuffix') : ''}
      </p>

      <div className="writing-panel__row">
        <label className="writing-panel__label" htmlFor="writing-instruction">
          {t('verdict.write.instructionLabel')}
        </label>
        <input
          id="writing-instruction"
          className="input"
          aria-label={t('verdict.write.instructionLabel')}
          placeholder={t('verdict.write.instructionPlaceholder')}
          value={instruction}
          onChange={(event) => setInstruction(event.target.value)}
        />
        <button
          type="button"
          className="button button--accent"
          aria-label={t('verdict.write.generate')}
          disabled={!canGenerate}
          title={body.trim() === '' ? t('verdict.write.bodyEmptyTitle') : undefined}
          onClick={() => void handleGenerate()}
        >
          {generating ? t('verdict.write.generating') : t('verdict.write.generate')}
        </button>
      </div>

      {error ? (
        <ErrorBanner
          message={error.message}
          detail={error.detail}
          code={error.code}
          testId="writing-error"
        />
      ) : null}

      {proposal && diff && (
        <div className="writing-proposal" data-testid="writing-proposal">
          <div className="writing-meta" data-testid="writing-meta">
            <span>{t('verdict.write.model', { model: proposal.record.model })}</span>
            <span>{t('verdict.write.promptHash', { hash: proposal.record.promptHash })}</span>
            <span>{t('verdict.write.duration', { ms: proposal.record.durationMs })}</span>
            <span>
              {t('verdict.write.tokenEstimate', { tokens: proposal.record.tokenEstimate })}
            </span>
          </div>
          {proposal.reasoning && proposal.reasoning.trim() !== '' && (
            <details className="reasoning-fold" data-testid="writing-reasoning">
              <summary>{t('verdict.write.reasoning')}</summary>
              <div className="reasoning-fold__text">{proposal.reasoning}</div>
            </details>
          )}
          <div className="staging-diff">
            <div className="staging-diff__head">
              <span>{t('verdict.write.diffPreview')}</span>
              <span className="staging-diff__stats" data-testid="writing-diff-stats">
                +{diff.additions} / -{diff.removals}
              </span>
            </div>
            {diff.lines.length === 0 ? (
              <p className="empty-hint" data-testid="writing-diff-empty">
                {t('verdict.write.diffEmpty')}
              </p>
            ) : (
              <ol className="staging-diff__list" data-testid="writing-diff">
                {diff.lines.map((line, index) => (
                  <li
                    key={`${index}-${line.kind}`}
                    className={`staging-diff__line staging-diff__line--${line.kind}`}
                  >
                    <span className="staging-diff__mark" aria-hidden="true">
                      {line.kind === 'add' ? '+' : line.kind === 'remove' ? '-' : ' '}
                    </span>
                    <span className="staging-diff__text">{line.text || ' '}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
          <div className="writing-panel__actions">
            <button
              type="button"
              className="button button--accent"
              aria-label={t('verdict.write.accept')}
              onClick={handleAccept}
            >
              {t('verdict.write.accept')}
            </button>
            <button
              type="button"
              className="button"
              aria-label={t('verdict.write.discard')}
              onClick={() => setProposal(null)}
            >
              {t('verdict.write.discard')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * AI 写作面板：编辑/校验/保存提示词包 YAML，生成后先看行级差异，点「接受写入」才回填正文。
 * 每次生成展示模型、提示词哈希、耗时与 token 估算（与 `.touchstone/generations/` 记录一致）。
 */
import { DEFAULT_PROMPT_PACK_YAML, toTouchstoneError } from '@kernel';
import type { PromptPackValidation } from '@kernel';
import type { WritingPackSummary, WritingProposal, WritingService } from '@services';
import { useEffect, useMemo, useState } from 'react';
import { AssistantContextBar } from '../assistant/AssistantContextBar';
import { buildExtraPrompt, selectedMemoryContext } from '../assistant/assistant-context';
import { diffText } from '../staging/preview-diff';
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

function validationText(validation: PromptPackValidation): string {
  if (validation.ok && validation.pack) {
    return `校验通过：${validation.pack.name}（v${validation.pack.version}）`;
  }
  return validation.errors.join('；');
}

export function WritingPanel({
  service,
  noteId,
  body,
  onAccept,
  onClose,
  onNotice,
}: WritingPanelProps) {
  const { assistant } = useServices();
  const [packs, setPacks] = useState<WritingPackSummary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [yaml, setYaml] = useState(DEFAULT_PROMPT_PACK_YAML);
  const [loadingPacks, setLoadingPacks] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [promptId, setPromptId] = useState<string | null>(null);
  const [skillId, setSkillId] = useState<string | null>(null);
  const [proposal, setProposal] = useState<WritingProposal | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const list = await service.listPacks();
        if (cancelled) return;
        setPacks(list);
        const first = list[0];
        if (first) {
          setSelectedId(first.id);
          const raw = await service.loadPack(first.id);
          if (!cancelled) {
            if (raw === null) {
              setError(`提示词包不存在：${first.id}`);
            } else {
              setYaml(raw);
            }
          }
        }
      } catch (reason) {
        if (!cancelled) setError(toTouchstoneError(reason).message);
      } finally {
        if (!cancelled) setLoadingPacks(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [service]);

  const validation = useMemo(() => service.validatePack(yaml), [service, yaml]);
  const diff = useMemo(
    () => (proposal ? diffText(proposal.original, proposal.proposal, 'markdown') : null),
    [proposal],
  );
  const canSave = validation.ok && !saving && !loadingPacks;
  const canGenerate =
    validation.ok && selectedId !== '' && body.trim() !== '' && !generating && !saving;

  async function refreshPacks(preferId: string) {
    try {
      const list = await service.listPacks();
      setPacks(list);
      if (list.some((item) => item.id === preferId)) setSelectedId(preferId);
    } catch (reason) {
      setError(toTouchstoneError(reason).message);
    }
  }

  async function handleSelect(id: string) {
    setSelectedId(id);
    setSaved(false);
    setError('');
    setProposal(null);
    try {
      const raw = await service.loadPack(id);
      if (raw === null) {
        setError(`提示词包不存在：${id}`);
        return;
      }
      setYaml(raw);
    } catch (reason) {
      setError(toTouchstoneError(reason).message);
    }
  }

  async function handleSave() {
    if (!validation.ok) return;
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      const result = await service.savePack(yaml);
      setYaml(result.yaml);
      setSelectedId(result.pack.id);
      setSaved(true);
      setProposal(null);
      await refreshPacks(result.pack.id);
      onNotice?.('提示词包已保存');
    } catch (reason) {
      setError(toTouchstoneError(reason).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerate() {
    if (!canGenerate) return;
    setGenerating(true);
    setError('');
    setProposal(null);
    try {
      const extraPrompt = buildExtraPrompt(assistant, 'editor', promptId, skillId);
      const memoryContext = await selectedMemoryContext(
        assistant,
        'editor',
        instruction.trim() !== '' ? instruction : body.slice(0, 200),
      );
      const result = await service.generate({
        noteId,
        body,
        packId: selectedId,
        ...(instruction.trim() !== '' ? { instruction: instruction.trim() } : {}),
        ...(extraPrompt ? { extraPrompt } : {}),
        ...(memoryContext ? { memoryContext } : {}),
      });
      setProposal(result);
      onNotice?.('生成完成：请查看差异预览后决定是否写入');
    } catch (reason) {
      setError(toTouchstoneError(reason).message);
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
    <section className="writing-panel" aria-label="AI 写作">
      <div className="writing-panel__head">
        <strong>AI 写作</strong>
        <span className="writing-panel__hint">
          提示词包来自
          prompts/*.yaml；可叠加长期提示词、技能与回忆，生成只进入差异预览，接受后才写入正文。
        </span>
        {onClose && (
          <button
            type="button"
            className="button button--ghost button--icon"
            aria-label="关闭写作面板"
            title="关闭写作面板"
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
          提示词包
        </label>
        <select
          id="writing-pack-select"
          className="input input--select"
          aria-label="选择提示词包"
          value={selectedId}
          disabled={loadingPacks || packs.length === 0}
          onChange={(event) => void handleSelect(event.target.value)}
        >
          {packs.length === 0 && <option value="">默认模板（保存后创建）</option>}
          {packs.map((pack) => (
            <option key={pack.id} value={pack.id}>
              {pack.name}
              {pack.valid ? '' : '（校验未通过）'}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="button"
          aria-label="保存提示词包"
          disabled={!canSave}
          onClick={() => void handleSave()}
        >
          {saving ? '保存中…' : '保存提示词包'}
        </button>
      </div>

      <textarea
        className="input writing-panel__yaml"
        aria-label="提示词包 YAML"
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
        {validationText(validation)}
        {saved ? ' · 已保存' : ''}
      </p>

      <div className="writing-panel__row">
        <label className="writing-panel__label" htmlFor="writing-instruction">
          写作要求
        </label>
        <input
          id="writing-instruction"
          className="input"
          aria-label="写作要求"
          placeholder="可选，例如：更短、保留术语、改成列表"
          value={instruction}
          onChange={(event) => setInstruction(event.target.value)}
        />
        <button
          type="button"
          className="button button--accent"
          aria-label="生成改写"
          disabled={!canGenerate}
          title={body.trim() === '' ? '正文为空，无法生成' : undefined}
          onClick={() => void handleGenerate()}
        >
          {generating ? '生成中…' : '生成改写'}
        </button>
      </div>

      {error !== '' && (
        <p className="error-banner" role="alert" data-testid="writing-error">
          {error}
        </p>
      )}

      {proposal && diff && (
        <div className="writing-proposal" data-testid="writing-proposal">
          <div className="writing-meta" data-testid="writing-meta">
            <span>模型：{proposal.record.model}</span>
            <span>提示词哈希：{proposal.record.promptHash}</span>
            <span>耗时：{proposal.record.durationMs} ms</span>
            <span>token 估算：{proposal.record.tokenEstimate}</span>
          </div>
          {proposal.reasoning && proposal.reasoning.trim() !== '' && (
            <details className="reasoning-fold" data-testid="writing-reasoning">
              <summary>思考过程</summary>
              <div className="reasoning-fold__text">{proposal.reasoning}</div>
            </details>
          )}
          <div className="staging-diff">
            <div className="staging-diff__head">
              <span>差异预览</span>
              <span className="staging-diff__stats" data-testid="writing-diff-stats">
                +{diff.additions} / -{diff.removals}
              </span>
            </div>
            {diff.lines.length === 0 ? (
              <p className="empty-hint" data-testid="writing-diff-empty">
                改写结果与原文一致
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
              aria-label="接受写入"
              onClick={handleAccept}
            >
              接受写入
            </button>
            <button
              type="button"
              className="button"
              aria-label="放弃建议"
              onClick={() => setProposal(null)}
            >
              放弃建议
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

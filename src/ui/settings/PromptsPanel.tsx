import type { MessageKey } from '@kernel';
import type { AssistantScope, LibraryPrompt } from '@services';
import { useEffect, useRef, useState } from 'react';
import { MarkdownImportButton } from '../assistant/MarkdownImportButton';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { useServices } from '../shell/services-context';
import { useScopeMemories, useScopePrompts } from '../assistant/useAssistantLibrary';
import { useChatPrefsForm } from './chat-prefs-form';
import { PromptVariablesCard } from './PromptVariablesCard';
import { useRovingGroup } from './settings-keyboard';
import { SettingsEffectBadge } from './SettingsEffectBadge';
import { useDraftState, useSettingsDirty } from './SettingsDrafts';
import { SettingsSaveBar } from './SettingsSaveBar';
import { SettingsTabs } from './SettingsTabs';

const SCOPES: ReadonlyArray<{ id: AssistantScope; labelKey: MessageKey }> = [
  { id: 'editor', labelKey: 'settings.library.scope.editor' },
  { id: 'chat', labelKey: 'settings.library.scope.chat' },
];

type PromptTab = 'prompts' | 'memories' | 'system';
type PendingReplace =
  | { kind: 'edit'; prompt: LibraryPrompt }
  | { kind: 'new' }
  | { kind: 'import'; filename: string; text: string }
  | { kind: 'scope'; scope: AssistantScope };

export interface PromptsPanelProps {
  /** 搜索跳转：目标页签与触发序号。 */
  jumpTab?: string;
  jumpNonce?: number;
}

/** 助手资料：提示词库、回忆与系统提示词三页签；作用域（编辑 / 问答）仅在提示词与回忆页签显示。 */
export function PromptsPanel({ jumpTab, jumpNonce }: PromptsPanelProps = {}) {
  const t = useT();
  const locale = useLocale();
  const { promptLibrary, memoryStore } = useServices().assistant;
  const [tab, setTab] = useDraftState<PromptTab>('settings.prompts.tab', () => 'prompts');
  const [scope, setScope] = useDraftState<AssistantScope>('settings.prompts.scope', () => 'editor');
  const prompts = useScopePrompts(scope);
  const memories = useScopeMemories(scope);
  const chatPrefs = useChatPrefsForm(locale, 'system');
  const [editingId, setEditingId] = useDraftState<string | null>(
    'settings.prompts.editingId',
    () => null,
  );
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useDraftState('settings.prompts.name', () => '');
  const [description, setDescription] = useDraftState('settings.prompts.description', () => '');
  const [content, setContent] = useDraftState('settings.prompts.content', () => '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<ErrorDisplay | null>(null);
  const [pendingReplace, setPendingReplace] = useState<PendingReplace | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [memoryDraft, setMemoryDraft] = useDraftState('settings.prompts.memoryDraft', () => '');
  const promptFormRef = useRef<HTMLDivElement | null>(null);
  const original = editingId ? prompts.find((prompt) => prompt.id === editingId) : undefined;
  const promptDirty = original
    ? name !== original.name || description !== original.description || content !== original.content
    : name.trim() !== '' || description.trim() !== '' || content.trim() !== '';
  useSettingsDirty('prompts', promptDirty || chatPrefs.dirty || memoryDraft.trim() !== '');
  const scopeKeys = useRovingGroup<HTMLDivElement>(
    '.seg__btn',
    SCOPES.length,
    (index) => {
      const item = SCOPES[index];
      if (item) requestScope(item.id);
    },
    true,
  );

  useEffect(() => {
    if (jumpNonce && (jumpTab === 'prompts' || jumpTab === 'memories' || jumpTab === 'system')) {
      setTab(jumpTab);
    }
  }, [jumpNonce, jumpTab, setTab]);

  function switchScope(next: AssistantScope): void {
    setScope(next);
    resetForm();
  }

  function requestScope(next: AssistantScope): void {
    if (next === scope) return;
    if (promptDirty) {
      setPendingReplace({ kind: 'scope', scope: next });
      return;
    }
    switchScope(next);
  }

  function editPrompt(prompt: LibraryPrompt): void {
    setEditingId(prompt.id);
    setFormOpen(true);
    setName(prompt.name);
    setDescription(prompt.description);
    setContent(prompt.content);
    setMessage('');
    setError(null);
    setPendingReplace(null);
    requestAnimationFrame(() =>
      promptFormRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }),
    );
  }

  function requestEditPrompt(prompt: LibraryPrompt): void {
    if (promptDirty) {
      setPendingReplace({ kind: 'edit', prompt });
      return;
    }
    editPrompt(prompt);
  }

  function openNewPrompt(): void {
    resetForm();
    setFormOpen(true);
  }

  function requestNewPrompt(): void {
    if (promptDirty) {
      setPendingReplace({ kind: 'new' });
      return;
    }
    openNewPrompt();
  }

  function resetForm(): void {
    setEditingId(null);
    setFormOpen(false);
    setName('');
    setDescription('');
    setContent('');
    setMessage('');
    setError(null);
    setPendingReplace(null);
  }

  function applyReplace(pending: PendingReplace): void {
    setPendingReplace(null);
    if (pending.kind === 'edit') editPrompt(pending.prompt);
    else if (pending.kind === 'new') openNewPrompt();
    else if (pending.kind === 'import') importPrompt(pending.filename, pending.text);
    else switchScope(pending.scope);
  }

  function savePrompt(): void {
    try {
      const saved = promptLibrary.save(scope, {
        ...(editingId ? { id: editingId } : {}),
        name,
        description,
        content,
      });
      setEditingId(saved.id);
      setName(saved.name);
      setDescription(saved.description);
      setContent(saved.content);
      setMessage(t('settings.library.prompts.saved', { name: saved.name }));
      setError(null);
    } catch (cause) {
      setError(errorDisplay(cause, t, 'settings.library.saveFailed', locale));
    }
  }

  function importPrompt(filename: string, text: string): void {
    try {
      const saved = promptLibrary.importMarkdown(scope, filename, text);
      editPrompt(saved);
      setMessage(t('settings.library.prompts.imported', { filename, name: saved.name }));
      setError(null);
    } catch (cause) {
      setError(errorDisplay(cause, t, 'settings.library.importFailed', locale));
    }
  }

  function requestImportPrompt(filename: string, text: string): void {
    if (promptDirty) {
      setPendingReplace({ kind: 'import', filename, text });
      return;
    }
    importPrompt(filename, text);
  }

  function removePrompt(promptId: string): void {
    promptLibrary.remove(scope, promptId);
    if (editingId === promptId) resetForm();
    setConfirmDelete(null);
  }

  function removeMemory(memoryId: string): void {
    memoryStore.remove(scope, memoryId);
    setConfirmDelete(null);
  }

  function collectMemory(): void {
    const saved = memoryStore.collect(scope, memoryDraft);
    if (!saved) {
      setError({ message: t('settings.library.memories.empty') });
      return;
    }
    setMemoryDraft('');
    setError(null);
    setMessage(t('settings.library.memories.collectedMessage'));
  }

  const scopeControl = (
    <div
      ref={scopeKeys.containerRef}
      className="seg"
      role="group"
      aria-label={t('settings.library.prompts.scopeGroupAria')}
      onKeyDown={scopeKeys.onKeyDown}
    >
      {SCOPES.map((item) => (
        <button
          key={item.id}
          type="button"
          className="seg__btn"
          data-testid={`prompts-scope-${item.id}`}
          aria-pressed={scope === item.id}
          tabIndex={scope === item.id ? 0 : -1}
          onClick={() => requestScope(item.id)}
        >
          {t(item.labelKey)}
        </button>
      ))}
    </div>
  );

  return (
    <div className="settings-panel" data-testid="settings-panel-prompts">
      <SettingsTabs<PromptTab>
        tabs={[
          { id: 'prompts', label: t('settings.library.tab.prompts') },
          { id: 'memories', label: t('settings.library.tab.memories') },
          { id: 'system', label: t('settings.library.tab.system') },
        ]}
        active={tab}
        onChange={(next) => {
          setTab(next);
          setMessage('');
          setError(null);
        }}
        ariaLabel={t('settings.library.tabsAria')}
        testIdPrefix="prompts-tab"
      />

      {tab === 'prompts' ? (
        <section className="settings-card" data-search-anchor="card-prompts">
          <div className="settings-card__head">
            <div className="settings-card__title-row">
              <h3 className="settings-card__title">
                {t('settings.library.prompts.builtinTitle', { count: prompts.length })}
              </h3>
              <SettingsEffectBadge effect="save" />
            </div>
            <p className="settings-card__desc">{t('settings.library.prompts.desc')}</p>
          </div>
          {scopeControl}
          <ul className="settings-list" data-testid="prompt-list">
            {prompts.map((prompt) => (
              <li key={prompt.id} className="settings-list__item" data-testid="prompt-item">
                <div className="settings-list__body">
                  <strong>
                    {prompt.name}
                    {prompt.source === 'import' ? t('settings.library.importedTag') : ''}
                  </strong>
                  <span className="settings-hint">
                    {prompt.description || prompt.content.slice(0, 80)}
                  </span>
                </div>
                <div className="settings-list__actions">
                  <button
                    type="button"
                    className="button button--ghost"
                    onClick={() => requestEditPrompt(prompt)}
                  >
                    {t('settings.library.edit')}
                  </button>
                  {confirmDelete === `prompt:${prompt.id}` ? (
                    <>
                      <button
                        type="button"
                        className="button button--danger"
                        data-testid="prompt-delete-confirm"
                        onClick={() => removePrompt(prompt.id)}
                      >
                        {t('settings.library.deleteConfirm')}
                      </button>
                      <button
                        type="button"
                        className="button button--ghost"
                        onClick={() => setConfirmDelete(null)}
                      >
                        {t('common.cancel')}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="button button--ghost"
                      onClick={() => setConfirmDelete(`prompt:${prompt.id}`)}
                    >
                      {t('common.delete')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="settings-inline-actions">
            <button
              type="button"
              className="button button--ghost"
              data-testid="prompt-new"
              onClick={requestNewPrompt}
            >
              {t('settings.library.prompts.new')}
            </button>
            <MarkdownImportButton
              label={t('settings.library.prompts.importLabel')}
              testId="prompt-import"
              onImport={requestImportPrompt}
            />
          </div>
          {pendingReplace ? (
            <div
              className="settings-inline-actions"
              role="alert"
              data-testid="prompt-replace-guard"
            >
              <span className="settings-hint">{t('settings.library.unsavedReplace')}</span>
              <button
                type="button"
                className="button button--danger"
                data-testid="prompt-replace-confirm"
                onClick={() => applyReplace(pendingReplace)}
              >
                {t('settings.library.discardAndContinue')}
              </button>
              <button
                type="button"
                className="button button--ghost"
                onClick={() => setPendingReplace(null)}
              >
                {t('common.cancel')}
              </button>
            </div>
          ) : null}
          {formOpen ? (
            <>
              <div className="settings-form-grid" ref={promptFormRef}>
                <label className="settings-field">
                  <span>{t('settings.library.prompts.nameLabel')}</span>
                  <input
                    className="input"
                    aria-label={t('settings.library.prompts.nameAria')}
                    data-testid="prompt-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                <label className="settings-field">
                  <span>{t('settings.library.prompts.descriptionLabel')}</span>
                  <input
                    className="input"
                    aria-label={t('settings.library.prompts.descriptionAria')}
                    data-testid="prompt-description"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </label>
                <label className="settings-field settings-field--wide">
                  <span>{t('settings.library.prompts.contentLabel')}</span>
                  <textarea
                    className="input"
                    rows={5}
                    aria-label={t('settings.library.prompts.contentAria')}
                    data-testid="prompt-content"
                    placeholder={t('settings.library.prompts.contentPlaceholder')}
                    value={content}
                    onChange={(event) => setContent(event.target.value)}
                  />
                </label>
              </div>
              <div className="settings-inline-actions">
                <button
                  type="button"
                  className="button button--accent"
                  data-testid="prompt-save"
                  onClick={savePrompt}
                >
                  {editingId
                    ? t('settings.library.saveUpdate')
                    : t('settings.library.prompts.saveNew')}
                </button>
                {editingId ? (
                  <button type="button" className="button button--ghost" onClick={resetForm}>
                    {t('settings.library.cancelEdit')}
                  </button>
                ) : null}
              </div>
            </>
          ) : null}
          {message || error ? (
            <div className="settings-inline-actions">
              {message ? (
                <span className="settings-hint" role="status">
                  {message}
                </span>
              ) : null}
              {error ? (
                <ErrorBanner message={error.message} code={error.code} detail={error.detail} />
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {tab === 'memories' ? (
        <section className="settings-card" data-search-anchor="card-memories">
          <div className="settings-card__head">
            <div className="settings-card__title-row">
              <h3 className="settings-card__title">
                {t('settings.library.memories.title', { count: memories.length })}
              </h3>
              <SettingsEffectBadge effect="autoSave" />
            </div>
            <p className="settings-card__desc">{t('settings.library.memories.desc')}</p>
            <p className="settings-hint">{t('settings.library.memories.detail')}</p>
          </div>
          {scopeControl}
          <ul className="settings-list" data-testid="memory-list">
            {memories.map((memory) => (
              <li key={memory.id} className="settings-list__item" data-testid="memory-item">
                <div className="settings-list__body">
                  <strong>
                    {memory.source === 'auto'
                      ? t('settings.library.memories.auto')
                      : t('settings.library.memories.collected')}
                  </strong>
                  <span className="settings-hint">{memory.text}</span>
                </div>
                <div className="settings-list__actions">
                  {confirmDelete === `memory:${memory.id}` ? (
                    <>
                      <button
                        type="button"
                        className="button button--danger"
                        data-testid="memory-delete-confirm"
                        onClick={() => removeMemory(memory.id)}
                      >
                        {t('settings.library.deleteConfirm')}
                      </button>
                      <button
                        type="button"
                        className="button button--ghost"
                        onClick={() => setConfirmDelete(null)}
                      >
                        {t('common.cancel')}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="button button--ghost"
                      onClick={() => setConfirmDelete(`memory:${memory.id}`)}
                    >
                      {t('common.delete')}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="settings-inline-actions">
            <input
              className="input"
              aria-label={t('settings.library.memories.inputAria')}
              data-testid="memory-input"
              placeholder={t('settings.library.memories.placeholder')}
              value={memoryDraft}
              onChange={(event) => setMemoryDraft(event.target.value)}
            />
            <button
              type="button"
              className="button button--ghost"
              data-testid="memory-add"
              onClick={collectMemory}
            >
              {t('settings.library.memories.add')}
            </button>
            {message ? (
              <span className="settings-hint" role="status">
                {message}
              </span>
            ) : null}
          </div>
          {error ? (
            <ErrorBanner message={error.message} code={error.code} detail={error.detail} />
          ) : null}
        </section>
      ) : null}

      {tab === 'system' ? (
        <>
          <section className="settings-card" data-search-anchor="card-system-prompts">
            <div className="settings-card__head">
              <div className="settings-card__title-row">
                <h3 className="settings-card__title">{t('settings.library.system.title')}</h3>
                <SettingsEffectBadge effect="save" />
              </div>
              <p className="settings-card__desc">{t('settings.library.system.desc')}</p>
            </div>
            <div className="settings-form-grid">
              <label className="settings-field settings-field--wide">
                <span>{t('settings.models.chatPrefs.systemPromptLabel')}</span>
                <textarea
                  className="input"
                  rows={3}
                  aria-label={t('settings.models.chatPrefs.systemPromptAria')}
                  placeholder={t('settings.models.chatPrefs.systemPromptPlaceholder')}
                  value={chatPrefs.draft.systemPrompt}
                  onChange={(event) => chatPrefs.setSystemPrompt(event.target.value)}
                />
              </label>
              <label className="settings-field settings-field--wide">
                <span>{t('settings.models.chatPrefs.queryPromptLabel')}</span>
                <textarea
                  className="input"
                  rows={3}
                  aria-label={t('settings.models.chatPrefs.queryPromptAria')}
                  placeholder={t('settings.models.chatPrefs.queryPromptPlaceholder')}
                  value={chatPrefs.draft.queryModePrompt}
                  onChange={(event) => chatPrefs.setQueryModePrompt(event.target.value)}
                />
              </label>
              <label className="settings-field settings-field--wide">
                <span>{t('settings.models.chatPrefs.refusalLabel')}</span>
                <input
                  className="input"
                  aria-label={t('settings.models.chatPrefs.refusalAria')}
                  placeholder={t('settings.models.chatPrefs.refusalPlaceholder')}
                  value={chatPrefs.draft.refusalResponse}
                  onChange={(event) => chatPrefs.setRefusalResponse(event.target.value)}
                />
              </label>
            </div>
          </section>
          <PromptVariablesCard
            systemPrompt={chatPrefs.draft.systemPrompt}
            queryModePrompt={chatPrefs.draft.queryModePrompt}
          />
          <SettingsSaveBar
            dirty={chatPrefs.dirty}
            message={
              !chatPrefs.dirty && chatPrefs.savedAt
                ? t('settings.models.chatPrefs.savedAt', { time: chatPrefs.savedAt })
                : ''
            }
            onSave={chatPrefs.save}
            saveLabel={t('settings.library.system.save')}
            onDiscard={chatPrefs.discard}
            testId="prompt-system-save"
            disableWhenClean
          />
        </>
      ) : null}
    </div>
  );
}

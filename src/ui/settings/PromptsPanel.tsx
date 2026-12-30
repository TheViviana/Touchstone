import type { MessageKey } from '@kernel';
import type { AssistantScope, LibraryPrompt } from '@services';
import { useState } from 'react';
import { MarkdownImportButton } from '../assistant/MarkdownImportButton';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { useServices } from '../shell/services-context';
import { PromptVariablesCard } from './PromptVariablesCard';
import { useScopeMemories, useScopePrompts } from '../assistant/useAssistantLibrary';

const SCOPES: ReadonlyArray<{ id: AssistantScope; labelKey: MessageKey }> = [
  { id: 'editor', labelKey: 'settings.library.scope.editor' },
  { id: 'chat', labelKey: 'settings.library.scope.chat' },
];

/** 两套界面各自的长期提示词库与回忆：可手工新增、导入 .md、多条维护，界面中每次可单独选用。 */
export function PromptsPanel() {
  const t = useT();
  const locale = useLocale();
  const { promptLibrary, memoryStore } = useServices().assistant;
  const [scope, setScope] = useState<AssistantScope>('editor');
  const prompts = useScopePrompts(scope);
  const memories = useScopeMemories(scope);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<ErrorDisplay | null>(null);
  const [memoryDraft, setMemoryDraft] = useState('');
  const scopeLabel = t(
    scope === 'editor' ? 'settings.library.scope.editor' : 'settings.library.scope.chat',
  );

  function switchScope(next: AssistantScope): void {
    setScope(next);
    setEditingId(null);
    setName('');
    setDescription('');
    setContent('');
    setMessage('');
    setError(null);
  }

  function editPrompt(prompt: LibraryPrompt): void {
    setEditingId(prompt.id);
    setName(prompt.name);
    setDescription(prompt.description);
    setContent(prompt.content);
    setMessage('');
    setError(null);
  }

  function resetForm(): void {
    setEditingId(null);
    setName('');
    setDescription('');
    setContent('');
    setMessage('');
    setError(null);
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

  return (
    <div className="settings-panel" data-testid="settings-panel-prompts">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.library.prompts.title')}</h3>
          <p className="settings-card__desc">{t('settings.library.prompts.desc')}</p>
        </div>
        <div
          className="settings-inline-actions"
          role="tablist"
          aria-label={t('settings.library.prompts.scopeGroupAria')}
        >
          {SCOPES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              className={`button ${scope === item.id ? 'button--accent' : 'button--ghost'}`}
              data-testid={`prompts-scope-${item.id}`}
              aria-selected={scope === item.id}
              onClick={() => switchScope(item.id)}
            >
              {t(item.labelKey)}
            </button>
          ))}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">
            {t('settings.library.prompts.builtinTitle', { count: prompts.length })}
          </h3>
          <p className="settings-card__desc">
            {t('settings.library.prompts.scopeDesc', { scope: scopeLabel })}
          </p>
        </div>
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
                  onClick={() => editPrompt(prompt)}
                >
                  {t('settings.library.edit')}
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => {
                    promptLibrary.remove(scope, prompt.id);
                    if (editingId === prompt.id) resetForm();
                  }}
                >
                  {t('common.delete')}
                </button>
              </div>
            </li>
          ))}
        </ul>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="prompt-new"
            onClick={resetForm}
          >
            {t('settings.library.prompts.new')}
          </button>
          <MarkdownImportButton
            label={t('settings.library.prompts.importLabel')}
            testId="prompt-import"
            onImport={importPrompt}
          />
        </div>
        <div className="settings-form-grid">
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
            {editingId ? t('settings.library.saveUpdate') : t('settings.library.prompts.saveNew')}
          </button>
          {editingId ? (
            <button type="button" className="button button--ghost" onClick={resetForm}>
              {t('settings.library.cancelEdit')}
            </button>
          ) : null}
          {message ? (
            <span className="settings-hint" role="status">
              {message}
            </span>
          ) : null}
          {error ? (
            <ErrorBanner message={error.message} code={error.code} detail={error.detail} />
          ) : null}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">
            {t('settings.library.memories.title', { count: memories.length })}
          </h3>
          <p className="settings-card__desc">{t('settings.library.memories.desc')}</p>
        </div>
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
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => memoryStore.remove(scope, memory.id)}
                >
                  {t('common.delete')}
                </button>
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
        </div>
      </section>

      <PromptVariablesCard />
    </div>
  );
}

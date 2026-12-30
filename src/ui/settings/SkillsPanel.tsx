import type { SkillItem } from '@services';
import { useState } from 'react';
import { MarkdownImportButton } from '../assistant/MarkdownImportButton';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { useServices } from '../shell/services-context';
import { useSkills } from '../assistant/useAssistantLibrary';

/** 全局技能库：可手工添加或导入 .md，写作与对话界面选择条均可启用本次技能。 */
export function SkillsPanel() {
  const t = useT();
  const locale = useLocale();
  const { skillLibrary } = useServices().assistant;
  const skills = useSkills();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<ErrorDisplay | null>(null);

  function editSkill(skill: SkillItem): void {
    setEditingId(skill.id);
    setName(skill.name);
    setDescription(skill.description);
    setContent(skill.content);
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

  function saveSkill(): void {
    try {
      const saved = skillLibrary.save({
        ...(editingId ? { id: editingId } : {}),
        name,
        description,
        content,
      });
      setEditingId(saved.id);
      setMessage(t('settings.library.skills.saved', { name: saved.name }));
      setError(null);
    } catch (cause) {
      setError(errorDisplay(cause, t, 'settings.library.saveFailed', locale));
    }
  }

  function importSkill(filename: string, text: string): void {
    try {
      const saved = skillLibrary.importMarkdown(filename, text);
      editSkill(saved);
      setMessage(t('settings.library.skills.imported', { filename, name: saved.name }));
      setError(null);
    } catch (cause) {
      setError(errorDisplay(cause, t, 'settings.library.importFailed', locale));
    }
  }

  return (
    <div className="settings-panel" data-testid="settings-panel-skills">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">
            {t('settings.library.skills.title', { count: skills.length })}
          </h3>
          <p className="settings-card__desc">{t('settings.library.skills.desc')}</p>
        </div>
        <ul className="settings-list" data-testid="skill-list">
          {skills.map((skill) => (
            <li key={skill.id} className="settings-list__item" data-testid="skill-item">
              <div className="settings-list__body">
                <strong>
                  {skill.name}
                  {skill.source === 'import' ? t('settings.library.importedTag') : ''}
                  {skill.source === 'builtin' ? t('settings.library.builtinTag') : ''}
                </strong>
                <span className="settings-hint">
                  {skill.description || skill.content.slice(0, 80)}
                </span>
              </div>
              <div className="settings-list__actions">
                {skill.source === 'builtin' ? (
                  <span className="settings-hint">{t('settings.library.skills.readonly')}</span>
                ) : (
                  <>
                    <button
                      type="button"
                      className="button button--ghost"
                      onClick={() => editSkill(skill)}
                    >
                      {t('settings.library.edit')}
                    </button>
                    <button
                      type="button"
                      className="button button--ghost"
                      data-testid="skill-delete"
                      onClick={() => {
                        skillLibrary.remove(skill.id);
                        if (editingId === skill.id) resetForm();
                      }}
                    >
                      {t('common.delete')}
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="skill-new"
            onClick={resetForm}
          >
            {t('settings.library.skills.new')}
          </button>
          <MarkdownImportButton
            label={t('settings.library.skills.importLabel')}
            testId="skill-import"
            onImport={importSkill}
          />
        </div>
        <div className="settings-form-grid">
          <label className="settings-field">
            <span>{t('settings.library.skills.nameLabel')}</span>
            <input
              className="input"
              aria-label={t('settings.library.skills.nameAria')}
              data-testid="skill-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.library.skills.descriptionLabel')}</span>
            <input
              className="input"
              aria-label={t('settings.library.skills.descriptionAria')}
              data-testid="skill-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <label className="settings-field settings-field--wide">
            <span>{t('settings.library.skills.contentLabel')}</span>
            <textarea
              className="input"
              rows={5}
              aria-label={t('settings.library.skills.contentAria')}
              data-testid="skill-content"
              placeholder={t('settings.library.skills.contentPlaceholder')}
              value={content}
              onChange={(event) => setContent(event.target.value)}
            />
          </label>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--accent"
            data-testid="skill-save"
            onClick={saveSkill}
          >
            {editingId ? t('settings.library.saveUpdate') : t('settings.library.skills.saveNew')}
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
    </div>
  );
}

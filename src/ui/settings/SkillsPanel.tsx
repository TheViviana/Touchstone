import type { SkillItem } from '@services';
import { useRef, useState } from 'react';
import { MarkdownImportButton } from '../assistant/MarkdownImportButton';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { useServices } from '../shell/services-context';
import { useSkills } from '../assistant/useAssistantLibrary';
import { SettingsEffectBadge } from './SettingsEffectBadge';
import { useDraftState, useSettingsDirty } from './SettingsDrafts';

type PendingSkillReplace =
  | { kind: 'edit'; skill: SkillItem }
  | { kind: 'new' }
  | { kind: 'import'; filename: string; text: string };

/** 全局技能库：可手工添加或导入 .md，写作与对话界面选择条均可启用本次技能。 */
export function SkillsPanel() {
  const t = useT();
  const locale = useLocale();
  const { skillLibrary } = useServices().assistant;
  const skills = useSkills();
  const [editingId, setEditingId] = useDraftState<string | null>(
    'settings.skills.editingId',
    () => null,
  );
  const [formOpen, setFormOpen] = useState(false);
  const [showAllBuiltins, setShowAllBuiltins] = useState(false);
  const builtinCount = skills.filter((skill) => skill.source === 'builtin').length;
  let builtinSeen = 0;
  const visibleSkills = showAllBuiltins
    ? skills
    : skills.filter((skill) => {
        if (skill.source !== 'builtin') return true;
        builtinSeen += 1;
        return builtinSeen <= 3;
      });
  const [name, setName] = useDraftState('settings.skills.name', () => '');
  const [description, setDescription] = useDraftState('settings.skills.description', () => '');
  const [content, setContent] = useDraftState('settings.skills.content', () => '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<ErrorDisplay | null>(null);
  const [pendingReplace, setPendingReplace] = useState<PendingSkillReplace | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const skillFormRef = useRef<HTMLDivElement | null>(null);
  const original = editingId ? skills.find((skill) => skill.id === editingId) : undefined;
  const dirty = original
    ? name !== original.name || description !== original.description || content !== original.content
    : name.trim() !== '' || description.trim() !== '' || content.trim() !== '';
  useSettingsDirty('skills', dirty);

  function editSkill(skill: SkillItem): void {
    setEditingId(skill.id);
    setFormOpen(true);
    setName(skill.name);
    setDescription(skill.description);
    setContent(skill.content);
    setMessage('');
    setError(null);
    setPendingReplace(null);
    requestAnimationFrame(() =>
      skillFormRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }),
    );
  }

  function requestEditSkill(skill: SkillItem): void {
    if (dirty) {
      setPendingReplace({ kind: 'edit', skill });
      return;
    }
    editSkill(skill);
  }

  function openNewSkill(): void {
    resetForm();
    setFormOpen(true);
  }

  function requestNewSkill(): void {
    if (dirty) {
      setPendingReplace({ kind: 'new' });
      return;
    }
    openNewSkill();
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

  function applyReplace(pending: PendingSkillReplace): void {
    setPendingReplace(null);
    if (pending.kind === 'edit') editSkill(pending.skill);
    else if (pending.kind === 'new') openNewSkill();
    else importSkill(pending.filename, pending.text);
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
      setName(saved.name);
      setDescription(saved.description);
      setContent(saved.content);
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

  function requestImportSkill(filename: string, text: string): void {
    if (dirty) {
      setPendingReplace({ kind: 'import', filename, text });
      return;
    }
    importSkill(filename, text);
  }

  function removeSkill(skillId: string): void {
    skillLibrary.remove(skillId);
    if (editingId === skillId) resetForm();
    setConfirmDeleteId(null);
  }

  return (
    <div className="settings-panel" data-testid="settings-panel-skills">
      <section className="settings-card" data-search-anchor="card-skills">
        <div className="settings-card__head">
          <div className="settings-card__title-row">
            <h3 className="settings-card__title">
              {t('settings.library.skills.title', { count: skills.length })}
            </h3>
            <SettingsEffectBadge effect="save" />
          </div>
          <p className="settings-card__desc">{t('settings.library.skills.desc')}</p>
          <p className="settings-hint">{t('settings.library.skills.detail')}</p>
        </div>
        <ul className="settings-list" data-testid="skill-list">
          {visibleSkills.map((skill) => (
            <li key={skill.id} className="settings-list__item" data-testid="skill-item">
              <div className="settings-list__body">
                <strong className="settings-item-head">
                  <span>
                    {skill.name}
                    {skill.source === 'import' ? t('settings.library.importedTag') : ''}
                    {skill.source === 'builtin' ? t('settings.library.builtinTag') : ''}
                  </span>
                  {skill.source === 'builtin' ? (
                    <span className="settings-item-tag">
                      {t('settings.library.skills.readonly')}
                    </span>
                  ) : null}
                </strong>
                <span className="settings-hint settings-skill-desc">
                  {skill.description || skill.content.slice(0, 80)}
                </span>
              </div>
              {skill.source !== 'builtin' ? (
                <div className="settings-list__actions">
                  <button
                    type="button"
                    className="button button--ghost"
                    onClick={() => requestEditSkill(skill)}
                  >
                    {t('settings.library.edit')}
                  </button>
                  {confirmDeleteId === skill.id ? (
                    <>
                      <button
                        type="button"
                        className="button button--danger"
                        data-testid="skill-delete-confirm"
                        onClick={() => removeSkill(skill.id)}
                      >
                        {t('settings.library.deleteConfirm')}
                      </button>
                      <button
                        type="button"
                        className="button button--ghost"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        {t('common.cancel')}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="button button--ghost"
                      data-testid="skill-delete"
                      onClick={() => setConfirmDeleteId(skill.id)}
                    >
                      {t('common.delete')}
                    </button>
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="settings-inline-actions">
          {builtinCount > 3 ? (
            <button
              type="button"
              className="button button--ghost"
              data-testid="skills-toggle-builtin"
              aria-expanded={showAllBuiltins}
              onClick={() => setShowAllBuiltins((value) => !value)}
            >
              {showAllBuiltins
                ? t('settings.library.skills.showLess')
                : t('settings.library.skills.showAll', { count: builtinCount })}
            </button>
          ) : null}
          <button
            type="button"
            className="button button--ghost"
            data-testid="skill-new"
            onClick={requestNewSkill}
          >
            {t('settings.library.skills.new')}
          </button>
          <MarkdownImportButton
            label={t('settings.library.skills.importLabel')}
            testId="skill-import"
            onImport={requestImportSkill}
          />
        </div>
        {pendingReplace ? (
          <div className="settings-inline-actions" role="alert" data-testid="skill-replace-guard">
            <span className="settings-hint">{t('settings.library.unsavedReplace')}</span>
            <button
              type="button"
              className="button button--danger"
              data-testid="skill-replace-confirm"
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
            <div className="settings-form-grid" ref={skillFormRef}>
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
                {editingId
                  ? t('settings.library.saveUpdate')
                  : t('settings.library.skills.saveNew')}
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
    </div>
  );
}

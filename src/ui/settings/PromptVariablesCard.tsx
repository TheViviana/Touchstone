import { buildPromptVariableValues, promptVariableDefs, renderPromptVariables } from '@kernel';
import { useState } from 'react';
import { useLocale, useT } from '../i18n/locale-context';
import { useServices } from '../shell/services-context';

/** 系统提示词变量说明与预览：全部在本地替换，不发送任何请求，草稿输入即时反映。 */
export function PromptVariablesCard({
  systemPrompt,
  queryModePrompt,
}: {
  systemPrompt: string;
  queryModePrompt: string;
}) {
  const t = useT();
  const locale = useLocale();
  const variableDefs = promptVariableDefs(locale);
  const { assistant } = useServices();
  const [userName, setUserName] = useState(() => assistant.profileStore.get().name);
  const [workspace, setWorkspace] = useState(() =>
    t('settings.library.variables.defaultWorkspace'),
  );
  const [noteTitle, setNoteTitle] = useState(() =>
    t('settings.library.variables.defaultNoteTitle'),
  );
  const system = systemPrompt.trim();
  const query = queryModePrompt.trim();
  const template = system || query || t('settings.library.variables.defaultTemplate');
  const source = system
    ? t('settings.library.variables.sourceSystem')
    : query
      ? t('settings.library.variables.sourceQuery')
      : t('settings.library.variables.sourceDefault');
  const values = buildPromptVariableValues({
    userName,
    workspace,
    noteTitle,
    date: new Date(),
  });
  const rendered = renderPromptVariables(template, values);

  return (
    <section className="settings-card" data-testid="prompt-variables-card">
      <div className="settings-card__head">
        <h3 className="settings-card__title">{t('settings.library.variables.title')}</h3>
        <p className="settings-card__desc">{t('settings.library.variables.desc')}</p>
      </div>
      <ul className="settings-list" data-testid="prompt-variable-list">
        {variableDefs.map((item) => (
          <li key={item.name} className="settings-list__item">
            <div className="settings-list__body">
              <strong>{item.token}</strong>
              <span className="settings-hint">{item.description}</span>
            </div>
          </li>
        ))}
      </ul>
      <p className="settings-hint">{t('settings.library.variables.greetingNote')}</p>
      <div className="settings-form-grid">
        <label className="settings-field">
          <span>{t('settings.library.variables.previewName')}</span>
          <input
            className="input"
            aria-label={t('settings.library.variables.previewNameAria')}
            data-testid="prompt-preview-name"
            value={userName}
            onChange={(event) => setUserName(event.target.value)}
          />
        </label>
        <label className="settings-field">
          <span>{t('settings.library.variables.previewWorkspace')}</span>
          <input
            className="input"
            aria-label={t('settings.library.variables.previewWorkspaceAria')}
            data-testid="prompt-preview-workspace"
            value={workspace}
            onChange={(event) => setWorkspace(event.target.value)}
          />
        </label>
        <label className="settings-field">
          <span>{t('settings.library.variables.previewNote')}</span>
          <input
            className="input"
            aria-label={t('settings.library.variables.previewNoteAria')}
            data-testid="prompt-preview-note"
            value={noteTitle}
            onChange={(event) => setNoteTitle(event.target.value)}
          />
        </label>
      </div>
      <p className="settings-hint">
        {t('settings.library.variables.previewToday', { date: values.date ?? '' })}
      </p>
      <p className="settings-hint" data-testid="prompt-variable-source">
        {t('settings.library.variables.previewSource', { source })}
      </p>
      <pre
        className="settings-hint settings-variable-preview"
        data-testid="prompt-variable-preview"
      >
        {rendered.text}
      </pre>
      {rendered.unknown.length > 0 ? (
        <p className="settings-hint settings-message" role="status" data-testid="prompt-unknown">
          {t('settings.library.variables.unknown', {
            list: rendered.unknown
              .map((name) => `{{${name}}}`)
              .join(t('settings.library.variables.listSeparator')),
          })}
        </p>
      ) : null}
      {rendered.missing.length > 0 ? (
        <p className="settings-hint settings-message" role="status" data-testid="prompt-missing">
          {t('settings.library.variables.missing', {
            list: rendered.missing
              .map((name) => `{{${name}}}`)
              .join(t('settings.library.variables.listSeparator')),
          })}
        </p>
      ) : null}
    </section>
  );
}

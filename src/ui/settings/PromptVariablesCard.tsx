import { PROMPT_VARIABLE_DEFS, buildPromptVariableValues, renderPromptVariables } from '@kernel';
import { useState } from 'react';
import { useServices } from '../shell/services-context';

/** 系统提示词变量说明与预览：全部在本地替换，不发送任何请求。 */
export function PromptVariablesCard() {
  const { assistant, chatPreferences } = useServices();
  const prefs = chatPreferences.load();
  const [userName, setUserName] = useState(() => assistant.profileStore.get().name);
  const [workspace, setWorkspace] = useState('我的工作区');
  const [noteTitle, setNoteTitle] = useState('示例笔记');
  const template =
    prefs.systemPrompt.trim() ||
    prefs.queryModePrompt.trim() ||
    '（未填写自定义提示词，将使用内置默认提示词）';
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
        <h3 className="settings-card__title">系统提示词变量</h3>
        <p className="settings-card__desc">
          默认系统提示词、Query
          提示词与长期提示词都支持以下变量；内置检索问答与直连模型都会替换。未知变量保持原样并提示。
        </p>
      </div>
      <ul className="settings-list" data-testid="prompt-variable-list">
        {PROMPT_VARIABLE_DEFS.map((item) => (
          <li key={item.name} className="settings-list__item">
            <div className="settings-list__body">
              <strong>{item.token}</strong>
              <span className="settings-hint">{item.description}</span>
            </div>
          </li>
        ))}
      </ul>
      <p className="settings-hint">
        注意：问候语里的 {'{{name}}'}
        只作用于问候语；提示词里请使用 {'{{user_name}}'}，二者语义不互通。
      </p>
      <div className="settings-form-grid">
        <label className="settings-field">
          <span>预览：名字</span>
          <input
            className="input"
            aria-label="预览名字"
            data-testid="prompt-preview-name"
            value={userName}
            onChange={(event) => setUserName(event.target.value)}
          />
        </label>
        <label className="settings-field">
          <span>预览：工作区</span>
          <input
            className="input"
            aria-label="预览工作区"
            data-testid="prompt-preview-workspace"
            value={workspace}
            onChange={(event) => setWorkspace(event.target.value)}
          />
        </label>
        <label className="settings-field">
          <span>预览：笔记标题</span>
          <input
            className="input"
            aria-label="预览笔记标题"
            data-testid="prompt-preview-note"
            value={noteTitle}
            onChange={(event) => setNoteTitle(event.target.value)}
          />
        </label>
      </div>
      <p className="settings-hint">预览（今天 {values.date}）：</p>
      <pre className="settings-hint" data-testid="prompt-variable-preview">
        {rendered.text}
      </pre>
      {rendered.unknown.length > 0 ? (
        <p className="settings-hint settings-message" role="status" data-testid="prompt-unknown">
          未知变量（保持原样）：{rendered.unknown.map((name) => `{{${name}}}`).join('、')}
        </p>
      ) : null}
      {rendered.missing.length > 0 ? (
        <p className="settings-hint settings-message" role="status" data-testid="prompt-missing">
          以下变量当前取值为空：{rendered.missing.map((name) => `{{${name}}}`).join('、')}
        </p>
      ) : null}
    </section>
  );
}

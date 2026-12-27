import { DEFAULT_GREETING, formatGreeting } from '@services';
import { useState } from 'react';
import { useServices } from '../shell/services-context';
import { useUserProfile } from '../assistant/useAssistantLibrary';
import { clearOnboardingPref } from './prefs';
import { requestOnboardingRestart } from './settings-events';

export interface GeneralPanelProps {
  /** 清空全部对话会话与分组；未注入（预览/单独测试）时只提示。 */
  onClearChats?: () => void;
}

/** 通用与个性化：用户名、问候语（对齐 AnythingLLM「您的名字」）与清空对话历史。 */
export function GeneralPanel({ onClearChats }: GeneralPanelProps) {
  const { profileStore } = useServices().assistant;
  const profile = useUserProfile();
  const [name, setName] = useState(profile.name);
  const [greeting, setGreeting] = useState(profile.greeting);
  const [message, setMessage] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [restartMessage, setRestartMessage] = useState('');
  const dirty = name.trim() !== profile.name || greeting.trim() !== profile.greeting;
  const preview = formatGreeting({
    name: name.trim(),
    greeting: greeting.trim() || DEFAULT_GREETING,
  });

  function save(): void {
    profileStore.save({ name, greeting });
    setMessage('已保存，名字与问候语会立即显示在工作台与对话空态。');
  }

  function clearChats(): void {
    if (!confirming) {
      setConfirming(true);
      setMessage('');
      return;
    }
    if (onClearChats) {
      onClearChats();
      setMessage('已清空全部对话历史。');
    } else {
      setMessage('当前环境未注入对话会话，无法清空。');
    }
    setConfirming(false);
  }

  return (
    <div className="settings-panel" data-testid="settings-panel-general">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">您的名字与问候语</h3>
          <p className="settings-card__desc">
            对应 AnythingLLM
            的「您的名字」：名字用于工作台与对话空态的个性化问候；名字留空则自动省略称呼，不显示占位符。
          </p>
        </div>
        <div className="settings-form-grid">
          <label className="settings-field">
            <span>您的名字</span>
            <input
              className="input"
              aria-label="您的名字"
              data-testid="general-profile-name"
              maxLength={40}
              placeholder="例如：TheViviana（留空关闭个性化称呼）"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setMessage('');
              }}
            />
          </label>
          <label className="settings-field">
            <span>问候语（支持 {'{{name}}'} 占位符）</span>
            <input
              className="input"
              aria-label="问候语"
              data-testid="general-greeting"
              maxLength={200}
              placeholder={DEFAULT_GREETING}
              value={greeting}
              onChange={(event) => {
                setGreeting(event.target.value);
                setMessage('');
              }}
            />
          </label>
        </div>
        <div className="settings-preview" data-testid="general-greeting-preview">
          <span className="settings-hint">问候预览</span>
          <p className="empty-welcome">{preview}</p>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--accent"
            data-testid="general-profile-save"
            disabled={!dirty}
            onClick={save}
          >
            保存个人资料
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="general-profile-reset"
            disabled={!dirty}
            onClick={() => {
              setName(profile.name);
              setGreeting(profile.greeting);
              setMessage('');
            }}
          >
            还原
          </button>
          {message ? (
            <span className="settings-hint" role="status">
              {message}
            </span>
          ) : null}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">对话历史记录</h3>
          <p className="settings-card__desc">
            对话会话保存在本次运行内；清空会移除全部会话与分组，不影响笔记、提示词、回忆与知识库。
          </p>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className={`button ${confirming ? 'button--danger' : 'button--ghost'}`}
            data-testid="general-clear-chats"
            onClick={clearChats}
          >
            {confirming ? '确认清空全部对话' : '清空对话历史'}
          </button>
          {confirming ? (
            <button
              type="button"
              className="button button--ghost"
              onClick={() => setConfirming(false)}
            >
              取消
            </button>
          ) : null}
          <span className="settings-hint">需要二次确认；清空后无法恢复本次会话记录。</span>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">首次使用引导</h3>
          <p className="settings-card__desc">
            重新打开首次配置向导：清空引导完成标记，不会重置模型配置、密钥与笔记。
          </p>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="general-restart-onboarding"
            onClick={() => {
              clearOnboardingPref();
              requestOnboardingRestart();
              setRestartMessage('已重新打开首次使用引导。');
            }}
          >
            重新打开初始引导
          </button>
          {restartMessage ? (
            <span className="settings-hint" role="status" data-testid="general-restart-message">
              {restartMessage}
            </span>
          ) : null}
        </div>
      </section>
    </div>
  );
}

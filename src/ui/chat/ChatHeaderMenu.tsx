import { useEffect, useRef, useState } from 'react';
import { requestOpenSettings } from '../settings/settings-events';
import { useScopeMemories, useScopePrompts } from '../assistant/useAssistantLibrary';
import { Icon } from '../shell/Icon';
import { useT } from '../i18n/locale-context';

export interface ChatHeaderMenuProps {
  promptId: string | null;
  onPrompt(id: string | null): void;
  disabled?: boolean;
}

/**
 * 对话顶栏右侧「⋯」菜单：提示词（主题化列表，向下展开在消息区上方）、回忆与资料库管理入口。
 * 把原先占位的底栏工具收进顶栏，避免挤压输入区（CL-362）。
 */
export function ChatHeaderMenu({ promptId, onPrompt, disabled }: ChatHeaderMenuProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const prompts = useScopePrompts('chat');
  const memories = useScopeMemories('chat');
  const activePrompt = prompts.some((item) => item.id === promptId) ? promptId : null;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setMemoryOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false);
        setMemoryOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="chat-header-menu" ref={rootRef}>
      <button
        type="button"
        className="button button--ghost button--icon chat-header-menu__trigger"
        data-testid="chat-header-more"
        aria-label={t('chat.headerMenu.toolsAria')}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={t('chat.headerMenu.toolsTitle')}
        disabled={disabled}
        onClick={() => {
          setOpen((value) => !value);
          setMemoryOpen(false);
        }}
      >
        <Icon name="more" />
      </button>
      {open ? (
        <div
          className="chat-header-menu__pop"
          role="dialog"
          aria-label={t('chat.headerMenu.toolsAria')}
          data-testid="chat-header-menu"
        >
          <section className="chat-header-menu__section">
            <p className="chat-header-menu__title">{t('chat.prompt.label')}</p>
            <div
              className="chat-header-menu__list"
              role="listbox"
              aria-label={t('chat.prompt.listAria')}
              data-testid="chat-prompt-list"
            >
              <button
                type="button"
                role="option"
                aria-selected={activePrompt === null}
                className={`chat-header-menu__option${activePrompt === null ? ' chat-header-menu__option--active' : ''}`}
                data-testid="chat-prompt-option"
                onClick={() => {
                  onPrompt(null);
                  setOpen(false);
                }}
              >
                <span className="chat-header-menu__option-label">{t('chat.prompt.none')}</span>
                {activePrompt === null ? <Icon name="check" size={14} /> : null}
              </button>
              {prompts.map((prompt) => (
                <button
                  key={prompt.id}
                  type="button"
                  role="option"
                  aria-selected={activePrompt === prompt.id}
                  className={`chat-header-menu__option${activePrompt === prompt.id ? ' chat-header-menu__option--active' : ''}`}
                  data-testid="chat-prompt-option"
                  title={prompt.description || prompt.name}
                  onClick={() => {
                    onPrompt(prompt.id);
                    setOpen(false);
                  }}
                >
                  <span className="chat-header-menu__option-label">{prompt.name}</span>
                  {activePrompt === prompt.id ? <Icon name="check" size={14} /> : null}
                </button>
              ))}
            </div>
          </section>
          <section className="chat-header-menu__section">
            <button
              type="button"
              className="chat-header-menu__row"
              data-testid="chat-memory-toggle"
              aria-expanded={memoryOpen}
              onClick={() => setMemoryOpen((value) => !value)}
            >
              <span>{t('chat.memory.count', { count: memories.length })}</span>
              <span className="chat-header-menu__hint">
                {memoryOpen ? t('chat.memory.collapse') : t('chat.memory.expand')}
              </span>
            </button>
            {memoryOpen ? (
              <div
                className="chat-header-menu__memories"
                role="region"
                aria-label={t('chat.memory.regionAria')}
                data-testid="chat-memory-list"
              >
                {memories.length === 0 ? (
                  <p className="settings-hint">{t('chat.memory.empty')}</p>
                ) : (
                  <ul className="assistant-context__memory-list">
                    {memories.map((memory) => (
                      <li key={memory.id}>
                        <span className="assistant-context__tag">
                          {memory.source === 'auto'
                            ? t('chat.memory.sourceAuto')
                            : t('chat.memory.sourceCollected')}
                        </span>
                        {memory.text}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </section>
          <section className="chat-header-menu__section">
            <button
              type="button"
              className="chat-header-menu__row"
              data-testid="chat-manage-prompts"
              onClick={() => {
                requestOpenSettings('prompts');
                setOpen(false);
                setMemoryOpen(false);
              }}
            >
              <span>{t('chat.headerMenu.manageLibrary')}</span>
              <span className="chat-header-menu__hint">{t('shell.settingsButton.label')}</span>
            </button>
          </section>
        </div>
      ) : null}
    </div>
  );
}

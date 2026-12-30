import type { ImageService, WorkspaceStore } from '@services';
import { useRef, useSyncExternalStore, useState } from 'react';
import { useT } from '../i18n/locale-context';
import { useSpeechScope, useSpeechSnapshot } from '../speech/useSpeech';
import { stopSpeechScope, toggleSpeech } from '../speech/speech-runtime';
import { insertMarkdownAtCursor, selectedTextForSpeech } from './active-editor';
import { DictationButton } from '../dictation/DictationButton';
import { Popover } from '../shell/Popover';
import { Icon } from '../shell/Icon';
import { requestOpenSettings } from '../settings/settings-events';
import { ImageGenPanel } from './ImageGenPanel';

export interface NoteToolsProps {
  store: WorkspaceStore;
  image?: ImageService;
  onNotice?(message: string): void;
}

/**
 * 笔记头条低频工具收进「⋯」菜单，分两组：
 * - 面板类：笔记设置、生成配图（打开浮窗 / 设置窗口）；
 * - 语音类：语音转写、朗读全文、朗读选中（就地动作；无选区时「朗读选中」禁用并说明原因）。
 * 朗读进行中时，在「⋯」旁浮出停止按钮（`note-speak-stop`），避免停止入口藏进两层菜单。
 */
export function NoteTools({ store, image, onNotice }: NoteToolsProps) {
  const t = useT();
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const speech = useSpeechSnapshot();
  useSpeechScope('note');
  const [menuOpen, setMenuOpen] = useState(false);
  const [hasSelection, setHasSelection] = useState(false);
  const [genOpen, setGenOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const active = snapshot.active;
  if (!active) return null;
  const body = active.body;
  const key = `note:${active.id}`;
  const fullTask = `${key}:full`;
  const selectionTask = `${key}:selection`;
  const speakingFull = speech.taskId === fullTask;
  const speakingSelection = speech.taskId === selectionTask;
  const speechActive = speech.scope === 'note' && speech.status !== 'idle';

  function speakSelection(): void {
    const text = selectedTextForSpeech().trim();
    if (!text) return;
    void toggleSpeech(selectionTask, text);
  }

  function appendAtCursor(text: string, fallbackNotice: string): void {
    if (insertMarkdownAtCursor(text)) return;
    const next = body.trim() ? `${body.replace(/\s+$/, '')}\n\n${text}\n` : `${text}\n`;
    store.updateBody(next);
    onNotice?.(fallbackNotice);
  }

  function insert(markdown: string): void {
    appendAtCursor(markdown, t('content.noteTools.readingAppendImage'));
  }

  function toggleMenu(): void {
    setGenOpen(false);
    if (!menuOpen) setHasSelection(selectedTextForSpeech().trim() !== '');
    setMenuOpen(!menuOpen);
  }

  return (
    <div className="note-tools" data-testid="note-tools">
      <div className="popover-anchor" ref={anchorRef}>
        <button
          type="button"
          className="button button--ghost button--icon"
          data-testid="note-more"
          aria-label={t('content.noteTools.moreAria')}
          title={t('content.noteTools.moreTitle')}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={toggleMenu}
        >
          <Icon name="more" />
        </button>
        <Popover
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          anchorRef={anchorRef}
          label={t('content.noteTools.moreAria')}
          align="right"
          className="popover--menu"
        >
          <div className="note-menu" role="menu" aria-label={t('content.noteTools.moreAria')}>
            <div
              className="note-menu__group"
              role="group"
              aria-label={t('content.noteTools.groupPanels')}
            >
              <button
                type="button"
                role="menuitem"
                className="note-menu__item"
                data-testid="settings-shortcut-editor"
                onClick={() => {
                  setMenuOpen(false);
                  requestOpenSettings('editor');
                }}
              >
                <Icon name="sliders" size={16} />
                <span>{t('content.noteTools.noteSettings')}</span>
              </button>
              {image ? (
                <button
                  type="button"
                  role="menuitem"
                  className="note-menu__item"
                  data-testid="note-image-gen"
                  aria-haspopup="dialog"
                  onClick={() => {
                    setMenuOpen(false);
                    setGenOpen(true);
                  }}
                >
                  <Icon name="image" size={16} />
                  <span>{t('content.imageGen.title')}</span>
                </button>
              ) : null}
            </div>
            <span className="note-menu__sep" aria-hidden="true" />
            <div
              className="note-menu__group"
              role="group"
              aria-label={t('content.noteTools.groupSpeech')}
            >
              <DictationButton
                scope="note"
                variant="menu"
                testId="note-dictation"
                onText={(text) =>
                  appendAtCursor(text, t('content.noteTools.readingAppendDictation'))
                }
              />
              <button
                type="button"
                role="menuitem"
                className="note-menu__item"
                data-testid="note-speak-full"
                disabled={!body.trim()}
                onClick={() => {
                  setMenuOpen(false);
                  void toggleSpeech(fullTask, body);
                }}
              >
                <Icon name={speakingFull ? 'stop' : 'speaker'} size={16} />
                <span>
                  {speakingFull
                    ? t('content.noteTools.stopSpeaking')
                    : t('content.noteTools.speakFull')}
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="note-menu__item"
                data-testid="note-speak-selection"
                disabled={!hasSelection && !speakingSelection}
                title={
                  hasSelection || speakingSelection
                    ? undefined
                    : t('content.noteTools.selectionHint')
                }
                onClick={() => {
                  setMenuOpen(false);
                  speakSelection();
                }}
              >
                <Icon name={speakingSelection ? 'stop' : 'speaker'} size={16} />
                <span>
                  {speakingSelection
                    ? t('content.noteTools.stopSpeaking')
                    : t('content.noteTools.speakSelection')}
                </span>
              </button>
            </div>
          </div>
        </Popover>
        <Popover
          open={genOpen}
          onClose={() => setGenOpen(false)}
          anchorRef={anchorRef}
          label={t('content.imageGen.title')}
          align="right"
          className="popover--image"
        >
          {image ? (
            <ImageGenPanel
              image={image}
              noteTitle={active.title}
              noteBody={body}
              onInsert={insert}
              onNotice={onNotice}
              onClose={() => setGenOpen(false)}
            />
          ) : null}
        </Popover>
      </div>
      {speechActive ? (
        <button
          type="button"
          className="button button--ghost button--icon"
          data-testid="note-speak-stop"
          aria-label={t('content.noteTools.stopSpeaking')}
          title={t('content.noteTools.stopSpeaking')}
          onClick={() => stopSpeechScope('note')}
        >
          <Icon name="stop" />
        </button>
      ) : null}
      {speech.scope === 'note' && speech.status !== 'idle' ? (
        <p
          className="settings-hint note-tools__status"
          role="status"
          data-testid="note-speech-status"
        >
          {speech.status === 'error'
            ? t('content.noteTools.speakFailed', { reason: speech.error ?? '' })
            : speech.message}
        </p>
      ) : null}
    </div>
  );
}

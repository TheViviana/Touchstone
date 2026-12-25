import type { ImageService, WorkspaceStore } from '@services';
import { useRef, useSyncExternalStore, useState } from 'react';
import { useSpeechScope, useSpeechSnapshot } from '../speech/useSpeech';
import { stopSpeechScope, toggleSpeech } from '../speech/speech-runtime';
import { insertMarkdownAtCursor, selectedTextForSpeech } from './active-editor';
import { DictationButton } from '../dictation/DictationButton';
import { Popover } from '../shell/Popover';
import { ImageGenPanel } from './ImageGenPanel';

export interface NoteToolsProps {
  store: WorkspaceStore;
  image?: ImageService;
  onNotice?(message: string): void;
}

/** 笔记工具栏工具：生成配图（预览确认后落盘插入）与朗读全文 / 朗读选中 / 停止。 */
export function NoteTools({ store, image, onNotice }: NoteToolsProps) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const speech = useSpeechSnapshot();
  useSpeechScope('note');
  const [genOpen, setGenOpen] = useState(false);
  const genAnchorRef = useRef<HTMLDivElement | null>(null);
  const active = snapshot.active;
  if (!active) return null;
  const body = active.body;
  const key = `note:${active.id}`;
  const fullTask = `${key}:full`;
  const selectionTask = `${key}:selection`;
  const speaking = speech.taskId !== null && speech.taskId.startsWith(key);

  function speakSelection(): void {
    const text = selectedTextForSpeech().trim();
    if (!text) {
      onNotice?.('请先在正文中选中要朗读的文字');
      return;
    }
    void toggleSpeech(selectionTask, text);
  }

  function appendAtCursor(text: string, fallbackNotice: string): void {
    if (insertMarkdownAtCursor(text)) return;
    const next = body.trim() ? `${body.replace(/\s+$/, '')}\n\n${text}\n` : `${text}\n`;
    store.updateBody(next);
    onNotice?.(fallbackNotice);
  }

  function insert(markdown: string): void {
    appendAtCursor(markdown, '当前为阅读视图，已把配图追加到文末');
  }

  return (
    <div className="note-tools" data-testid="note-tools">
      <div className="note-tools__actions">
        {image ? (
          <div className="popover-anchor" ref={genAnchorRef}>
            <button
              type="button"
              className="button button--ghost"
              data-testid="note-image-gen"
              aria-expanded={genOpen}
              aria-haspopup="dialog"
              onClick={() => setGenOpen((value) => !value)}
            >
              生成配图
            </button>
            <Popover
              open={genOpen}
              onClose={() => setGenOpen(false)}
              anchorRef={genAnchorRef}
              label="生成配图"
              align="left"
              className="popover--image"
            >
              <ImageGenPanel
                image={image}
                noteTitle={active.title}
                noteBody={body}
                onInsert={insert}
                onNotice={onNotice}
                onClose={() => setGenOpen(false)}
              />
            </Popover>
          </div>
        ) : null}
        <DictationButton
          scope="note"
          testId="note-dictation"
          onText={(text) => appendAtCursor(text, '当前为阅读视图，已将语音转写追加到文末')}
        />
        <button
          type="button"
          className="button button--ghost"
          data-testid="note-speak-full"
          disabled={!body.trim()}
          onClick={() => void toggleSpeech(fullTask, body)}
        >
          {speaking && speech.taskId === fullTask ? '停止朗读' : '朗读全文'}
        </button>
        <button
          type="button"
          className="button button--ghost"
          data-testid="note-speak-selection"
          onClick={speakSelection}
        >
          {speaking && speech.taskId === selectionTask ? '停止朗读' : '朗读选中'}
        </button>
        <button
          type="button"
          className="button button--ghost"
          data-testid="note-speak-stop"
          disabled={speech.status === 'idle'}
          onClick={() => stopSpeechScope('note')}
        >
          停止朗读
        </button>
      </div>
      {speech.scope === 'note' && speech.status !== 'idle' ? (
        <p
          className="settings-hint note-tools__status"
          role="status"
          data-testid="note-speech-status"
        >
          {speech.status === 'error' ? `朗读失败：${speech.error}` : speech.message}
        </p>
      ) : null}
    </div>
  );
}

/**
 * 工作台写作入口：工具栏切换按钮 + 面板挂载，接受写入时统一走工作区 store 并立即保存。
 * 从 WorkspaceView 拆出以守住单文件 600 行门禁。
 */
import type { WorkspaceStore, WritingService } from '@services';
import { Icon } from '../shell/Icon';
import { WritingPanel } from './WritingPanel';

export interface WritingToggleProps {
  open: boolean;
  onToggle(): void;
}

export function WritingToggle({ open, onToggle }: WritingToggleProps) {
  return (
    <button
      type="button"
      className="button button--ghost"
      aria-label="AI 写作"
      aria-pressed={open}
      title="提示词包与差异预览"
      onClick={onToggle}
    >
      <Icon name="pencil" />
      写作
    </button>
  );
}

export interface WritingDockProps {
  service: WritingService;
  store: WorkspaceStore;
  noteId: string;
  body: string;
  onClose(): void;
  onNotice(message: string): void;
}

export function WritingDock({ service, store, noteId, body, onClose, onNotice }: WritingDockProps) {
  return (
    <WritingPanel
      key={noteId}
      service={service}
      noteId={noteId}
      body={body}
      onAccept={(text) => {
        store.updateBody(text);
        void store.save().then((ok) => {
          onNotice(ok ? '已接受生成内容并写入正文' : '已接受内容，但保存失败，请检查磁盘状态');
        });
      }}
      onClose={onClose}
      onNotice={onNotice}
    />
  );
}

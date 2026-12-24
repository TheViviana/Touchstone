import type { FileDropHandlers, FileDropSubscribe, FilePicker } from '@services';
import { useEffect, useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent } from 'react';

export interface ImportDropZoneProps {
  onImport(paths: string[]): void | Promise<void>;
  disabled?: boolean;
  /** 原生窗口的拖放订阅；浏览器预览不传，退回 HTML5 事件。 */
  subscribe?: FileDropSubscribe;
  /** 桌面端系统文件选择；不传表示浏览器预览，点击只给拖入提示。 */
  picker?: FilePicker;
}

interface DroppedFile {
  path?: unknown;
}

export function pathsFromFiles(files: ArrayLike<unknown> | null | undefined): string[] {
  if (!files) return [];
  return Array.from(files)
    .map((file) =>
      typeof file === 'object' && file !== null && 'path' in file
        ? (file as DroppedFile).path
        : undefined,
    )
    .filter((path): path is string => typeof path === 'string' && path.trim() !== '');
}

const DEFAULT_MESSAGE = '点击选择，或拖入 PDF / HTML / EPUB / Markdown';
const BUSY_MESSAGE = '正在导入，请等当前文件处理完成';
const IMPORT_EXTENSIONS = ['pdf', 'html', 'htm', 'epub', 'md', 'markdown', 'txt'];

/**
 * 导入入口：点击走系统文件选择框（Tauri dialog 插件，macOS 打开访达、Windows 打开资源管理器），
 * 同时保留整窗拖入。两条路径最终都交出真实文件路径，导入服务不需要多一套字节入口。
 */
export function ImportDropZone({
  onImport,
  disabled = false,
  subscribe,
  picker,
}: ImportDropZoneProps) {
  const [over, setOver] = useState(false);
  const [message, setMessage] = useState(DEFAULT_MESSAGE);

  // 订阅只建一次，回调经由 ref 取最新值，避免父组件重渲染导致反复订阅。
  const latest = useRef({ onImport, disabled });
  latest.current = { onImport, disabled };

  async function deliver(paths: string[]) {
    const { onImport: run, disabled: locked } = latest.current;
    if (locked) {
      setMessage(BUSY_MESSAGE);
      return;
    }
    if (paths.length === 0) {
      setMessage('未取得文件路径，请重新选择文件');
      return;
    }
    setMessage(`已接收 ${paths.length} 个文件，正在导入…`);
    try {
      await run(paths);
      setMessage('导入处理完成，结果见下方待审核区');
    } catch {
      setMessage('导入失败，请查看下方错误信息');
    }
  }

  const deliverRef = useRef(deliver);
  deliverRef.current = deliver;

  useEffect(() => {
    if (!subscribe) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    const handlers: FileDropHandlers = {
      onEnter: () => {
        if (!latest.current.disabled) setOver(true);
      },
      onLeave: () => setOver(false),
      onDrop: (paths) => {
        setOver(false);
        void deliverRef.current(paths);
      },
    };
    void subscribe(handlers)
      .then((off) => {
        if (cancelled) off();
        else unlisten = off;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [subscribe]);

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setOver(false);
    if (disabled) {
      setMessage(BUSY_MESSAGE);
      return;
    }
    void deliver(pathsFromFiles(event.dataTransfer?.files));
  }

  async function pickFiles() {
    if (latest.current.disabled) {
      setMessage(BUSY_MESSAGE);
      return;
    }
    if (!picker) {
      setMessage('浏览器预览无法打开系统文件框，请把文件拖入此区域');
      return;
    }
    try {
      const paths = await picker.pick({ extensions: IMPORT_EXTENSIONS });
      if (paths.length === 0) return;
      await deliver(paths);
    } catch {
      setMessage('打开文件选择框失败，请把文件拖入此区域');
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    void pickFiles();
  }

  return (
    <div
      className={over ? 'import-dropzone import-dropzone--over' : 'import-dropzone'}
      data-testid="import-dropzone"
      data-disabled={disabled ? 'true' : 'false'}
      role="button"
      tabIndex={0}
      aria-label="选择或拖入要导入的文件"
      aria-disabled={disabled}
      onClick={() => void pickFiles()}
      onKeyDown={handleKeyDown}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={handleDrop}
    >
      <p className="import-dropzone__title">{message}</p>
      <p className="import-dropzone__hint">
        原件按 SHA-256 留存，导入后先进入待审核区；拖入同样有效。
      </p>
    </div>
  );
}

import type { FileDropHandlers, FileDropSubscribe } from '@services';
import { useEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';

export interface ImportDropZoneProps {
  onImport(paths: string[]): void | Promise<void>;
  disabled?: boolean;
  /** 原生窗口的拖放订阅；浏览器预览不传，退回 HTML5 事件。 */
  subscribe?: FileDropSubscribe;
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

export function ImportDropZone({ onImport, disabled = false, subscribe }: ImportDropZoneProps) {
  const [over, setOver] = useState(false);
  const [message, setMessage] = useState('拖入 PDF / HTML / EPUB / Markdown 开始导入');

  // 订阅只建一次，回调经由 ref 取最新值，避免父组件重渲染导致反复订阅。
  const latest = useRef({ onImport, disabled });
  latest.current = { onImport, disabled };

  function deliver(paths: string[]) {
    const { onImport: run, disabled: locked } = latest.current;
    if (locked) return;
    if (paths.length === 0) {
      setMessage('未取得文件路径，请改从导入面板选择文件');
      return;
    }
    setMessage(`已接收 ${paths.length} 个文件，正在导入…`);
    void run(paths);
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
        deliverRef.current(paths);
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
    if (disabled) return;
    deliver(pathsFromFiles(event.dataTransfer?.files));
  }

  return (
    <div
      className={over ? 'import-dropzone import-dropzone--over' : 'import-dropzone'}
      data-testid="import-dropzone"
      data-disabled={disabled ? 'true' : 'false'}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={handleDrop}
    >
      <p className="import-dropzone__title">{message}</p>
      <p className="import-dropzone__hint">
        原件会按 SHA-256 留存，导入后先进入 staging 待审核区。
      </p>
    </div>
  );
}

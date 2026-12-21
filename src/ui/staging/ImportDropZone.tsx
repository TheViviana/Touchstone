import { useState } from 'react';
import type { DragEvent } from 'react';

export interface ImportDropZoneProps {
  onImport(paths: string[]): void | Promise<void>;
  disabled?: boolean;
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

export function ImportDropZone({ onImport, disabled = false }: ImportDropZoneProps) {
  const [over, setOver] = useState(false);
  const [message, setMessage] = useState('拖入 PDF / HTML / EPUB / Markdown 开始导入');

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setOver(false);
    if (disabled) return;
    const paths = pathsFromFiles(event.dataTransfer?.files);
    if (paths.length === 0) {
      setMessage('未取得文件路径，请改从导入面板选择文件');
      return;
    }
    setMessage(`已接收 ${paths.length} 个文件，正在导入…`);
    void onImport(paths);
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

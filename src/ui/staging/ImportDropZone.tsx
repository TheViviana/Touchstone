import type { MessageKey } from '@kernel';
import { extensionOf, IMPORT_EXTENSIONS, isImagePath, isSupportedImportPath } from '@kernel';
import type { FileDropHandlers, FileDropSubscribe, FilePicker } from '@services';
import { useEffect, useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent } from 'react';
import { useT } from '../i18n/locale-context';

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

interface Notice {
  key: MessageKey;
  params?: Readonly<Record<string, string | number>>;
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
  const t = useT();
  const [over, setOver] = useState(false);
  const [notice, setNotice] = useState<Notice>({ key: 'staging.dropzone.default' });

  // 订阅只建一次，回调经由 ref 取最新值，避免父组件重渲染导致反复订阅。
  const latest = useRef({ onImport, disabled });
  latest.current = { onImport, disabled };

  async function deliver(paths: string[]) {
    const { onImport: run, disabled: locked } = latest.current;
    if (locked) {
      setNotice({ key: 'staging.dropzone.busy' });
      return;
    }
    if (paths.length === 0) {
      setNotice({ key: 'staging.dropzone.noPaths' });
      return;
    }
    const unsupported = paths.filter((path) => !isSupportedImportPath(path));
    if (unsupported.length > 0) {
      const ext = unsupported
        .map((path) => {
          const extension = extensionOf(path);
          return extension ? `.${extension}` : t('staging.dropzone.unknownExt');
        })
        .join(' / ');
      const imageOnly = unsupported.every((path) => isImagePath(path));
      setNotice({
        key: imageOnly ? 'staging.dropzone.imageUnsupported' : 'staging.dropzone.unsupported',
        params: { ext },
      });
      return;
    }
    setNotice({ key: 'staging.dropzone.received', params: { count: paths.length } });
    try {
      await run(paths);
      setNotice({ key: 'staging.dropzone.done' });
    } catch {
      setNotice({ key: 'staging.dropzone.failed' });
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
      setNotice({ key: 'staging.dropzone.busy' });
      return;
    }
    void deliver(pathsFromFiles(event.dataTransfer?.files));
  }

  async function pickFiles() {
    if (latest.current.disabled) {
      setNotice({ key: 'staging.dropzone.busy' });
      return;
    }
    if (!picker) {
      setNotice({ key: 'staging.dropzone.noPicker' });
      return;
    }
    try {
      const paths = await picker.pick({ extensions: [...IMPORT_EXTENSIONS] });
      if (paths.length === 0) return;
      await deliver(paths);
    } catch {
      setNotice({ key: 'staging.dropzone.pickerFailed' });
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
      aria-label={t('staging.dropzone.aria')}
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
      <p className="import-dropzone__title">{t(notice.key, notice.params)}</p>
      <p className="import-dropzone__hint">{t('staging.dropzone.hint')}</p>
      <p className="import-dropzone__hint" data-testid="import-images-hint">
        {t('staging.dropzone.imagesHint')}
      </p>
    </div>
  );
}

import type { ReactNode } from 'react';

/** 线性 SVG 图标（无第三方依赖）：16px 用于按钮，18px 用于左导航。 */
export type IconName =
  | 'logo'
  | 'home'
  | 'message'
  | 'database'
  | 'sun'
  | 'moon'
  | 'clock'
  | 'search'
  | 'plus'
  | 'panel-left'
  | 'panel-left-open'
  | 'panel-right'
  | 'panel-right-open'
  | 'command'
  | 'outline'
  | 'trash'
  | 'pencil'
  | 'eye'
  | 'columns'
  | 'file-plus'
  | 'check'
  | 'arrow-right'
  | 'chevron-down'
  | 'alert'
  | 'send'
  | 'mic'
  | 'x'
  | 'sliders'
  | 'translate'
  | 'refresh'
  | 'file-text'
  | 'folder'
  | 'folder-plus'
  | 'grip'
  | 'more'
  | 'stop'
  | 'image'
  | 'speaker'
  | 'sparkles'
  | 'list'
  | 'book-open'
  | 'list-checks';

const PATHS: Record<IconName, ReactNode> = {
  sliders: (
    <>
      <path d="M4 8h9M17 8h3M4 16h5M13 16h7" />
      <circle cx="15" cy="8" r="2" />
      <circle cx="11" cy="16" r="2" />
    </>
  ),

  logo: (
    <>
      <path d="M4 7.2l8-4.2 8 4.2v9.6l-8 4.2-8-4.2z" />
      <path d="M4 7.2l8 4.3 8-4.3" />
      <path d="M12 11.5v9.7" />
    </>
  ),
  home: (
    <>
      <path d="M4 11.2 12 4l8 7.2" />
      <path d="M6.2 9.6V20h11.6V9.6" />
      <path d="M10 20v-5.4h4V20" />
    </>
  ),
  message: (
    <>
      <path d="M4 5.5h16v11H9l-5 3.5v-14.5Z" />
      <path d="M8 10h8" />
      <path d="M8 13h5" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="2.6" />
      <path d="M5 6v6c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6" />
      <path d="M5 12v6c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6v-6" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2" />
      <path d="M12 19.5v2" />
      <path d="M2.5 12h2" />
      <path d="M19.5 12h2" />
      <path d="M5.3 5.3l1.4 1.4" />
      <path d="M17.3 17.3l1.4 1.4" />
      <path d="M18.7 5.3l-1.4 1.4" />
      <path d="M6.7 17.3l-1.4 1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 1.8" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  'panel-left': (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <path d="M9 4.5v15" />
    </>
  ),
  'panel-left-open': (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <path d="M9 4.5v15" />
      <path d="M4.6 6.1h3.6v11.8H4.6z" fill="currentColor" stroke="none" opacity=".24" />
    </>
  ),
  'panel-right': (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <path d="M15 4.5v15" />
    </>
  ),
  'panel-right-open': (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <path d="M15 4.5v15" />
      <path d="M15.8 6.1h3.6v11.8h-3.6z" fill="currentColor" stroke="none" opacity=".24" />
    </>
  ),
  command: (
    <>
      <rect x="3" y="4.5" width="18" height="15" rx="2" />
      <path d="m7 9.5 3 2.5-3 2.5" />
      <path d="M12.5 14.5H17" />
    </>
  ),
  outline: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 9h6" />
      <path d="M9 12.5h9" />
      <path d="M9 16h4" />
      <path d="M6 9h.01" />
      <path d="M6 12.5h.01" />
      <path d="M6 16h.01" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 7h15" />
      <path d="M9 7V4.8h6V7" />
      <path d="M6.5 7l.9 12.2a1 1 0 0 0 1 .8h7.2a1 1 0 0 0 1-.8L17.5 7" />
      <path d="M10 11v5" />
      <path d="M14 11v5" />
    </>
  ),
  pencil: (
    <>
      <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
      <path d="M13.5 6.5l4 4" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  columns: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M14.5 4.5v15" />
      <path d="M6.5 9h5" />
      <path d="M6.5 12.5h5" />
      <path d="M6.5 16h3" />
    </>
  ),
  'file-text': (
    <>
      <path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20V3.5Z" />
      <path d="M14 3.5V8h4" />
      <path d="M9 12h6" />
      <path d="M9 15.5h6" />
    </>
  ),
  folder: (
    <>
      <path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4l2 2.2h8A1.5 1.5 0 0 1 20.5 8.7v8.8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5v-11Z" />
    </>
  ),
  'folder-plus': (
    <>
      <path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4l2 2.2h8A1.5 1.5 0 0 1 20.5 8.7v8.8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5v-11Z" />
      <path d="M12 11v5" />
      <path d="M9.5 13.5h5" />
    </>
  ),
  grip: (
    <>
      <circle cx="9" cy="6" r=".9" fill="currentColor" stroke="none" />
      <circle cx="15" cy="6" r=".9" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r=".9" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r=".9" fill="currentColor" stroke="none" />
      <circle cx="9" cy="18" r=".9" fill="currentColor" stroke="none" />
      <circle cx="15" cy="18" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  'file-plus': (
    <>
      <path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20V3.5Z" />
      <path d="M14 3.5V8h4" />
      <path d="M12 11.5v6" />
      <path d="M9 14.5h6" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  'arrow-right': (
    <>
      <path d="M5 12h14" />
      <path d="M13 6l6 6-6 6" />
    </>
  ),
  'chevron-down': <path d="M6 9l6 6 6-6" />,
  alert: (
    <>
      <path d="M12 3.5 2.5 20h19L12 3.5Z" />
      <path d="M12 9.5v4.5" />
      <path d="M12 17h.01" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
      <path d="M12 18v3" />
    </>
  ),
  send: (
    <>
      <path d="M4 11.5 20 4l-4 16-4.5-6.5L4 11.5Z" />
      <path d="M11.5 13.5 20 4" />
    </>
  ),
  x: (
    <>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14.9-3" />
      <path d="M4 13a8 8 0 0 0 14.9 3" />
      <path d="M20 5v6h-6" />
      <path d="M4 19v-6h6" />
    </>
  ),
  translate: (
    <>
      <path d="M4 5.5h9" />
      <path d="M8.5 5.5c0 4.4-2.2 7.6-4.5 9.5" />
      <path d="M5.5 10.5c1.6 3 4 4.8 6.5 5.5" />
      <path d="M13 20l4-10 4 10" />
      <path d="M14.5 16.5h5" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  stop: <rect x="7" y="7" width="10" height="10" rx="1.6" />,
  image: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.5" />
      <path d="m4.5 17.5 4.5-4 3.5 3 3-2.5 4 4" />
    </>
  ),
  speaker: (
    <>
      <path d="M4.5 9.5h3l4.5-4v13l-4.5-4h-3a.5.5 0 0 1-.5-.5v-4a.5.5 0 0 1 .5-.5Z" />
      <path d="M15.5 9a4.5 4.5 0 0 1 0 6" />
      <path d="M18 6.5a8 8 0 0 1 0 11" />
    </>
  ),
  sparkles: (
    <>
      <path d="M11 4.5 12.7 9l4.5 1.7-4.5 1.7L11 17l-1.7-4.6L4.8 10.7 9.3 9 11 4.5Z" />
      <path d="m18 14 .7 1.8 1.8.7-1.8.7L18 19l-.7-1.8-1.8-.7 1.8-.7L18 14Z" />
    </>
  ),
  list: (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="18" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  'book-open': (
    <>
      <path d="M3.5 5.5c2.8-.6 5.6 0 8.5 1.8 2.9-1.8 5.7-2.4 8.5-1.8v12.6c-2.8-.6-5.6 0-8.5 1.8-2.9-1.8-5.7-2.4-8.5-1.8V5.5Z" />
      <path d="M12 7.3v12.6" />
    </>
  ),
  'list-checks': (
    <>
      <path d="m3.5 6.5 1.5 1.5 2.5-3M3.5 12.5l1.5 1.5 2.5-3M3.5 18.5l1.5 1.5 2.5-3" />
      <path d="M10 6h10.5M10 12h10.5M10 18h10.5" />
    </>
  ),
};

export interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
}

export function Icon({ name, size = 16, className }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

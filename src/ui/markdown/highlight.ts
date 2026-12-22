import type { HLJSApi, LanguageFn } from 'highlight.js';

type Loader = () => Promise<{ default: LanguageFn }>;

const ALIAS: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  py: 'python',
  rs: 'rust',
  yml: 'yaml',
  md: 'markdown',
  html: 'xml',
  htm: 'xml',
  vue: 'xml',
  cxx: 'cpp',
  h: 'c',
  hpp: 'cpp',
};

const LOADERS: Record<string, Loader> = {
  javascript: () => import('highlight.js/lib/languages/javascript'),
  typescript: () => import('highlight.js/lib/languages/typescript'),
  json: () => import('highlight.js/lib/languages/json'),
  bash: () => import('highlight.js/lib/languages/bash'),
  python: () => import('highlight.js/lib/languages/python'),
  rust: () => import('highlight.js/lib/languages/rust'),
  go: () => import('highlight.js/lib/languages/go'),
  css: () => import('highlight.js/lib/languages/css'),
  xml: () => import('highlight.js/lib/languages/xml'),
  sql: () => import('highlight.js/lib/languages/sql'),
  yaml: () => import('highlight.js/lib/languages/yaml'),
  markdown: () => import('highlight.js/lib/languages/markdown'),
  java: () => import('highlight.js/lib/languages/java'),
  c: () => import('highlight.js/lib/languages/c'),
  cpp: () => import('highlight.js/lib/languages/cpp'),
  diff: () => import('highlight.js/lib/languages/diff'),
};

let core: Promise<HLJSApi> | null = null;

function normalize(lang: string): string {
  const key = lang.trim().toLowerCase();
  return ALIAS[key] ?? key;
}

export function supportedLanguage(lang: string | undefined): boolean {
  return lang !== undefined && normalize(lang) in LOADERS;
}

/**
 * 按需加载单个语言包，未知语言返回 null（界面回退为纯文本）。
 * 高亮结果由 highlight.js 转义，安全用于 dangerouslySetInnerHTML。
 */
export async function highlightCode(code: string, lang: string): Promise<string | null> {
  const name = normalize(lang);
  const loader = LOADERS[name];
  if (!loader) return null;
  core ??= import('highlight.js/lib/core').then((module) => module.default);
  try {
    const [hljs, module] = await Promise.all([core, loader()]);
    if (!hljs.getLanguage(name)) hljs.registerLanguage(name, module.default);
    return hljs.highlight(code, { language: name, ignoreIllegals: true }).value;
  } catch {
    return null;
  }
}

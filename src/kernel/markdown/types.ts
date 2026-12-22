import type { Root } from 'mdast';

/** 阅读区与知识网络的共同输入：一次解析，渲染与索引共用同一棵树。 */
export interface MarkdownDocument {
  root: Root;
  outline: OutlineItem[];
  wikiLinks: WikiLinkRef[];
  tags: TagRef[];
  links: LinkRef[];
}

export interface OutlineItem {
  id: string;
  text: string;
  depth: number;
  line: number;
}

export interface WikiLinkRef {
  target: string;
  alias: string | null;
  heading: string | null;
  embed: boolean;
  raw: string;
  line: number;
}

export interface TagRef {
  tag: string;
  line: number;
}

export interface LinkRef {
  url: string;
  text: string;
  line: number;
}

export interface CalloutInfo {
  type: 'note' | 'tip' | 'important' | 'warning' | 'caution';
  title: string;
}

export interface WikiLinkData {
  target: string;
  alias: string | null;
  heading: string | null;
  embed: boolean;
}

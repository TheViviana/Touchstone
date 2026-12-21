declare module 'turndown' {
  export interface TurndownOptions {
    headingStyle?: 'setext' | 'atx';
    hr?: string;
    bulletListMarker?: '-' | '+' | '*';
    codeBlockStyle?: 'indented' | 'fenced';
    fence?: string;
    emDelimiter?: '_' | '*';
    strongDelimiter?: '**' | '__';
    linkStyle?: 'inlined' | 'referenced';
    br?: string;
  }

  export interface TurndownRuleOptions {
    bulletListMarker: string;
    [key: string]: string | undefined;
  }

  export interface TurndownRule {
    filter: string | string[] | ((node: Element) => boolean);
    replacement(content: string, node: Element, options: TurndownRuleOptions): string;
  }

  export type TurndownPlugin = (service: TurndownService) => void;

  export default class TurndownService {
    constructor(options?: TurndownOptions);
    use(plugin: TurndownPlugin): this;
    addRule(key: string, rule: TurndownRule): this;
    turndown(input: string | Node): string;
  }
}

declare module 'turndown-plugin-gfm' {
  import type TurndownService from 'turndown';

  export const gfm: TurndownPlugin;
  export const tables: TurndownPlugin;
  export const strikethrough: TurndownPlugin;
  export const taskListItems: TurndownPlugin;

  type TurndownPlugin = (service: TurndownService) => void;
}

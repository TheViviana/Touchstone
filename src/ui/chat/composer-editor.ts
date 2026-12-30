import { translate } from '@kernel';
import { documentLocale } from '../i18n/current-locale';

/**
 * 问答输入框的富文本行内编辑辅助（CL-368）：
 * 输入框是 contenteditable，技能是 `contenteditable=false` 的行内 token，
 * 和普通文字一起流式排版、自然换行；文本读写与选区操作都排除技能名称本身。
 */
export interface ComposerSkillToken {
  id: string;
  name: string;
  tone: number;
}

function isTokenNode(node: Node | null | undefined): node is HTMLElement {
  return Boolean(
    node &&
    node.nodeType === Node.ELEMENT_NODE &&
    (node as HTMLElement).dataset &&
    (node as HTMLElement).dataset.skillId,
  );
}

function isSkillToken(node: Node | null | undefined): node is HTMLElement {
  return isTokenNode(node);
}

export function readEditorText(root: Node): string {
  let out = '';
  let afterToken = false;
  let trimBeforeToken = false;
  const consumeText = (raw: string): void => {
    let text = raw;
    if (afterToken) {
      // 技能两侧的排版空格在正文序列化时不计入；token 与前后文字直接衔接。
      if (/^ *$/.test(text)) {
        if (trimBeforeToken && out.endsWith(' ')) {
          out = out.slice(0, -1);
          trimBeforeToken = false;
        }
        return;
      }
      text = text.replace(/^ +/, '');
      if (trimBeforeToken && out.endsWith(' ')) out = out.slice(0, -1);
      trimBeforeToken = false;
      afterToken = false;
    }
    out += text;
  };
  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      consumeText(child.nodeValue ?? '');
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const el = child as HTMLElement;
      if (el.dataset.skillId) {
        afterToken = true;
        trimBeforeToken = out.endsWith(' ');
        continue;
      }
      if (el.tagName === 'BR') {
        if (afterToken && trimBeforeToken && out.endsWith(' ')) out = out.slice(0, -1);
        afterToken = false;
        trimBeforeToken = false;
        if (!el.hasAttribute('data-editor-fill')) out += '\n';
      } else {
        out += readEditorText(el);
        afterToken = false;
        trimBeforeToken = false;
      }
    }
  }
  if (afterToken && trimBeforeToken && out.endsWith(' ')) out = out.slice(0, -1);
  return out;
}
export function readEditorSkillIds(editor: HTMLElement): string[] {
  const ids: string[] = [];
  editor.querySelectorAll<HTMLElement>('[data-skill-id]').forEach((node) => {
    const id = node.dataset.skillId;
    if (id && !ids.includes(id)) ids.push(id);
  });
  return ids;
}

function textNodes(editor: HTMLElement): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = (node as Text).parentElement;
      if (parent?.closest('[data-skill-id]')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let current = walker.nextNode();
  while (current) {
    nodes.push(current as Text);
    current = walker.nextNode();
  }
  return nodes;
}

export function getTextBeforeCaret(editor: HTMLElement): string {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return readEditorText(editor);
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.startContainer)) return readEditorText(editor);
  const before = range.cloneRange();
  before.selectNodeContents(editor);
  before.setEnd(range.startContainer, range.startOffset);
  return readEditorText(before.cloneContents());
}

export function focusRange(editor: HTMLElement, range: Range): void {
  editor.focus({ preventScroll: true });
  const selection = window.getSelection();
  if (!selection) return;
  selection.removeAllRanges();
  selection.addRange(range);
}

/** 当前选区若落在行内技能 token 内部（WebKit 点击空白处时可能把光标放进 contenteditable=false 的 token 文本里），返回该 token。 */
export function selectionToken(editor: HTMLElement): HTMLElement | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const node = selection.getRangeAt(0).startContainer;
  const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element);
  const token = element?.closest?.('[data-skill-id]') as HTMLElement | null;
  return token && editor.contains(token) ? token : null;
}

function meaningfulPrev(node: Node): Node | null {
  let sibling = node.previousSibling;
  while (sibling) {
    if (sibling.nodeType === Node.TEXT_NODE && (sibling.nodeValue ?? '') === '') {
      sibling = sibling.previousSibling;
      continue;
    }
    return sibling;
  }
  return null;
}

function meaningfulNext(node: Node): Node | null {
  let sibling = node.nextSibling;
  while (sibling) {
    if (sibling.nodeType === Node.TEXT_NODE && (sibling.nodeValue ?? '') === '') {
      sibling = sibling.nextSibling;
      continue;
    }
    return sibling;
  }
  return null;
}

function isLineBreak(node: Node): boolean {
  return node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).tagName === 'BR';
}

/** 技能前有文字（或另一个技能）且未以空白结尾时，在 token 前补一个空格。 */
function ensureSpaceBefore(token: HTMLElement): void {
  const prev = meaningfulPrev(token);
  if (!prev || isLineBreak(prev)) return;
  const text =
    prev.nodeType === Node.TEXT_NODE
      ? (prev.nodeValue ?? '')
      : isSkillToken(prev)
        ? 'x'
        : readEditorText(prev);
  if (text.length === 0 || /\s$/.test(text)) return;
  token.parentNode?.insertBefore(document.createTextNode(' '), token);
}

/** 技能后无空白（包括末尾/换行前）时补一个空格，既做视觉间隔也承载 WebKit 光标。 */
function ensureSpaceAfter(token: HTMLElement): void {
  const next = meaningfulNext(token);
  if (next) {
    const text =
      next.nodeType === Node.TEXT_NODE
        ? (next.nodeValue ?? '')
        : isLineBreak(next)
          ? ''
          : isSkillToken(next)
            ? 'x'
            : readEditorText(next);
    if (text.length > 0 && /^\s/.test(text)) return;
  }
  token.parentNode?.insertBefore(document.createTextNode(' '), token.nextSibling);
}

/**
 * 把光标摆到 token 前/后的普通文本节点内并折叠（WebKit 在元素边界不显示光标，必须落进文本节点）。
 * 同时维持「技能与相邻文字之间一个空格」：after 落在技能后空格之后，before 落在技能前空格之前。
 */
export function placeCaretAtToken(token: HTMLElement, after: boolean): Range {
  const range = document.createRange();
  if (after) {
    ensureSpaceAfter(token);
    const next = meaningfulNext(token);
    if (next && next.nodeType === Node.TEXT_NODE) {
      const value = next.nodeValue ?? '';
      const offset = /^\s/.test(value) ? 1 : 0;
      range.setStart(next, offset);
      range.collapse(true);
    } else {
      range.setStartAfter(token);
      range.collapse(true);
    }
  } else {
    ensureSpaceBefore(token);
    const prev = meaningfulPrev(token);
    if (prev && prev.nodeType === Node.TEXT_NODE) {
      const value = prev.nodeValue ?? '';
      const offset = /\s$/.test(value) ? value.length - 1 : value.length;
      range.setStart(prev, offset);
      range.collapse(true);
    } else {
      range.setStartBefore(token);
      range.collapse(true);
    }
  }
  const selection = window.getSelection();
  if (selection) {
    selection.removeAllRanges();
    selection.addRange(range);
  }
  return range;
}

/** 绑定斜杠技能菜单的外部关闭：点击菜单/输入框以外任意处或按 Esc 时回调，返回解绑函数。 */
export function bindSlashDismiss(
  editor: HTMLElement | null,
  menu: HTMLElement | null,
  onDismiss: () => void,
): () => void {
  const onPointerDown = (event: PointerEvent): void => {
    const target = event.target as Node;
    if (menu?.contains(target) || editor?.contains(target)) return;
    onDismiss();
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') onDismiss();
  };
  document.addEventListener('pointerdown', onPointerDown);
  document.addEventListener('keydown', onKeyDown);
  return () => {
    document.removeEventListener('pointerdown', onPointerDown);
    document.removeEventListener('keydown', onKeyDown);
  };
}

/** 若选区在 token 内部则移到 token 末尾，保证普通输入可用。 */
export function ensureCaretOutsideToken(editor: HTMLElement): void {
  const token = selectionToken(editor);
  if (token) placeCaretAtToken(token, true);
}

/** WebKit 点击 token 或其后空白后，按鼠标横坐标把光标摆到该 token 前/后。 */
export function normalizeCaretFromPointer(editor: HTMLElement, clientX: number): void {
  const token = selectionToken(editor);
  if (!token) return;
  const rect = token.getBoundingClientRect();
  const after = rect.width === 0 || clientX >= rect.left + rect.width / 2;
  if (document.activeElement !== editor) editor.focus({ preventScroll: true });
  placeCaretAtToken(token, after);
}

export function currentRangeIn(editor: HTMLElement): Range | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return null;
  return range.cloneRange();
}

export function createSkillToken(
  skill: ComposerSkillToken,
  iconSource: Element | null,
): HTMLElement {
  const token = document.createElement('span');
  token.className = `chat-composer__skill-token skill-tone-${skill.tone}`;
  token.contentEditable = 'false';
  token.dataset.skillId = skill.id;
  token.dataset.skillName = skill.name;
  token.setAttribute('data-testid', 'chat-active-skill');
  token.title = translate(documentLocale(), 'chat.skill.usedTitle', { name: skill.name });
  const icon = document.createElement('span');
  icon.className = 'chat-composer__skill-icon';
  icon.setAttribute('aria-hidden', 'true');
  if (iconSource) icon.appendChild(iconSource.cloneNode(true));
  const label = document.createElement('span');
  label.className = 'chat-composer__skill-label';
  label.textContent = skill.name;
  token.append(icon, label);
  return token;
}

function caretAfterToken(token: HTMLElement): Range {
  const range = document.createRange();
  const next = meaningfulNext(token);
  if (next && next.nodeType === Node.TEXT_NODE) {
    const value = next.nodeValue ?? '';
    range.setStart(next, /^\s/.test(value) ? 1 : 0);
    range.collapse(true);
    return range;
  }
  range.setStartAfter(token);
  range.collapse(true);
  return range;
}

/**
 * 在光标处（或指定 Range 处）插入技能 token；不抢焦点。
 * 自动在技能与前后文字之间补一个空格，并把光标放进技能后的空格文本节点（WebKit 可正常显示光标）。
 * 已存在同 id token 时不重复插入，返回已有 token。
 */
export function insertSkillToken(
  editor: HTMLElement,
  skill: ComposerSkillToken,
  iconSource: Element | null,
  preferred?: Range | null,
): { token: HTMLElement; range: Range } {
  const existing = Array.from(editor.querySelectorAll<HTMLElement>('[data-skill-id]')).find(
    (node) => node.dataset.skillId === skill.id,
  );
  if (existing) return { token: existing, range: caretAfterToken(existing) };
  const selection = window.getSelection();
  let range = preferred?.cloneRange() ?? null;
  if (!range) {
    if (
      selection &&
      selection.rangeCount > 0 &&
      editor.contains(selection.getRangeAt(0).startContainer)
    ) {
      range = selection.getRangeAt(0).cloneRange();
    } else {
      range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
    }
  }
  range.deleteContents();
  const token = createSkillToken(skill, iconSource);
  range.insertNode(token);
  ensureSpaceBefore(token);
  ensureSpaceAfter(token);
  const after = caretAfterToken(token);
  if (selection && editor.contains(after.startContainer)) {
    selection.removeAllRanges();
    selection.addRange(after);
  }
  return { token, range: after };
}

/** 删掉 token 时顺带收掉为它补的排版空格，避免留下首尾/连续空格。 */
function removeTokenWithSpacing(token: HTMLElement): void {
  const prev = meaningfulPrev(token);
  const next = meaningfulNext(token);
  const prevSpace = prev?.nodeType === Node.TEXT_NODE && (prev.nodeValue ?? '').endsWith(' ');
  const nextSpace = next?.nodeType === Node.TEXT_NODE && (next.nodeValue ?? '').startsWith(' ');
  if (prevSpace) {
    const prevText = prev as Text;
    const value = prevText.nodeValue ?? '';
    if (value === ' ') prevText.remove();
    else prevText.nodeValue = value.slice(0, -1);
  }
  if (nextSpace) {
    const nextText = next as Text;
    const value = nextText.nodeValue ?? '';
    if (value === ' ') nextText.remove();
    else nextText.nodeValue = value.slice(1);
  }
  // 若左右还挨着另一个技能，删掉中间技能后要保留一个空格，避免两个技能或文字与技能粘在一起。
  const left = meaningfulPrev(token);
  const right = meaningfulNext(token);
  if (
    left &&
    right &&
    !isLineBreak(left) &&
    !isLineBreak(right) &&
    (isSkillToken(left) || isSkillToken(right))
  ) {
    token.parentNode?.insertBefore(document.createTextNode(' '), token);
  }
  token.remove();
}

export function removeTokenById(editor: HTMLElement, id: string): void {
  editor.querySelectorAll<HTMLElement>('[data-skill-id]').forEach((node) => {
    if (node.dataset.skillId === id) removeTokenWithSpacing(node);
  });
}

export function clearEditor(editor: HTMLElement): void {
  editor.replaceChildren();
}

export function insertPlainTextAtCaret(editor: HTMLElement, text: string): Range | null {
  const selection = window.getSelection();
  let range: Range;
  if (
    selection &&
    selection.rangeCount > 0 &&
    editor.contains(selection.getRangeAt(0).startContainer)
  ) {
    range = selection.getRangeAt(0).cloneRange();
  } else {
    range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
  }
  range.deleteContents();
  const node = document.createTextNode(text);
  range.insertNode(node);
  const after = document.createRange();
  after.setStartAfter(node);
  after.collapse(true);
  focusRange(editor, after);
  return after;
}

/** 在光标处插入软换行（`<br>`，读取正文时转为 `\n`）。 */
export function insertLineBreakAtCaret(editor: HTMLElement): Range | null {
  const selection = window.getSelection();
  let range: Range;
  if (
    selection &&
    selection.rangeCount > 0 &&
    editor.contains(selection.getRangeAt(0).startContainer)
  ) {
    range = selection.getRangeAt(0).cloneRange();
  } else {
    range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
  }
  range.deleteContents();
  const br = document.createElement('br');
  range.insertNode(br);
  // 换行落在末尾时补一个占位 <br>（不读入正文），保证光标停在新行而不是被浏览器拉回上一行。
  let follower = br.nextSibling;
  while (follower && follower.nodeType === Node.TEXT_NODE && (follower.nodeValue ?? '') === '') {
    follower = follower.nextSibling;
  }
  if (!follower) {
    const fill = document.createElement('br');
    fill.setAttribute('data-editor-fill', 'true');
    br.parentNode?.insertBefore(fill, br.nextSibling);
  }
  const after = document.createRange();
  after.setStartAfter(br);
  after.collapse(true);
  focusRange(editor, after);
  return after;
}

/** 把转写文本追加到草稿末尾（已有内容时以空格分隔）。 */
export function appendPlainText(editor: HTMLElement, text: string): void {
  const current = readEditorText(editor);
  const addition = current.trimEnd().length > 0 ? ` ${text}` : text;
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  focusRange(editor, range);
  insertPlainTextAtCaret(editor, addition);
}

/** 删除光标前 count 个普通文本字符（不跨过技能 token）。 */
export function deleteBeforeCaret(editor: HTMLElement, count: number): void {
  if (count <= 0) return;
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return;
  const range = selection.getRangeAt(0);
  if (!range.collapsed || range.startContainer.nodeType !== Node.TEXT_NODE) return;
  const nodes = textNodes(editor);
  let index = nodes.findIndex((node) => node === range.startContainer);
  if (index < 0) return;
  let remaining = count;
  let offset = range.startOffset;
  while (remaining > 0 && index >= 0) {
    const take = Math.min(remaining, offset);
    offset -= take;
    remaining -= take;
    if (remaining > 0) {
      index -= 1;
      if (index < 0) return;
      offset = nodes[index]?.nodeValue?.length ?? 0;
    }
  }
  const cut = document.createRange();
  cut.setStart(nodes[index]!, offset);
  cut.setEnd(range.startContainer, range.startOffset);
  cut.deleteContents();
  cut.collapse(true);
  focusRange(editor, cut);
}

function meaningfulSibling(node: Node, direction: 'back' | 'forward'): Node | null {
  let sibling: Node | null = direction === 'back' ? node.previousSibling : node.nextSibling;
  while (sibling && sibling.nodeType === Node.TEXT_NODE && (sibling.nodeValue ?? '') === '') {
    sibling = direction === 'back' ? sibling.previousSibling : sibling.nextSibling;
  }
  return sibling;
}

/**
 * 光标紧邻技能 token 时，按一次 Backspace/Delete 删除整个 token（像删一个字符）。
 * 返回 true 表示已删除并处理了光标。
 */
export function deleteAdjacentToken(editor: HTMLElement, direction: 'back' | 'forward'): boolean {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  if (!range.collapsed || !editor.contains(range.startContainer)) return false;
  let candidate: Node | null = null;
  const node = range.startContainer;
  const offset = range.startOffset;
  if (node.nodeType === Node.TEXT_NODE) {
    const value = node.nodeValue ?? '';
    const length = value.length;
    if (direction === 'back') {
      // 技能后的空格文本里按 Backspace 也直接删技能（空格是自动补的）。
      const before = value.slice(0, offset);
      if (offset === 0 || /^ *$/.test(before)) candidate = meaningfulSibling(node, 'back');
    }
    if (direction === 'forward' && offset === length)
      candidate = meaningfulSibling(node, 'forward');
  } else if (node.nodeType === Node.ELEMENT_NODE) {
    candidate =
      direction === 'back'
        ? (node.childNodes[offset - 1] ?? null)
        : (node.childNodes[offset] ?? null);
  }
  if (!isSkillToken(candidate)) return false;
  const parent = candidate.parentNode as HTMLElement;
  const index = Array.prototype.indexOf.call(parent.childNodes, candidate);
  removeTokenWithSpacing(candidate);
  const anchorIndex = Math.min(index, parent.childNodes.length);
  const prev = parent.childNodes[anchorIndex - 1];
  const next = parent.childNodes[anchorIndex];
  const caret = document.createRange();
  if (prev && prev.nodeType === Node.TEXT_NODE && (prev.nodeValue ?? '').length > 0) {
    caret.setStart(prev, (prev.nodeValue ?? '').length);
  } else if (next && next.nodeType === Node.TEXT_NODE && (next.nodeValue ?? '').length > 0) {
    caret.setStart(next, 0);
  } else {
    caret.setStart(parent, anchorIndex);
  }
  caret.collapse(true);
  focusRange(editor, caret);
  return true;
}

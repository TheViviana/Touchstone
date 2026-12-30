import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  appendPlainText,
  clearEditor,
  createSkillToken,
  currentRangeIn,
  deleteAdjacentToken,
  deleteBeforeCaret,
  focusRange,
  getTextBeforeCaret,
  insertLineBreakAtCaret,
  insertPlainTextAtCaret,
  ensureCaretOutsideToken,
  insertSkillToken,
  normalizeCaretFromPointer,
  placeCaretAtToken,
  readEditorSkillIds,
  readEditorText,
  removeTokenById,
  selectionToken,
} from './composer-editor';

const skill = { id: 'skill-a', name: '要点', tone: 2 };
const skillB = { id: 'skill-b', name: '引用', tone: 1 };

function makeEditor(html = ''): HTMLDivElement {
  const editor = document.createElement('div');
  editor.contentEditable = 'true';
  editor.innerHTML = html;
  document.body.appendChild(editor);
  return editor;
}

function select(node: Node, start: number, end = start): void {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  document.body.innerHTML = '';
});

describe('composer-editor', () => {
  it('读取正文时忽略技能名称与占位 br，并保留真实换行', () => {
    const editor = makeEditor('前文<br>后文<br data-editor-fill="true">');
    const icon = document.createElement('span');
    icon.textContent = 'x';
    const token = createSkillToken(skill, icon);
    editor.insertBefore(token, editor.children[1] ?? null);
    expect(readEditorText(editor)).toBe('前文\n后文');
    expect(readEditorSkillIds(editor)).toEqual(['skill-a']);
    expect(token.title).toBe('使用的技能：要点');
    expect(token.querySelector('.chat-composer__skill-icon')?.textContent).toBe('x');
    const plain = createSkillToken(skillB, null);
    expect(plain.querySelector('.chat-composer__skill-icon')?.childNodes).toHaveLength(0);
  });

  it('去重读取技能 id，并可移除指定技能与清空编辑器', () => {
    const editor = makeEditor('');
    editor.append(createSkillToken(skill, null), createSkillToken(skill, null));
    editor.append(createSkillToken(skillB, null));
    expect(readEditorSkillIds(editor)).toEqual(['skill-a', 'skill-b']);
    removeTokenById(editor, 'skill-a');
    expect(readEditorSkillIds(editor)).toEqual(['skill-b']);
    clearEditor(editor);
    expect(editor.childNodes).toHaveLength(0);
  });

  it('插入技能：支持默认末尾、显式 Range 与已存在去重', () => {
    const editor = makeEditor('正文');
    const empty = insertSkillToken(editor, skill, null, null);
    expect(empty.token.dataset.skillId).toBe('skill-a');
    const duplicate = insertSkillToken(editor, skill, null);
    expect(duplicate.token).toBe(empty.token);

    const preferred = document.createRange();
    preferred.selectNodeContents(editor);
    preferred.collapse(true);
    const first = insertSkillToken(editor, skillB, null, preferred);
    expect(editor.firstChild).toBe(first.token);
    expect(readEditorSkillIds(editor)).toEqual(['skill-b', 'skill-a']);

    const noSelection = makeEditor('');
    window.getSelection()?.removeAllRanges();
    const atEnd = insertSkillToken(noSelection, skill, null, null);
    expect(noSelection.firstChild).toBe(atEnd.token);
  });

  it('技能优先使用编辑器内当前选区，无选区时落在末尾', () => {
    const editor = makeEditor('ab');
    const text = editor.firstChild!;
    select(text, 1);
    const { token } = insertSkillToken(editor, skill, null);
    // 技能两侧自动补排版空格，DOM 为「a / 空格 / token / 空格 / b」，正文读取仍为 ab。
    expect(editor.childNodes[1]?.textContent).toBe(' ');
    expect(editor.childNodes[2]).toBe(token);
    expect(editor.childNodes[3]?.textContent).toBe(' ');
    expect(editor.childNodes[4]?.textContent).toBe('b');
    expect(readEditorText(editor)).toBe('ab');
  });

  it('技能自动空格：前后有文字各补一个空格，开头不补前置空格，读取正文不留多余空格', () => {
    const editor = makeEditor('');
    editor.append(document.createTextNode('前文后文'));
    select(editor.firstChild as Text, 2);
    const middle = insertSkillToken(editor, skill, null);
    expect(readEditorText(editor)).toBe('前文后文');
    expect(middle.token.previousSibling?.nodeType).toBe(Node.TEXT_NODE);
    expect(middle.token.previousSibling?.textContent).toBe(' ');
    expect(middle.token.nextSibling?.nodeType).toBe(Node.TEXT_NODE);
    expect(middle.token.nextSibling?.textContent).toBe(' ');
    expect(window.getSelection()?.anchorNode).toBe(middle.token.nextSibling);
    expect(window.getSelection()?.anchorOffset).toBe(1);

    const start = makeEditor('');
    const first = insertSkillToken(start, skillB, null);
    expect(first.token.previousSibling).toBeNull();
    expect(first.token.nextSibling?.nodeType).toBe(Node.TEXT_NODE);
    expect(first.token.nextSibling?.textContent).toBe(' ');
    expect(window.getSelection()?.anchorNode).toBe(first.token.nextSibling);
    expect(readEditorText(start)).toBe('');

    const end = makeEditor('');
    end.append(document.createTextNode('前文'));
    select(end.firstChild as Text, 2);
    const last = insertSkillToken(end, skillB, null);
    expect(last.token.previousSibling?.textContent).toBe(' ');
    expect(last.token.nextSibling?.textContent).toBe(' ');
    expect(readEditorText(end)).toBe('前文');
    expect(window.getSelection()?.anchorNode).toBe(last.token.nextSibling);
  });

  it('读取光标前文本：有编辑器选区时只取前面片段', () => {
    const editor = makeEditor('前文<div>中段</div>');
    const inner = editor.querySelector('div')!.firstChild!;
    select(inner, 1);
    expect(getTextBeforeCaret(editor)).toBe('前文中');
    window.getSelection()?.removeAllRanges();
    expect(getTextBeforeCaret(editor)).toBe('前文中段');

    const outside = document.createElement('p');
    outside.textContent = '外部';
    document.body.appendChild(outside);
    select(outside.firstChild!, 1);
    expect(getTextBeforeCaret(editor)).toBe('前文中段');
  });

  it('focusRange 与 currentRangeIn 只在编辑器内生效', () => {
    const editor = makeEditor('abc');
    const outside = document.createElement('p');
    outside.textContent = '外';
    document.body.appendChild(outside);
    select(outside.firstChild!, 0);
    expect(currentRangeIn(editor)).toBeNull();
    const range = document.createRange();
    range.setStart(editor.firstChild!, 2);
    range.collapse(true);
    focusRange(editor, range);
    expect(currentRangeIn(editor)?.startOffset).toBe(2);
    window.getSelection()?.removeAllRanges();
    expect(currentRangeIn(editor)).toBeNull();
  });

  it('在光标处插入普通文本：有选区插入、无选区追加', () => {
    const editor = makeEditor('ab');
    select(editor.firstChild!, 1);
    const range = insertPlainTextAtCaret(editor, 'X');
    expect(range?.startOffset).toBe(2);
    expect(readEditorText(editor)).toBe('aXb');
    window.getSelection()?.removeAllRanges();
    insertPlainTextAtCaret(editor, '尾');
    expect(readEditorText(editor)).toBe('aXb尾');
  });

  it('插入软换行：中间换行不补占位，末尾换行补占位 br', () => {
    const editor = makeEditor('ab');
    select(editor.firstChild!, 1);
    insertLineBreakAtCaret(editor);
    expect(editor.querySelectorAll('br')).toHaveLength(1);
    expect(editor.querySelectorAll('br[data-editor-fill]')).toHaveLength(0);
    expect(readEditorText(editor)).toBe('a\nb');

    const tail = makeEditor('末');
    select(tail.firstChild!, 1);
    insertLineBreakAtCaret(tail);
    expect(tail.querySelectorAll('br')).toHaveLength(2);
    expect(tail.querySelectorAll('br[data-editor-fill]')).toHaveLength(1);
    expect(readEditorText(tail)).toBe('末\n');

    const blank = makeEditor('');
    window.getSelection()?.removeAllRanges();
    insertLineBreakAtCaret(blank);
    expect(blank.querySelectorAll('br')).toHaveLength(2);
    expect(readEditorText(blank)).toBe('\n');
  });

  it('软换行向后跳过空文本节点，找到后续内容时不补占位', () => {
    const editor = makeEditor('');
    const a = document.createTextNode('');
    const b = document.createTextNode('后');
    editor.append(a, b);
    const range = document.createRange();
    range.setStart(editor, 0);
    range.collapse(true);
    focusRange(editor, range);
    insertLineBreakAtCaret(editor);
    expect(editor.querySelectorAll('br[data-editor-fill]')).toHaveLength(0);
    expect(readEditorText(editor)).toBe('\n后');
  });

  it('追加转写文本：空编辑器直接写入，已有内容时以空格分隔', () => {
    const editor = makeEditor('');
    appendPlainText(editor, '你好');
    expect(readEditorText(editor)).toBe('你好');
    appendPlainText(editor, '世界');
    expect(readEditorText(editor)).toBe('你好 世界');
  });

  it('deleteBeforeCaret：参数与选区不合法时直接返回', () => {
    const editor = makeEditor('abc');
    deleteBeforeCaret(editor, 0);
    window.getSelection()?.removeAllRanges();
    deleteBeforeCaret(editor, 1);
    select(editor.firstChild!, 0, 2);
    deleteBeforeCaret(editor, 1);
    expect(readEditorText(editor)).toBe('abc');
    const outside = document.createElement('p');
    outside.textContent = '外';
    document.body.appendChild(outside);
    select(outside.firstChild!, 1);
    deleteBeforeCaret(editor, 1);
    expect(readEditorText(editor)).toBe('abc');
    select(editor, 0);
    deleteBeforeCaret(editor, 1);
    expect(readEditorText(editor)).toBe('abc');
  });

  it('deleteBeforeCaret：同节点与跨节点删除，超出可删数量时不改 DOM', () => {
    const editor = makeEditor('abcdef');
    select(editor.firstChild!, 5);
    deleteBeforeCaret(editor, 2);
    expect(readEditorText(editor)).toBe('abcf');

    const multi = makeEditor('');
    const a = document.createTextNode('ab');
    const b = document.createTextNode('cd');
    multi.append(a, b);
    select(b, 2);
    deleteBeforeCaret(multi, 4);
    expect(readEditorText(multi)).toBe('');

    const tooMany = makeEditor('xy');
    select(tooMany.firstChild!, 1);
    deleteBeforeCaret(tooMany, 5);
    expect(readEditorText(tooMany)).toBe('xy');
  });

  it('deleteAdjacentToken：选区异常或非相邻时不删除', () => {
    const editor = makeEditor('ab');
    const token = createSkillToken(skill, null);
    editor.appendChild(token);
    window.getSelection()?.removeAllRanges();
    expect(deleteAdjacentToken(editor, 'back')).toBe(false);
    select(editor.firstChild!, 0, 2);
    expect(deleteAdjacentToken(editor, 'back')).toBe(false);
    const outside = document.createElement('p');
    outside.textContent = '外';
    document.body.appendChild(outside);
    select(outside.firstChild!, 1);
    expect(deleteAdjacentToken(editor, 'back')).toBe(false);

    select(token, 0);
    expect(deleteAdjacentToken(editor, 'back')).toBe(false);

    const text = editor.firstChild!;
    select(text, 1);
    expect(deleteAdjacentToken(editor, 'back')).toBe(false);
    select(text, 2);
    expect(deleteAdjacentToken(editor, 'forward')).toBe(true);
    expect(readEditorSkillIds(editor)).toEqual([]);
  });

  it('deleteAdjacentToken：文本节点前后紧邻 token 时按字符删除 token', () => {
    const editor = makeEditor('');
    const before = document.createTextNode('前');
    const token = createSkillToken(skill, null);
    const empty = document.createTextNode('');
    const after = document.createTextNode('后');
    editor.append(before, token, empty, after);
    select(after, 0);
    expect(deleteAdjacentToken(editor, 'back')).toBe(true);
    expect(readEditorSkillIds(editor)).toEqual([]);
    expect(readEditorText(editor)).toBe('前后');

    const editor2 = makeEditor('');
    const token2 = createSkillToken(skill, null);
    const empty2 = document.createTextNode('');
    const tail = document.createTextNode('尾');
    editor2.append(token2, empty2, tail);
    select(tail, 1);
    expect(deleteAdjacentToken(editor2, 'forward')).toBe(false);

    const editor3 = makeEditor('');
    const token3 = createSkillToken(skill, null);
    const head = document.createTextNode('头');
    const empty3 = document.createTextNode('');
    editor3.append(head, empty3, token3);
    select(head, 1);
    expect(deleteAdjacentToken(editor3, 'forward')).toBe(true);
    expect(readEditorSkillIds(editor3)).toEqual([]);
    expect(readEditorText(editor3)).toBe('头');
  });

  it('selectionToken/placeCaretAtToken：识别 token 内部选区并移到 token 前或后', () => {
    const editor = makeEditor('');
    const head = document.createTextNode('前');
    const token = createSkillToken(skill, null);
    const tail = document.createTextNode('后');
    editor.append(head, token, tail);
    const label = token.querySelector('.chat-composer__skill-label')!.firstChild!;
    select(label as Text, 2);
    expect(selectionToken(editor)).toBe(token);
    // WebKit 在元素边界不显示光标：光标落在 token 前后的普通空格文本节点里。
    placeCaretAtToken(token, false);
    expect(window.getSelection()?.anchorNode).toBe(token.previousSibling);
    expect(token.previousSibling?.nodeType).toBe(Node.TEXT_NODE);
    expect(token.previousSibling?.textContent).toBe(' ');
    expect(window.getSelection()?.anchorOffset).toBe(0);
    placeCaretAtToken(token, true);
    expect(window.getSelection()?.anchorNode).toBe(token.nextSibling);
    expect(token.nextSibling?.nodeType).toBe(Node.TEXT_NODE);
    expect(token.nextSibling?.textContent).toBe(' ');
    expect(window.getSelection()?.anchorOffset).toBe(1);
    select(tail, 1);
    expect(selectionToken(editor)).toBeNull();

    select(label as Text, 1);
    ensureCaretOutsideToken(editor);
    expect(window.getSelection()?.anchorNode).toBe(token.nextSibling);
    expect(window.getSelection()?.anchorOffset).toBe(1);
    select(tail, 1);
    normalizeCaretFromPointer(editor, 100);
    expect(window.getSelection()?.anchorNode).toBe(tail);
    vi.spyOn(token, 'getBoundingClientRect').mockReturnValue({
      left: 50,
      width: 100,
      right: 150,
      top: 0,
      bottom: 20,
      height: 20,
      x: 50,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    select(label as Text, 1);
    normalizeCaretFromPointer(editor, 60);
    expect(window.getSelection()?.anchorNode).toBe(token.previousSibling);
    expect(window.getSelection()?.anchorOffset).toBe(0);
  });

  it('deleteAdjacentToken：元素节点边界上的前后 token 可删除', () => {
    const editor = makeEditor('');
    const token = createSkillToken(skill, null);
    const tail = document.createTextNode('尾');
    editor.append(token, tail);
    const backRange = document.createRange();
    backRange.setStart(editor, 1);
    backRange.collapse(true);
    focusRange(editor, backRange);
    expect(deleteAdjacentToken(editor, 'back')).toBe(true);
    expect(readEditorSkillIds(editor)).toEqual([]);

    const editor2 = makeEditor('');
    const head = document.createTextNode('头');
    const token2 = createSkillToken(skillB, null);
    editor2.append(head, token2);
    const forwardRange = document.createRange();
    forwardRange.setStart(editor2, 1);
    forwardRange.collapse(true);
    focusRange(editor2, forwardRange);
    expect(deleteAdjacentToken(editor2, 'forward')).toBe(true);
    expect(readEditorSkillIds(editor2)).toEqual([]);

    const editor3 = makeEditor('');
    editor3.append(document.createTextNode('甲'), document.createTextNode('乙'));
    const r3 = document.createRange();
    r3.setStart(editor3, 1);
    r3.collapse(true);
    focusRange(editor3, r3);
    expect(deleteAdjacentToken(editor3, 'forward')).toBe(false);

    const empty = makeEditor('');
    const r4 = document.createRange();
    r4.setStart(empty, 0);
    r4.collapse(true);
    focusRange(empty, r4);
    expect(deleteAdjacentToken(empty, 'back')).toBe(false);
  });

  it('removeTokenById：删除叠放技能之一时保留相邻技能与文字之间的空格', () => {
    const editor = makeEditor('问');
    const first = insertSkillToken(editor, skill, null);
    const second = insertSkillToken(editor, skillB, null);
    expect(readEditorSkillIds(editor)).toEqual(['skill-a', 'skill-b']);
    expect(first.token.nextSibling?.textContent).toBe(' ');
    expect(second.token.previousSibling?.textContent).toBe(' ');
    removeTokenById(editor, skill.id);
    expect(readEditorSkillIds(editor)).toEqual(['skill-b']);
    expect(editor.textContent).toContain('问');
    expect(second.token.previousSibling?.nodeType).toBe(Node.TEXT_NODE);
    expect(second.token.previousSibling?.textContent).toBe(' ');
    removeTokenById(editor, skillB.id);
    expect(readEditorText(editor)).toBe('问');
    expect(editor.textContent).toBe('问');
  });

  it('读取正文：技能贴近换行或位于末尾时收掉排版空格', () => {
    const editor = makeEditor('');
    editor.append(
      document.createTextNode('前文 '),
      createSkillToken(skill, null),
      document.createElement('br'),
    );
    expect(readEditorText(editor)).toBe('前文\n');

    const tail = makeEditor('前文 ');
    tail.append(createSkillToken(skill, null));
    expect(readEditorText(tail)).toBe('前文');

    const direct = makeEditor('');
    direct.append(
      document.createTextNode('前文 '),
      createSkillToken(skill, null),
      document.createTextNode('中段'),
    );
    expect(readEditorText(direct)).toBe('前文中段');
  });

  it('无选区对象时 focusRange 与 selectionToken 安全降级', () => {
    const editor = makeEditor('abc');
    const range = document.createRange();
    range.setStart(editor.firstChild!, 1);
    range.collapse(true);
    const spy = vi.spyOn(window, 'getSelection').mockReturnValue(null);
    expect(() => focusRange(editor, range)).not.toThrow();
    expect(selectionToken(editor)).toBeNull();
    spy.mockRestore();
  });

  it('placeCaretAtToken：技能在换行后或后接块元素时回退到元素边界', () => {
    const editor = makeEditor('');
    const br = document.createElement('br');
    const token = createSkillToken(skill, null);
    const div = document.createElement('div');
    div.textContent = ' 后';
    editor.append(br, token, div);
    placeCaretAtToken(token, false);
    expect(window.getSelection()?.anchorNode).toBe(editor);
    expect(window.getSelection()?.anchorOffset).toBe(1);
    placeCaretAtToken(token, true);
    expect(window.getSelection()?.anchorNode).toBe(editor);
    expect(window.getSelection()?.anchorOffset).toBe(2);
  });

  it('已有技能位于末尾无后续节点时，重复插入返回已有 token 并落位', () => {
    const editor = makeEditor('');
    const token = createSkillToken(skill, null);
    editor.appendChild(token);
    const duplicate = insertSkillToken(editor, skill, null);
    expect(duplicate.token).toBe(token);
    expect(duplicate.range.startContainer).toBe(editor);
    expect(duplicate.range.startOffset).toBe(1);
  });

  it('删除技能时收掉与文字合并的空格，保留相邻文字', () => {
    const editor = makeEditor('');
    editor.append(
      document.createTextNode('前文 '),
      createSkillToken(skill, null),
      document.createTextNode(' 后文'),
    );
    removeTokenById(editor, skill.id);
    expect(editor.textContent).toBe('前文后文');
    expect(readEditorText(editor)).toBe('前文后文');
  });
});

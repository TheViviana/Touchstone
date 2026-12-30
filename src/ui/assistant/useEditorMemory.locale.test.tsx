import { editorMemoryText } from '@services';
import { act } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { useEditorMemory } from './useEditorMemory';

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.locale;
  document.documentElement.lang = '';
});

test('useEditorMemory 把当前 locale 传给 editorMemoryText，切换语言后重写回忆', () => {
  const services = createTestServices();
  const { memoryStore } = services.assistant;
  function Harness() {
    useEditorMemory('note-1', '世界人权宣言', '# 序言\n\n人生而自由。', ['人权']);
    return null;
  }
  renderWithServices(<Harness />, services);
  const input = { title: '世界人权宣言', body: '# 序言\n\n人生而自由。', tags: ['人权'] };
  const zh = editorMemoryText(input, 'zh-Hans');
  const en = editorMemoryText(input, 'en');
  expect(memoryStore.get('editor')[0]?.text).toBe(zh);
  expect(en).not.toBe(zh);

  act(() => services.locale.set('en'));
  expect(memoryStore.get('editor')[0]?.text).toBe(en);
});

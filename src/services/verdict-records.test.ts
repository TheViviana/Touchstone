import { afterEach, expect, test, vi } from 'vitest';
import { createBrowserKeyValueStore } from '../adapters/browser/key-value';
import { createVerdictRecords } from './verdict-records';

const verdictRecords = createVerdictRecords(createBrowserKeyValueStore());

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

test('结论记录：保存时清理理由与证据，支持按笔记读取和订阅', () => {
  const listener = vi.fn();
  const off = verdictRecords.subscribe(listener);
  expect(verdictRecords.get('missing')).toBeNull();

  const saved = verdictRecords.save({
    noteId: 'note-1',
    verdict: 'supported',
    reason: '  与原文一致  ',
    evidence: [' 第 1 页 ', '', '  ', 'https://example.org/a'],
    updatedAt: '2026-12-24T10:00:00.000Z',
  });
  expect(saved).toEqual({
    noteId: 'note-1',
    verdict: 'supported',
    reason: '与原文一致',
    evidence: ['第 1 页', 'https://example.org/a'],
    updatedAt: '2026-12-24T10:00:00.000Z',
  });
  expect(verdictRecords.get('note-1')).toEqual(saved);
  expect(verdictRecords.all()['note-1']).toEqual(saved);
  expect(listener).toHaveBeenCalled();

  const defaultTime = verdictRecords.save({
    noteId: 'note-1',
    verdict: 'open',
    reason: '待补证据',
    evidence: [],
  });
  expect(defaultTime.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect(verdictRecords.all()['note-1']?.reason).toBe('待补证据');
  off();
});

test('结论记录：损坏 JSON 与非法字段安全回退', () => {
  window.localStorage.setItem('touchstone.verdicts.v1', '{bad');
  expect(verdictRecords.all()).toEqual({});

  window.localStorage.setItem(
    'touchstone.verdicts.v1',
    JSON.stringify({
      'note-a': {
        verdict: 'invalid',
        reason: 42,
        evidence: [' ok ', 7, ''],
        updatedAt: 9,
      },
      'note-b': null,
      'note-c': {
        verdict: 'refuted',
        reason: '  有误  ',
        evidence: 'not-array',
        updatedAt: '2026-12-24T00:00:00.000Z',
      },
    }),
  );
  expect(verdictRecords.get('note-a')).toEqual({
    noteId: 'note-a',
    verdict: 'open',
    reason: '',
    evidence: ['ok'],
    updatedAt: '',
  });
  expect(verdictRecords.get('note-b')).toMatchObject({
    noteId: 'note-b',
    verdict: 'open',
    reason: '',
    evidence: [],
  });
  expect(verdictRecords.get('note-c')).toEqual({
    noteId: 'note-c',
    verdict: 'refuted',
    reason: '有误',
    evidence: [],
    updatedAt: '2026-12-24T00:00:00.000Z',
  });
});

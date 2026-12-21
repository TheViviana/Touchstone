import { expect, test } from 'vitest';
import { JOB_KINDS, JOB_STATUSES, isJobKind, isJobStatus } from './job';

test('任务类型只包含交付清单里的五种', () => {
  expect([...JOB_KINDS]).toEqual(['import', 'rebuild', 'publish', 'translate', 'panorama']);
});

test('任务状态没有 queued：建记录即 running', () => {
  expect([...JOB_STATUSES]).toEqual(['running', 'succeeded', 'failed']);
});

test('isJobKind 只认已知类型，拒绝清洗器等相邻概念', () => {
  expect(isJobKind('translate')).toBe(true);
  expect(isJobKind('clean')).toBe(false);
  expect(isJobKind(undefined)).toBe(false);
});

test('isJobStatus 拒绝 queued 与非法值', () => {
  expect(isJobStatus('failed')).toBe(true);
  expect(isJobStatus('queued')).toBe(false);
  expect(isJobStatus(1)).toBe(false);
});

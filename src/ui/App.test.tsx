import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from './App';

test('渲染三栏工作台与标题', () => {
  render(<App />);
  expect(screen.getByText('金石 Touchstone')).toBeInTheDocument();
  expect(screen.getByRole('complementary', { name: '工作区' })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: '编辑区' })).toBeInTheDocument();
  expect(screen.getByRole('complementary', { name: '辅助面板' })).toBeInTheDocument();
});

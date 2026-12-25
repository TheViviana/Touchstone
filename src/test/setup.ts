import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { createBrowserKeyValueStore } from '../adapters/browser/key-value';
import { configureLocalStoreBackend } from '../services/local-store';

// 测试默认使用与桌面一致的真实 localStorage 适配器；需要隔离的用例可自行换成内存后端。
configureLocalStoreBackend(createBrowserKeyValueStore());

afterEach(cleanup);

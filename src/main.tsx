import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@ui';
import './styles/tokens.css';
import './styles/app.css';

const root = document.getElementById('root');
if (!root) throw new Error('缺少 #root 容器');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

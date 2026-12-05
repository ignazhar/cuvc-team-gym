import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './index.css';
import { applyLook, initialLook, syncThemeColor } from './looks.ts';

applyLook(initialLook());
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncThemeColor);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

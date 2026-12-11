import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { StoreProvider } from './store';
import { applyTheme, loadTheme } from './theme';
import { ToastProvider } from './toast';
import './styles.css';

applyTheme(loadTheme());

// Service Worker を登録（新しいバージョンは自動で反映）
registerSW({ immediate: true });

const root = document.getElementById('root');
if (!root) throw new Error('#root が見つかりません');

createRoot(root).render(
  <StrictMode>
    <ToastProvider>
      <StoreProvider>
        <App />
      </StoreProvider>
    </ToastProvider>
  </StrictMode>
);

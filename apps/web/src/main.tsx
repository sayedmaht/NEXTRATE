import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MarketProvider } from './context/MarketContext';
import { installGlobalErrorHooks } from './lib/errorReporter';
import './styles/liquid-glass.css';

installGlobalErrorHooks();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <MarketProvider>
        <App />
      </MarketProvider>
    </ErrorBoundary>
  </StrictMode>,
);

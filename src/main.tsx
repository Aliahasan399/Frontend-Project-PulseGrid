import '@fontsource-variable/manrope';
import '@fontsource-variable/jetbrains-mono';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/shell.css';
import './styles/pages.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { PreferencesProvider } from './stores/PreferencesContext';
import { StreamProvider } from './stores/StreamProvider';
import { ToastProvider } from './stores/ToastContext';
import { UIProvider } from './stores/UIContext';
import { WorkspaceProvider } from './stores/WorkspaceProvider';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element #root was not found');

createRoot(rootElement).render(
  <StrictMode>
    <BrowserRouter>
      <PreferencesProvider>
        <ToastProvider>
          <StreamProvider>
            <WorkspaceProvider>
              <UIProvider>
                <App />
              </UIProvider>
            </WorkspaceProvider>
          </StreamProvider>
        </ToastProvider>
      </PreferencesProvider>
    </BrowserRouter>
  </StrictMode>,
);

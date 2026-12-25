import '@fontsource-variable/manrope';
import '@fontsource-variable/jetbrains-mono';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/shell.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root was not found');

createRoot(root).render(
  <StrictMode>
    <main className="page">
      <div className="panel" style={{ padding: 24, maxWidth: 560, margin: '48px auto' }}>
        <p className="eyebrow">Foundation build</p>
        <h1 className="page-title" style={{ marginTop: 8 }}>
          PulseGrid is initialising.
        </h1>
        <p className="page-sub">
          Workspace tooling, design tokens and shell styles are in place. The real-time engine is next.
        </p>
      </div>
    </main>
  </StrictMode>,
);

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface EBState {
  error: Error | null;
}

class RootErrorBoundary extends Component<{ children: ReactNode }, EBState> {
  state: EBState = { error: null };

  static getDerivedStateFromError(error: Error): EBState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[RootErrorBoundary]', error, info);
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: '#070d16',
            color: '#f8fafc',
            fontFamily: 'ui-sans-serif, system-ui, sans-serif',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
          }}
        >
          <div
            style={{
              maxWidth: '680px',
              width: '100%',
              background: '#0d1828',
              border: '1px solid rgba(248,113,113,0.45)',
              padding: '20px',
            }}
          >
            <h1 style={{ fontSize: '20px', fontWeight: 800, color: '#fca5a5', marginBottom: '8px' }}>
              Runtime Error Detected
            </h1>
            <pre
              style={{
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                fontSize: '12px',
                color: '#e2e8f0',
                background: '#060c15',
                padding: '12px',
                maxHeight: '260px',
                overflow: 'auto',
              }}
            >
              {this.state.error.message}
              {'\n\n'}
              {this.state.error.stack || ''}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                marginTop: '14px',
                padding: '8px 16px',
                background: '#34d399',
                color: '#04130d',
                fontWeight: 800,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>,
);

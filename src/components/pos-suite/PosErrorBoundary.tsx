import { Component, type ErrorInfo, type ReactNode } from 'react'
import { logBugReport, resetDemoDatabase } from '../../lib/pos-suite/store'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
  stack: string
}

export class PosErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '', stack: '' }

  private onWindowError = (event: ErrorEvent) => {
    logBugReport({
      message: event.message || 'Window error',
      stack: event.error?.stack ?? `${event.filename}:${event.lineno}:${event.colno}`,
      source: 'window-error',
    })
  }

  private onUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason
    logBugReport({
      message: reason instanceof Error ? reason.message : String(reason),
      stack: reason instanceof Error ? reason.stack : undefined,
      source: 'unhandled-rejection',
    })
  }

  componentDidMount() {
    window.addEventListener('error', this.onWindowError)
    window.addEventListener('unhandledrejection', this.onUnhandledRejection)
  }

  componentWillUnmount() {
    window.removeEventListener('error', this.onWindowError)
    window.removeEventListener('unhandledrejection', this.onUnhandledRejection)
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Unexpected terminal error',
      stack: error.stack || '',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    logBugReport({
      message: error.message || 'React render error',
      stack: error.stack,
      componentStack: info.componentStack ?? undefined,
      source: 'react-boundary',
    })
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <div
        style={{
          minHeight: '100vh',
          background: '#0f172a',
          color: '#f8fafc',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1.5rem',
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        }}
      >
        <div
          style={{
            background: '#1e293b',
            border: '1px solid #475569',
            borderRadius: '12px',
            padding: '1.5rem',
            maxWidth: '560px',
            width: '100%',
          }}
        >
          <div
            style={{
              display: 'inline-block',
              background: '#dcfce7',
              color: '#166534',
              fontSize: '0.72rem',
              fontWeight: 800,
              padding: '0.2rem 0.55rem',
              borderRadius: '4px',
              marginBottom: '0.75rem',
            }}
          >
            AUTO-LOGGED TO BUG_REPORTS (FIREBASE READY)
          </div>
          <h2 style={{ margin: '0 0 0.5rem' }}>Terminal Encountered an Error</h2>
          <p style={{ color: '#cbd5e1', fontSize: '0.9rem', margin: '0 0 0.85rem' }}>
            {this.state.message}
          </p>
          {this.state.stack && (
            <pre
              style={{
                background: '#0f172a',
                color: '#fca5a5',
                padding: '0.75rem',
                borderRadius: '6px',
                fontSize: '0.75rem',
                overflowX: 'auto',
                maxHeight: '180px',
              }}
            >
              {this.state.stack}
            </pre>
          )}
          <div style={{ display: 'flex', gap: '0.6rem', marginTop: '1rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                background: '#2563eb',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                padding: '0.55rem 0.9rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Reload Page
            </button>
            <button
              type="button"
              onClick={() => {
                resetDemoDatabase()
                window.location.reload()
              }}
              style={{
                background: '#dc2626',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                padding: '0.55rem 0.9rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Reset Demo &amp; Reload
            </button>
          </div>
        </div>
      </div>
    )
  }
}

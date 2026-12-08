import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Top-level React error boundary preventing unexpected render failures from leaving
 * the user with a blank screen. Offers safe local recovery without exposing stack traces.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    // Intentionally avoid logging case content or raw user text to browser console
  }

  private handleReset = (): void => {
    this.setState({ hasError: false });
    this.props.onReset?.();
  };

  private handleClearAndReload = (): void => {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.clear();
      }
    } catch {
      // Ignore storage restrictions
    }
    if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
      window.location.hash = '#start';
      window.location.reload();
      return;
    }
    this.handleReset();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <main id="main-content" className="main-container" style={{ paddingTop: 48 }}>
        <section
          className="section-surface"
          role="alert"
          aria-live="assertive"
          style={{ maxWidth: 640, marginInline: 'auto' }}
        >
          <span className="page-eyebrow">Workspace Recovery</span>
          <h1 className="view-title" style={{ marginTop: 6, marginBottom: 12 }}>
            Something went wrong displaying this view
          </h1>
          <p className="secondary-text" style={{ marginBottom: 16 }}>
            SAHAAY encountered an unexpected display error. Your session lives only in temporary
            memory and no external action was taken. If you are in an urgent emergency, contact
            emergency services directly (e.g., 112 in India).
          </p>
          <div className="intake-controls-row">
            <button type="button" className="btn btn-primary" onClick={this.handleReset}>
              Try Returning to Workspace
            </button>
            <button type="button" className="btn" onClick={this.handleClearAndReload}>
              Clear Local Drafts &amp; Reload Start
            </button>
          </div>
        </section>
      </main>
    );
  }
}

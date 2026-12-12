import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

interface State {
  error?: Error;
}

export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = {};
  static getDerivedStateFromError(error: Error): State {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Marine One] UI error', error, info.componentStack);
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: undefined });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto my-10 max-w-lg rounded-lg border border-red-200 bg-white p-6 text-center shadow-card">
        <AlertTriangle className="mx-auto mb-2 h-8 w-8 text-red-500" />
        <h2 className="font-heading text-base font-semibold text-navy">This screen could not be displayed</h2>
        <p className="mt-1 text-xs text-ink-muted">{this.state.error.message}</p>
        <div className="mt-4 flex justify-center gap-2">
          <button className="btn btn-secondary" onClick={() => this.setState({ error: undefined })}>
            Try again
          </button>
          <a className="btn btn-primary" href="#/">
            Back to entry page
          </a>
        </div>
      </div>
    );
  }
}

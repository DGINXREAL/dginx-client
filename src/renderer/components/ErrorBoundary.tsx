import { Component, type ReactNode, type ErrorInfo } from 'react';
import { AlertOctagon, RefreshCw } from 'lucide-react';

interface Props { children: ReactNode }
interface State { error: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // eslint-disable-next-line no-console
    console.error('Renderer error caught by ErrorBoundary:', error, info);
  }

  reload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-full items-center justify-center bg-background p-8">
          <div className="w-full max-w-md rounded-lg border border-rose-500/40 bg-background p-6">
            <div className="mb-3 flex items-center gap-2 text-rose-500">
              <AlertOctagon className="h-5 w-5" />
              <h2 className="text-base font-semibold">Something went wrong</h2>
            </div>
            <p className="mb-4 text-sm text-muted-foreground">
              The app hit an unexpected error. Reload to recover. If this keeps happening, the
              error message below may help locate the cause.
            </p>
            <pre className="mb-4 max-h-48 overflow-auto rounded bg-muted p-2 font-mono text-xs">
              {this.state.error.message}
            </pre>
            <button
              type="button"
              onClick={this.reload}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

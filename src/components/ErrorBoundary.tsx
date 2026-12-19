import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Log sanitized summary only in development to avoid exposing sensitive data.
    if (import.meta.env.DEV) {
      console.error('UI ErrorBoundary caught error:', error.message, info.componentStack);
    }
  }

  private handleReload = () => {
    this.setState({ hasError: false });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="flex min-h-screen items-center justify-center bg-stone-50 px-4 dark:bg-stone-900"
          role="alert"
        >
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm dark:border-stone-700 dark:bg-stone-800">
            <AlertTriangle size={28} className="mx-auto mb-3 text-rose-600 dark:text-rose-400" aria-hidden="true" />
            <h1 className="font-display text-xl font-bold text-stone-900 dark:text-stone-50">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
              yearlin hit an unexpected display error. Your locally saved data is safe.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700"
            >
              <RotateCcw size={15} aria-hidden="true" />
              Reload yearlin
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

import { Component } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

/**
 * Prevents blank white screens by catching unexpected React render errors.
 */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected render error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-white p-6">
          <div className="max-w-md rounded-2xl border border-orange-200 bg-orange-50 p-6 text-center">
            <AlertCircle className="mx-auto h-10 w-10 text-orange-600" aria-hidden="true" />
            <h1 className="mt-3 text-lg font-bold text-slate-900">Something went wrong</h1>
            <p className="mt-1 text-sm text-slate-700">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Reload page</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

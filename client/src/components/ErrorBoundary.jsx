import { Component } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error, info) {
    console.error('[LELOM UI ErrorBoundary]', error, info);
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof this.props.onReset === 'function') {
      this.props.onReset();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0b0d12] text-slate-100 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-amber-400/35 bg-[#131722] p-7 text-center shadow-2xl space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400">
              <AlertTriangle className="h-7 w-7" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-black uppercase text-white">
                Something Went Wrong
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                The page ran into a display issue. Your auction data and accounts are safe.
              </p>
              {this.state.errorMessage && (
                <div className="mt-2 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-[11px] font-mono text-rose-300 break-words">
                  {this.state.errorMessage}
                </div>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={this.handleRetry}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Try Again
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-bold text-slate-200 hover:border-amber-400 cursor-pointer"
              >
                Reload Page
              </button>
              <a
                href="/"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-bold text-slate-200 hover:border-amber-400"
              >
                <Home className="h-3.5 w-3.5 text-amber-400" /> Home
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

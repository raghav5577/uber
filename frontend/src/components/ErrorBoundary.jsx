import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[Uber Runtime Caught Error]:', error, errorInfo);
    this.setState({ errorInfo });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center p-6 text-center select-none">
          <div className="w-16 h-16 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center mb-6 shadow-xl">
            <span className="text-2xl font-black">!</span>
          </div>
          <h1 className="text-2xl font-bold mb-2">Something went wrong</h1>
          <p className="text-sm text-neutral-400 max-w-md mb-6">
            An unexpected error occurred while loading this view. You can reload the page or return to the home screen.
          </p>
          <div className="flex items-center space-x-3">
            <button
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 bg-white text-black font-bold text-sm rounded-full hover:bg-neutral-200 transition"
            >
              Reload Page
            </button>
            <a
              href="/"
              className="px-6 py-2.5 bg-neutral-900 border border-neutral-800 text-white font-bold text-sm rounded-full hover:bg-neutral-800 transition"
            >
              Go to Home
            </a>
          </div>
          {this.state.error && (
            <div className="mt-8 text-left bg-neutral-950 border border-neutral-800 rounded-xl p-4 max-w-xl w-full text-xs font-mono text-red-400 overflow-x-auto">
              <div className="font-bold text-red-300 mb-1">{this.state.error.name}: {this.state.error.message}</div>
              <pre className="text-[11px] text-neutral-400 whitespace-pre-wrap">{this.state.error.stack}</pre>
            </div>
          )}
        </div>
      );
    }

    return this.props.children;
  }
}

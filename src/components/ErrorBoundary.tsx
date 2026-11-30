import React from 'react';
import { AlertCircle } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let msg = error.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(msg) as { error?: string };
      if (parsed.error) msg = parsed.error;
    } catch {
      // Keep raw message
    }
    return { hasError: true, message: msg };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#09090c] flex items-center justify-center p-6 text-[#f4f1ea]">
          <div className="max-w-md w-full gothic-surface rounded-xl p-6">
            <div className="flex items-center gap-2.5 text-[#f87171]">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <h2 className="font-display text-lg font-semibold text-[#f4f1ea]">
                Something went wrong
              </h2>
            </div>
            <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-4 py-2 text-sm font-medium gothic-crimson-btn rounded-lg transition-colors"
            >
              Reload Studio
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

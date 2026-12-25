import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { reportClientError } from '../lib/errorReporter';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Unexpected rendering error',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    reportClientError({
      message: error.message,
      stack: error.stack,
      metadata: {
        componentStack: (info.componentStack ?? '').slice(0, 500),
      },
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#FFFDF7] p-6 text-[#1A1A1A]">
          <div className="neu-card-lg max-w-md p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center border-2 border-[#1A1A1A] bg-[#FFE4E6] text-[#BE123C]">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="font-display mt-4 text-xl font-bold uppercase">
              Something went wrong
            </h1>
            <p className="mt-2 text-xs font-medium text-[#52525B]">
              Reload without losing your saved workspace. Error details were
              logged safely for investigation.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="neu-btn mt-5 inline-flex items-center gap-2 bg-[#3B82F6] px-5 py-2.5 text-xs font-bold uppercase text-white"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Reload App</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

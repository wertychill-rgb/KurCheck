import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { formatNumberCodedError } from '../utils/errorCodes';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: formatNumberCodedError(error, 500) };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('KurCheck ErrorBoundary caught:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="p-6 rounded-xl bg-[#0D0D11] border border-red-400/50 text-neutral-100 space-y-3"
        >
          <div className="flex items-center gap-2 text-red-300 font-semibold text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Community Clan Registry Notice</span>
          </div>
          <p className="text-xs text-neutral-300 leading-relaxed break-words">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/40 bg-[#070709] text-white hover:border-[var(--kur-accent)] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Recover View</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

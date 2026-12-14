import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, errorMessage: error.message || 'Erro inesperado no cliente.' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0E17] text-slate-100 flex items-center justify-center p-6">
          <div className="pixel-panel max-w-md w-full p-6 border-2 border-rose-500 space-y-4 text-center">
            <h1 className="font-pixel text-base text-rose-400">Ops! Algo deu errado</h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Ocorreu um problema ao carregar ou sincronizar sua conta. Seus dados continuam protegidos.
            </p>
            <div className="text-[11px] font-mono-num text-rose-300 bg-black/50 p-2 border border-rose-500/40 break-all max-h-28 overflow-auto">
              {this.state.errorMessage}
            </div>
            <button
              onClick={() => window.location.reload()}
              className="pixel-btn px-5 py-2 text-xs font-pixel bg-amber-400 text-slate-950 font-bold cursor-pointer"
            >
              Recarregar Jogo
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

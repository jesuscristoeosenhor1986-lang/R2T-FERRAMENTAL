import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Erro inesperado na aplicação.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 p-6">
            <h2 className="text-lg font-semibold text-slate-900">
              Falha de operação no sistema
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Ocorreu um erro ao sincronizar ou processar os dados do almoxarifado.
            </p>
            <pre className="mt-4 p-3 bg-slate-100 border border-slate-200 text-xs font-mono text-slate-700 overflow-x-auto max-h-48">
              {this.state.errorMessage}
            </pre>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, errorMessage: '' });
                  window.location.reload();
                }}
                className="px-4 py-2 text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Recarregar sistema
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

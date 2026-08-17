'use client';
import React from 'react';
import { AlertTriangle, RefreshCw, Home, LogIn } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
  isAuthError: boolean;
  isRedirectError: boolean;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  onReset?: () => void;
}

function classifyError(error: Error): { isAuthError: boolean; isRedirectError: boolean } {
  const msg = (error?.message || '').toLowerCase();
  const isAuthError =
    msg.includes('auth') ||
    msg.includes('session') ||
    msg.includes('token') ||
    msg.includes('unauthorized') ||
    msg.includes('unauthenticated') ||
    msg.includes('forbidden') ||
    msg.includes('refresh_token') ||
    msg.includes('jwt');
  const isRedirectError =
    msg.includes('redirect') ||
    msg.includes('navigation') ||
    msg.includes('router') ||
    msg.includes('middleware') ||
    msg.includes('next-redirect') ||
    msg.includes('notfound');
  return { isAuthError, isRedirectError };
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      isAuthError: false,
      isRedirectError: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    const { isAuthError, isRedirectError } = classifyError(error);
    return { hasError: true, error, isAuthError, isRedirectError };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    this.setState({ errorInfo });
    // Log to console for debugging (non-auth errors only)
    const { isAuthError } = classifyError(error);
    if (!isAuthError) {
      console.error('[ErrorBoundary] Caught error:', error, errorInfo);
    }
  }

  handleReset = () => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
      isAuthError: false,
      isRedirectError: false,
    });
    this.props.onReset?.();
  };

  handleGoHome = () => {
    if (typeof window !== 'undefined') {
      window.location.href = '/home-dashboard';
    }
  };

  handleGoLogin = () => {
    if (typeof window !== 'undefined') {
      // Clear stale auth storage before redirecting
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.startsWith('sb-') || key.includes('auth-token') || key.includes('supabase'))) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach((k) => localStorage.removeItem(k));
      } catch {}
      window.location.href = '/sign-up-login-screen';
    }
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    if (this.props.fallback) return this.props.fallback;

    const { isAuthError, isRedirectError, error } = this.state;

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm max-w-md w-full p-8 text-center">
          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-5 ${
            isAuthError ? 'bg-amber-50 border border-amber-200' : 'bg-red-50 border border-red-200'
          }`}>
            <AlertTriangle size={28} className={isAuthError ? 'text-amber-500' : 'text-red-500'} />
          </div>

          <h2 className="text-xl font-800 text-navy-900 mb-2">
            {isAuthError
              ? 'Erreur d\'authentification'
              : isRedirectError
              ? 'Erreur de navigation' :'Une erreur est survenue'}
          </h2>

          <p className="text-sm text-navy-500 mb-6 leading-relaxed">
            {isAuthError
              ? 'Votre session a expiré ou est invalide. Veuillez vous reconnecter pour continuer.'
              : isRedirectError
              ? 'La redirection a échoué. Cela peut être dû à un problème de session ou de middleware.' :'Une erreur inattendue s\'est produite. Veuillez réessayer ou retourner à l\'accueil.'}
          </p>

          {error?.message && !isAuthError && (
            <div className="mb-5 p-3 rounded-xl bg-navy-50 border border-navy-100 text-left">
              <p className="text-xs font-600 text-navy-600 mb-1">Détails de l'erreur:</p>
              <p className="text-xs font-mono text-navy-500 break-all line-clamp-3">{error.message}</p>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            {isAuthError ? (
              <button
                onClick={this.handleGoLogin}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
              >
                <LogIn size={15} />
                Se reconnecter
              </button>
            ) : (
              <>
                <button
                  onClick={this.handleReset}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-navy-200 text-navy-700 text-sm font-600 hover:bg-navy-50 transition-all"
                >
                  <RefreshCw size={15} />
                  Réessayer
                </button>
                <button
                  onClick={this.handleGoHome}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 hover:opacity-90 transition-all"
                >
                  <Home size={15} />
                  Tableau de bord
                </button>
              </>
            )}
          </div>

          {(isRedirectError || isAuthError) && (
            <button
              onClick={this.handleGoLogin}
              className="mt-3 text-xs text-navy-400 hover:text-primary-600 transition-colors underline"
            >
              Aller à la page de connexion
            </button>
          )}
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;

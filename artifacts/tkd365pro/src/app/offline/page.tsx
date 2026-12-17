'use client';
import React from 'react';
import Link from '@/lib/next-compat/link';
import { WifiOff, RefreshCw, Home } from 'lucide-react';

export default function OfflinePage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-navy-900 to-navy-800 flex items-center justify-center p-6">
      <div className="bg-white rounded-2xl shadow-2xl p-10 max-w-md w-full text-center">
        <div className="w-20 h-20 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-6">
          <WifiOff className="w-10 h-10 text-slate-400" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900 mb-3">Mode Hors-ligne</h1>
        <p className="text-slate-500 text-sm leading-relaxed mb-8">
          Vous êtes actuellement hors-ligne. Les pages déjà visitées sont disponibles en cache.
          Reconnectez-vous à internet pour accéder à toutes les fonctionnalités.
        </p>
        <div className="space-y-3">
          <button
            onClick={() => window.location?.reload()}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-navy-900 text-white text-sm font-semibold hover:bg-navy-800 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            Réessayer
          </button>
          <Link
            href="/home-dashboard"
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors"
          >
            <Home className="w-4 h-4" />
            Tableau de bord (cache)
          </Link>
        </div>
        <p className="text-xs text-slate-400 mt-6">
          TKD365 pro — Mode hors-ligne activé pour les salles de compétition
        </p>
      </div>
    </div>
  );
}

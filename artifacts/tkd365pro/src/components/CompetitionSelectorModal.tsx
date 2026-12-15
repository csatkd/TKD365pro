'use client';
import React, { useEffect, useCallback } from 'react';
import { X, Trophy, MapPin, Calendar, CheckCircle2, RefreshCw, Loader2, AlertTriangle } from 'lucide-react';
import { useActiveCompetition, ActiveCompetition } from '@/contexts/ActiveCompetitionContext';

interface CompetitionSelectorModalProps {
  onSelect?: (competition: ActiveCompetition) => void;
}

export default function CompetitionSelectorModal({ onSelect }: CompetitionSelectorModalProps) {
  const {
    activeCompetition,
    setActiveCompetition,
    competitions,
    loadingCompetitions,
    refreshCompetitions,
    closeSelectorModal,
  } = useActiveCompetition();

  useEffect(() => {
    refreshCompetitions();
  }, []);

  const handleSelect = useCallback((comp: ActiveCompetition) => {
    setActiveCompetition(comp);
    onSelect?.(comp);
    closeSelectorModal();
  }, [setActiveCompetition, onSelect, closeSelectorModal]);

  const handleClear = useCallback(() => {
    setActiveCompetition(null);
    closeSelectorModal();
  }, [setActiveCompetition, closeSelectorModal]);

  function formatDate(d: string | null) {
    if (!d) return '';
    try {
      return new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(d));
    } catch { return d; }
  }

  const statusLabel: Record<string, { label: string; color: string }> = {
    open: { label: 'Inscriptions ouvertes', color: 'bg-green-100 text-green-700' },
    live: { label: 'En cours', color: 'bg-red-100 text-red-700' },
    ongoing: { label: 'En cours', color: 'bg-red-100 text-red-700' },
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-red-50 flex items-center justify-center">
              <Trophy size={18} className="text-red-600" />
            </div>
            <div>
              <h2 className="text-base font-700 text-slate-800">Sélectionner la compétition active</h2>
              <p className="text-xs text-slate-500">Cette sélection sera partagée entre toutes les pages de scoring</p>
            </div>
          </div>
          <button
            onClick={closeSelectorModal}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {loadingCompetitions ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 size={28} className="animate-spin text-red-500" />
              <span className="text-sm text-slate-500">Chargement des compétitions…</span>
            </div>
          ) : competitions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3 text-center">
              <AlertTriangle size={28} className="text-amber-400" />
              <p className="text-sm font-600 text-slate-700">Aucune compétition active trouvée</p>
              <p className="text-xs text-slate-400">Seules les compétitions avec le statut "open", "live" ou "ongoing" sont affichées.</p>
              <button
                onClick={refreshCompetitions}
                className="mt-2 flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-600 transition-colors"
              >
                <RefreshCw size={14} /> Actualiser
              </button>
            </div>
          ) : (
            competitions.map(comp => {
              const isActive = activeCompetition?.id === comp.id;
              const st = statusLabel[comp.status ?? ''] ?? { label: comp.status ?? '', color: 'bg-slate-100 text-slate-600' };
              return (
                <button
                  key={comp.id}
                  onClick={() => handleSelect(comp)}
                  className={`w-full text-left rounded-xl border-2 p-4 transition-all hover:shadow-md ${
                    isActive
                      ? 'border-red-500 bg-red-50' :'border-slate-200 bg-white hover:border-red-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-700 text-slate-800 truncate">{comp.name}</span>
                        <span className={`text-xs font-600 px-2 py-0.5 rounded-full ${st.color}`}>{st.label}</span>
                      </div>
                      <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                        {comp.date_start && (
                          <span className="flex items-center gap-1 text-xs text-slate-500">
                            <Calendar size={11} /> {formatDate(comp.date_start)}
                          </span>
                        )}
                        {comp.city && (
                          <span className="flex items-center gap-1 text-xs text-slate-500">
                            <MapPin size={11} /> {comp.city}
                          </span>
                        )}
                      </div>
                    </div>
                    {isActive && (
                      <CheckCircle2 size={20} className="text-red-500 flex-shrink-0 mt-0.5" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 gap-3">
          <button
            onClick={refreshCompetitions}
            disabled={loadingCompetitions}
            className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={13} className={loadingCompetitions ? 'animate-spin' : ''} />
            Actualiser
          </button>
          <div className="flex items-center gap-2">
            {activeCompetition && (
              <button
                onClick={handleClear}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 transition-colors font-600"
              >
                Effacer la sélection
              </button>
            )}
            <button
              onClick={closeSelectorModal}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm text-slate-700 font-600 transition-colors"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

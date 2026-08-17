'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { X, Search, SlidersHorizontal, RotateCcw, ChevronDown, Hash, Shield, Users, Trophy, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface AdvancedSearchFilters {
  name: string;
  tkdCode: string;
  belt: string;
  club: string;
  competitionStatus: string;
  status: string;
  gender: string;
  ligue: string;
}

export interface SearchResultAthlete {
  id: string;
  name: string;
  license_no: string;
  club: string;
  ligue: string;
  belt: string;
  status: string;
  age: number;
  gender: string;
  category: string;
  coach: string;
}

interface AdvancedSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyFilters: (filters: AdvancedSearchFilters) => void;
  initialFilters?: Partial<AdvancedSearchFilters>;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const BELT_OPTIONS = [
  { value: '', label: 'Tous grades' },
  { value: 'blanche', label: 'Blanche' },
  { value: 'jaune', label: 'Jaune' },
  { value: 'orange', label: 'Orange' },
  { value: 'verte', label: 'Verte' },
  { value: 'bleue', label: 'Bleue' },
  { value: 'rouge', label: 'Rouge' },
  { value: '1dan', label: '1er Dan' },
  { value: '2dan', label: '2e Dan' },
  { value: '3dan', label: '3e Dan' },
  { value: '4dan', label: '4e Dan' },
  { value: '5dan', label: '5e Dan' },
  { value: '6dan', label: '6e Dan' },
];

const COMPETITION_STATUS_OPTIONS = [
  { value: '', label: 'Tous statuts compétition' },
  { value: 'inscrit', label: 'Inscrit en compétition' },
  { value: 'non_inscrit', label: 'Non inscrit' },
  { value: 'qualifie', label: 'Qualifié' },
  { value: 'disqualifie', label: 'Disqualifié' },
  { value: 'medaille', label: 'Médaillé' },
];

const STATUS_OPTIONS = [
  { value: '', label: 'Tous statuts' },
  { value: 'actif', label: 'Actif' },
  { value: 'inactif', label: 'Inactif' },
  { value: 'suspendu', label: 'Suspendu' },
];

const GENDER_OPTIONS = [
  { value: '', label: 'Tous sexes' },
  { value: 'H', label: 'Homme' },
  { value: 'F', label: 'Femme' },
];

const statusIcons: Record<string, React.ElementType> = {
  actif: CheckCircle2,
  inactif: Clock,
  suspendu: AlertCircle,
};

const statusColors: Record<string, string> = {
  actif: 'text-green-700 bg-green-50 border-green-200',
  inactif: 'text-navy-500 bg-navy-50 border-navy-200',
  suspendu: 'text-red-700 bg-red-50 border-red-200',
};

const beltColors: Record<string, string> = {
  blanche: 'bg-slate-100 text-slate-700',
  jaune: 'bg-yellow-100 text-yellow-800',
  orange: 'bg-orange-100 text-orange-800',
  verte: 'bg-green-100 text-green-800',
  bleue: 'bg-blue-100 text-blue-800',
  rouge: 'bg-red-100 text-red-800',
  '1dan': 'bg-navy-800 text-white',
  '2dan': 'bg-navy-800 text-white',
  '3dan': 'bg-navy-800 text-white',
  '4dan': 'bg-navy-800 text-white',
  '5dan': 'bg-navy-900 text-yellow-300',
  '6dan': 'bg-navy-900 text-yellow-300',
};

const DEFAULT_FILTERS: AdvancedSearchFilters = {
  name: '',
  tkdCode: '',
  belt: '',
  club: '',
  competitionStatus: '',
  status: '',
  gender: '',
  ligue: '',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function AdvancedSearchModal({ isOpen, onClose, onApplyFilters, initialFilters }: AdvancedSearchModalProps) {
  const supabase = createClient();
  const [filters, setFilters] = useState<AdvancedSearchFilters>({ ...DEFAULT_FILTERS, ...initialFilters });
  const [results, setResults] = useState<SearchResultAthlete[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [clubs, setClubs] = useState<string[]>([]);
  const [ligues, setLigues] = useState<string[]>([]);

  // Fetch distinct clubs and ligues for autocomplete
  useEffect(() => {
    if (!isOpen) return;
    async function fetchMeta() {
      const { data: athleteData } = await supabase.from('athletes').select('club, ligue');
      if (athleteData) {
        const uniqueClubs = [...new Set(athleteData.map((a: { club: string }) => a.club).filter(Boolean))].sort() as string[];
        const uniqueLigues = [...new Set(athleteData.map((a: { ligue: string }) => a.ligue).filter(Boolean))].sort() as string[];
        setClubs(uniqueClubs);
        setLigues(uniqueLigues);
      }
    }
    fetchMeta();
  }, [isOpen]);

  const handleSearch = useCallback(async () => {
    setLoading(true);
    setSearched(true);

    let query = supabase.from('athletes').select('id, name, license_no, club, ligue, belt, status, age, gender, category, coach');

    if (filters.name.trim()) {
      query = query.ilike('name', `%${filters.name.trim()}%`);
    }
    if (filters.tkdCode.trim()) {
      query = query.ilike('license_no', `%${filters.tkdCode.trim()}%`);
    }
    if (filters.belt) {
      query = query.eq('belt', filters.belt);
    }
    if (filters.club.trim()) {
      query = query.ilike('club', `%${filters.club.trim()}%`);
    }
    if (filters.status) {
      query = query.eq('status', filters.status);
    }
    if (filters.gender) {
      query = query.eq('gender', filters.gender);
    }
    if (filters.ligue.trim()) {
      query = query.ilike('ligue', `%${filters.ligue.trim()}%`);
    }

    const { data, error } = await query.order('name').limit(50);
    if (!error && data) {
      setResults(data as SearchResultAthlete[]);
    } else {
      setResults([]);
    }
    setLoading(false);
  }, [filters]);

  const handleReset = () => {
    setFilters(DEFAULT_FILTERS);
    setResults([]);
    setSearched(false);
  };

  const handleApply = () => {
    onApplyFilters(filters);
    onClose();
  };

  const activeFilterCount = Object.entries(filters).filter(([, v]) => v !== '').length;

  const inputClass = 'w-full px-3.5 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 transition-all bg-white';
  const selectClass = `${inputClass} appearance-none cursor-pointer`;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 bg-gradient-to-r from-primary-600 to-blue-600 rounded-t-2xl">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-white/20">
              <SlidersHorizontal size={18} className="text-white" />
            </div>
            <div>
              <h2 className="text-base font-700 text-white">Recherche Avancée — Athlètes</h2>
              <p className="text-xs text-white/70">Filtres multi-critères pour le staff fédéral</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition-all">
            <X size={18} className="text-white" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {/* Filter Grid */}
          <div className="p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-700 text-navy-700 flex items-center gap-2">
                <Search size={14} className="text-primary-500" />
                Critères de recherche
              </h3>
              {activeFilterCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-primary-100 text-primary-700 text-xs font-600">
                  {activeFilterCount} filtre{activeFilterCount > 1 ? 's' : ''} actif{activeFilterCount > 1 ? 's' : ''}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Name */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5 flex items-center gap-1.5">
                  <Users size={11} className="text-navy-400" /> Nom de l'athlète
                </label>
                <div className="relative">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    value={filters.name}
                    onChange={e => setFilters(f => ({ ...f, name: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    placeholder="Prénom ou nom..."
                    className={`${inputClass} pl-9`}
                  />
                </div>
              </div>

              {/* TKD Code */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5 flex items-center gap-1.5">
                  <Hash size={11} className="text-navy-400" /> Code TKD / N° Licence
                </label>
                <div className="relative">
                  <Hash size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                  <input
                    value={filters.tkdCode}
                    onChange={e => setFilters(f => ({ ...f, tkdCode: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    placeholder="TKD-XXXX..."
                    className={`${inputClass} pl-9`}
                  />
                </div>
              </div>

              {/* Belt Rank */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5 flex items-center gap-1.5">
                  <Shield size={11} className="text-navy-400" /> Grade / Ceinture
                </label>
                <div className="relative">
                  <select
                    value={filters.belt}
                    onChange={e => setFilters(f => ({ ...f, belt: e.target.value }))}
                    className={selectClass}
                  >
                    {BELT_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <ChevronDown size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                </div>
              </div>

              {/* Club */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5 flex items-center gap-1.5">
                  <Users size={11} className="text-navy-400" /> Club
                </label>
                <div className="relative">
                  <input
                    value={filters.club}
                    onChange={e => setFilters(f => ({ ...f, club: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    placeholder="Nom du club..."
                    list="clubs-list"
                    className={inputClass}
                  />
                  <datalist id="clubs-list">
                    {clubs.map(c => <option key={c} value={c} />)}
                  </datalist>
                </div>
              </div>

              {/* Competition Status */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5 flex items-center gap-1.5">
                  <Trophy size={11} className="text-navy-400" /> Statut compétition
                </label>
                <div className="relative">
                  <select
                    value={filters.competitionStatus}
                    onChange={e => setFilters(f => ({ ...f, competitionStatus: e.target.value }))}
                    className={selectClass}
                  >
                    {COMPETITION_STATUS_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <ChevronDown size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                </div>
              </div>

              {/* Athlete Status */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5 flex items-center gap-1.5">
                  <CheckCircle2 size={11} className="text-navy-400" /> Statut athlète
                </label>
                <div className="relative">
                  <select
                    value={filters.status}
                    onChange={e => setFilters(f => ({ ...f, status: e.target.value }))}
                    className={selectClass}
                  >
                    {STATUS_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <ChevronDown size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                </div>
              </div>

              {/* Gender */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Sexe</label>
                <div className="flex gap-2">
                  {GENDER_OPTIONS.map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => setFilters(f => ({ ...f, gender: opt.value }))}
                      className={`flex-1 py-2.5 rounded-xl border text-sm font-600 transition-all ${
                        filters.gender === opt.value
                          ? 'bg-primary-600 border-primary-600 text-white' :'bg-white border-navy-200 text-navy-600 hover:bg-navy-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Ligue */}
              <div>
                <label className="block text-xs font-600 text-navy-600 mb-1.5">Ligue</label>
                <input
                  value={filters.ligue}
                  onChange={e => setFilters(f => ({ ...f, ligue: e.target.value }))}
                  onKeyDown={e => e.key === 'Enter' && handleSearch()}
                  placeholder="Ligue régionale..."
                  list="ligues-list"
                  className={inputClass}
                />
                <datalist id="ligues-list">
                  {ligues.map(l => <option key={l} value={l} />)}
                </datalist>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-3 pt-1">
              <button
                onClick={handleReset}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-50 transition-all"
              >
                <RotateCcw size={13} /> Réinitialiser
              </button>
              <button
                onClick={handleSearch}
                disabled={loading}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-60 transition-all"
              >
                <Search size={13} />
                {loading ? 'Recherche...' : 'Rechercher'}
              </button>
              {searched && results.length > 0 && (
                <button
                  onClick={handleApply}
                  className="ml-auto flex items-center gap-2 px-5 py-2.5 rounded-xl bg-green-600 text-white text-sm font-600 hover:bg-green-700 transition-all"
                >
                  Appliquer les filtres ({results.length})
                </button>
              )}
            </div>
          </div>

          {/* Results */}
          {searched && (
            <div className="px-6 pb-6">
              <div className="border-t border-navy-100 pt-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-700 text-navy-700">
                    Résultats
                    {!loading && (
                      <span className="ml-2 px-2 py-0.5 rounded-full bg-navy-100 text-navy-600 text-xs font-600">
                        {results.length} athlète{results.length !== 1 ? 's' : ''}
                      </span>
                    )}
                  </h3>
                </div>

                {loading ? (
                  <div className="flex items-center justify-center py-10">
                    <div className="w-6 h-6 border-2 border-primary-300 border-t-primary-600 rounded-full animate-spin" />
                    <span className="ml-3 text-sm text-navy-400">Recherche en cours...</span>
                  </div>
                ) : results.length === 0 ? (
                  <div className="text-center py-10 bg-navy-50 rounded-2xl border border-navy-100">
                    <Search size={28} className="text-navy-200 mx-auto mb-2" />
                    <p className="text-navy-500 text-sm font-600">Aucun athlète trouvé</p>
                    <p className="text-navy-400 text-xs mt-1">Essayez d'élargir vos critères de recherche</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {results.map(athlete => {
                      const StatusIcon = statusIcons[athlete.status] || Clock;
                      const statusColor = statusColors[athlete.status] || statusColors.inactif;
                      const beltColor = beltColors[athlete.belt] || 'bg-navy-100 text-navy-700';
                      return (
                        <div key={athlete.id} className="flex items-center gap-3 p-3 rounded-xl border border-navy-100 bg-white hover:bg-slate-50 transition-colors">
                          <div className="w-9 h-9 rounded-xl bg-primary-100 flex items-center justify-center flex-shrink-0">
                            <span className="text-primary-700 text-sm font-700">
                              {athlete.name?.charAt(0)?.toUpperCase() || '?'}
                            </span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-600 text-navy-800 text-sm truncate">{athlete.name}</span>
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-600 border ${statusColor}`}>
                                <StatusIcon size={9} />{athlete.status}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                              <span className="text-xs text-navy-400 flex items-center gap-1">
                                <Hash size={9} />{athlete.license_no || 'N/A'}
                              </span>
                              {athlete.club && (
                                <span className="text-xs text-navy-400">· {athlete.club}</span>
                              )}
                              {athlete.category && (
                                <span className="text-xs text-primary-600">· {athlete.category}</span>
                              )}
                            </div>
                          </div>
                          {athlete.belt && (
                            <span className={`px-2 py-1 rounded-lg text-xs font-600 flex-shrink-0 ${beltColor}`}>
                              {BELT_OPTIONS.find(b => b.value === athlete.belt)?.label || athlete.belt}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-navy-100 bg-navy-50/50 rounded-b-2xl flex items-center justify-between">
          <p className="text-xs text-navy-400">
            Appuyez sur <kbd className="px-1.5 py-0.5 rounded bg-navy-200 text-navy-600 text-xs font-mono">Entrée</kbd> dans un champ texte pour lancer la recherche
          </p>
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-navy-200 text-sm text-navy-600 hover:bg-navy-100 transition-all">
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

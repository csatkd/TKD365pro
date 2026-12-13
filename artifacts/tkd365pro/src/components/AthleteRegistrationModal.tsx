'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { X, UserPlus, Search, ChevronDown, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

interface TKDEvent {
  id: string;
  title: string;
  type: string;
  date: string;
}

interface Athlete {
  id: string;
  full_name: string;
  belt_level: string | null;
  category: string | null;
  weight_category: string | null;
  club_name: string | null;
}

interface AthleteRegistrationModalProps {
  event: TKDEvent;
  onClose: () => void;
}

// ─── Category / Weight / Division options by discipline ───────────────────────

const CATEGORIES_BY_TYPE: Record<string, string[]> = {
  Kyorugi: ['Poussin', 'Benjamin', 'Minime', 'Cadet', 'Junior', 'Senior', 'Vétéran'],
  Poomsae: ['Individuel', 'Paire', 'Équipe', 'Mixte'],
  Casse: ['Individuel', 'Équipe'],
  default: ['Catégorie A', 'Catégorie B', 'Catégorie C', 'Open'],
};

const WEIGHT_CATEGORIES_BY_TYPE: Record<string, Record<string, string[]>> = {
  Kyorugi: {
    Poussin: ['-22kg', '-24kg', '-27kg', '-30kg', '-33kg', '+33kg'],
    Benjamin: ['-27kg', '-30kg', '-33kg', '-37kg', '-41kg', '-45kg', '+45kg'],
    Minime: ['-33kg', '-37kg', '-41kg', '-45kg', '-49kg', '-53kg', '+53kg'],
    Cadet: ['-41kg', '-45kg', '-49kg', '-53kg', '-57kg', '-61kg', '-65kg', '+65kg'],
    Junior: ['-48kg', '-51kg', '-55kg', '-59kg', '-63kg', '-68kg', '-73kg', '+73kg'],
    Senior: ['-54kg', '-58kg', '-63kg', '-68kg', '-74kg', '-80kg', '-87kg', '+87kg'],
    Vétéran: ['-58kg', '-68kg', '-80kg', '+80kg'],
  },
  Poomsae: {
    Individuel: ['Ceintures de couleur', 'Ceintures noires 1-3 Dan', 'Ceintures noires 4+ Dan'],
    Paire: ['Ceintures de couleur', 'Ceintures noires'],
    Équipe: ['Ceintures de couleur', 'Ceintures noires'],
    Mixte: ['Ceintures de couleur', 'Ceintures noires'],
  },
  Casse: {
    Individuel: ['Débutant', 'Intermédiaire', 'Avancé', 'Expert'],
    Équipe: ['Débutant', 'Intermédiaire', 'Avancé', 'Expert'],
  },
};

const DIVISIONS: Record<string, string[]> = {
  Kyorugi: ['Masculin', 'Féminin'],
  Poomsae: ['Masculin', 'Féminin', 'Mixte'],
  Casse: ['Masculin', 'Féminin', 'Mixte'],
  default: ['Masculin', 'Féminin', 'Mixte'],
};

function getWeightOptions(type: string, category: string): string[] {
  return WEIGHT_CATEGORIES_BY_TYPE[type]?.[category] ?? [];
}

function getCategoryOptions(type: string): string[] {
  return CATEGORIES_BY_TYPE[type] ?? CATEGORIES_BY_TYPE.default;
}

function getDivisionOptions(type: string): string[] {
  return DIVISIONS[type] ?? DIVISIONS.default;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function AthleteRegistrationModal({ event, onClose }: AthleteRegistrationModalProps) {
  const { profile } = useAuth();

  // Athletes list
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [loadingAthletes, setLoadingAthletes] = useState(true);
  const [search, setSearch] = useState('');

  // Selection
  const [selectedAthleteId, setSelectedAthleteId] = useState<string>('');
  const [category, setCategory] = useState('');
  const [weightCategory, setWeightCategory] = useState('');
  const [division, setDivision] = useState('');
  const [notes, setNotes] = useState('');

  // Submission
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Already-registered athlete IDs for this event
  const [registeredIds, setRegisteredIds] = useState<Set<string>>(new Set());

  const eventType = event.type;
  const categoryOptions = getCategoryOptions(eventType);
  const weightOptions = getWeightOptions(eventType, category);
  const divisionOptions = getDivisionOptions(eventType);

  // ── Fetch athletes accessible to the current user ──────────────────────────
  const fetchAthletes = useCallback(async () => {
    if (!profile) return;
    setLoadingAthletes(true);
    const supabase = createClient();

    try {
      let query = supabase
        .from('athletes')
        .select('id, full_name:name, belt_level:belt, category, weight_category:category, clubs:club_id(name)')
        .order('name');

      // Coaches see only their own athletes; club managers see club athletes
      if (profile.role === 'coach') {
        query = query.eq('coach_id', profile.id);
      } else if (profile.role === 'club' && profile.clubId) {
        query = query.eq('club_id', profile.clubId);
      }

      const { data } = await query;

      const rows: Athlete[] = (data ?? []).map((a: any) => ({
        id: a.id,
        full_name: a.full_name,
        belt_level: a.belt_level ?? null,
        category: a.category ?? null,
        weight_category: a.weight_category ?? null,
        club_name: (a.clubs as any)?.name ?? null,
      }));

      setAthletes(rows);

      // Fetch already-registered athletes for this event
      const { data: existing } = await supabase
        .from('event_athlete_assignments')
        .select('athlete_id')
        .eq('event_id', event.id);

      setRegisteredIds(new Set((existing ?? []).map((r: any) => r.athlete_id)));
    } catch {
      setAthletes([]);
    } finally {
      setLoadingAthletes(false);
    }
  }, [profile, event.id]);

  useEffect(() => {
    fetchAthletes();
  }, [fetchAthletes]);

  // Reset weight when category changes
  useEffect(() => {
    setWeightCategory('');
  }, [category]);

  // ── Submit ─────────────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAthleteId || !category || !division) return;

    setSubmitting(true);
    setToast(null);

    const supabase = createClient();

    try {
      // Insert into event_athlete_assignments
      const { error: assignError } = await supabase
        .from('event_athlete_assignments')
        .insert({
          event_id: event.id,
          athlete_id: selectedAthleteId,
          category: [category, weightCategory, division].filter(Boolean).join(' · '),
          notes: notes.trim() || null,
          assigned_by: profile?.id ?? null,
        });

      if (assignError) throw assignError;

      // Also insert into athlete_competition_entries for competition tracking
      const selectedAthlete = athletes.find(a => a.id === selectedAthleteId);
      if (selectedAthlete) {
        await supabase
          .from('athlete_competition_entries')
          .insert({
            athlete_id: selectedAthleteId,
            competition_name: event.title,
            competition_type: eventType,
            competition_date: event.date,
            category: [category, weightCategory, division].filter(Boolean).join(' · '),
            discipline: eventType.toLowerCase(),
            notes: notes.trim() || null,
          })
          .select()
          .single();
        // Non-blocking: ignore error if entry already exists
      }

      setToast({ type: 'success', message: `${selectedAthlete?.full_name ?? 'Athlète'} inscrit(e) avec succès !` });
      setRegisteredIds(prev => new Set([...prev, selectedAthleteId]));

      // Reset form for next registration
      setSelectedAthleteId('');
      setCategory('');
      setWeightCategory('');
      setDivision('');
      setNotes('');
    } catch (err: any) {
      const msg = err?.message?.includes('uq_event_athlete')
        ? 'Cet athlète est déjà inscrit à cet événement.' :'Erreur lors de l\'inscription. Veuillez réessayer.';
      setToast({ type: 'error', message: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredAthletes = athletes.filter(a =>
    a.full_name.toLowerCase().includes(search.toLowerCase()) ||
    (a.category ?? '').toLowerCase().includes(search.toLowerCase())
  );

  const selectedAthlete = athletes.find(a => a.id === selectedAthleteId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100 bg-gradient-to-r from-primary-50 to-orange-50">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary-500 rounded-xl">
              <UserPlus size={18} className="text-white" />
            </div>
            <div>
              <h2 className="text-base font-700 text-navy-900">Inscrire un athlète</h2>
              <p className="text-xs text-navy-500 mt-0.5 line-clamp-1">{event.title}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-navy-100 text-navy-400 hover:text-navy-700 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Toast */}
          {toast && (
            <div className={`flex items-center gap-2.5 px-4 py-3 rounded-xl text-sm font-500 border ${
              toast.type === 'success' ?'bg-green-50 text-green-700 border-green-200' :'bg-red-50 text-red-700 border-red-200'
            }`}>
              {toast.type === 'success'
                ? <CheckCircle size={16} className="shrink-0" />
                : <AlertCircle size={16} className="shrink-0" />}
              {toast.message}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Athlete selector */}
            <div>
              <label className="block text-xs font-700 text-navy-700 mb-2 uppercase tracking-wide">
                Athlète <span className="text-red-500">*</span>
              </label>
              <div className="relative mb-2">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
                <input
                  type="text"
                  placeholder="Rechercher un athlète…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-2.5 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400"
                />
              </div>

              {loadingAthletes ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 size={20} className="animate-spin text-primary-400" />
                </div>
              ) : filteredAthletes.length === 0 ? (
                <div className="py-6 text-center text-sm text-navy-400">
                  {search ? 'Aucun athlète trouvé' : 'Aucun athlète disponible'}
                </div>
              ) : (
                <div className="max-h-44 overflow-y-auto rounded-xl border border-navy-100 divide-y divide-navy-50">
                  {filteredAthletes.map(athlete => {
                    const isRegistered = registeredIds.has(athlete.id);
                    const isSelected = selectedAthleteId === athlete.id;
                    return (
                      <button
                        key={athlete.id}
                        type="button"
                        disabled={isRegistered}
                        onClick={() => setSelectedAthleteId(isSelected ? '' : athlete.id)}
                        className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${
                          isRegistered
                            ? 'opacity-50 cursor-not-allowed bg-navy-50'
                            : isSelected
                            ? 'bg-primary-50 border-l-2 border-primary-500' :'hover:bg-navy-50'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-700 ${
                          isSelected ? 'bg-primary-500 text-white' : 'bg-navy-100 text-navy-600'
                        }`}>
                          {athlete.full_name.split(' ').map(n => n[0]).slice(0, 2).join('')}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm font-600 truncate ${isSelected ? 'text-primary-700' : 'text-navy-800'}`}>
                            {athlete.full_name}
                          </p>
                          <p className="text-[11px] text-navy-400 truncate">
                            {[athlete.belt_level, athlete.category, athlete.club_name].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        {isRegistered && (
                          <span className="text-[10px] font-600 text-green-600 bg-green-100 px-2 py-0.5 rounded-full shrink-0">
                            Inscrit
                          </span>
                        )}
                        {isSelected && !isRegistered && (
                          <CheckCircle size={16} className="text-primary-500 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Category */}
            <div>
              <label className="block text-xs font-700 text-navy-700 mb-2 uppercase tracking-wide">
                Catégorie <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <select
                  value={category}
                  onChange={e => setCategory(e.target.value)}
                  required
                  className="w-full appearance-none px-4 py-2.5 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white pr-10"
                >
                  <option value="">Sélectionner une catégorie…</option>
                  {categoryOptions.map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
              </div>
            </div>

            {/* Weight Category (shown when options exist) */}
            {weightOptions.length > 0 && (
              <div>
                <label className="block text-xs font-700 text-navy-700 mb-2 uppercase tracking-wide">
                  Poids / Niveau
                </label>
                <div className="relative">
                  <select
                    value={weightCategory}
                    onChange={e => setWeightCategory(e.target.value)}
                    className="w-full appearance-none px-4 py-2.5 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 bg-white pr-10"
                  >
                    <option value="">Sélectionner un poids / niveau…</option>
                    {weightOptions.map(opt => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-navy-400 pointer-events-none" />
                </div>
              </div>
            )}

            {/* Division */}
            <div>
              <label className="block text-xs font-700 text-navy-700 mb-2 uppercase tracking-wide">
                Division <span className="text-red-500">*</span>
              </label>
              <div className="flex gap-2 flex-wrap">
                {divisionOptions.map(opt => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setDivision(opt)}
                    className={`px-4 py-2 rounded-xl text-sm font-600 border transition-all ${
                      division === opt
                        ? 'bg-primary-500 text-white border-primary-500' :'bg-white text-navy-600 border-navy-200 hover:border-primary-300 hover:bg-primary-50'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-700 text-navy-700 mb-2 uppercase tracking-wide">
                Notes (optionnel)
              </label>
              <textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                rows={2}
                placeholder="Informations complémentaires…"
                className="w-full px-4 py-2.5 text-sm border border-navy-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-400 resize-none"
              />
            </div>

            {/* Summary */}
            {selectedAthlete && category && division && (
              <div className="bg-primary-50 border border-primary-200 rounded-xl px-4 py-3">
                <p className="text-xs font-700 text-primary-700 mb-1.5">Récapitulatif de l'inscription</p>
                <div className="space-y-1 text-xs text-primary-600">
                  <p><span className="font-600">Athlète :</span> {selectedAthlete.full_name}</p>
                  <p><span className="font-600">Événement :</span> {event.title}</p>
                  <p><span className="font-600">Catégorie :</span> {category}{weightCategory ? ` · ${weightCategory}` : ''}</p>
                  <p><span className="font-600">Division :</span> {division}</p>
                </div>
              </div>
            )}

            {/* Footer actions */}
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 px-4 py-2.5 rounded-xl border border-navy-200 text-navy-600 text-sm font-600 hover:bg-navy-50 transition-colors"
              >
                Fermer
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedAthleteId || !category || !division}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl gradient-orange text-white text-sm font-600 disabled:opacity-50 disabled:cursor-not-allowed transition-all hover:shadow-md"
              >
                {submitting ? (
                  <><Loader2 size={15} className="animate-spin" /> Inscription…</>
                ) : (
                  <><UserPlus size={15} /> Inscrire</>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

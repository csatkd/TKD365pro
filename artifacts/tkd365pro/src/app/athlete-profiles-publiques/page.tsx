'use client';
import React, { useState, useEffect, useCallback } from 'react';
import Link from '@/lib/next-compat/link';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { Search, Filter, User, Scale, Trophy, TrendingUp, MapPin, ChevronDown, ChevronUp, X, Star, Medal, Calendar, Swords, Layers, Zap, Eye, Building2, Users } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type BeltId = 'blanche' | 'jaune' | 'orange' | 'verte' | 'bleue' | 'rouge' | '1dan' | '2dan' | '3dan' | '4dan' | '5dan' | '6dan';

interface PublicAthlete {
  id: string;
  name: string;
  club: string;
  ligue: string;
  belt: BeltId;
  age: number;
  gender: string;
  weight: string;
  category: string;
  coach: string;
  national_ranking: number | null;
  bio: string | null;
  profile_photo_url: string | null;
  join_date: string;
}

interface CompetitionEntry {
  id: string;
  competition_name: string;
  competition_type: string;
  competition_date: string;
  category: string;
  result: string;
  rank_position: number | null;
  location: string;
}

// ─── Belt Config ──────────────────────────────────────────────────────────────

const BELT_CONFIG: Record<BeltId, { label: string; bg: string; text: string; dot: string }> = {
  blanche:  { label: 'Blanche',  bg: 'bg-slate-100',  text: 'text-slate-700', dot: 'bg-white border border-slate-300' },
  jaune:    { label: 'Jaune',    bg: 'bg-yellow-100', text: 'text-yellow-800', dot: 'bg-yellow-400' },
  orange:   { label: 'Orange',   bg: 'bg-orange-100', text: 'text-orange-800', dot: 'bg-orange-500' },
  verte:    { label: 'Verte',    bg: 'bg-green-100',  text: 'text-green-800',  dot: 'bg-green-500' },
  bleue:    { label: 'Bleue',    bg: 'bg-blue-100',   text: 'text-blue-800',   dot: 'bg-blue-500' },
  rouge:    { label: 'Rouge',    bg: 'bg-red-100',    text: 'text-red-800',    dot: 'bg-red-500' },
  '1dan':   { label: '1er Dan',  bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '2dan':   { label: '2e Dan',   bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '3dan':   { label: '3e Dan',   bg: 'bg-slate-800',  text: 'text-white',      dot: 'bg-slate-900' },
  '4dan':   { label: '4e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
  '5dan':   { label: '5e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
  '6dan':   { label: '6e Dan',   bg: 'bg-slate-900',  text: 'text-yellow-300', dot: 'bg-yellow-400' },
};

const COMP_TYPE_CONFIG: Record<string, { icon: React.ReactNode; color: string }> = {
  Kyorugi: { icon: <Swords className="w-3.5 h-3.5" />, color: 'text-red-600 bg-red-50' },
  Poomsae: { icon: <Layers className="w-3.5 h-3.5" />, color: 'text-blue-600 bg-blue-50' },
  Casse:   { icon: <Zap className="w-3.5 h-3.5" />,   color: 'text-amber-600 bg-amber-50' },
};

const BELT_OPTIONS: BeltId[] = ['blanche','jaune','orange','verte','bleue','rouge','1dan','2dan','3dan','4dan','5dan','6dan'];

// ─── Athlete Card ─────────────────────────────────────────────────────────────

function AthleteCard({ athlete }: { athlete: PublicAthlete }) {
  const [expanded, setExpanded] = useState(false);
  const [entries, setEntries] = useState<CompetitionEntry[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const supabase = createClient();

  const belt = BELT_CONFIG[athlete.belt] ?? BELT_CONFIG['blanche'];

  const loadHistory = useCallback(async () => {
    if (entries.length > 0) { setExpanded(e => !e); return; }
    setExpanded(true);
    setLoadingEntries(true);
    try {
      const { data } = await supabase
        .from('public_athlete_competition_results')
        .select('id, competition_name, competition_type, competition_date, category, result, rank_position, location')
        .eq('athlete_id', athlete.id)
        .order('competition_date', { ascending: false })
        .limit(10);
      setEntries((data as CompetitionEntry[]) || []);
    } finally {
      setLoadingEntries(false);
    }
  }, [athlete.id, entries.length, supabase]);

  const medals = entries.filter(e => e.rank_position && e.rank_position <= 3).length;
  const wins = entries.filter(e => e.result?.toLowerCase().includes('victoire') || e.result?.toLowerCase().includes('1er')).length;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden hover:shadow-lg transition-all duration-200 hover:-translate-y-0.5">
      {/* Card Header */}
      <div className="p-5">
        <div className="flex items-start gap-4">
          {/* Avatar */}
          <div className="flex-shrink-0">
            {athlete.profile_photo_url ? (
              <img
                src={athlete.profile_photo_url}
                alt={`Photo de profil de ${athlete.name}, athlète de taekwondo`}
                className="w-14 h-14 rounded-xl object-cover border-2 border-slate-100"
              />
            ) : (
              <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-primary-500 to-secondary-600 flex items-center justify-center border-2 border-slate-100">
                <span className="text-white font-700 text-lg">
                  {athlete.name.charAt(0).toUpperCase()}
                </span>
              </div>
            )}
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-700 text-slate-900 text-base leading-tight truncate">{athlete.name}</h3>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                  <span className="text-xs text-slate-500 truncate">{athlete.club || '—'}</span>
                </div>
              </div>
              {athlete.national_ranking && (
                <div className="flex-shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200">
                  <Star className="w-3 h-3 text-amber-500" />
                  <span className="text-xs font-700 text-amber-700">#{athlete.national_ranking}</span>
                </div>
              )}
            </div>

            {/* Tags row */}
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-600 ${belt.bg} ${belt.text}`}>
                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${belt.dot}`} />
                {belt.label}
              </span>
              {athlete.weight && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-500 bg-slate-100 text-slate-600">
                  <Scale className="w-3 h-3" />
                  {athlete.weight}
                </span>
              )}
              {athlete.category && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-500 bg-indigo-50 text-indigo-700">
                  {athlete.category}
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-500 bg-slate-100 text-slate-600">
                {athlete.gender === 'F' ? '♀' : '♂'} {athlete.age} ans
              </span>
            </div>
          </div>
        </div>

        {/* Bio */}
        {athlete.bio && (
          <p className="mt-3 text-xs text-slate-500 leading-relaxed line-clamp-2">{athlete.bio}</p>
        )}

        {/* Stats row */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="text-center p-2 rounded-lg bg-slate-50">
            <div className="text-sm font-700 text-slate-800">{entries.length || '—'}</div>
            <div className="text-xs text-slate-500">Compétitions</div>
          </div>
          <div className="text-center p-2 rounded-lg bg-amber-50">
            <div className="text-sm font-700 text-amber-700">{medals || '—'}</div>
            <div className="text-xs text-slate-500">Médailles</div>
          </div>
          <div className="text-center p-2 rounded-lg bg-green-50">
            <div className="text-sm font-700 text-green-700">{wins || '—'}</div>
            <div className="text-xs text-slate-500">Victoires</div>
          </div>
        </div>

        {/* Expand button */}
        <button
          onClick={loadHistory}
          className="mt-3 w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-600 transition-colors"
        >
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {expanded ? 'Masquer l\'historique' : 'Voir l\'historique compétitions'}
        </button>
      </div>

      {/* Competition History */}
      {expanded && (
        <div className="border-t border-slate-100 bg-slate-50 px-5 py-4">
          <h4 className="text-xs font-700 text-slate-700 uppercase tracking-wide mb-3 flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-amber-500" />
            Historique des compétitions
          </h4>
          {loadingEntries ? (
            <div className="flex items-center justify-center py-6">
              <div className="w-5 h-5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : entries.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-4">Aucune compétition enregistrée</p>
          ) : (
            <div className="space-y-2">
              {entries.map(entry => {
                const typeConf = COMP_TYPE_CONFIG[entry.competition_type] ?? COMP_TYPE_CONFIG['Kyorugi'];
                const isTop3 = entry.rank_position && entry.rank_position <= 3;
                return (
                  <div key={entry.id} className="flex items-start gap-3 p-2.5 rounded-lg bg-white border border-slate-100">
                    <div className={`flex-shrink-0 flex items-center gap-1 px-1.5 py-0.5 rounded-md text-xs font-600 ${typeConf.color}`}>
                      {typeConf.icon}
                      <span>{entry.competition_type}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-600 text-slate-800 truncate">{entry.competition_name}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        {entry.competition_date && (
                          <span className="text-xs text-slate-400 flex items-center gap-0.5">
                            <Calendar className="w-3 h-3" />
                            {entry.competition_date}
                          </span>
                        )}
                        {entry.location && (
                          <span className="text-xs text-slate-400 flex items-center gap-0.5">
                            <MapPin className="w-3 h-3" />
                            {entry.location}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex-shrink-0 text-right">
                      {entry.rank_position ? (
                        <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-xs font-700 ${
                          entry.rank_position === 1 ? 'bg-yellow-100 text-yellow-700' :
                          entry.rank_position === 2 ? 'bg-slate-100 text-slate-600' :
                          entry.rank_position === 3 ? 'bg-orange-100 text-orange-700': 'bg-slate-50 text-slate-500'
                        }`}>
                          {isTop3 && <Medal className="w-3 h-3" />}
                          {entry.rank_position === 1 ? '1er' : `${entry.rank_position}e`}
                        </span>
                      ) : entry.result ? (
                        <span className="text-xs text-slate-500">{entry.result}</span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthleteProfilesPubliquesPage() {
  const supabase = createClient();

  const [athletes, setAthletes] = useState<PublicAthlete[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [filterBelt, setFilterBelt] = useState<string>('');
  const [filterGender, setFilterGender] = useState<string>('');
  const [filterClub, setFilterClub] = useState<string>('');
  const [filterLigue, setFilterLigue] = useState<string>('');
  const [showFilters, setShowFilters] = useState(false);

  // Derived filter options
  const clubs = [...new Set(athletes.map(a => a.club).filter(Boolean))].sort();
  const ligues = [...new Set(athletes.map(a => a.ligue).filter(Boolean))].sort();

  const fetchAthletes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from('athletes')
        .select('id, name, club, ligue, belt, age, gender, weight, category, coach, national_ranking, bio, profile_photo_url, join_date')
        .eq('status', 'actif')
        .order('national_ranking', { ascending: true, nullsFirst: false });

      if (err) throw err;
      setAthletes((data as PublicAthlete[]) || []);
    } catch (err: any) {
      setError(err.message || 'Erreur lors du chargement des profils');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { fetchAthletes(); }, [fetchAthletes]);

  const filtered = athletes.filter(a => {
    const q = search.toLowerCase();
    const matchSearch = !q || a.name.toLowerCase().includes(q) || a.club.toLowerCase().includes(q) || a.ligue?.toLowerCase().includes(q) || a.category?.toLowerCase().includes(q);
    const matchBelt = !filterBelt || a.belt === filterBelt;
    const matchGender = !filterGender || a.gender === filterGender;
    const matchClub = !filterClub || a.club === filterClub;
    const matchLigue = !filterLigue || a.ligue === filterLigue;
    return matchSearch && matchBelt && matchGender && matchClub && matchLigue;
  });

  const ranked = filtered.filter(a => a.national_ranking);
  const unranked = filtered.filter(a => !a.national_ranking);
  const activeFilters = [filterBelt, filterGender, filterClub, filterLigue].filter(Boolean).length;

  const clearFilters = () => {
    setFilterBelt(''); setFilterGender(''); setFilterClub(''); setFilterLigue('');
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      {/* Hero */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/3 w-80 h-80 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-secondary-600 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-16 py-8 lg:py-12">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="px-3 py-1 rounded-full bg-primary-500/20 text-primary-300 text-xs font-600 border border-primary-500/30">
                  Annuaire Public
                </span>
                <span className="px-3 py-1 rounded-full bg-secondary-600/20 text-secondary-400 text-xs font-600 border border-secondary-600/30">
                  {athletes.length} athlètes
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-800 text-white leading-tight">
                Profils Athlètes
                <span className="block text-gradient-orange">Découverte & Recrutement</span>
              </h1>
              <p className="mt-2 text-navy-300 text-sm lg:text-base max-w-xl">
                Explorez les profils publics des athlètes — ceinture, poids, palmarès et historique de compétitions pour faciliter le recrutement par les clubs et entraîneurs.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/competitions-publiques" className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all duration-150 min-h-[44px]">
                <Trophy className="w-4 h-4" />
                Compétitions
              </Link>
              <Link href="/rankings-leaderboards" className="flex items-center gap-2 px-5 py-3 rounded-xl gradient-orange text-white text-sm font-700 hover:opacity-90 transition-all duration-150 min-h-[44px]">
                <TrendingUp className="w-4 h-4" />
                Classements
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-16 py-6 sm:py-8">

        {/* Search & Filter Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-6 shadow-sm">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Rechercher par nom, club, ligue, catégorie…"
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-400"
              />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              onClick={() => setShowFilters(f => !f)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-600 transition-colors ${
                showFilters || activeFilters > 0
                  ? 'bg-primary-50 border-primary-300 text-primary-700' :'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Filter className="w-4 h-4" />
              Filtres
              {activeFilters > 0 && (
                <span className="flex items-center justify-center w-5 h-5 rounded-full bg-primary-500 text-white text-xs font-700">
                  {activeFilters}
                </span>
              )}
            </button>
          </div>

          {/* Filter Panel */}
          {showFilters && (
            <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {/* Belt filter */}
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Ceinture</label>
                <select
                  value={filterBelt}
                  onChange={e => setFilterBelt(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/30"
                >
                  <option value="">Toutes</option>
                  {BELT_OPTIONS.map(b => (
                    <option key={b} value={b}>{BELT_CONFIG[b].label}</option>
                  ))}
                </select>
              </div>

              {/* Gender filter */}
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Genre</label>
                <select
                  value={filterGender}
                  onChange={e => setFilterGender(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/30"
                >
                  <option value="">Tous</option>
                  <option value="H">Homme</option>
                  <option value="F">Femme</option>
                </select>
              </div>

              {/* Club filter */}
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Club</label>
                <select
                  value={filterClub}
                  onChange={e => setFilterClub(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/30"
                >
                  <option value="">Tous les clubs</option>
                  {clubs.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              {/* Ligue filter */}
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Ligue</label>
                <select
                  value={filterLigue}
                  onChange={e => setFilterLigue(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/30"
                >
                  <option value="">Toutes les ligues</option>
                  {ligues.map(l => <option key={l} value={l}>{l}</option>)}
                </select>
              </div>

              {activeFilters > 0 && (
                <div className="col-span-2 sm:col-span-4 flex justify-end">
                  <button
                    onClick={clearFilters}
                    className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-red-500 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    Effacer les filtres
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Results summary */}
        <div className="flex items-center justify-between mb-4">
          <p className="text-sm text-slate-500">
            <span className="font-600 text-slate-800">{filtered.length}</span> athlète{filtered.length !== 1 ? 's' : ''} trouvé{filtered.length !== 1 ? 's' : ''}
            {search && <span className="text-slate-400"> pour « {search} »</span>}
          </p>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Users className="w-3.5 h-3.5" />
            <span>Profils publics actifs</span>
          </div>
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <div className="w-8 h-8 border-3 border-primary-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-slate-500">Chargement des profils…</p>
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="flex items-center gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
            <X className="w-5 h-5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Empty state */}
        {!loading && !error && filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
            <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center">
              <User className="w-8 h-8 text-slate-400" />
            </div>
            <h3 className="font-700 text-slate-700">Aucun athlète trouvé</h3>
            <p className="text-sm text-slate-400 max-w-xs">
              {search || activeFilters > 0
                ? 'Essayez de modifier vos critères de recherche ou de réinitialiser les filtres.'
                : 'Aucun profil public disponible pour le moment.'}
            </p>
            {(search || activeFilters > 0) && (
              <button
                onClick={() => { setSearch(''); clearFilters(); }}
                className="mt-1 px-4 py-2 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-colors"
              >
                Réinitialiser la recherche
              </button>
            )}
          </div>
        )}

        {/* Ranked athletes */}
        {!loading && !error && ranked.length > 0 && (
          <div className="mb-8">
            <div className="flex items-center gap-2 mb-4">
              <Star className="w-4 h-4 text-amber-500" />
              <h2 className="text-sm font-700 text-slate-700 uppercase tracking-wide">Athlètes classés nationalement</h2>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-xs font-600">{ranked.length}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {ranked.map(a => <AthleteCard key={a.id} athlete={a} />)}
            </div>
          </div>
        )}

        {/* Unranked athletes */}
        {!loading && !error && unranked.length > 0 && (
          <div>
            {ranked.length > 0 && (
              <div className="flex items-center gap-2 mb-4">
                <Eye className="w-4 h-4 text-slate-400" />
                <h2 className="text-sm font-700 text-slate-700 uppercase tracking-wide">Autres athlètes</h2>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-600">{unranked.length}</span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {unranked.map(a => <AthleteCard key={a.id} athlete={a} />)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

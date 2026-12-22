'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { COUNTRY_PROFILE } from '@/lib/countryProfile';
import { getAnnualSeasonOptions, getCurrentSeasonYear, getSeasonOptionLabel, LEGACY_SEASON_ARCHIVE_KEYS, useCurrentSeasonYear } from '@/lib/annualSeason';
import { Trophy, Minus, Search, Filter, Download, RefreshCw, ChevronDown, ArrowUp, ArrowDown, Star, Award, BarChart2 } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
interface LeaderboardEntry {
  id: string;
  athlete_name: string;
  club_name: string | null;
  ligue_name: string | null;
  belt_level: string;
  category_name: string;
  competition_type: string;
  gender: string;
  age_group: string;
  weight_class: string | null;
  total_points: number;
  gold_medals: number;
  silver_medals: number;
  bronze_medals: number;
  total_competitions: number;
  wins: number;
  losses: number;
  win_rate: number;
  rank_position: number;
  previous_rank: number | null;
  rank_delta: number;
  season: string;
  last_competition_date: string | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const BELT_LEVELS = [
  'Tous',
  'Ceinture Blanche',
  'Ceinture Jaune',
  'Ceinture Verte',
  'Ceinture Bleue',
  'Ceinture Rouge',
  'Ceinture Noire 1er Dan',
  'Ceinture Noire 2e Dan',
  'Ceinture Noire 3e Dan',
  'Ceinture Noire',
];

const COMP_TYPES = ['Tous', 'Kyorugi', 'Poomsae'];
const GENDERS = ['Tous', 'Hommes', 'Femmes', 'Mixte'];
const AGE_GROUPS = ['Tous', 'Junior', 'Senior', 'Cadet', 'Vétéran'];
function RankDelta({ delta }: { delta: number }) {
  if (delta === 0) return <span className="flex items-center gap-0.5 text-slate-400 text-xs"><Minus className="w-3 h-3" /></span>;
  if (delta > 0) return <span className="flex items-center gap-0.5 text-emerald-600 text-xs font-semibold"><ArrowUp className="w-3 h-3" />+{delta}</span>;
  return <span className="flex items-center gap-0.5 text-red-500 text-xs font-semibold"><ArrowDown className="w-3 h-3" />{delta}</span>;
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <div className="w-8 h-8 rounded-full flex items-center justify-center text-base bg-yellow-50 border-2 border-yellow-300">🥇</div>;
  if (rank === 2) return <div className="w-8 h-8 rounded-full flex items-center justify-center text-base bg-slate-50 border-2 border-slate-300">🥈</div>;
  if (rank === 3) return <div className="w-8 h-8 rounded-full flex items-center justify-center text-base bg-orange-50 border-2 border-orange-300">🥉</div>;
  return (
    <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold bg-slate-100 text-slate-600 border border-slate-200">
      {rank}
    </div>
  );
}

// ─── Export ───────────────────────────────────────────────────────────────────
function exportLeaderboard(entries: LeaderboardEntry[], filters: Record<string, string>) {
  const lines: string[] = [];
  lines.push(`CLASSEMENT HISTORIQUE — ${COUNTRY_PROFILE.federation.name.toUpperCase()}`);
  lines.push(`Saison: ${filters.season} | Type: ${filters.compType} | Catégorie: ${filters.category || 'Toutes'}`);
  lines.push(`Ceinture: ${filters.belt} | Genre: ${filters.gender} | Groupe d\'âge: ${filters.ageGroup}`);
  lines.push('='.repeat(100));
  lines.push('');
  lines.push(
    'Rang'.padEnd(6) +
    'Athlète'.padEnd(28) +
    'Club'.padEnd(24) +
    'Catégorie'.padEnd(26) +
    'Pts'.padEnd(6) +
    'Or'.padEnd(5) +
    'Ar'.padEnd(5) +
    'Br'.padEnd(5) +
    'V/D'.padEnd(10) +
    'Win%'
  );
  lines.push('-'.repeat(100));

  entries.forEach((e) => {
    lines.push(
      String(e.rank_position).padEnd(6) +
      e.athlete_name.padEnd(28) +
      (e.club_name ?? '—').padEnd(24) +
      e.category_name.padEnd(26) +
      String(e.total_points).padEnd(6) +
      String(e.gold_medals).padEnd(5) +
      String(e.silver_medals).padEnd(5) +
      String(e.bronze_medals).padEnd(5) +
      `${e.wins}/${e.losses}`.padEnd(10) +
      `${Number(e.win_rate).toFixed(1)}%`
    );
  });

  lines.push('');
  lines.push(`Généré le ${new Date().toLocaleString('fr-FR')} — ${entries.length} athlètes`);

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `classement_historique_${filters.season}_${Date.now()}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function HistoricalLeaderboardPage() {
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();

  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const currentSeasonYear = useCurrentSeasonYear();
  const seasonOptions = [...getAnnualSeasonOptions(currentSeasonYear), ...LEGACY_SEASON_ARCHIVE_KEYS];
  const previousCurrentSeasonYear = useRef(currentSeasonYear);
  const [season, setSeason] = useState(() => String(getCurrentSeasonYear()));
  const [compType, setCompType] = useState('Tous');
  const [belt, setBelt] = useState('Tous');
  const [gender, setGender] = useState('Tous');
  const [ageGroup, setAgeGroup] = useState('Tous');
  const [categorySearch, setCategorySearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    const previousYear = String(previousCurrentSeasonYear.current);
    setSeason((selected) => selected === previousYear ? String(currentSeasonYear) : selected);
    previousCurrentSeasonYear.current = currentSeasonYear;
  }, [currentSeasonYear]);

  // ── Fetch ──────────────────────────────────────────────────────────────────
  const fetchLeaderboard = useCallback(async () => {
    setLoading(true);
    let query = supabase
      .from('historical_leaderboard')
      .select('*')
      .eq('season', season)
      .order('rank_position', { ascending: true });

    if (compType !== 'Tous') query = query.eq('competition_type', compType);
    if (belt !== 'Tous') query = query.eq('belt_level', belt);
    if (gender !== 'Tous') query = query.eq('gender', gender);
    if (ageGroup !== 'Tous') query = query.eq('age_group', ageGroup);

    const { data, error } = await query.limit(200);
    if (error) {
      addToast('Erreur lors du chargement du classement', 'error');
    } else {
      setEntries((data ?? []) as LeaderboardEntry[]);
    }
    setLoading(false);
  }, [season, compType, belt, gender, ageGroup]);

  useEffect(() => { fetchLeaderboard(); }, [fetchLeaderboard]);

  // ── Filtered entries ───────────────────────────────────────────────────────
  const filtered = entries.filter((e) => {
    const matchSearch = searchQuery === '' ||
      e.athlete_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (e.club_name ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (e.ligue_name ?? '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchCat = categorySearch === '' ||
      e.category_name.toLowerCase().includes(categorySearch.toLowerCase());
    return matchSearch && matchCat;
  });

  // ── Stats summary ──────────────────────────────────────────────────────────
  const totalGold = filtered.reduce((s, e) => s + e.gold_medals, 0);
  const totalSilver = filtered.reduce((s, e) => s + e.silver_medals, 0);
  const totalBronze = filtered.reduce((s, e) => s + e.bronze_medals, 0);
  const avgWinRate = filtered.length > 0
    ? (filtered.reduce((s, e) => s + Number(e.win_rate), 0) / filtered.length).toFixed(1)
    : '0.0';

  // ── Unique categories for display grouping ─────────────────────────────────
  const categories = Array.from(new Set(filtered.map((e) => e.category_name)));

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Trophy className="w-7 h-7 text-yellow-500" />
              Classement Historique
            </h1>
            <p className="text-slate-500 text-sm mt-1">
              Palmarès persistant par catégorie, type de compétition et niveau de ceinture
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchLeaderboard}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
            <button
              onClick={() => exportLeaderboard(filtered, { season, compType, category: categorySearch, belt, gender, ageGroup })}
              className="flex items-center gap-1.5 px-3 py-2 text-sm bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors"
            >
              <Download className="w-4 h-4" />
              Exporter
            </button>
          </div>
        </div>

        {/* ── Stats Cards ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-yellow-50 border-2 border-yellow-200 flex items-center justify-center text-lg">🥇</div>
            <div>
              <p className="text-xs text-slate-500">Médailles Or</p>
              <p className="text-xl font-bold text-yellow-600">{totalGold}</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-slate-50 border-2 border-slate-200 flex items-center justify-center text-lg">🥈</div>
            <div>
              <p className="text-xs text-slate-500">Médailles Argent</p>
              <p className="text-xl font-bold text-slate-600">{totalSilver}</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-orange-50 border-2 border-orange-200 flex items-center justify-center text-lg">🥉</div>
            <div>
              <p className="text-xs text-slate-500">Médailles Bronze</p>
              <p className="text-xl font-bold text-orange-600">{totalBronze}</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-50 border-2 border-blue-200 flex items-center justify-center">
              <BarChart2 className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Taux Victoire Moy.</p>
              <p className="text-xl font-bold text-blue-600">{avgWinRate}%</p>
            </div>
          </div>
        </div>

        {/* ── Filters ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 mb-6">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Search */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher athlète, club, ligue..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
            {/* Season */}
            <select
              value={season}
              onChange={(e) => setSeason(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white"
            >
              {seasonOptions.map((s) => <option key={s} value={s}>{getSeasonOptionLabel(s)}</option>)}
            </select>
            {/* Comp type */}
            <select
              value={compType}
              onChange={(e) => setCompType(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white"
            >
              {COMP_TYPES.map((t) => <option key={t} value={t}>{t === 'Tous' ? 'Tous types' : t}</option>)}
            </select>
            {/* Advanced filters toggle */}
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-1.5 px-3 py-2 text-sm border rounded-lg transition-colors ${showFilters ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
            >
              <Filter className="w-4 h-4" />
              Filtres
              <ChevronDown className={`w-3 h-3 transition-transform ${showFilters ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {/* Advanced filters */}
          {showFilters && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3 pt-3 border-t border-slate-100">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Ceinture</label>
                <select
                  value={belt}
                  onChange={(e) => setBelt(e.target.value)}
                  className="w-full px-2 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white"
                >
                  {BELT_LEVELS.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Genre</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full px-2 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white"
                >
                  {GENDERS.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Groupe d&apos;âge</label>
                <select
                  value={ageGroup}
                  onChange={(e) => setAgeGroup(e.target.value)}
                  className="w-full px-2 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white"
                >
                  {AGE_GROUPS.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Catégorie</label>
                <input
                  type="text"
                  placeholder="Filtrer catégorie..."
                  value={categorySearch}
                  onChange={(e) => setCategorySearch(e.target.value)}
                  className="w-full px-2 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300"
                />
              </div>
            </div>
          )}
        </div>

        {/* ── Results count ── */}
        <div className="flex items-center justify-between mb-4">
          <p className="text-sm text-slate-500">
            <span className="font-semibold text-slate-700">{filtered.length}</span> athlète{filtered.length !== 1 ? 's' : ''} — {categories.length} catégorie{categories.length !== 1 ? 's' : ''}
          </p>
          <p className="text-xs text-slate-400">Saison {season}</p>
        </div>

        {/* ── Loading ── */}
        {loading && (
          <div className="flex items-center justify-center py-16">
            <RefreshCw className="w-6 h-6 animate-spin text-slate-400" />
            <span className="ml-2 text-slate-500 text-sm">Chargement du classement...</span>
          </div>
        )}

        {/* ── Empty ── */}
        {!loading && filtered.length === 0 && (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
            <Trophy className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">Aucun résultat trouvé</p>
            <p className="text-slate-400 text-sm mt-1">Modifiez les filtres pour afficher le classement</p>
          </div>
        )}

        {/* ── Leaderboard by category ── */}
        {!loading && filtered.length > 0 && (
          <div className="space-y-6">
            {categories.map((cat) => {
              const catEntries = filtered.filter((e) => e.category_name === cat);
              if (catEntries.length === 0) return null;
              const firstEntry = catEntries[0];
              return (
                <div key={cat} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  {/* Category header */}
                  <div className="flex items-center justify-between px-5 py-3 bg-slate-50 border-b border-slate-200">
                    <div className="flex items-center gap-2">
                      {firstEntry.competition_type === 'Poomsae'
                        ? <Star className="w-4 h-4 text-purple-500" />
                        : <Award className="w-4 h-4 text-blue-500" />
                      }
                      <span className="font-semibold text-slate-800 text-sm">{cat}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${firstEntry.competition_type === 'Poomsae' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                        {firstEntry.competition_type}
                      </span>
                      {firstEntry.gender !== 'Mixte' && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                          {firstEntry.gender}
                        </span>
                      )}
                      {firstEntry.age_group && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                          {firstEntry.age_group}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-slate-400">{catEntries.length} athlète{catEntries.length !== 1 ? 's' : ''}</span>
                  </div>

                  {/* Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-xs text-slate-500 border-b border-slate-100">
                          <th className="text-left px-4 py-2.5 font-medium w-12">Rang</th>
                          <th className="text-left px-4 py-2.5 font-medium">Athlète</th>
                          <th className="text-left px-4 py-2.5 font-medium hidden sm:table-cell">Club</th>
                          <th className="text-left px-4 py-2.5 font-medium hidden md:table-cell">Ceinture</th>
                          <th className="text-center px-3 py-2.5 font-medium">🥇</th>
                          <th className="text-center px-3 py-2.5 font-medium">🥈</th>
                          <th className="text-center px-3 py-2.5 font-medium">🥉</th>
                          <th className="text-right px-4 py-2.5 font-medium">Points</th>
                          <th className="text-right px-4 py-2.5 font-medium hidden lg:table-cell">V/D</th>
                          <th className="text-right px-4 py-2.5 font-medium hidden lg:table-cell">Win%</th>
                          <th className="text-center px-3 py-2.5 font-medium">Δ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {catEntries.map((entry, idx) => (
                          <tr
                            key={entry.id}
                            className={`border-b border-slate-50 hover:bg-slate-50 transition-colors ${idx === 0 ? 'bg-yellow-50/30' : idx === 1 ? 'bg-slate-50/50' : idx === 2 ? 'bg-orange-50/30' : ''}`}
                          >
                            <td className="px-4 py-3">
                              <RankBadge rank={entry.rank_position} />
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-800">{entry.athlete_name}</div>
                              {entry.ligue_name && (
                                <div className="text-xs text-slate-400">{entry.ligue_name}</div>
                              )}
                            </td>
                            <td className="px-4 py-3 hidden sm:table-cell">
                              <span className="text-slate-600">{entry.club_name ?? '—'}</span>
                            </td>
                            <td className="px-4 py-3 hidden md:table-cell">
                              <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full">{entry.belt_level}</span>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <span className="font-semibold text-yellow-600">{entry.gold_medals}</span>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <span className="font-semibold text-slate-500">{entry.silver_medals}</span>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <span className="font-semibold text-orange-600">{entry.bronze_medals}</span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <span className="font-bold text-slate-900">{entry.total_points}</span>
                            </td>
                            <td className="px-4 py-3 text-right hidden lg:table-cell">
                              <span className="text-slate-600">{entry.wins}/{entry.losses}</span>
                            </td>
                            <td className="px-4 py-3 text-right hidden lg:table-cell">
                              <span className={`font-medium ${Number(entry.win_rate) >= 70 ? 'text-emerald-600' : Number(entry.win_rate) >= 50 ? 'text-amber-600' : 'text-red-500'}`}>
                                {Number(entry.win_rate).toFixed(1)}%
                              </span>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <RankDelta delta={entry.rank_delta} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

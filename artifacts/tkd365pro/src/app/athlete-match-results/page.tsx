'use client';
import React, { useEffect, useState, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useAthleteGuard } from '@/hooks/useAthleteGuard';
import { Trophy, Medal, Swords, Star, Shield, RefreshCw, Loader2, Calendar, MapPin, ChevronDown, ChevronUp, TrendingUp, TrendingDown, Minus, Search, Filter, Award, BarChart2, Target,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

interface KyorugiResult {
  id: string;
  competition_id: string;
  category_name: string;
  athlete_name: string;
  athlete_club: string;
  weight_category: string;
  age_category: string;
  belt_grade: string;
  round1_score: number;
  round2_score: number;
  round3_score: number;
  total_score: number;
  final_rank: number | null;
  medal: 'gold' | 'silver' | 'bronze' | null;
  ranking_points_awarded: number;
  ranking_delta: number;
  previous_rank: number | null;
  new_rank: number | null;
  notes: string;
  published_at: string | null;
  created_at: string;
  competitions?: { name: string; date_start: string; city: string | null };
}

interface PoomsaeResult {
  id: string;
  competition_id: string;
  category_name: string;
  athlete_name: string;
  athlete_club: string;
  belt_grade: string;
  age_category: string;
  total_score: number | null;
  final_rank: number | null;
  medal: 'gold' | 'silver' | 'bronze' | null;
  ranking_points_awarded: number;
  ranking_delta: number;
  previous_rank: number | null;
  new_rank: number | null;
  notes: string;
  published_at: string | null;
  created_at: string;
  competitions?: { name: string; date_start: string; city: string | null };
}

interface CasseResult {
  id: string;
  competition_id: string;
  category_name: string;
  athlete_name: string;
  athlete_club: string;
  weight_category: string;
  board_difficulty: string;
  attempt1_score: number | null;
  attempt2_score: number | null;
  attempt3_score: number | null;
  total_score: number;
  final_rank: number | null;
  medal: 'gold' | 'silver' | 'bronze' | null;
  ranking_points_awarded: number;
  ranking_delta: number;
  previous_rank: number | null;
  new_rank: number | null;
  notes: string;
  published_at: string | null;
  created_at: string;
  competitions?: { name: string; date_start: string; city: string | null };
}

type DisciplineTab = 'all' | 'Kyorugi' | 'Poomsae' | 'Cassé';
type MedalFilter = 'all' | 'gold' | 'silver' | 'bronze' | 'none';

interface UnifiedResult {
  id: string;
  discipline: 'Kyorugi' | 'Poomsae' | 'Cassé';
  competition_id: string;
  competition_name: string;
  competition_date: string;
  competition_city: string | null;
  category_name: string;
  athlete_name: string;
  athlete_club: string;
  total_score: number | null;
  final_rank: number | null;
  medal: 'gold' | 'silver' | 'bronze' | null;
  ranking_points_awarded: number;
  ranking_delta: number;
  previous_rank: number | null;
  new_rank: number | null;
  notes: string;
  published_at: string | null;
  created_at: string;
  extra?: Record<string, unknown>;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const MEDAL_CONFIG = {
  gold:   { label: 'Or',     icon: '🥇', bg: 'bg-yellow-50',  border: 'border-yellow-300', text: 'text-yellow-700', badge: 'bg-yellow-100 text-yellow-800 border-yellow-300' },
  silver: { label: 'Argent', icon: '🥈', bg: 'bg-slate-50',   border: 'border-slate-300',  text: 'text-slate-600',  badge: 'bg-slate-100 text-slate-700 border-slate-300' },
  bronze: { label: 'Bronze', icon: '🥉', bg: 'bg-orange-50',  border: 'border-orange-300', text: 'text-orange-700', badge: 'bg-orange-100 text-orange-800 border-orange-300' },
};

const DISCIPLINE_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  Kyorugi: { label: 'Kyorugi', color: 'text-red-700',    bg: 'bg-red-50 border-red-200',    icon: <Swords size={13} /> },
  Poomsae: { label: 'Poomsae', color: 'text-violet-700', bg: 'bg-violet-50 border-violet-200', icon: <Star size={13} /> },
  'Cassé': { label: 'Casse',   color: 'text-orange-700', bg: 'bg-orange-50 border-orange-200', icon: <Shield size={13} /> },
};

function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }); }
  catch { return d; }
}

function RankBadge({ rank }: { rank: number | null }) {
  if (!rank) return <span className="text-slate-400 text-sm">—</span>;
  const colors =
    rank === 1 ? 'bg-yellow-100 text-yellow-800 border-yellow-300' :
    rank === 2 ? 'bg-slate-100 text-slate-700 border-slate-300' :
    rank === 3 ? 'bg-orange-100 text-orange-800 border-orange-300': 'bg-navy-50 text-navy-700 border-navy-200';
  return (
    <span className={`inline-flex items-center justify-center w-8 h-8 rounded-full border font-bold text-sm ${colors}`}>
      {rank}
    </span>
  );
}

function RankDelta({ delta }: { delta: number }) {
  if (delta === 0) return <span className="flex items-center gap-1 text-slate-400 text-xs"><Minus className="w-3 h-3" />—</span>;
  if (delta > 0)  return <span className="flex items-center gap-1 text-emerald-600 text-xs font-semibold"><TrendingUp className="w-3 h-3" />+{delta}</span>;
  return <span className="flex items-center gap-1 text-red-500 text-xs font-semibold"><TrendingDown className="w-3 h-3" />{delta}</span>;
}

// ─── Result Card ──────────────────────────────────────────────────────────────

function ResultCard({ result }: { result: UnifiedResult }) {
  const [expanded, setExpanded] = useState(false);
  const disc = DISCIPLINE_CONFIG[result.discipline];
  const medal = result.medal ? MEDAL_CONFIG[result.medal] : null;

  return (
    <div className={`rounded-xl border bg-white shadow-sm overflow-hidden transition-all duration-200 ${medal ? medal.border : 'border-slate-200'}`}>
      {/* Header row */}
      <button
        className="w-full text-left px-5 py-4 flex items-center gap-4 hover:bg-slate-50 transition-colors"
        onClick={() => setExpanded(e => !e)}
      >
        {/* Medal / Rank */}
        <div className="flex-shrink-0 flex flex-col items-center gap-1 w-12">
          {medal ? (
            <span className="text-3xl leading-none">{medal.icon}</span>
          ) : (
            <RankBadge rank={result.final_rank} />
          )}
          {medal && <span className={`text-xs font-semibold ${medal.text}`}>{medal.label}</span>}
        </div>

        {/* Main info */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium ${disc.bg} ${disc.color}`}>
              {disc.icon}{disc.label}
            </span>
            <span className="text-xs text-slate-500 font-medium">{result.category_name}</span>
          </div>
          <p className="font-semibold text-slate-800 text-sm truncate">{result.competition_name}</p>
          <div className="flex flex-wrap items-center gap-3 mt-1">
            <span className="flex items-center gap-1 text-xs text-slate-500">
              <Calendar size={11} />{fmtDate(result.competition_date)}
            </span>
            {result.competition_city && (
              <span className="flex items-center gap-1 text-xs text-slate-500">
                <MapPin size={11} />{result.competition_city}
              </span>
            )}
          </div>
        </div>

        {/* Score + Points */}
        <div className="flex-shrink-0 flex flex-col items-end gap-1">
          {result.total_score !== null && (
            <span className="text-lg font-bold text-slate-800">{Number(result.total_score).toFixed(2)}</span>
          )}
          <span className="text-xs text-slate-500">pts</span>
          <span className="text-xs font-semibold text-primary-600">+{result.ranking_points_awarded} rkg</span>
        </div>

        {/* Expand */}
        <div className="flex-shrink-0 ml-2 text-slate-400">
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </div>
      </button>

      {/* Expanded details */}
      {expanded && (
        <div className="border-t border-slate-100 px-5 py-4 bg-slate-50 grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Club</p>
            <p className="font-medium text-slate-700">{result.athlete_club || '—'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Classement final</p>
            <div className="flex items-center gap-2">
              <RankBadge rank={result.final_rank} />
              {result.previous_rank && result.new_rank && (
                <span className="text-xs text-slate-500">{result.previous_rank} → {result.new_rank}</span>
              )}
            </div>
          </div>
          <div>
            <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Évolution rang</p>
            <RankDelta delta={result.ranking_delta} />
          </div>
          {result.discipline === 'Kyorugi' && result.extra && (
            <>
              <div>
                <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Round 1</p>
                <p className="font-medium text-slate-700">{Number(result.extra.round1_score ?? 0).toFixed(2)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Round 2</p>
                <p className="font-medium text-slate-700">{Number(result.extra.round2_score ?? 0).toFixed(2)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Round 3</p>
                <p className="font-medium text-slate-700">{Number(result.extra.round3_score ?? 0).toFixed(2)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Catégorie poids</p>
                <p className="font-medium text-slate-700">{String(result.extra.weight_category || '—')}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Ceinture</p>
                <p className="font-medium text-slate-700">{String(result.extra.belt_grade || '—')}</p>
              </div>
            </>
          )}
          {result.discipline === 'Cassé' && result.extra && (
            <>
              <div>
                <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Tentative 1</p>
                <p className="font-medium text-slate-700">{result.extra.attempt1_score != null ? Number(result.extra.attempt1_score).toFixed(2) : '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Tentative 2</p>
                <p className="font-medium text-slate-700">{result.extra.attempt2_score != null ? Number(result.extra.attempt2_score).toFixed(2) : '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Difficulté planches</p>
                <p className="font-medium text-slate-700">{String(result.extra.board_difficulty || '—')}</p>
              </div>
            </>
          )}
          {result.notes && (
            <div className="col-span-2 sm:col-span-3">
              <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Notes</p>
              <p className="text-slate-600 text-xs">{result.notes}</p>
            </div>
          )}
          <div>
            <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Publié le</p>
            <p className="font-medium text-slate-700">{fmtDate(result.published_at)}</p>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Standings Table ──────────────────────────────────────────────────────────

interface StandingRow {
  athlete_name: string;
  athlete_club: string;
  discipline: string;
  category_name: string;
  competition_name: string;
  final_rank: number | null;
  medal: string | null;
  total_score: number | null;
  ranking_points_awarded: number;
}

function StandingsTable({ rows }: { rows: StandingRow[] }) {
  if (rows.length === 0) return (
    <div className="text-center py-12 text-slate-400">
      <BarChart2 size={40} className="mx-auto mb-3 opacity-40" />
      <p className="text-sm">Aucun classement disponible</p>
    </div>
  );

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200">
            <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Rang</th>
            <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlète</th>
            <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Discipline</th>
            <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Catégorie</th>
            <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Compétition</th>
            <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Score</th>
            <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Points</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row, i) => {
            const medal = row.medal ? MEDAL_CONFIG[row.medal as keyof typeof MEDAL_CONFIG] : null;
            const disc = DISCIPLINE_CONFIG[row.discipline];
            return (
              <tr key={i} className={`hover:bg-slate-50 transition-colors ${medal ? medal.bg : ''}`}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    {medal ? <span className="text-xl">{medal.icon}</span> : <RankBadge rank={row.final_rank} />}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <p className="font-semibold text-slate-800">{row.athlete_name}</p>
                  <p className="text-xs text-slate-500">{row.athlete_club}</p>
                </td>
                <td className="px-4 py-3">
                  {disc && (
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium ${disc.bg} ${disc.color}`}>
                      {disc.icon}{disc.label}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-600 text-xs">{row.category_name}</td>
                <td className="px-4 py-3 text-slate-600 text-xs max-w-[160px] truncate">{row.competition_name}</td>
                <td className="px-4 py-3 text-right font-semibold text-slate-800">
                  {row.total_score != null ? Number(row.total_score).toFixed(2) : '—'}
                </td>
                <td className="px-4 py-3 text-right">
                  <span className="text-xs font-semibold text-primary-600">+{row.ranking_points_awarded}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthleteMatchResultsPage() {
  useAthleteGuard();
  const { user } = useAuth();
  const supabase = createClient();

  const [loading, setLoading] = useState(true);
  const [allResults, setAllResults] = useState<UnifiedResult[]>([]);
  const [disciplineTab, setDisciplineTab] = useState<DisciplineTab>('all');
  const [medalFilter, setMedalFilter] = useState<MedalFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeView, setActiveView] = useState<'cards' | 'standings'>('cards');
  const [athleteName, setAthleteName] = useState<string>('');

  // KPI counts
  const totalResults = allResults.length;
  const goldCount   = allResults.filter(r => r.medal === 'gold').length;
  const silverCount = allResults.filter(r => r.medal === 'silver').length;
  const bronzeCount = allResults.filter(r => r.medal === 'bronze').length;
  const totalPoints = allResults.reduce((s, r) => s + (r.ranking_points_awarded || 0), 0);

  const fetchResults = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      // Get athlete name from user profile
      const { data: profile } = await supabase
        .from('user_profiles')
        .select('full_name, first_name:full_name')
        .eq('id', user.id)
        .single();

      const name = profile?.full_name ||
        [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') ||
        user.email?.split('@')[0] || '';
      setAthleteName(name);

      const unified: UnifiedResult[] = [];

      // Kyorugi results
      const { data: kyorugi } = await supabase
        .from('kyorugi_final_results')
        .select('*, competitions(name, date_start, city)')
        .ilike('athlete_name', `%${name}%`)
        .not('published_at', 'is', null)
        .order('created_at', { ascending: false });

      (kyorugi || []).forEach((r: KyorugiResult) => {
        unified.push({
          id: r.id,
          discipline: 'Kyorugi',
          competition_id: r.competition_id,
          competition_name: r.competitions?.name || '—',
          competition_date: r.competitions?.date_start || r.created_at,
          competition_city: r.competitions?.city || null,
          category_name: r.category_name,
          athlete_name: r.athlete_name,
          athlete_club: r.athlete_club,
          total_score: r.total_score,
          final_rank: r.final_rank,
          medal: r.medal,
          ranking_points_awarded: r.ranking_points_awarded,
          ranking_delta: r.ranking_delta,
          previous_rank: r.previous_rank,
          new_rank: r.new_rank,
          notes: r.notes,
          published_at: r.published_at,
          created_at: r.created_at,
          extra: { round1_score: r.round1_score, round2_score: r.round2_score, round3_score: r.round3_score, weight_category: r.weight_category, belt_grade: r.belt_grade },
        });
      });

      // Poomsae results
      const { data: poomsae } = await supabase
        .from('poomsae_final_results')
        .select('*, competitions(name, date_start, city)')
        .ilike('athlete_name', `%${name}%`)
        .not('published_at', 'is', null)
        .order('created_at', { ascending: false });

      (poomsae || []).forEach((r: PoomsaeResult) => {
        unified.push({
          id: r.id,
          discipline: 'Poomsae',
          competition_id: r.competition_id,
          competition_name: r.competitions?.name || '—',
          competition_date: r.competitions?.date_start || r.created_at,
          competition_city: r.competitions?.city || null,
          category_name: r.category_name,
          athlete_name: r.athlete_name,
          athlete_club: r.athlete_club,
          total_score: r.total_score,
          final_rank: r.final_rank,
          medal: r.medal,
          ranking_points_awarded: r.ranking_points_awarded,
          ranking_delta: r.ranking_delta,
          previous_rank: r.previous_rank,
          new_rank: r.new_rank,
          notes: r.notes,
          published_at: r.published_at,
          created_at: r.created_at,
          extra: { belt_grade: r.belt_grade, age_category: r.age_category },
        });
      });

      // Cassé results
      const { data: casse } = await supabase
        .from('casse_final_results')
        .select('*, competitions(name, date_start, city)')
        .ilike('athlete_name', `%${name}%`)
        .not('published_at', 'is', null)
        .order('created_at', { ascending: false });

      (casse || []).forEach((r: CasseResult) => {
        unified.push({
          id: r.id,
          discipline: 'Cassé',
          competition_id: r.competition_id,
          competition_name: r.competitions?.name || '—',
          competition_date: r.competitions?.date_start || r.created_at,
          competition_city: r.competitions?.city || null,
          category_name: r.category_name,
          athlete_name: r.athlete_name,
          athlete_club: r.athlete_club,
          total_score: r.total_score,
          final_rank: r.final_rank,
          medal: r.medal,
          ranking_points_awarded: r.ranking_points_awarded,
          ranking_delta: r.ranking_delta,
          previous_rank: r.previous_rank,
          new_rank: r.new_rank,
          notes: r.notes,
          published_at: r.published_at,
          created_at: r.created_at,
          extra: { attempt1_score: r.attempt1_score, attempt2_score: r.attempt2_score, attempt3_score: r.attempt3_score, board_difficulty: r.board_difficulty, weight_category: r.weight_category },
        });
      });

      // Sort by date desc
      unified.sort((a, b) => new Date(b.competition_date).getTime() - new Date(a.competition_date).getTime());
      setAllResults(unified);
    } finally {
      setLoading(false);
    }
  }, [user, supabase]);

  useEffect(() => { fetchResults(); }, [fetchResults]);

  // Filtered results
  const filtered = allResults.filter(r => {
    if (disciplineTab !== 'all' && r.discipline !== disciplineTab) return false;
    if (medalFilter === 'none' && r.medal !== null) return false;
    if (medalFilter !== 'all' && medalFilter !== 'none' && r.medal !== medalFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return r.competition_name.toLowerCase().includes(q) ||
        r.category_name.toLowerCase().includes(q) ||
        r.athlete_club.toLowerCase().includes(q);
    }
    return true;
  });

  const standingsRows: StandingRow[] = filtered.map(r => ({
    athlete_name: r.athlete_name,
    athlete_club: r.athlete_club,
    discipline: r.discipline,
    category_name: r.category_name,
    competition_name: r.competition_name,
    final_rank: r.final_rank,
    medal: r.medal,
    total_score: r.total_score,
    ranking_points_awarded: r.ranking_points_awarded,
  }));

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <div className="max-w-5xl mx-auto px-4 py-8">

        {/* Page header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 rounded-xl bg-primary-600 flex items-center justify-center">
              <Trophy size={18} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Mes Résultats de Compétition</h1>
              {athleteName && <p className="text-sm text-slate-500">{athleteName}</p>}
            </div>
          </div>
          <p className="text-sm text-slate-500 mt-2 ml-12">
            Scores finaux, vainqueurs et classements après la clôture des événements
          </p>
        </div>

        {/* KPI strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
          {[
            { label: 'Résultats', value: totalResults, icon: <Target size={16} />, color: 'text-primary-600', bg: 'bg-primary-50' },
            { label: 'Or',        value: goldCount,    icon: <span className="text-base">🥇</span>, color: 'text-yellow-700', bg: 'bg-yellow-50' },
            { label: 'Argent',    value: silverCount,  icon: <span className="text-base">🥈</span>, color: 'text-slate-600',  bg: 'bg-slate-100' },
            { label: 'Bronze',    value: bronzeCount,  icon: <span className="text-base">🥉</span>, color: 'text-orange-700', bg: 'bg-orange-50' },
            { label: 'Points',    value: totalPoints,  icon: <Award size={16} />, color: 'text-emerald-700', bg: 'bg-emerald-50' },
          ].map(kpi => (
            <div key={kpi.label} className={`rounded-xl border border-slate-200 bg-white px-4 py-3 flex items-center gap-3`}>
              <div className={`w-8 h-8 rounded-lg ${kpi.bg} flex items-center justify-center ${kpi.color}`}>
                {kpi.icon}
              </div>
              <div>
                <p className="text-lg font-bold text-slate-800">{kpi.value}</p>
                <p className="text-xs text-slate-500">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Controls */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 mb-5 flex flex-wrap gap-3 items-center">
          {/* Discipline tabs */}
          <div className="flex gap-1 bg-slate-100 rounded-lg p-1">
            {(['all', 'Kyorugi', 'Poomsae', 'Cassé'] as DisciplineTab[]).map(tab => (
              <button
                key={tab}
                onClick={() => setDisciplineTab(tab)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  disciplineTab === tab ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {tab === 'all' ? 'Toutes' : tab === 'Cassé' ? 'Casse' : tab}
              </button>
            ))}
          </div>

          {/* Medal filter */}
          <div className="flex items-center gap-1">
            <Filter size={13} className="text-slate-400" />
            <select
              value={medalFilter}
              onChange={e => setMedalFilter(e.target.value as MedalFilter)}
              className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary-300"
            >
              <option value="all">Toutes médailles</option>
              <option value="gold">🥇 Or</option>
              <option value="silver">🥈 Argent</option>
              <option value="bronze">🥉 Bronze</option>
              <option value="none">Sans médaille</option>
            </select>
          </div>

          {/* Search */}
          <div className="flex-1 min-w-[180px] relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Rechercher compétition, catégorie…"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-primary-300"
            />
          </div>

          {/* View toggle */}
          <div className="flex gap-1 bg-slate-100 rounded-lg p-1 ml-auto">
            <button
              onClick={() => setActiveView('cards')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${activeView === 'cards' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'}`}
            >
              Cartes
            </button>
            <button
              onClick={() => setActiveView('standings')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${activeView === 'standings' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500'}`}
            >
              Classements
            </button>
          </div>

          {/* Refresh */}
          <button
            onClick={fetchResults}
            disabled={loading}
            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-400">
            <Loader2 size={32} className="animate-spin" />
            <p className="text-sm">Chargement des résultats…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-400">
            <Trophy size={40} className="opacity-30" />
            <p className="text-sm font-medium">Aucun résultat trouvé</p>
            <p className="text-xs text-center max-w-xs">
              Les résultats apparaissent ici une fois que les compétitions sont terminées et les résultats publiés par le staff.
            </p>
          </div>
        ) : activeView === 'cards' ? (
          <div className="space-y-3">
            <p className="text-xs text-slate-500 mb-2">{filtered.length} résultat{filtered.length > 1 ? 's' : ''}</p>
            {filtered.map(r => <ResultCard key={r.id} result={r} />)}
          </div>
        ) : (
          <div>
            <p className="text-xs text-slate-500 mb-3">{filtered.length} résultat{filtered.length > 1 ? 's' : ''}</p>
            <StandingsTable rows={standingsRows} />
          </div>
        )}
      </div>
    </div>
  );
}

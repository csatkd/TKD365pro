'use client';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import {
  Trophy, Search, RefreshCw, Download, ChevronDown, ArrowUp, ArrowDown, Minus,
  Filter, Users, Swords, Star, TrendingUp, Award, Loader2, ChevronUp,
  BarChart2, History, Zap, Info,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  date_end: string | null;
  city: string | null;
  status: string;
}

interface FinalResult {
  id: string;
  competition_id: string;
  category_name: string;
  event_type: string;
  athlete_id: string | null;
  athlete_name: string;
  athlete_club: string | null;
  final_rank: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  total_score: number | null;
  ranking_points_awarded: number;
  ranking_delta: number;
  previous_rank: number | null;
  new_rank: number | null;
  notification_sent: boolean;
  notes: string | null;
  created_at: string;
}

interface CategoryGroup {
  category_name: string;
  results: FinalResult[];
  totalAthletes: number;
  goldWinner: FinalResult | null;
  silverWinner: FinalResult | null;
  bronzeWinner: FinalResult | null;
  difficulty: CategoryDifficulty;
}

interface ClubSummary {
  club_name: string;
  gold: number;
  silver: number;
  bronze: number;
  total_medals: number;
  total_points: number;
  athletes: number;
  rank: number;
}

interface CategoryDifficulty {
  level: DifficultyLevel;
  multiplier: number;
}

interface RankingHistoryRow {
  id: string;
  competition_id?: string | null;
  athlete_name: string;
  athlete_club: string | null;
  competition_name: string;
  competition_date: string | null;
  category_name: string;
  category_difficulty: string;
  final_rank: number;
  medal: string | null;
  base_points: number;
  difficulty_multiplier: number;
  computed_points: number;
  cumulative_points: number;
  rank_before: number | null;
  rank_after: number | null;
  rank_delta: number;
  snapshot_at: string;
}

interface AthleteRankingProfile {
  athlete_name: string;
  athlete_club: string | null;
  history: RankingHistoryRow[];
  latestCumulative: number;
  latestRank: number | null;
  totalDelta: number;
  bestResult: RankingHistoryRow | null;
  competitionCount: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────
type DifficultyLevel = 'local' | 'standard' | 'regional' | 'national' | 'international';

const DIFFICULTY_CONFIG: Record<DifficultyLevel, { label: string; multiplier: number; color: string; bg: string; border: string }> = {
  local:         { label: 'Local',         multiplier: 0.50, color: 'text-slate-600',  bg: 'bg-slate-100',   border: 'border-slate-300' },
  standard:      { label: 'Standard',      multiplier: 1.00, color: 'text-blue-700',   bg: 'bg-blue-50',     border: 'border-blue-200' },
  regional:      { label: 'Régional',      multiplier: 1.25, color: 'text-violet-700', bg: 'bg-violet-50',   border: 'border-violet-200' },
  national:      { label: 'National',      multiplier: 1.50, color: 'text-orange-700', bg: 'bg-orange-50',   border: 'border-orange-200' },
  international: { label: 'International', multiplier: 2.00, color: 'text-red-700',    bg: 'bg-red-50',      border: 'border-red-200' },
};

// Base points by rank (before difficulty multiplier)
const BASE_POINTS_TABLE: Record<number, number> = {
  1: 100, 2: 70, 3: 50, 4: 35,
};
function getBasePoints(rank: number): number {
  if (rank <= 4) return BASE_POINTS_TABLE[rank] ?? 5;
  if (rank <= 8) return 20;
  if (rank <= 16) return 10;
  return 5;
}
function computePoints(rank: number, difficulty: DifficultyLevel): number {
  return Math.round(getBasePoints(rank) * DIFFICULTY_CONFIG[difficulty].multiplier);
}

const MEDAL_CONFIG = {
  gold:   { label: 'Or',     icon: '🥇', bg: 'bg-yellow-50',  border: 'border-yellow-300', text: 'text-yellow-700',  badge: 'bg-yellow-100 text-yellow-800',  ring: 'ring-yellow-300' },
  silver: { label: 'Argent', icon: '🥈', bg: 'bg-slate-50',   border: 'border-slate-300',  text: 'text-slate-600',   badge: 'bg-slate-100 text-slate-700',    ring: 'ring-slate-300' },
  bronze: { label: 'Bronze', icon: '🥉', bg: 'bg-orange-50',  border: 'border-orange-300', text: 'text-orange-700',  badge: 'bg-orange-100 text-orange-800',  ring: 'ring-orange-300' },
};

// ─── Sub-components ───────────────────────────────────────────────────────────
function RankDelta({ delta }: { delta: number }) {
  if (delta === 0) return <span className="flex items-center gap-0.5 text-slate-400 text-xs"><Minus className="w-3 h-3" /><span>—</span></span>;
  if (delta > 0) return <span className="flex items-center gap-0.5 text-emerald-600 text-xs font-semibold"><ArrowUp className="w-3 h-3" /><span>+{delta}</span></span>;
  return <span className="flex items-center gap-0.5 text-red-500 text-xs font-semibold"><ArrowDown className="w-3 h-3" /><span>{delta}</span></span>;
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <div className="w-9 h-9 rounded-full flex items-center justify-center text-lg bg-yellow-50 border-2 border-yellow-300 shrink-0">🥇</div>;
  if (rank === 2) return <div className="w-9 h-9 rounded-full flex items-center justify-center text-lg bg-slate-50 border-2 border-slate-300 shrink-0">🥈</div>;
  if (rank === 3) return <div className="w-9 h-9 rounded-full flex items-center justify-center text-lg bg-orange-50 border-2 border-orange-300 shrink-0">🥉</div>;
  return (
    <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
      {rank}
    </div>
  );
}

function DifficultyBadge({ level }: { level: DifficultyLevel }) {
  const cfg = DIFFICULTY_CONFIG[level];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-semibold ${cfg.bg} ${cfg.color} ${cfg.border}`}>
      <Zap className="w-3 h-3" />
      {cfg.label} ×{cfg.multiplier}
    </span>
  );
}

function PointsBreakdown({ rank, difficulty }: { rank: number; difficulty: DifficultyLevel }) {
  const base = getBasePoints(rank);
  const mult = DIFFICULTY_CONFIG[difficulty].multiplier;
  const total = computePoints(rank, difficulty);
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
      <span className="font-medium text-slate-700">{base}</span>
      <span>×</span>
      <span className="font-medium text-slate-700">{mult}</span>
      <span>=</span>
      <span className="font-bold text-indigo-700">{total} pts</span>
    </span>
  );
}

function MiniSparkline({ history }: { history: RankingHistoryRow[] }) {
  if (history.length < 2) return null;
  const points = history.map((h) => h.cumulative_points);
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const w = 60;
  const h = 24;
  const pts = points.map((p, i) => {
    const x = (i / (points.length - 1)) * w;
    const y = h - ((p - min) / range) * (h - 4) - 2;
    return `${x},${y}`;
  }).join(' ');
  const last = points[points.length - 1];
  const prev = points[points.length - 2];
  const color = last >= prev ? '#10b981' : '#ef4444';
  return (
    <svg width={w} height={h} className="shrink-0">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function MedalWinnerCard({ result, medalType, difficulty }: { result: FinalResult; medalType: 'gold' | 'silver' | 'bronze'; difficulty: DifficultyLevel }) {
  const cfg = MEDAL_CONFIG[medalType];
  const computed = computePoints(result.final_rank, difficulty);
  return (
    <div className={`flex-1 min-w-0 rounded-xl border-2 p-3 ${cfg.bg} ${cfg.border}`}>
      <div className="flex items-start gap-2">
        <span className="text-2xl shrink-0">{cfg.icon}</span>
        <div className="min-w-0">
          <p className="font-bold text-slate-800 text-sm truncate">{result.athlete_name}</p>
          <p className="text-xs text-slate-500 truncate">{result.athlete_club ?? '—'}</p>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <span className={`text-xs font-semibold px-1.5 py-0.5 rounded ${cfg.badge}`}>{cfg.label}</span>
            <span className="text-xs font-bold text-indigo-700">{computed} pts</span>
            <RankDelta delta={result.ranking_delta} />
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function KyorugiFinalResultsPage() {
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();
  const mountedRef = useRef(true);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [activeComp, setActiveComp] = useState<Competition | null>(null);
  const [results, setResults] = useState<FinalResult[]>([]);
  const [categoryDifficulties, setCategoryDifficulties] = useState<Record<string, DifficultyLevel>>({});
  const [rankingHistory, setRankingHistory] = useState<RankingHistoryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'categories' | 'clubs' | 'athletes' | 'ranking'>('categories');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [sortClubBy, setSortClubBy] = useState<'rank' | 'gold' | 'points'>('rank');
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [expandedAthletes, setExpandedAthletes] = useState<Set<string>>(new Set());
  const [showPointsInfo, setShowPointsInfo] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, []);

  // ── Fetch competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, date_end, city, status')
        .order('date_start', { ascending: false })
        .limit(50);
      if (data && mountedRef.current) {
        setCompetitions(data as Competition[]);
        const active = data.find((c) => c.status === 'active' || c.status === 'en_cours' || c.status === 'ongoing');
        const first = active ?? data[0];
        if (first) {
          setSelectedComp(first.id);
          setActiveComp(first as Competition);
        }
      }
    };
    fetchComps();
  }, []);

  // ── Fetch category difficulties ─────────────────────────────────────────────
  const fetchCategoryDifficulties = useCallback(async (compId: string) => {
    const { data } = await supabase
      .from('competition_categories')
      .select('name, category_difficulty')
      .eq('competition_id', compId);
    if (data && mountedRef.current) {
      const map: Record<string, DifficultyLevel> = {};
      data.forEach((row: { name: string; category_difficulty: string }) => {
        map[row.name] = (row.category_difficulty as DifficultyLevel) ?? 'standard';
      });
      setCategoryDifficulties(map);
    }
  }, []);

  // ── Fetch results ───────────────────────────────────────────────────────────
  const fetchResults = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('competition_final_results')
      .select('*')
      .eq('competition_id', compId)
      .eq('event_type', 'Kyorugi')
      .order('category_name')
      .order('final_rank');

    if (!mountedRef.current) return;
    if (error) {
      addToast('Erreur lors du chargement des résultats', 'error');
    } else {
      const data_ = (data ?? []) as FinalResult[];
      setResults(data_);
      const cats = [...new Set(data_.map((r) => r.category_name))];
      setExpandedCategories(new Set(cats));
    }
    setLoading(false);
  }, []);

  // ── Fetch ranking history ───────────────────────────────────────────────────
  const fetchRankingHistory = useCallback(async () => {
    setHistoryLoading(true);
    const { data } = await supabase
      .from('federation_ranking_points_history')
      .select('*')
      .order('snapshot_at', { ascending: true });
    if (mountedRef.current) {
      setRankingHistory((data ?? []) as RankingHistoryRow[]);
    }
    setHistoryLoading(false);
  }, []);

  useEffect(() => {
    if (selectedComp) {
      const comp = competitions.find((c) => c.id === selectedComp);
      if (comp) setActiveComp(comp as Competition);
      fetchResults(selectedComp);
      fetchCategoryDifficulties(selectedComp);
    }
  }, [selectedComp, fetchResults, fetchCategoryDifficulties]);

  useEffect(() => {
    fetchRankingHistory();
  }, [fetchRankingHistory]);

  // ── Real-time subscription ──────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedComp) return;
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    const ch = supabase
      .channel(`kyorugi-final-results-${selectedComp}-${Date.now()}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'competition_final_results',
        filter: `competition_id=eq.${selectedComp}`,
      }, () => {
        if (mountedRef.current) fetchResults(selectedComp);
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'federation_ranking_points_history',
      }, () => {
        if (mountedRef.current) fetchRankingHistory();
      })
      .subscribe((status) => {
        if (mountedRef.current) setRealtimeConnected(status === 'SUBSCRIBED');
      });
    channelRef.current = ch;
    return () => {
      supabase.removeChannel(ch);
    };
  }, [selectedComp, fetchResults, fetchRankingHistory]);

  // ── Derived: category groups with difficulty ────────────────────────────────
  const categoryGroups = useMemo<CategoryGroup[]>(() => {
    const map: Record<string, FinalResult[]> = {};
    results.forEach((r) => {
      if (!map[r.category_name]) map[r.category_name] = [];
      map[r.category_name].push(r);
    });
    return Object.entries(map).map(([category_name, res]) => ({
      category_name,
      results: res,
      totalAthletes: res.length,
      goldWinner: res.find((r) => r.medal === 'gold') ?? null,
      silverWinner: res.find((r) => r.medal === 'silver') ?? null,
      bronzeWinner: res.find((r) => r.medal === 'bronze') ?? null,
      difficulty: {
        level: categoryDifficulties[category_name] ?? 'standard',
        multiplier: DIFFICULTY_CONFIG[categoryDifficulties[category_name] ?? 'standard'].multiplier,
      },
    }));
  }, [results, categoryDifficulties]);

  // ── Derived: club summaries ─────────────────────────────────────────────────
  const clubSummaries = useMemo<ClubSummary[]>(() => {
    const map: Record<string, { gold: number; silver: number; bronze: number; points: number; athletes: Set<string> }> = {};
    results.forEach((r) => {
      const club = r.athlete_club ?? 'Club Inconnu';
      if (!map[club]) map[club] = { gold: 0, silver: 0, bronze: 0, points: 0, athletes: new Set() };
      if (r.medal === 'gold') map[club].gold++;
      else if (r.medal === 'silver') map[club].silver++;
      else if (r.medal === 'bronze') map[club].bronze++;
      const diff = categoryDifficulties[r.category_name] ?? 'standard';
      map[club].points += computePoints(r.final_rank, diff);
      map[club].athletes.add(r.athlete_name);
    });
    const list: ClubSummary[] = Object.entries(map).map(([club_name, v]) => ({
      club_name,
      gold: v.gold,
      silver: v.silver,
      bronze: v.bronze,
      total_medals: v.gold + v.silver + v.bronze,
      total_points: v.points,
      athletes: v.athletes.size,
      rank: 0,
    }));
    list.sort((a, b) => {
      if (sortClubBy === 'gold') return b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze;
      if (sortClubBy === 'points') return b.total_points - a.total_points;
      return b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze;
    });
    return list.map((c, i) => ({ ...c, rank: i + 1 }));
  }, [results, sortClubBy, categoryDifficulties]);

  // ── Derived: athlete ranking profiles from history ──────────────────────────
  const athleteRankingProfiles = useMemo<AthleteRankingProfile[]>(() => {
    const map: Record<string, RankingHistoryRow[]> = {};
    rankingHistory.forEach((row) => {
      if (!map[row.athlete_name]) map[row.athlete_name] = [];
      map[row.athlete_name].push(row);
    });

    // Also include athletes from current competition results (even if no history yet)
    results.forEach((r) => {
      if (!map[r.athlete_name]) map[r.athlete_name] = [];
    });

    return Object.entries(map).map(([athlete_name, history]) => {
      const sorted = [...history].sort((a, b) => new Date(a.snapshot_at).getTime() - new Date(b.snapshot_at).getTime());
      const latest = sorted[sorted.length - 1];
      const latestCumulative = latest?.cumulative_points ?? 0;
      const latestRank = latest?.rank_after ?? null;
      const totalDelta = sorted.reduce((s, h) => s + (h.rank_delta ?? 0), 0);
      const bestResult = sorted.reduce<RankingHistoryRow | null>((best, h) => {
        if (!best || h.computed_points > best.computed_points) return h;
        return best;
      }, null);
      const club = latest?.athlete_club ?? results.find((r) => r.athlete_name === athlete_name)?.athlete_club ?? null;
      return {
        athlete_name,
        athlete_club: club,
        history: sorted,
        latestCumulative,
        latestRank,
        totalDelta,
        bestResult,
        competitionCount: new Set(sorted.map((h) => h.competition_id)).size,
      };
    }).sort((a, b) => b.latestCumulative - a.latestCumulative);
  }, [rankingHistory, results]);

  // ── Filtered data ───────────────────────────────────────────────────────────
  const filteredCategories = useMemo(() => {
    if (!searchQuery.trim()) return categoryGroups;
    const q = searchQuery.toLowerCase();
    return categoryGroups
      .map((cat) => ({
        ...cat,
        results: cat.results.filter(
          (r) =>
            r.athlete_name.toLowerCase().includes(q) ||
            (r.athlete_club ?? '').toLowerCase().includes(q) ||
            cat.category_name.toLowerCase().includes(q)
        ),
      }))
      .filter((cat) => cat.results.length > 0);
  }, [categoryGroups, searchQuery]);

  const filteredClubs = useMemo(() => {
    if (!searchQuery.trim()) return clubSummaries;
    const q = searchQuery.toLowerCase();
    return clubSummaries.filter((c) => c.club_name.toLowerCase().includes(q));
  }, [clubSummaries, searchQuery]);

  const filteredAthletes = useMemo(() => {
    const q = searchQuery.toLowerCase();
    const sorted = [...results].sort((a, b) => {
      const pa = computePoints(a.final_rank, categoryDifficulties[a.category_name] ?? 'standard');
      const pb = computePoints(b.final_rank, categoryDifficulties[b.category_name] ?? 'standard');
      return pb - pa;
    });
    if (!q) return sorted;
    return sorted.filter(
      (r) =>
        r.athlete_name.toLowerCase().includes(q) ||
        (r.athlete_club ?? '').toLowerCase().includes(q) ||
        r.category_name.toLowerCase().includes(q)
    );
  }, [results, searchQuery, categoryDifficulties]);

  const filteredRankingProfiles = useMemo(() => {
    if (!searchQuery.trim()) return athleteRankingProfiles;
    const q = searchQuery.toLowerCase();
    return athleteRankingProfiles.filter(
      (p) =>
        p.athlete_name.toLowerCase().includes(q) ||
        (p.athlete_club ?? '').toLowerCase().includes(q)
    );
  }, [athleteRankingProfiles, searchQuery]);

  // ── KPIs ────────────────────────────────────────────────────────────────────
  const kpis = useMemo(() => {
    const totalComputedPoints = results.reduce((s, r) => {
      return s + computePoints(r.final_rank, categoryDifficulties[r.category_name] ?? 'standard');
    }, 0);
    const topImprover = results.reduce((best, r) => (!best || r.ranking_delta > best.ranking_delta) ? r : best, null as FinalResult | null);
    return {
      totalAthletes: results.length,
      totalCategories: categoryGroups.length,
      totalClubs: clubSummaries.length,
      totalGold: results.filter((r) => r.medal === 'gold').length,
      totalSilver: results.filter((r) => r.medal === 'silver').length,
      totalBronze: results.filter((r) => r.medal === 'bronze').length,
      totalPoints: totalComputedPoints,
      topImprover,
    };
  }, [results, categoryGroups, clubSummaries, categoryDifficulties]);

  // ── Export ──────────────────────────────────────────────────────────────────
  const handleExport = () => {
    if (!activeComp) return;
    const lines: string[] = [
      `RÉSULTATS FINAUX KYORUGI — ${activeComp.name}`,
      `Date: ${new Date(activeComp.date_start).toLocaleDateString('fr-FR')}${activeComp.city ? ' — ' + activeComp.city : ''}`,
      '='.repeat(110),
      '',
      'BARÈME POINTS FÉDÉRAUX:',
      '  Or=100 | Argent=70 | Bronze=50 | 4e=35 | 5-8e=20 | 9-16e=10 | 17e+=5',
      '  Multiplicateurs: Local×0.5 | Standard×1.0 | Régional×1.25 | National×1.5 | International×2.0',
      '',
    ];
    filteredCategories.forEach((cat) => {
      const diff = cat.difficulty.level;
      const diffCfg = DIFFICULTY_CONFIG[diff];
      lines.push(`\n── ${cat.category_name} [${diffCfg.label} ×${diffCfg.multiplier}] (${cat.totalAthletes} athlètes) ──`);
      lines.push('Rang'.padEnd(6) + 'Athlète'.padEnd(28) + 'Club'.padEnd(24) + 'Médaille'.padEnd(10) + 'Base'.padEnd(6) + 'Pts Fédéraux'.padEnd(14) + 'Δ Ranking');
      lines.push('-'.repeat(100));
      cat.results.forEach((r) => {
        const medal = r.medal ? MEDAL_CONFIG[r.medal].icon : '  ';
        const base = getBasePoints(r.final_rank);
        const pts = computePoints(r.final_rank, diff);
        const delta = r.ranking_delta > 0 ? `+${r.ranking_delta}` : `${r.ranking_delta}`;
        lines.push(
          String(r.final_rank).padEnd(6) +
          r.athlete_name.padEnd(28) +
          (r.athlete_club ?? '—').padEnd(24) +
          medal.padEnd(10) +
          String(base).padEnd(6) +
          String(pts).padEnd(14) +
          delta
        );
      });
    });
    lines.push('', `\nCLASSEMENT CLUBS (points fédéraux calculés):`);
    lines.push('Rang'.padEnd(6) + 'Club'.padEnd(30) + 'Or'.padEnd(5) + 'Ar'.padEnd(5) + 'Br'.padEnd(5) + 'Total'.padEnd(8) + 'Points Fédéraux');
    lines.push('-'.repeat(70));
    clubSummaries.forEach((c) => {
      lines.push(
        String(c.rank).padEnd(6) + c.club_name.padEnd(30) +
        String(c.gold).padEnd(5) + String(c.silver).padEnd(5) + String(c.bronze).padEnd(5) +
        String(c.total_medals).padEnd(8) + String(c.total_points)
      );
    });
    lines.push(
      '',
      `Généré le ${new Date().toLocaleString('fr-FR')}`,
      'TKD365 pro · Plateforme fédérale'.padStart(Math.floor((100 + 'TKD365 pro · Plateforme fédérale'.length) / 2)),
    );
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kyorugi_resultats_${activeComp.name.replace(/\s+/g, '_')}_${activeComp.date_start}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    addToast('Export téléchargé', 'success');
  };

  const toggleCategory = (cat: string) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const toggleAthleteHistory = (name: string) => {
    setExpandedAthletes((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-red-600 flex items-center justify-center">
                <Swords className="w-4 h-4 text-white" />
              </div>
              <h1 className="text-2xl font-bold text-slate-900">Résultats Finaux Kyorugi</h1>
            </div>
            <p className="text-sm text-slate-500">Points fédéraux par difficulté · Médaillés & clubs · Deltas historiques par athlète</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ${realtimeConnected ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
              <span className={`w-2 h-2 rounded-full ${realtimeConnected ? 'bg-green-500 animate-pulse' : 'bg-slate-400'}`} />
              {realtimeConnected ? 'Temps réel' : 'Hors ligne'}
            </span>
            <button
              onClick={() => selectedComp && fetchResults(selectedComp)}
              className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Actualiser
            </button>
            <button
              onClick={handleExport}
              disabled={results.length === 0}
              className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <Download className="w-4 h-4" />
              Exporter
            </button>
          </div>
        </div>

        {/* ── Points Info Panel ── */}
        {showPointsInfo && (
          <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 mb-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1">
                <p className="text-sm font-semibold text-indigo-800 mb-2">Barème des Points Fédéraux Kyorugi</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs font-semibold text-indigo-700 mb-1">Points de base par rang :</p>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { rank: '🥇 1er', pts: 100 }, { rank: '🥈 2e', pts: 70 },
                        { rank: '🥉 3e', pts: 50 }, { rank: '4e', pts: 35 },
                        { rank: '5-8e', pts: 20 }, { rank: '9-16e', pts: 10 }, { rank: '17e+', pts: 5 },
                      ].map((r) => (
                        <span key={r.rank} className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-indigo-200 rounded text-xs text-indigo-700">
                          <span>{r.rank}</span><span className="font-bold">{r.pts} pts</span>
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-indigo-700 mb-1">Multiplicateurs par difficulté :</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.entries(DIFFICULTY_CONFIG) as [DifficultyLevel, typeof DIFFICULTY_CONFIG[DifficultyLevel]][]).map(([key, cfg]) => (
                        <span key={key} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-semibold ${cfg.bg} ${cfg.color} ${cfg.border}`}>
                          <Zap className="w-3 h-3" />{cfg.label} ×{cfg.multiplier}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <button onClick={() => setShowPointsInfo(false)} className="text-indigo-400 hover:text-indigo-600 text-lg leading-none shrink-0">×</button>
            </div>
          </div>
        )}

        {/* ── Competition Selector ── */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 mb-6">
          <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Compétition</label>
              <div className="relative">
                <select
                  value={selectedComp}
                  onChange={(e) => setSelectedComp(e.target.value)}
                  className="w-full appearance-none pl-3 pr-8 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-400"
                >
                  <option value="">— Sélectionner une compétition —</option>
                  {competitions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({new Date(c.date_start).toLocaleDateString('fr-FR')})
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              </div>
            </div>
            {activeComp && (
              <div className="flex items-center gap-3 text-sm text-slate-600 bg-slate-50 rounded-lg px-3 py-2">
                <Trophy className="w-4 h-4 text-red-500 shrink-0" />
                <div>
                  <p className="font-semibold text-slate-800">{activeComp.name}</p>
                  <p className="text-xs text-slate-500">
                    {new Date(activeComp.date_start).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}
                    {activeComp.city ? ` — ${activeComp.city}` : ''}
                  </p>
                </div>
              </div>
            )}
            <button
              onClick={() => setShowPointsInfo((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-indigo-600 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors shrink-0"
            >
              <Info className="w-3.5 h-3.5" />
              Barème points
            </button>
          </div>
        </div>

        {/* ── KPI Cards ── */}
        {results.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 mb-6">
            {[
              { label: 'Athlètes', value: kpis.totalAthletes, icon: <Users className="w-4 h-4" />, color: 'text-slate-700', bg: 'bg-slate-100' },
              { label: 'Catégories', value: kpis.totalCategories, icon: <Filter className="w-4 h-4" />, color: 'text-blue-700', bg: 'bg-blue-100' },
              { label: 'Clubs', value: kpis.totalClubs, icon: <Award className="w-4 h-4" />, color: 'text-violet-700', bg: 'bg-violet-100' },
              { label: 'Pts Fédéraux', value: kpis.totalPoints, icon: <Star className="w-4 h-4" />, color: 'text-indigo-700', bg: 'bg-indigo-100' },
              { label: 'Or', value: kpis.totalGold, icon: <span className="text-base">🥇</span>, color: 'text-yellow-700', bg: 'bg-yellow-100' },
              { label: 'Argent', value: kpis.totalSilver, icon: <span className="text-base">🥈</span>, color: 'text-slate-600', bg: 'bg-slate-100' },
              { label: 'Bronze', value: kpis.totalBronze, icon: <span className="text-base">🥉</span>, color: 'text-orange-700', bg: 'bg-orange-100' },
              { label: 'Meilleur Δ', value: kpis.topImprover ? `+${kpis.topImprover.ranking_delta}` : '—', icon: <TrendingUp className="w-4 h-4" />, color: 'text-emerald-700', bg: 'bg-emerald-100' },
            ].map((kpi, i) => (
              <div key={i} className="bg-white rounded-xl border border-slate-200 p-3 flex flex-col gap-1">
                <div className={`w-7 h-7 rounded-lg ${kpi.bg} ${kpi.color} flex items-center justify-center`}>{kpi.icon}</div>
                <p className={`text-xl font-bold ${kpi.color}`}>{kpi.value}</p>
                <p className="text-xs text-slate-500">{kpi.label}</p>
              </div>
            ))}
          </div>
        )}

        {/* ── Search & Tabs ── */}
        <div className="bg-white rounded-xl border border-slate-200 mb-4">
          <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-slate-100">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher athlète, club, catégorie…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-400"
              />
            </div>
          </div>
          <div className="flex border-b border-slate-100 overflow-x-auto">
            {([
              { key: 'categories', label: 'Par Catégorie', icon: <Filter className="w-4 h-4" /> },
              { key: 'clubs', label: 'Classement Clubs', icon: <Award className="w-4 h-4" /> },
              { key: 'athletes', label: 'Tous les Athlètes', icon: <Users className="w-4 h-4" /> },
              { key: 'ranking', label: 'Historique Classement', icon: <History className="w-4 h-4" /> },
            ] as const).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === tab.key
                    ? 'border-red-500 text-red-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                {tab.icon}{tab.label}
              </button>
            ))}
          </div>

          {/* ── Loading ── */}
          {loading && (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-8 h-8 text-red-500 animate-spin" />
            </div>
          )}

          {/* ── Empty ── */}
          {!loading && results.length === 0 && selectedComp && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Trophy className="w-12 h-12 text-slate-300 mb-3" />
              <p className="text-slate-500 font-medium">Aucun résultat Kyorugi disponible</p>
              <p className="text-sm text-slate-400 mt-1">Les résultats apparaîtront ici une fois saisis</p>
            </div>
          )}

          {!loading && !selectedComp && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Swords className="w-12 h-12 text-slate-300 mb-3" />
              <p className="text-slate-500 font-medium">Sélectionnez une compétition</p>
            </div>
          )}

          {/* ── TAB: Categories ── */}
          {!loading && results.length > 0 && activeTab === 'categories' && (
            <div className="divide-y divide-slate-100">
              {filteredCategories.length === 0 && (
                <div className="py-10 text-center text-slate-400 text-sm">Aucune catégorie trouvée</div>
              )}
              {filteredCategories.map((cat) => {
                const isExpanded = expandedCategories.has(cat.category_name);
                const diff = cat.difficulty.level;
                return (
                  <div key={cat.category_name}>
                    <button
                      onClick={() => toggleCategory(cat.category_name)}
                      className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-50 transition-colors text-left"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-red-100 flex items-center justify-center">
                          <Swords className="w-4 h-4 text-red-600" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-semibold text-slate-800">{cat.category_name}</p>
                            <DifficultyBadge level={diff} />
                          </div>
                          <p className="text-xs text-slate-500">{cat.totalAthletes} athlète{cat.totalAthletes > 1 ? 's' : ''}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="hidden sm:flex items-center gap-2">
                          {cat.goldWinner && (
                            <span className="text-xs text-slate-600 flex items-center gap-1">
                              🥇 <span className="font-medium">{cat.goldWinner.athlete_name}</span>
                              <span className="text-indigo-600 font-bold">{computePoints(1, diff)} pts</span>
                            </span>
                          )}
                        </div>
                        {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="px-5 pb-5 bg-slate-50/50">
                        {/* Medal winners row */}
                        {(cat.goldWinner || cat.silverWinner || cat.bronzeWinner) && (
                          <div className="flex gap-3 mb-4 flex-wrap">
                            {cat.goldWinner && <MedalWinnerCard result={cat.goldWinner} medalType="gold" difficulty={diff} />}
                            {cat.silverWinner && <MedalWinnerCard result={cat.silverWinner} medalType="silver" difficulty={diff} />}
                            {cat.bronzeWinner && <MedalWinnerCard result={cat.bronzeWinner} medalType="bronze" difficulty={diff} />}
                          </div>
                        )}

                        {/* Full results table */}
                        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200">
                                <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide w-12">Rang</th>
                                <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlète</th>
                                <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Club</th>
                                <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Médaille</th>
                                <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Calcul Points</th>
                                <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Pts Fédéraux</th>
                                <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">Δ Ranking</th>
                                <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Rang Préc. → Nouveau</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {cat.results.map((r) => (
                                <tr key={r.id} className={`hover:bg-slate-50 transition-colors ${r.medal ? MEDAL_CONFIG[r.medal].bg : ''}`}>
                                  <td className="px-4 py-3"><RankBadge rank={r.final_rank} /></td>
                                  <td className="px-4 py-3"><p className="font-semibold text-slate-800">{r.athlete_name}</p></td>
                                  <td className="px-4 py-3 text-slate-600">{r.athlete_club ?? '—'}</td>
                                  <td className="px-4 py-3 text-center">
                                    {r.medal ? (
                                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${MEDAL_CONFIG[r.medal].badge} ${MEDAL_CONFIG[r.medal].border}`}>
                                        {MEDAL_CONFIG[r.medal].icon} {MEDAL_CONFIG[r.medal].label}
                                      </span>
                                    ) : <span className="text-slate-400">—</span>}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <PointsBreakdown rank={r.final_rank} difficulty={diff} />
                                  </td>
                                  <td className="px-4 py-3 text-right font-bold text-indigo-700">{computePoints(r.final_rank, diff)}</td>
                                  <td className="px-4 py-3 text-right"><RankDelta delta={r.ranking_delta} /></td>
                                  <td className="px-4 py-3 text-right text-slate-500 hidden md:table-cell">
                                    {r.previous_rank ?? '—'} → {r.new_rank ?? '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* ── TAB: Clubs ── */}
          {!loading && results.length > 0 && activeTab === 'clubs' && (
            <div className="p-5">
              <div className="flex items-center justify-between mb-4">
                <p className="text-sm font-semibold text-slate-700">{filteredClubs.length} clubs classés</p>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">Trier par:</span>
                  {(['rank', 'gold', 'points'] as const).map((s) => (
                    <button
                      key={s}
                      onClick={() => setSortClubBy(s)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors ${sortClubBy === s ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                    >
                      {s === 'rank' ? 'Classement' : s === 'gold' ? 'Or' : 'Points Fédéraux'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide w-12">Rang</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Club</th>
                      <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">🥇</th>
                      <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">🥈</th>
                      <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">🥉</th>
                      <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Total</th>
                      <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Pts Fédéraux</th>
                      <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Athlètes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredClubs.map((club) => (
                      <tr key={club.club_name} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3"><RankBadge rank={club.rank} /></td>
                        <td className="px-4 py-3"><p className="font-semibold text-slate-800">{club.club_name}</p></td>
                        <td className="px-4 py-3 text-center font-bold text-yellow-700">{club.gold || '—'}</td>
                        <td className="px-4 py-3 text-center font-bold text-slate-600">{club.silver || '—'}</td>
                        <td className="px-4 py-3 text-center font-bold text-orange-700">{club.bronze || '—'}</td>
                        <td className="px-4 py-3 text-center">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">{club.total_medals}</span>
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-indigo-700">{club.total_points}</td>
                        <td className="px-4 py-3 text-right text-slate-500 hidden sm:table-cell">{club.athletes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── TAB: Athletes ── */}
          {!loading && results.length > 0 && activeTab === 'athletes' && (
            <div className="p-5">
              <p className="text-sm font-semibold text-slate-700 mb-4">{filteredAthletes.length} athlètes — triés par points fédéraux calculés</p>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Athlète</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Club</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Catégorie</th>
                      <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Difficulté</th>
                      <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Rang</th>
                      <th className="text-center px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Médaille</th>
                      <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Calcul</th>
                      <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Pts Fédéraux</th>
                      <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Δ Ranking</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAthletes.map((r) => {
                      const diff = categoryDifficulties[r.category_name] ?? 'standard';
                      return (
                        <tr key={r.id} className={`hover:bg-slate-50 transition-colors ${r.medal ? MEDAL_CONFIG[r.medal].bg : ''}`}>
                          <td className="px-4 py-3 font-semibold text-slate-800">{r.athlete_name}</td>
                          <td className="px-4 py-3 text-slate-600">{r.athlete_club ?? '—'}</td>
                          <td className="px-4 py-3 text-slate-500 hidden sm:table-cell">{r.category_name}</td>
                          <td className="px-4 py-3 hidden md:table-cell"><DifficultyBadge level={diff} /></td>
                          <td className="px-4 py-3 text-center"><RankBadge rank={r.final_rank} /></td>
                          <td className="px-4 py-3 text-center">
                            {r.medal ? (
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${MEDAL_CONFIG[r.medal].badge} ${MEDAL_CONFIG[r.medal].border}`}>
                                {MEDAL_CONFIG[r.medal].icon}
                              </span>
                            ) : <span className="text-slate-400">—</span>}
                          </td>
                          <td className="px-4 py-3 text-right"><PointsBreakdown rank={r.final_rank} difficulty={diff} /></td>
                          <td className="px-4 py-3 text-right font-bold text-indigo-700">{computePoints(r.final_rank, diff)}</td>
                          <td className="px-4 py-3 text-right"><RankDelta delta={r.ranking_delta} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── TAB: Ranking History ── */}
          {activeTab === 'ranking' && (
            <div className="p-5">
              {historyLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-7 h-7 text-indigo-500 animate-spin" />
                </div>
              ) : filteredRankingProfiles.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <BarChart2 className="w-12 h-12 text-slate-300 mb-3" />
                  <p className="text-slate-500 font-medium">Aucun historique de classement disponible</p>
                  <p className="text-sm text-slate-400 mt-1">Les données apparaîtront après la publication des résultats via l&apos;API de snapshot</p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-4">
                    <p className="text-sm font-semibold text-slate-700">{filteredRankingProfiles.length} athlètes — classement fédéral cumulé</p>
                    <span className="text-xs text-slate-400 flex items-center gap-1"><History className="w-3.5 h-3.5" /> Toutes compétitions confondues</span>
                  </div>
                  <div className="space-y-2">
                    {filteredRankingProfiles.map((profile, idx) => {
                      const isExpanded = expandedAthletes.has(profile.athlete_name);
                      return (
                        <div key={profile.athlete_name} className="border border-slate-200 rounded-xl overflow-hidden">
                          {/* Athlete header row */}
                          <button
                            onClick={() => toggleAthleteHistory(profile.athlete_name)}
                            className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition-colors text-left"
                          >
                            {/* Rank badge */}
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                              idx === 0 ? 'bg-yellow-100 text-yellow-700 border-2 border-yellow-300' :
                              idx === 1 ? 'bg-slate-100 text-slate-600 border-2 border-slate-300' :
                              idx === 2 ? 'bg-orange-100 text-orange-700 border-2 border-orange-300': 'bg-slate-50 text-slate-500 border border-slate-200'
                            }`}>
                              {idx + 1}
                            </div>

                            {/* Name & club */}
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-slate-800 truncate">{profile.athlete_name}</p>
                              <p className="text-xs text-slate-500 truncate">{profile.athlete_club ?? '—'}</p>
                            </div>

                            {/* Sparkline */}
                            {profile.history.length >= 2 && (
                              <div className="hidden sm:block shrink-0">
                                <MiniSparkline history={profile.history} />
                              </div>
                            )}

                            {/* Stats */}
                            <div className="flex items-center gap-4 shrink-0">
                              <div className="text-right hidden sm:block">
                                <p className="text-xs text-slate-400">Compétitions</p>
                                <p className="text-sm font-semibold text-slate-700">{profile.competitionCount}</p>
                              </div>
                              <div className="text-right">
                                <p className="text-xs text-slate-400">Pts cumulés</p>
                                <p className="text-lg font-bold text-indigo-700">{profile.latestCumulative}</p>
                              </div>
                              <div className="text-right hidden md:block">
                                <p className="text-xs text-slate-400">Δ total</p>
                                <RankDelta delta={profile.totalDelta} />
                              </div>
                              {profile.latestRank !== null && (
                                <div className="text-right hidden md:block">
                                  <p className="text-xs text-slate-400">Rang fédéral</p>
                                  <p className="text-sm font-bold text-slate-700">#{profile.latestRank}</p>
                                </div>
                              )}
                              {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                            </div>
                          </button>

                          {/* Expanded history table */}
                          {isExpanded && (
                            <div className="border-t border-slate-100 bg-slate-50/50 px-4 pb-4 pt-3">
                              {profile.history.length === 0 ? (
                                <p className="text-sm text-slate-400 text-center py-4">Aucun historique enregistré pour cet athlète</p>
                              ) : (
                                <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                                  <table className="w-full text-sm">
                                    <thead>
                                      <tr className="bg-slate-50 border-b border-slate-200">
                                        <th className="text-left px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide">Compétition</th>
                                        <th className="text-left px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden sm:table-cell">Catégorie</th>
                                        <th className="text-left px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden md:table-cell">Difficulté</th>
                                        <th className="text-center px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide">Rang</th>
                                        <th className="text-center px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide">Médaille</th>
                                        <th className="text-right px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide">Calcul</th>
                                        <th className="text-right px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide">Pts gagnés</th>
                                        <th className="text-right px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide">Pts cumulés</th>
                                        <th className="text-right px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide">Δ Rang</th>
                                        <th className="text-right px-3 py-2 text-xs font-semibold text-slate-500 uppercase tracking-wide hidden lg:table-cell">Rang Préc. → Nouveau</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {[...profile.history].reverse().map((h) => (
                                        <tr key={h.id} className="hover:bg-slate-50 transition-colors">
                                          <td className="px-3 py-2.5">
                                            <p className="font-medium text-slate-800 text-xs">{h.competition_name}</p>
                                            {h.competition_date && (
                                              <p className="text-xs text-slate-400">{new Date(h.competition_date).toLocaleDateString('fr-FR')}</p>
                                            )}
                                          </td>
                                          <td className="px-3 py-2.5 text-xs text-slate-500 hidden sm:table-cell">{h.category_name}</td>
                                          <td className="px-3 py-2.5 hidden md:table-cell">
                                            <DifficultyBadge level={(h.category_difficulty as DifficultyLevel) ?? 'standard'} />
                                          </td>
                                          <td className="px-3 py-2.5 text-center">
                                            <span className="text-xs font-bold text-slate-700">#{h.final_rank}</span>
                                          </td>
                                          <td className="px-3 py-2.5 text-center">
                                            {h.medal ? (
                                              <span>{MEDAL_CONFIG[h.medal as 'gold' | 'silver' | 'bronze']?.icon ?? '—'}</span>
                                            ) : <span className="text-slate-400 text-xs">—</span>}
                                          </td>
                                          <td className="px-3 py-2.5 text-right">
                                            <span className="text-xs text-slate-500">
                                              {h.base_points}×{h.difficulty_multiplier}
                                            </span>
                                          </td>
                                          <td className="px-3 py-2.5 text-right font-bold text-indigo-700 text-xs">+{h.computed_points}</td>
                                          <td className="px-3 py-2.5 text-right font-bold text-slate-800 text-xs">{h.cumulative_points}</td>
                                          <td className="px-3 py-2.5 text-right"><RankDelta delta={h.rank_delta} /></td>
                                          <td className="px-3 py-2.5 text-right text-slate-500 text-xs hidden lg:table-cell">
                                            {h.rank_before ?? '—'} → {h.rank_after ?? '—'}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                    <tfoot>
                                      <tr className="bg-indigo-50 border-t-2 border-indigo-200">
                                        <td colSpan={6} className="px-3 py-2 text-xs font-semibold text-indigo-700">Total cumulé</td>
                                        <td className="px-3 py-2 text-right font-bold text-indigo-700 text-sm">
                                          +{profile.history.reduce((s, h) => s + h.computed_points, 0)}
                                        </td>
                                        <td className="px-3 py-2 text-right font-bold text-indigo-800 text-sm">{profile.latestCumulative}</td>
                                        <td className="px-3 py-2 text-right"><RankDelta delta={profile.totalDelta} /></td>
                                        <td className="hidden lg:table-cell" />
                                      </tr>
                                    </tfoot>
                                  </table>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* ── Top Improver Banner ── */}
        {kpis.topImprover && kpis.topImprover.ranking_delta > 0 && (
          <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-emerald-800">
                Meilleure progression — <span className="text-emerald-900">{kpis.topImprover.athlete_name}</span>
              </p>
              <p className="text-xs text-emerald-600">
                {kpis.topImprover.athlete_club ?? '—'} · {kpis.topImprover.category_name} ·
                Rang {kpis.topImprover.previous_rank ?? '?'} → {kpis.topImprover.new_rank ?? '?'} (+{kpis.topImprover.ranking_delta} pts)
              </p>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

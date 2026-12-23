'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Trophy, Search, RefreshCw, Download, ArrowUp, ArrowDown, Minus, CheckCircle2, Loader2, Award, Users, BarChart2, Zap, Layers } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { useStaffGuard } from '@/hooks/useStaffGuard';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  status: string;
}

interface CasseReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  club_name: string;
  gender: string;
  weight_category: string;
  board_difficulty: string;
  board_count: number;
  technique_type: string;
  age_category: string;
  registration_status: string;
}

interface RoundAggregate {
  registration_id: string;
  attempt_number: number;
  round_total: number;
  judges_count: number;
  is_finalized: boolean;
}

interface FinalResult {
  id?: string;
  competition_id: string;
  registration_id: string;
  category_name: string;
  athlete_name: string;
  athlete_club: string;
  gender: string;
  weight_category: string;
  board_difficulty: string;
  board_count: number;
  technique_type: string;
  age_category: string;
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
  published_at?: string | null;
}

type DifficultyLevel = 'local' | 'standard' | 'regional' | 'national' | 'international';

const DIFFICULTY_CONFIG: Record<DifficultyLevel, { label: string; multiplier: number; color: string; bg: string; border: string }> = {
  local:         { label: 'Local',         multiplier: 0.50, color: 'text-slate-600',  bg: 'bg-slate-100',   border: 'border-slate-300' },
  standard:      { label: 'Standard',      multiplier: 1.00, color: 'text-blue-700',   bg: 'bg-blue-50',     border: 'border-blue-200' },
  regional:      { label: 'Régional',      multiplier: 1.25, color: 'text-violet-700', bg: 'bg-violet-50',   border: 'border-violet-200' },
  national:      { label: 'National',      multiplier: 1.50, color: 'text-orange-700', bg: 'bg-orange-50',   border: 'border-orange-200' },
  international: { label: 'International', multiplier: 2.00, color: 'text-red-700',    bg: 'bg-red-50',      border: 'border-red-200' },
};

const BASE_POINTS: Record<number, number> = { 1: 100, 2: 70, 3: 50, 4: 35 };
function getBasePoints(rank: number) { return rank <= 4 ? (BASE_POINTS[rank] ?? 5) : rank <= 8 ? 20 : rank <= 16 ? 10 : 5; }
function computePoints(rank: number, diff: DifficultyLevel) { return Math.round(getBasePoints(rank) * DIFFICULTY_CONFIG[diff].multiplier); }

const MEDAL_CONFIG = {
  gold:   { icon: '🥇', label: 'Or',     bg: 'bg-yellow-50', border: 'border-yellow-300', text: 'text-yellow-700', badge: 'bg-yellow-100 text-yellow-800' },
  silver: { icon: '🥈', label: 'Argent', bg: 'bg-slate-50',  border: 'border-slate-300',  text: 'text-slate-600',  badge: 'bg-slate-100 text-slate-700' },
  bronze: { icon: '🥉', label: 'Bronze', bg: 'bg-orange-50', border: 'border-orange-300', text: 'text-orange-700', badge: 'bg-orange-100 text-orange-800' },
};

const BOARD_DIFFICULTY_LABELS: Record<string, string> = {
  niveau_1: 'Niveau 1',
  niveau_2: 'Niveau 2',
  niveau_3: 'Niveau 3',
  niveau_4: 'Niveau 4',
  niveau_5: 'Niveau 5',
  debutant: 'Débutant',
  intermediaire: 'Intermédiaire',
  avance: 'Avancé',
  expert: 'Expert',
  elite: 'Élite',
};

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <div className="w-9 h-9 rounded-full flex items-center justify-center text-lg bg-yellow-50 border-2 border-yellow-300 shrink-0">🥇</div>;
  if (rank === 2) return <div className="w-9 h-9 rounded-full flex items-center justify-center text-lg bg-slate-50 border-2 border-slate-300 shrink-0">🥈</div>;
  if (rank === 3) return <div className="w-9 h-9 rounded-full flex items-center justify-center text-lg bg-orange-50 border-2 border-orange-300 shrink-0">🥉</div>;
  return <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold bg-slate-100 text-slate-600 border border-slate-200 shrink-0">{rank}</div>;
}

function RankDelta({ delta }: { delta: number }) {
  if (delta === 0) return <span className="flex items-center gap-0.5 text-slate-400 text-xs"><Minus className="w-3 h-3" />—</span>;
  if (delta > 0) return <span className="flex items-center gap-0.5 text-emerald-600 text-xs font-semibold"><ArrowUp className="w-3 h-3" />+{delta}</span>;
  return <span className="flex items-center gap-0.5 text-red-500 text-xs font-semibold"><ArrowDown className="w-3 h-3" />{delta}</span>;
}

interface CategoryGroup {
  category_name: string;
  results: FinalResult[];
  gold: FinalResult | null;
  silver: FinalResult | null;
  bronze: FinalResult | null;
}

interface ClubSummary {
  club_name: string;
  gold: number;
  silver: number;
  bronze: number;
  total_medals: number;
  total_points: number;
  athletes: number;
}

export default function CasseFinalResultsPage() {
  const supabase = createClient();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard(['federation', 'ligue', 'staff', 'admin']);
  const { toasts, addToast, removeToast } = useToast();
  const mountedRef = useRef(true);

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState('');
  const [workflowPhase, setWorkflowPhase] = useState<string | null>(null);
  const [activeComp, setActiveComp] = useState<Competition | null>(null);
  const [registrations, setRegistrations] = useState<CasseReg[]>([]);
  const [aggregates, setAggregates] = useState<RoundAggregate[]>([]);
  const [results, setResults] = useState<FinalResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'categories' | 'clubs' | 'publish'>('categories');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('standard');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());

  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);

  // Fetch competitions
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, comp_type, date_start, status')
        .eq('comp_type', 'Casse')
        .order('date_start', { ascending: false });
      if (data && mountedRef.current) {
        setCompetitions(data);
        const active = data.find(c => c.status === 'active' || c.status === 'en_cours') ?? data[0];
        if (active) { setSelectedComp(active.id); setActiveComp(active); }
      }
    };
    fetchComps();
  }, []);

  const fetchData = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    const [regRes, aggRes, resultRes, workflowRes] = await Promise.all([
      supabase
        .from('casse_registrations')
        .select('id, competition_id, athlete_name, club_name, gender:athlete_gender, weight_category, board_difficulty, board_count, technique_type, age_category, registration_status')
        .eq('competition_id', compId)
        .eq('registration_status', 'approved'),
      supabase
        .from('casse_round_aggregates')
        .select('registration_id, attempt_number:round_number, round_total, judges_count, is_finalized')
        .eq('competition_id', compId),
      supabase
        .from('casse_final_results')
        .select('*')
        .eq('competition_id', compId)
        .order('category_name')
        .order('final_rank'),
      supabase
        .from('competition_workflow_states')
        .select('phase')
        .eq('competition_id', compId)
        .maybeSingle(),
    ]);
    if (mountedRef.current) {
      const readError = regRes.error ?? aggRes.error ?? resultRes.error ?? workflowRes.error;
      if (readError) {
        setWorkflowPhase(null);
        addToast({ type: 'error', message: `Impossible de charger les résultats Casse : ${readError.message}` });
      } else {
        setRegistrations(regRes.data ?? []);
        setAggregates((aggRes.data ?? []) as RoundAggregate[]);
        setResults(resultRes.data ?? []);
        setWorkflowPhase(workflowRes.data?.phase ?? null);
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (selectedComp) {
      setActiveComp(competitions.find(c => c.id === selectedComp) || null);
      fetchData(selectedComp);
    }
  }, [selectedComp]);

  // Compute best attempt score per registration
  const computedScores = useMemo(() => {
    const map: Record<string, { attempt1: number; attempt2: number; attempt3: number; total: number }> = {};
    for (const reg of registrations) {
      const regAggs = aggregates.filter(a => a.registration_id === reg.id);
      const a1 = regAggs.find(a => a.attempt_number === 1)?.round_total ?? 0;
      const a2 = regAggs.find(a => a.attempt_number === 2)?.round_total ?? 0;
      const a3 = regAggs.find(a => a.attempt_number === 3)?.round_total ?? 0;
      // Total = best attempt score (highest single attempt)
      const total = parseFloat(Math.max(a1, a2, a3).toFixed(2));
      map[reg.id] = { attempt1: a1, attempt2: a2, attempt3: a3, total };
    }
    return map;
  }, [registrations, aggregates]);

  // Group registrations by category
  const categoryGroups = useMemo(() => {
    const groups: Record<string, CasseReg[]> = {};
    for (const reg of registrations) {
      const genderLabel = reg.gender === 'F' ? 'Féminin' : 'Masculin';
      const diffLabel = BOARD_DIFFICULTY_LABELS[reg.board_difficulty] ?? reg.board_difficulty;
      const key = `${reg.age_category ?? 'Senior'} ${genderLabel} — ${diffLabel} (${reg.weight_category})`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(reg);
    }
    return groups;
  }, [registrations]);

  // Build ranked results per category
  const rankedCategories = useMemo(() => {
    const cats: CategoryGroup[] = [];
    for (const [catName, regs] of Object.entries(categoryGroups)) {
      const sorted = [...regs].sort((a, b) => (computedScores[b.id]?.total ?? 0) - (computedScores[a.id]?.total ?? 0));
      const toResult = (reg: CasseReg, rank: number): FinalResult => {
        const scores = computedScores[reg.id] ?? { attempt1: 0, attempt2: 0, attempt3: 0, total: 0 };
        const existing = results.find(r => r.registration_id === reg.id);
        const medal = rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : null;
        const pts = computePoints(rank, difficulty);
        return {
          id: existing?.id,
          competition_id: selectedComp,
          registration_id: reg.id,
          category_name: catName,
          athlete_name: reg.athlete_name,
          athlete_club: reg.club_name,
          gender: reg.gender,
          weight_category: reg.weight_category,
          board_difficulty: reg.board_difficulty,
          board_count: reg.board_count,
          technique_type: reg.technique_type,
          age_category: reg.age_category,
          attempt1_score: scores.attempt1 || null,
          attempt2_score: scores.attempt2 || null,
          attempt3_score: scores.attempt3 || null,
          total_score: scores.total,
          final_rank: rank,
          medal,
          ranking_points_awarded: pts,
          ranking_delta: existing?.ranking_delta ?? 0,
          previous_rank: existing?.previous_rank ?? null,
          new_rank: existing?.new_rank ?? null,
          notes: existing?.notes ?? '',
        };
      };
      const ranked = sorted.map((reg, i) => toResult(reg, i + 1));
      cats.push({
        category_name: catName,
        results: ranked,
        gold: ranked.find(r => r.final_rank === 1) ?? null,
        silver: ranked.find(r => r.final_rank === 2) ?? null,
        bronze: ranked.find(r => r.final_rank === 3) ?? null,
      });
    }
    return cats.filter(c => {
      if (!searchQuery) return true;
      return c.category_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.results.some(r => r.athlete_name.toLowerCase().includes(searchQuery.toLowerCase()) || r.athlete_club.toLowerCase().includes(searchQuery.toLowerCase()));
    });
  }, [categoryGroups, computedScores, results, difficulty, selectedComp, searchQuery]);

  const allAttemptsFinalized = useMemo(() => registrations.length > 0 && registrations.every((registration) =>
    [1, 2, 3].every((attemptNumber) => {
      const aggregate = aggregates.find((row) =>
        row.registration_id === registration.id && row.attempt_number === attemptNumber,
      );
      return aggregate?.is_finalized === true
        && aggregate.judges_count >= 3
        && aggregate.judges_count <= 5;
    }),
  ), [registrations, aggregates]);
  const hasTiedResults = useMemo(() => Object.values(categoryGroups).some((registrationsInCategory) => {
    const ranked = [...registrationsInCategory]
      .map((registration) => computedScores[registration.id]?.total ?? 0)
      .sort((left, right) => right - left);
    return ranked.some((score, index) => index > 0
      && Number(score.toFixed(2)) === Number(ranked[index - 1].toFixed(2)));
  }), [categoryGroups, computedScores]);

  // Club medal table
  const clubSummary = useMemo((): ClubSummary[] => {
    const map: Record<string, ClubSummary> = {};
    for (const cat of rankedCategories) {
      for (const r of cat.results) {
        if (!map[r.athlete_club]) map[r.athlete_club] = { club_name: r.athlete_club, gold: 0, silver: 0, bronze: 0, total_medals: 0, total_points: 0, athletes: 0 };
        map[r.athlete_club].athletes++;
        map[r.athlete_club].total_points += r.ranking_points_awarded;
        if (r.medal === 'gold') { map[r.athlete_club].gold++; map[r.athlete_club].total_medals++; }
        if (r.medal === 'silver') { map[r.athlete_club].silver++; map[r.athlete_club].total_medals++; }
        if (r.medal === 'bronze') { map[r.athlete_club].bronze++; map[r.athlete_club].total_medals++; }
      }
    }
    return Object.values(map).sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze);
  }, [rankedCategories]);

  const saveResultsDraft = async () => {
    if (!selectedComp || workflowPhase !== 'results' || !allAttemptsFinalized || hasTiedResults) {
      addToast({
        type: 'error',
        message: workflowPhase !== 'results'
          ? 'La compétition doit être à l’étape Résultats pour enregistrer un brouillon.'
          : hasTiedResults
            ? 'Départagez les égalités avant d’enregistrer le brouillon.'
            : 'Chaque athlète doit avoir trois tentatives finalisées par 3 à 5 juges.',
      });
      return;
    }
    setSaving(true);
    try {
      const payload = rankedCategories.flatMap((category) => category.results.map((result) => ({
        registration_id: result.registration_id,
        category_name: result.category_name,
        athlete_name: result.athlete_name,
        athlete_club: result.athlete_club,
        gender: result.gender,
        weight_category: result.weight_category,
        board_difficulty: result.board_difficulty,
        board_count: result.board_count,
        technique_type: result.technique_type,
        age_category: result.age_category,
        attempt1_score: result.attempt1_score,
        attempt2_score: result.attempt2_score,
        attempt3_score: result.attempt3_score,
        total_score: result.total_score,
        final_rank: result.final_rank,
        medal: result.medal,
        ranking_points_awarded: result.ranking_points_awarded,
        ranking_delta: result.ranking_delta,
        previous_rank: result.previous_rank,
        new_rank: result.new_rank,
        notes: result.notes,
      })));
      const { error } = await supabase.rpc('save_casse_final_results_draft', {
        p_competition_id: selectedComp,
        p_results: payload,
      });
      if (error) throw error;
      addToast({ type: 'success', message: 'Brouillon Casse enregistré. La publication officielle reste à valider dans le contrôle fédéral.' });
      fetchData(selectedComp);
    } catch (err: any) {
      addToast({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const exportCSV = () => {
    const rows = [['Catégorie', 'Rang', 'Athlète', 'Club', 'Genre', 'Poids', 'Difficulté Planches', 'Nb Planches', 'Technique', 'Tentative 1', 'Tentative 2', 'Tentative 3', 'Meilleur Score', 'Médaille', 'Points classement']];
    for (const cat of rankedCategories) {
      for (const r of cat.results) {
        rows.push([
          cat.category_name, String(r.final_rank ?? ''), r.athlete_name, r.athlete_club,
          r.gender === 'F' ? 'Féminin' : 'Masculin', r.weight_category,
          BOARD_DIFFICULTY_LABELS[r.board_difficulty] ?? r.board_difficulty,
          String(r.board_count), r.technique_type,
          String(r.attempt1_score ?? ''), String(r.attempt2_score ?? ''), String(r.attempt3_score ?? ''),
          String(r.total_score), r.medal ?? '', String(r.ranking_points_awarded),
        ]);
      }
    }
    const csv = rows.map(row => row.map(v => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `casse-results-${selectedComp}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const totalAthletes = registrations.length;
  const totalCategories = Object.keys(categoryGroups).length;
  const totalMedals = rankedCategories.reduce((s, c) => s + (c.gold ? 1 : 0) + (c.silver ? 1 : 0) + (c.bronze ? 1 : 0), 0);
  const publishedCount = results.filter((result) => Boolean(result.published_at)).length;

  if (guardLoading || !isAuthorized) {
    return <div className="min-h-screen grid place-items-center bg-slate-50 text-sm text-navy-500">Vérification des accès…</div>;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Header */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/3 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Layers size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Préparation des résultats — Casse</h1>
              </div>
              <p className="text-navy-300 text-sm">Classements Casse avant validation officielle par le directeur</p>
              <p className="text-navy-300/80 text-xs mt-1">
                {workflowPhase === 'results'
                  ? 'Phase Résultats : les brouillons validés peuvent être enregistrés.'
                  : 'L’enregistrement est activé uniquement pendant la phase Résultats.'}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none focus:ring-2 focus:ring-white/30"
              >
                <option value="">Sélectionner compétition...</option>
                {competitions.map(c => <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>)}
              </select>
              <button onClick={() => fetchData(selectedComp)} className="p-2 rounded-xl bg-white/10 border border-white/20 text-white hover:bg-white/20 transition-all">
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
              <button onClick={exportCSV} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all">
                <Download size={14} /> Export CSV
              </button>
              <button
                onClick={saveResultsDraft}
                disabled={saving || workflowPhase !== 'results' || !allAttemptsFinalized || hasTiedResults}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all disabled:opacity-60"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                Enregistrer le brouillon
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">
        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Athlètes approuvés', value: totalAthletes, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-100' },
            { label: 'Catégories', value: totalCategories, icon: BarChart2, color: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-100' },
            { label: 'Médailles attribuées', value: totalMedals, icon: Award, color: 'text-yellow-600', bg: 'bg-yellow-50', border: 'border-yellow-100' },
            { label: 'Résultats déjà publiés', value: publishedCount, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50', border: 'border-green-100' },
          ].map(kpi => (
            <div key={kpi.label} className={`rounded-2xl border ${kpi.border} ${kpi.bg} p-4 flex items-center gap-3`}>
              <div className="p-2.5 rounded-xl bg-white shadow-sm">
                <kpi.icon size={18} className={kpi.color} />
              </div>
              <div>
                <p className="text-2xl font-800 text-navy-800">{kpi.value}</p>
                <p className="text-xs text-navy-500">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Controls */}
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <div className="flex gap-2">
            {(['categories', 'clubs', 'publish'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-4 py-2 rounded-xl text-sm font-600 transition-all ${activeTab === tab ? 'bg-primary-500 text-white' : 'bg-white border border-navy-200 text-navy-600 hover:border-primary-300'}`}
              >
                {tab === 'categories' ? '🏆 Catégories' : tab === 'clubs' ? '🏅 Palmarès Clubs' : '📋 Publication'}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-navy-300" />
              <input
                className="pl-9 pr-4 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-800 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white w-56"
                placeholder="Rechercher..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            </div>
            <select
              value={difficulty}
              onChange={e => setDifficulty(e.target.value as DifficultyLevel)}
              className="px-3 py-2.5 rounded-xl border border-navy-200 text-sm text-navy-700 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
            >
              {Object.entries(DIFFICULTY_CONFIG).map(([k, v]) => (
                <option key={k} value={k}>{v.label} ×{v.multiplier}</option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 size={28} className="animate-spin text-primary-400" />
          </div>
        ) : !selectedComp ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
            <Layers size={40} className="text-navy-200 mx-auto mb-3" />
            <p className="text-navy-500 font-600">Sélectionnez une compétition Casse</p>
          </div>
        ) : activeTab === 'categories' ? (
          /* ── Categories Tab ── */
          <div className="space-y-4">
            {rankedCategories.length === 0 ? (
              <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                <Trophy size={36} className="text-navy-200 mx-auto mb-3" />
                <p className="text-navy-500 font-600">Aucune catégorie avec des scores disponibles</p>
                <p className="text-navy-400 text-sm mt-1">Approuvez des inscriptions et saisissez les scores juges pour voir les résultats</p>
              </div>
            ) : rankedCategories.map(cat => {
              const isExpanded = expandedCategories.has(cat.category_name);
              return (
                <div key={cat.category_name} className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
                  <button
                    onClick={() => setExpandedCategories(prev => { const n = new Set(prev); n.has(cat.category_name) ? n.delete(cat.category_name) : n.add(cat.category_name); return n; })}
                    className="w-full flex items-center justify-between px-6 py-4 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <Layers size={18} className="text-primary-500" />
                      <h3 className="text-base font-700 text-navy-800">{cat.category_name}</h3>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-navy-500">{cat.results.length} athlète(s)</span>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="hidden sm:flex items-center gap-2">
                        {cat.gold && <span className="text-sm">🥇 {cat.gold.athlete_name}</span>}
                        {cat.silver && <span className="text-sm text-navy-400">🥈 {cat.silver.athlete_name}</span>}
                        {cat.bronze && <span className="text-sm text-navy-400">🥉 {cat.bronze.athlete_name}</span>}
                      </div>
                      <span className="text-navy-400 text-sm">{isExpanded ? '▲' : '▼'}</span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-navy-100">
                      {/* Podium Cards */}
                      <div className="flex gap-3 p-4 bg-slate-50/50">
                        {(['gold', 'silver', 'bronze'] as const).map(medal => {
                          const r = cat[medal];
                          if (!r) return null;
                          const mc = MEDAL_CONFIG[medal];
                          return (
                            <div key={medal} className={`flex-1 rounded-xl border-2 p-3 ${mc.bg} ${mc.border}`}>
                              <div className="flex items-start gap-2">
                                <span className="text-2xl shrink-0">{mc.icon}</span>
                                <div className="min-w-0">
                                  <p className="font-700 text-navy-800 text-sm truncate">{r.athlete_name}</p>
                                  <p className="text-xs text-navy-500 truncate">{r.athlete_club}</p>
                                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                                    <span className={`text-xs font-600 px-1.5 py-0.5 rounded ${mc.badge}`}>{mc.label}</span>
                                    <span className="text-xs font-800 text-primary-700">{r.total_score.toFixed(2)} pts</span>
                                    <span className="text-xs text-indigo-600 font-600">+{r.ranking_points_awarded} classement</span>
                                    <RankDelta delta={r.ranking_delta} />
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Full ranking table */}
                      <div className="overflow-x-auto">
                        <table className="w-full">
                          <thead>
                            <tr className="bg-slate-50 border-b border-navy-100">
                              <th className="text-left px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Rang</th>
                              <th className="text-left px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Athlète</th>
                              <th className="text-left px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Club</th>
                              <th className="text-left px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Difficulté</th>
                              <th className="text-left px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Technique</th>
                              <th className="text-right px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Tentative 1</th>
                              <th className="text-right px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Tentative 2</th>
                              <th className="text-right px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Tentative 3</th>
                              <th className="text-right px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Meilleur</th>
                              <th className="text-right px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Pts classement</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-navy-50">
                            {cat.results.map(r => (
                              <tr key={r.registration_id} className="hover:bg-slate-50/50 transition-colors">
                                <td className="px-4 py-3"><RankBadge rank={r.final_rank ?? 0} /></td>
                                <td className="px-4 py-3">
                                  <p className="text-sm font-600 text-navy-800">{r.athlete_name}</p>
                                  <p className="text-xs text-navy-400">{r.gender === 'F' ? 'Féminin' : 'Masculin'} — {r.weight_category}</p>
                                </td>
                                <td className="px-4 py-3 text-sm text-navy-600">{r.athlete_club}</td>
                                <td className="px-4 py-3">
                                  <span className="text-xs px-2 py-0.5 rounded-full bg-primary-50 text-primary-700 border border-primary-200 font-600">
                                    {BOARD_DIFFICULTY_LABELS[r.board_difficulty] ?? r.board_difficulty}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-xs text-navy-500">{r.technique_type || '—'}</td>
                                <td className="px-4 py-3 text-right text-sm text-navy-600">{r.attempt1_score?.toFixed(2) ?? '—'}</td>
                                <td className="px-4 py-3 text-right text-sm text-navy-600">{r.attempt2_score?.toFixed(2) ?? '—'}</td>
                                <td className="px-4 py-3 text-right text-sm text-navy-600">{r.attempt3_score?.toFixed(2) ?? '—'}</td>
                                <td className="px-4 py-3 text-right">
                                  <span className="text-sm font-800 text-navy-800">{r.total_score.toFixed(2)}</span>
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <span className="text-sm font-700 text-indigo-600">+{r.ranking_points_awarded}</span>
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
        ) : activeTab === 'clubs' ? (
          /* ── Club Medal Leaderboard ── */
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-navy-100">
              <h2 className="text-base font-700 text-navy-800">Classement des Médailles par Club</h2>
              <p className="text-xs text-navy-400 mt-0.5">{clubSummary.length} clubs représentés</p>
            </div>
            {clubSummary.length === 0 ? (
              <div className="text-center py-12">
                <Award size={32} className="text-navy-200 mx-auto mb-2" />
                <p className="text-navy-400 text-sm">Aucun résultat disponible</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-slate-50 border-b border-navy-100">
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase">Rang</th>
                      <th className="text-left px-4 py-3 text-xs font-700 text-navy-500 uppercase">Club</th>
                      <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase">🥇 Or</th>
                      <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase">🥈 Argent</th>
                      <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase">🥉 Bronze</th>
                      <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase">Total médailles</th>
                      <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase">Points classement</th>
                      <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase">Athlètes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {clubSummary.map((club, i) => (
                      <tr key={club.club_name} className={`hover:bg-slate-50/50 transition-colors ${i < 3 ? 'bg-yellow-50/20' : ''}`}>
                        <td className="px-4 py-3"><RankBadge rank={i + 1} /></td>
                        <td className="px-4 py-3">
                          <p className="text-sm font-700 text-navy-800">{club.club_name}</p>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="text-sm font-800 text-yellow-600">{club.gold || '—'}</span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="text-sm font-800 text-slate-500">{club.silver || '—'}</span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="text-sm font-800 text-orange-600">{club.bronze || '—'}</span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="text-sm font-700 text-navy-700">{club.total_medals}</span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="text-sm font-800 text-indigo-600">{club.total_points}</span>
                        </td>
                        <td className="px-4 py-3 text-right text-sm text-navy-500">{club.athletes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          /* ── Publish Tab ── */
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-6 space-y-6">
            <div>
              <h2 className="text-base font-700 text-navy-800 mb-1">Préparation des résultats Casse</h2>
              <p className="text-sm text-navy-500">Enregistrez les résultats calculés comme brouillon. La publication officielle reste réservée à la validation signée du directeur.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 bg-slate-50 rounded-xl border border-navy-100">
                <p className="text-2xl font-800 text-navy-800">{rankedCategories.length}</p>
                <p className="text-sm text-navy-500">Catégories préparées</p>
              </div>
              <div className="p-4 bg-slate-50 rounded-xl border border-navy-100">
                <p className="text-2xl font-800 text-navy-800">{rankedCategories.reduce((s, c) => s + c.results.length, 0)}</p>
                <p className="text-sm text-navy-500">Résultats individuels</p>
              </div>
              <div className="p-4 bg-slate-50 rounded-xl border border-navy-100">
                <p className="text-2xl font-800 text-navy-800">{DIFFICULTY_CONFIG[difficulty].label}</p>
                <p className="text-sm text-navy-500">Niveau de difficulté (×{DIFFICULTY_CONFIG[difficulty].multiplier})</p>
              </div>
            </div>

            <div className="p-4 bg-yellow-50 rounded-xl border border-yellow-200">
              <div className="flex items-start gap-2">
                <Zap size={16} className="text-yellow-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-600 text-yellow-800">Avant d’enregistrer le brouillon</p>
                  <ul className="text-xs text-yellow-700 mt-1 space-y-0.5 list-disc list-inside">
                    <li>Vérifiez que tous les scores juges sont saisis et verrouillés par tentative</li>
                    <li>Confirmez le niveau de difficulté de la compétition Casse</li>
                    <li>Le meilleur score de tentative est utilisé comme score total</li>
                    <li>Les égalités doivent être départagées avant l’enregistrement</li>
                    <li>La validation et la publication se font dans le contrôle officiel des résultats</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <button onClick={exportCSV} className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-navy-200 text-navy-600 text-sm font-600 hover:bg-slate-50 transition-all">
                <Download size={14} /> Exporter CSV d'abord
              </button>
              <button
                onClick={saveResultsDraft}
                disabled={saving || workflowPhase !== 'results' || !allAttemptsFinalized || hasTiedResults}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all disabled:opacity-60"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                Enregistrer le brouillon
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

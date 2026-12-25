'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { Star, Trophy, Search, RefreshCw, Download, ArrowUp, ArrowDown, Minus, CheckCircle2, Loader2, Award, Users, BarChart2, Zap } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast, ToastContainer } from '@/components/ui/Toast';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string;
  status: string;
}

interface PoomsaeReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  pair_partner_name: string;
  team_name: string;
  club_name: string;
  registrant_type: string;
  athlete_gender: string;
  belt_grade: string;
  age_category: string;
  poomsae_pattern: string;
  registration_status: string;
}

interface RoundAggregate {
  registration_id: string;
  round_number: number;
  round_total: number;
  is_finalized: boolean;
}

interface PoomsaePairingRound {
  format: string;
  round_number: number;
  athlete1_registration_id: string | null;
  athlete2_registration_id: string | null;
  is_bye: boolean;
  status: string;
  notes: string | null;
}

interface FinalResult {
  id?: string;
  published_at?: string | null;
  competition_id: string;
  registration_id: string;
  category_name: string;
  registrant_type: string;
  athlete_gender: string;
  athlete_name: string;
  athlete_club: string;
  belt_grade: string;
  age_category: string;
  poomsae_pattern: string;
  prelim_score: number | null;
  semifinal_score: number | null;
  final_score: number | null;
  total_score: number;
  deductions_total: number;
  final_rank: number | null;
  medal: 'gold' | 'silver' | 'bronze' | null;
  ranking_points_awarded: number;
  ranking_delta: number;
  previous_rank: number | null;
  new_rank: number | null;
  notes: string;
}

type DifficultyLevel = 'local' | 'standard' | 'regional' | 'national' | 'international';

const DIFFICULTY_CONFIG: Record<DifficultyLevel, { label: string; multiplier: number; color: string; bg: string }> = {
  local:         { label: 'Local',         multiplier: 0.50, color: 'text-slate-600',  bg: 'bg-slate-100' },
  standard:      { label: 'Standard',      multiplier: 1.00, color: 'text-blue-700',   bg: 'bg-blue-50' },
  regional:      { label: 'Régional',      multiplier: 1.25, color: 'text-violet-700', bg: 'bg-violet-50' },
  national:      { label: 'National',      multiplier: 1.50, color: 'text-orange-700', bg: 'bg-orange-50' },
  international: { label: 'International', multiplier: 2.00, color: 'text-red-700',    bg: 'bg-red-50' },
};

const BASE_POINTS: Record<number, number> = { 1: 100, 2: 70, 3: 50, 4: 35 };
function getBasePoints(rank: number) { return rank <= 4 ? (BASE_POINTS[rank] ?? 5) : rank <= 8 ? 20 : rank <= 16 ? 10 : 5; }
function computePoints(rank: number, diff: DifficultyLevel) { return Math.round(getBasePoints(rank) * DIFFICULTY_CONFIG[diff].multiplier); }
function getPoomsaeCategoryName(reg: PoomsaeReg) {
  const normalizedGender = reg.athlete_gender || 'H';
  const gender = normalizedGender === 'F' ? 'Femmes' : normalizedGender === 'H' ? 'Hommes' : 'Mixte';
  const type = reg.registrant_type === 'team' ? 'Équipe' : reg.registrant_type === 'pair' ? 'Paire' : 'Individuel';
  return [reg.age_category || 'Âge non précisé', gender, reg.belt_grade || 'Ceinture non précisée', type].join(' · ');
}

const MEDAL_CONFIG = {
  gold:   { icon: '🥇', label: 'Or',     bg: 'bg-yellow-50', border: 'border-yellow-300', text: 'text-yellow-700' },
  silver: { icon: '🥈', label: 'Argent', bg: 'bg-slate-50',  border: 'border-slate-300',  text: 'text-slate-600' },
  bronze: { icon: '🥉', label: 'Bronze', bg: 'bg-orange-50', border: 'border-orange-300', text: 'text-orange-700' },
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
  tieDetected: boolean;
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

export default function PoomsaeFinalResultsPage() {
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();
  const mountedRef = useRef(true);

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState('');
  const [activeComp, setActiveComp] = useState<Competition | null>(null);
  const [registrations, setRegistrations] = useState<PoomsaeReg[]>([]);
  const [aggregates, setAggregates] = useState<RoundAggregate[]>([]);
  const [pairingRounds, setPairingRounds] = useState<PoomsaePairingRound[]>([]);
  const [results, setResults] = useState<FinalResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dataLoadError, setDataLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'categories' | 'clubs' | 'publish'>('categories');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('standard');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [showPublishModal, setShowPublishModal] = useState(false);

  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);

  // Fetch competitions
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name, comp_type, date_start, status').eq('comp_type', 'Poomsae').order('date_start', { ascending: false });
      if (data && mountedRef.current) {
        setCompetitions(data);
        const active = data.find(c => c.status === 'active' || c.status === 'en_cours') ?? data[0];
        if (active) { setSelectedComp(active.id); setActiveComp(active); }
      }
    };
    fetchComps();
  }, []);

  // Fetch data for selected competition
  const fetchData = useCallback(async (compId: string) => {
    if (!compId) return;
    setLoading(true);
    const [regRes, aggRes, resultRes, pairingRes] = await Promise.all([
      supabase.from('poomsae_registrations').select('id, competition_id, athlete_name, pair_partner_name, team_name, club_name, registrant_type, athlete_gender, belt_grade, age_category, poomsae_pattern, registration_status').eq('competition_id', compId).eq('registration_status', 'approved'),
      supabase.from('poomsae_round_aggregates').select('registration_id, round_number, round_total, is_finalized').eq('competition_id', compId),
      supabase.from('poomsae_final_results').select('*').eq('competition_id', compId).order('category_name').order('final_rank'),
      supabase.from('poomsae_match_pairings').select('format, round_number, athlete1_registration_id, athlete2_registration_id, is_bye, status, notes').eq('competition_id', compId),
    ]);
    if (mountedRef.current) {
      const readError = regRes.error || aggRes.error || resultRes.error || pairingRes.error;
      if (readError) {
        setDataLoadError(readError.message);
        addToast({ type: 'error', message: `Impossible de vérifier les résultats Poomsae : ${readError.message}` });
      } else {
        setDataLoadError(null);
      }
      setRegistrations(regRes.data || []);
      setAggregates(aggRes.data || []);
      setResults(resultRes.data || []);
      setPairingRounds(pairingRes.data || []);
    }
    setLoading(false);
  }, [addToast]);

  useEffect(() => { if (selectedComp) { setActiveComp(competitions.find(c => c.id === selectedComp) || null); fetchData(selectedComp); } }, [selectedComp]);

  // Compute scores per registration from aggregates
  const computedScores = useMemo(() => {
    const map: Record<string, { prelim: number | null; semifinal: number | null; final: number | null; total: number; complete: boolean; missingRounds: number[] }> = {};
    for (const reg of registrations) {
      const expectedRounds = [...new Set(
        pairingRounds
          .filter(pairing => {
            const includesRegistration = pairing.athlete1_registration_id === reg.id || pairing.athlete2_registration_id === reg.id;
            const soloPerformance = pairing.format === 'round_robin' && pairing.is_bye
              && !pairing.athlete2_registration_id
              && pairing.notes === 'Passage individuel sans adversaire';
            return includesRegistration && (!pairing.is_bye || soloPerformance);
          })
          .map(pairing => pairing.round_number),
      )].sort((a, b) => a - b);
      const finalized = aggregates.filter(a => a.registration_id === reg.id && a.is_finalized);
      const missingRounds = expectedRounds.filter(round => !finalized.some(a => a.round_number === round));
      const scoreFor = (round: number) => finalized.find(a => a.round_number === round)?.round_total ?? null;
      const total = expectedRounds.reduce((sum, round) => sum + (scoreFor(round) ?? 0), 0);
      map[reg.id] = {
        prelim: scoreFor(1),
        semifinal: scoreFor(2),
        final: scoreFor(3),
        total: parseFloat(total.toFixed(2)),
        complete: expectedRounds.length > 0 && missingRounds.length === 0,
        missingRounds,
      };
    }
    return map;
  }, [registrations, aggregates, pairingRounds]);

  const incompleteRegistrationCount = useMemo(
    () => registrations.filter(reg => !computedScores[reg.id]?.complete).length,
    [registrations, computedScores],
  );

  // Group registrations by category for ranking
  const categoryGroups = useMemo(() => {
    const groups: Record<string, PoomsaeReg[]> = {};
    for (const reg of registrations) {
      const key = getPoomsaeCategoryName(reg);
      if (!groups[key]) groups[key] = [];
      groups[key].push(reg);
    }
    return groups;
  }, [registrations]);

  // Build ranked results per category
  const rankedCategories = useMemo(() => {
    const cats: CategoryGroup[] = [];
    for (const [catName, regs] of Object.entries(categoryGroups)) {
      const sorted = regs
        .filter(reg => computedScores[reg.id]?.complete)
        .sort((a, b) => (computedScores[b.id]?.total ?? 0) - (computedScores[a.id]?.total ?? 0));
      const tieDetected = sorted.some((reg, index) => index > 0
        && computedScores[reg.id]?.total === computedScores[sorted[index - 1].id]?.total);
      const toResult = (reg: PoomsaeReg, rank: number): FinalResult => {
        const scores = computedScores[reg.id] ?? { prelim: null, semifinal: null, final: null, total: 0, complete: false, missingRounds: [] };
        const existing = results.find(r => r.registration_id === reg.id);
        const medal = rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : null;
        const pts = computePoints(rank, difficulty);
        return {
          id: existing?.id,
          competition_id: selectedComp,
          registration_id: reg.id,
          category_name: catName,
          registrant_type: reg.registrant_type,
          athlete_gender: reg.athlete_gender || 'H',
          athlete_name: reg.registrant_type === 'team'
            ? reg.team_name || reg.athlete_name
            : reg.registrant_type === 'pair'
              ? [reg.athlete_name, reg.pair_partner_name].filter(Boolean).join(' / ')
              : reg.athlete_name,
          athlete_club: reg.club_name,
          belt_grade: reg.belt_grade,
          age_category: reg.age_category,
          poomsae_pattern: reg.poomsae_pattern,
          prelim_score: scores.prelim,
          semifinal_score: scores.semifinal,
          final_score: scores.final,
          total_score: scores.total,
          deductions_total: 0,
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
        tieDetected,
      });
    }
    return cats;
  }, [categoryGroups, computedScores, results, difficulty, selectedComp]);

  const unresolvedTieCategoryCount = rankedCategories.filter(category => category.tieDetected).length;
  const visibleRankedCategories = useMemo(() => {
    if (!searchQuery) return rankedCategories;
    const query = searchQuery.toLowerCase();
    return rankedCategories.filter(category =>
      category.category_name.toLowerCase().includes(query)
      || category.results.some(result =>
        result.athlete_name.toLowerCase().includes(query)
        || result.athlete_club.toLowerCase().includes(query),
      ),
    );
  }, [rankedCategories, searchQuery]);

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

  const prepareResultsDraft = async () => {
    if (!selectedComp) return;
    if (loading) {
      addToast({ type: 'error', message: 'Attendez la fin du chargement des résultats avant de préparer le brouillon.' });
      return;
    }
    if (dataLoadError) {
      addToast({ type: 'error', message: 'Impossible de préparer les résultats tant que toutes les données ne sont pas chargées.' });
      return;
    }
    if (incompleteRegistrationCount > 0 || rankedCategories.length === 0) {
      addToast({ type: 'error', message: 'Impossible de préparer les résultats : chaque inscription approuvée doit avoir toutes ses notes officielles finalisées.' });
      return;
    }
    if (unresolvedTieCategoryCount > 0) {
      addToast({ type: 'error', message: 'Des égalités restent à départager selon le règlement officiel avant de préparer les résultats.' });
      return;
    }
    setSaving(true);
    try {
      for (const cat of rankedCategories) {
        for (const r of cat.results) {
          const payload = {
            competition_id: r.competition_id,
            registration_id: r.registration_id,
            category_name: r.category_name,
            registrant_type: r.registrant_type,
            athlete_name: r.athlete_name,
            athlete_club: r.athlete_club,
            belt_grade: r.belt_grade,
            age_category: r.age_category,
            poomsae_pattern: r.poomsae_pattern,
            prelim_score: r.prelim_score,
            semifinal_score: r.semifinal_score,
            final_score: r.final_score,
            total_score: r.total_score,
            deductions_total: r.deductions_total,
            final_rank: r.final_rank,
            medal: r.medal,
            ranking_points_awarded: r.ranking_points_awarded,
            ranking_delta: r.ranking_delta,
            previous_rank: r.previous_rank,
            new_rank: r.new_rank,
            notes: r.notes,
            published_at: null,
            published_by: null,
          };
          if (r.id) {
            const { error } = await supabase.from('poomsae_final_results').update(payload).eq('id', r.id);
            if (error) throw error;
          } else {
            const { error } = await supabase.from('poomsae_final_results').insert(payload);
            if (error) throw error;
          }
        }
      }
      addToast({ type: 'success', message: 'Brouillon préparé. La publication officielle exige la validation signée du directeur.' });
      setShowPublishModal(false);
      await fetchData(selectedComp);
    } catch (err: any) {
      addToast({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const exportCSV = () => {
    const rows = [['Catégorie', 'Rang', 'Athlète', 'Club', 'Ceinture', 'Forme', 'Préliminaires', 'Demi-finales', 'Finale', 'Total', 'Médaille', 'Points classement']];
    for (const cat of rankedCategories) {
      for (const r of cat.results) {
        rows.push([cat.category_name, String(r.final_rank ?? ''), r.athlete_name, r.athlete_club, r.belt_grade, r.poomsae_pattern, String(r.prelim_score ?? ''), String(r.semifinal_score ?? ''), String(r.final_score ?? ''), String(r.total_score), r.medal ?? '', String(r.ranking_points_awarded)]);
      }
    }
    const csv = rows.map(r => r.map(v => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `poomsae-results-${selectedComp}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const totalAthletes = registrations.length;
  const totalCategories = Object.keys(categoryGroups).length;
  const totalMedals = rankedCategories.reduce((s, c) => s + (c.gold ? 1 : 0) + (c.silver ? 1 : 0) + (c.bronze ? 1 : 0), 0);
  const preparedResultCount = results.length;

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
                  <Trophy size={20} className="text-primary-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Résultats Finaux — Poomsae</h1>
              </div>
              <p className="text-navy-300 text-sm">Agrégation des scores, classements par catégorie, palmarès clubs & publication</p>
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
                onClick={() => setShowPublishModal(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all"
              >
                <CheckCircle2 size={14} /> Préparer le brouillon
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 space-y-6">
        {incompleteRegistrationCount > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <strong>{incompleteRegistrationCount} inscription(s) approuvée(s)</strong> n’ont pas encore toutes leurs notes officielles finalisées.
            Le brouillon restera bloqué jusqu’à la clôture des tours attendus.
          </div>
        )}

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Athlètes approuvés', value: totalAthletes, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-100' },
            { label: 'Catégories', value: totalCategories, icon: BarChart2, color: 'text-purple-600', bg: 'bg-purple-50', border: 'border-purple-100' },
            { label: 'Médailles attribuées', value: totalMedals, icon: Award, color: 'text-yellow-600', bg: 'bg-yellow-50', border: 'border-yellow-100' },
            { label: 'Résultats préparés', value: preparedResultCount, icon: CheckCircle2, color: 'text-green-600', bg: 'bg-green-50', border: 'border-green-100' },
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
              {(Object.entries(DIFFICULTY_CONFIG)).map(([k, v]) => (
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
            <Trophy size={40} className="text-navy-200 mx-auto mb-3" />
            <p className="text-navy-500 font-600">Sélectionnez une compétition Poomsae</p>
          </div>
        ) : activeTab === 'categories' ? (
          /* ── Categories Tab ── */
          <div className="space-y-4">
            {visibleRankedCategories.length === 0 ? (
              <div className="bg-white rounded-2xl border border-navy-100 p-12 text-center">
                <Star size={36} className="text-navy-200 mx-auto mb-3" />
                <p className="text-navy-500 font-600">Aucune catégorie avec des scores disponibles</p>
                <p className="text-navy-400 text-sm mt-1">Approuvez des inscriptions et saisissez les scores juges pour voir les résultats</p>
              </div>
            ) : visibleRankedCategories.map(cat => {
              const isExpanded = expandedCategories.has(cat.category_name);
              return (
                <div key={cat.category_name} className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
                  <button
                    onClick={() => setExpandedCategories(prev => { const n = new Set(prev); n.has(cat.category_name) ? n.delete(cat.category_name) : n.add(cat.category_name); return n; })}
                    className="w-full flex items-center justify-between px-6 py-4 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <Trophy size={18} className="text-primary-500" />
                      <h3 className="text-base font-700 text-navy-800">{cat.category_name}</h3>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-navy-500">{cat.results.length} athlète(s)</span>
                      {cat.tieDetected && <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Égalité à départager</span>}
                    </div>
                    <div className="flex items-center gap-4">
                      {/* Podium preview */}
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
                      {/* Podium */}
                      <div className="flex gap-3 p-4 bg-slate-50/50">
                        {(['gold', 'silver', 'bronze'] as const).map(medal => {
                          const r = cat[medal];
                          if (!r) return null;
                          const mc = MEDAL_CONFIG[medal];
                          return (
                            <div key={medal} className={`flex-1 rounded-xl border-2 p-3 ${mc.bg} ${mc.border}`}>
                              <div className="flex items-start gap-2">
                                <span className="text-2xl">{mc.icon}</span>
                                <div className="min-w-0">
                                  <p className="font-700 text-navy-800 text-sm truncate">{r.athlete_name}</p>
                                  <p className="text-xs text-navy-500 truncate">{r.athlete_club}</p>
                                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                                    <span className={`text-xs font-600 ${mc.text}`}>{mc.label}</span>
                                    <span className="text-xs font-800 text-primary-700">{r.total_score.toFixed(2)} pts</span>
                                    <span className="text-xs text-indigo-600 font-600">+{r.ranking_points_awarded} classement</span>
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
                              <th className="text-left px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Forme</th>
                              <th className="text-right px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Prélim.</th>
                              <th className="text-right px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Demi-F.</th>
                              <th className="text-right px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Finale</th>
                              <th className="text-right px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Total</th>
                              <th className="text-right px-4 py-2.5 text-xs font-700 text-navy-500 uppercase">Pts classement</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-navy-50">
                            {cat.results.map(r => (
                              <tr key={r.registration_id} className="hover:bg-slate-50/50 transition-colors">
                                <td className="px-4 py-3">
                                  <RankBadge rank={r.final_rank ?? 0} />
                                </td>
                                <td className="px-4 py-3">
                                  <p className="text-sm font-600 text-navy-800">{r.athlete_name}</p>
                                  <p className="text-xs text-navy-400">{r.belt_grade}</p>
                                </td>
                                <td className="px-4 py-3 text-sm text-navy-600">{r.athlete_club}</td>
                                <td className="px-4 py-3 text-xs text-navy-500">{r.poomsae_pattern || '—'}</td>
                                <td className="px-4 py-3 text-right text-sm text-navy-600">{r.prelim_score?.toFixed(2) ?? '—'}</td>
                                <td className="px-4 py-3 text-right text-sm text-navy-600">{r.semifinal_score?.toFixed(2) ?? '—'}</td>
                                <td className="px-4 py-3 text-right text-sm text-navy-600">{r.final_score?.toFixed(2) ?? '—'}</td>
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
          /* ── Club Leaderboard ── */
          <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-navy-100">
              <h2 className="text-base font-700 text-navy-800">Palmarès par Club</h2>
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
                      <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase">🥇</th>
                      <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase">🥈</th>
                      <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase">🥉</th>
                      <th className="text-center px-4 py-3 text-xs font-700 text-navy-500 uppercase">Total médailles</th>
                      <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase">Points classement</th>
                      <th className="text-right px-4 py-3 text-xs font-700 text-navy-500 uppercase">Athlètes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {clubSummary.map((club, i) => (
                      <tr key={club.club_name} className={`hover:bg-slate-50/50 transition-colors ${i < 3 ? 'bg-yellow-50/20' : ''}`}>
                        <td className="px-4 py-3">
                          <RankBadge rank={i + 1} />
                        </td>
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
              <h2 className="text-base font-700 text-navy-800 mb-1">Publication des résultats officiels</h2>
              <p className="text-sm text-navy-500">Préparez les classements, médailles et points. Cette action enregistre uniquement un brouillon; la publication officielle passe par la validation signée du directeur.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 bg-slate-50 rounded-xl border border-navy-100">
                <p className="text-2xl font-800 text-navy-800">{rankedCategories.length}</p>
                <p className="text-sm text-navy-500">Catégories à publier</p>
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
                  <p className="text-sm font-600 text-yellow-800">Avant de préparer le brouillon</p>
                  <ul className="text-xs text-yellow-700 mt-1 space-y-0.5 list-disc list-inside">
                    <li>Chaque juge doit être officiellement affecté au tatami</li>
                    <li>Tous les tours attendus doivent avoir toutes les notes du jury officiel de 5 ou 7 juges finalisées</li>
                    <li>Les égalités doivent être départagées selon le règlement officiel</li>
                    <li>Confirmez le niveau de difficulté de la compétition</li>
                    <li>La publication définitive reste réservée au cycle signé par le directeur</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <button onClick={exportCSV} className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-navy-200 text-navy-600 text-sm font-600 hover:bg-slate-50 transition-all">
                <Download size={14} /> Exporter CSV d'abord
              </button>
              <button
                onClick={prepareResultsDraft}
                disabled={loading || saving || Boolean(dataLoadError) || rankedCategories.length === 0 || incompleteRegistrationCount > 0 || unresolvedTieCategoryCount > 0}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-500 text-white text-sm font-600 hover:bg-primary-600 transition-all disabled:opacity-60"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                Enregistrer le brouillon des résultats
              </button>
            </div>
            {unresolvedTieCategoryCount > 0 && (
              <p className="text-sm text-amber-800 text-right">
                {unresolvedTieCategoryCount} catégorie(s) avec égalité : le brouillon reste bloqué tant qu’un départage officiel n’est pas effectué.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

'use client';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import TopBar from '@/components/TopBar';
import { Swords, Star, Radio, RefreshCw, Wifi, WifiOff, CheckCircle2, ChevronDown, Activity, Eye,  } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'all';

interface Competition {
  id: string;
  name: string;
  status: string;
  date_start: string | null;
  location?: string;
}

interface KyorugiMatch {
  id: string;
  competition_id: string;
  weight_category: string;
  age_category: string;
  gender: string;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string;
  athlete2_name: string;
  athlete2_club: string;
  score_athlete1: string;
  score_athlete2: string;
  winner_name: string;
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
  tatami: string;
  time_slot: string | null;
  notes: string;
}

interface PoomsaeScore {
  id: string;
  registration_id: string;
  round_number: number;
  judge_number: number;
  score_accuracy: number;
  score_presentation: number;
  technique_quality: number;
  deductions: number;
  is_locked: boolean;
  updated_at: string;
}

interface PoomsaeReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  club_name: string;
  belt_grade: string;
  age_category: string;
  poomsae_pattern: string;
  registration_status: string;
  total_score?: number;
  rank?: number;
}

interface CategoryGroup {
  key: string;
  label: string;
  discipline: 'kyorugi' | 'poomsae';
  matches?: KyorugiMatch[];
  athletes?: PoomsaeReg[];
  liveCount: number;
  completedCount: number;
  totalCount: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const KYORUGI_STATUS: Record<string, { label: string; cls: string; dot: string }> = {
  pending:     { label: 'En attente', cls: 'bg-slate-100 text-slate-600 border-slate-200',     dot: 'bg-slate-400' },
  in_progress: { label: 'En cours',   cls: 'bg-orange-100 text-orange-700 border-orange-200',  dot: 'bg-orange-500 animate-pulse' },
  completed:   { label: 'Terminé',    cls: 'bg-emerald-100 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  cancelled:   { label: 'Annulé',     cls: 'bg-red-100 text-red-500 border-red-200',           dot: 'bg-red-400' },
};

const ROUND_LABELS: Record<number, string> = { 1: 'Préliminaires', 2: 'Demi-finales', 3: 'Finale' };

// ─── Live Pulse Banner ────────────────────────────────────────────────────────

function LivePulseBanner({ liveCount }: { liveCount: number }) {
  if (liveCount === 0) return null;
  return (
    <div className="bg-gradient-to-r from-orange-600 to-red-600 text-white px-4 py-2.5 flex items-center gap-3">
      <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse shrink-0" />
      <span className="text-sm font-700 uppercase tracking-widest">
        {liveCount} match{liveCount > 1 ? 's' : ''} en direct
      </span>
      <Radio size={14} className="ml-auto opacity-70" />
    </div>
  );
}

// ─── Kyorugi Match Row ────────────────────────────────────────────────────────

function KyorugiMatchRow({ match }: { match: KyorugiMatch }) {
  const cfg = KYORUGI_STATUS[match.status] ?? KYORUGI_STATUS.pending;
  const pts1 = parseInt(match.score_athlete1 || '0', 10);
  const pts2 = parseInt(match.score_athlete2 || '0', 10);
  const isLive = match.status === 'in_progress';
  const isDone = match.status === 'completed';

  return (
    <div className={`rounded-xl border transition-all duration-300 overflow-hidden ${
      isLive
        ? 'border-orange-300 bg-orange-50 shadow-md shadow-orange-100 ring-1 ring-orange-200'
        : isDone
        ? 'border-emerald-200 bg-white' :'border-slate-200 bg-white'
    }`}>
      {/* Header */}
      <div className={`px-3 py-2 flex items-center justify-between border-b ${
        isLive ? 'bg-orange-100 border-orange-200' : isDone ? 'bg-emerald-50 border-emerald-100' : 'bg-slate-50 border-slate-100'
      }`}>
        <div className="flex items-center gap-2">
          <span className="text-xs font-600 text-slate-500">Match #{match.match_number}</span>
          {match.tatami && (
            <span className="text-xs text-slate-400">· Tatami {match.tatami}</span>
          )}
        </div>
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-700 border ${cfg.cls}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
          {cfg.label}
        </span>
      </div>

      {/* Score area */}
      <div className="p-3">
        <div className="flex items-center gap-2">
          {/* Athlete 1 */}
          <div className={`flex-1 flex flex-col items-start gap-0.5 ${
            isDone && match.winner_name === match.athlete1_name ? 'opacity-100' : isDone ? 'opacity-50' : ''
          }`}>
            <span className="text-sm font-700 text-slate-800 leading-tight truncate max-w-full">
              {match.athlete1_name || 'Athlète 1'}
              {isDone && match.winner_name === match.athlete1_name && (
                <span className="ml-1 text-amber-500">🏆</span>
              )}
            </span>
            <span className="text-xs text-slate-400 font-500 truncate">{match.athlete1_club}</span>
          </div>

          {/* Scores */}
          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-2xl font-800 w-10 text-center ${
              isLive ? 'text-orange-700' : isDone && pts1 > pts2 ? 'text-emerald-600' : 'text-slate-700'
            }`}>{pts1}</span>
            <span className="text-sm font-700 text-slate-300">—</span>
            <span className={`text-2xl font-800 w-10 text-center ${
              isLive ? 'text-orange-700' : isDone && pts2 > pts1 ? 'text-emerald-600' : 'text-slate-700'
            }`}>{pts2}</span>
          </div>

          {/* Athlete 2 */}
          <div className={`flex-1 flex flex-col items-end gap-0.5 ${
            isDone && match.winner_name === match.athlete2_name ? 'opacity-100' : isDone ? 'opacity-50' : ''
          }`}>
            <span className="text-sm font-700 text-slate-800 leading-tight truncate max-w-full text-right">
              {isDone && match.winner_name === match.athlete2_name && (
                <span className="mr-1 text-amber-500">🏆</span>
              )}
              {match.athlete2_name || 'Athlète 2'}
            </span>
            <span className="text-xs text-slate-400 font-500 truncate">{match.athlete2_club}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Poomsae Athlete Row ──────────────────────────────────────────────────────

function PoomsaeAthleteRow({ athlete, rank }: { athlete: PoomsaeReg; rank: number }) {
  const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : null;
  const score = athlete.total_score ?? 0;

  return (
    <div className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-all ${
      rank <= 3 ? 'border-amber-200 bg-amber-50' : 'border-slate-100 bg-white'
    }`}>
      <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0">
        {medal ? (
          <span className="text-lg">{medal}</span>
        ) : (
          <span className="text-sm font-700 text-slate-400">{rank}</span>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-700 text-slate-800 truncate">{athlete.athlete_name}</p>
        <p className="text-xs text-slate-400 font-500 truncate">{athlete.club_name} · {athlete.belt_grade}</p>
      </div>
      <div className="text-right shrink-0">
        <p className={`text-lg font-800 ${score > 0 ? 'text-slate-800' : 'text-slate-300'}`}>
          {score > 0 ? score.toFixed(2) : '—'}
        </p>
        <p className="text-xs text-slate-400">{athlete.age_category}</p>
      </div>
    </div>
  );
}

// ─── Category Card ────────────────────────────────────────────────────────────

function CategoryCard({ group }: { group: CategoryGroup }) {
  const [expanded, setExpanded] = useState(group.liveCount > 0);
  const hasLive = group.liveCount > 0;

  return (
    <div className={`rounded-2xl border overflow-hidden transition-all duration-300 ${
      hasLive ? 'border-orange-300 shadow-lg shadow-orange-100' : 'border-slate-200 shadow-sm'
    }`}>
      {/* Category header */}
      <button
        onClick={() => setExpanded(e => !e)}
        className={`w-full px-4 py-3 flex items-center justify-between transition-colors ${
          hasLive ? 'bg-orange-50 hover:bg-orange-100' : 'bg-slate-50 hover:bg-slate-100'
        }`}
      >
        <div className="flex items-center gap-3">
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
            group.discipline === 'kyorugi' ? hasLive ?'bg-orange-500 text-white': 'bg-slate-200 text-slate-600' : hasLive ?'bg-purple-500 text-white' : 'bg-purple-100 text-purple-600'
          }`}>
            {group.discipline === 'kyorugi' ? <Swords size={14} /> : <Star size={14} />}
          </div>
          <div className="text-left">
            <p className={`text-sm font-700 ${hasLive ? 'text-orange-800' : 'text-slate-700'}`}>
              {group.label}
            </p>
            <p className="text-xs text-slate-400 font-500">
              {group.completedCount}/{group.totalCount} terminés
              {hasLive && ` · ${group.liveCount} en direct`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {hasLive && (
            <span className="flex items-center gap-1 px-2 py-1 rounded-full bg-orange-500 text-white text-xs font-700">
              <Radio size={10} />
              Live
            </span>
          )}
          {group.completedCount === group.totalCount && group.totalCount > 0 && (
            <span className="flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-700">
              <CheckCircle2 size={10} />
              Terminé
            </span>
          )}
          <ChevronDown
            size={16}
            className={`text-slate-400 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {/* Progress bar */}
      {group.totalCount > 0 && (
        <div className="h-1 bg-slate-100">
          <div
            className={`h-full transition-all duration-700 ${
              group.completedCount === group.totalCount ? 'bg-emerald-400' : 'bg-orange-400'
            }`}
            style={{ width: `${Math.round((group.completedCount / group.totalCount) * 100)}%` }}
          />
        </div>
      )}

      {/* Content */}
      {expanded && (
        <div className="p-3 space-y-2 bg-white">
          {group.discipline === 'kyorugi' && group.matches && (
            <>
              {/* Live first */}
              {group.matches.filter(m => m.status === 'in_progress').map(m => (
                <KyorugiMatchRow key={m.id} match={m} />
              ))}
              {group.matches.filter(m => m.status === 'pending').map(m => (
                <KyorugiMatchRow key={m.id} match={m} />
              ))}
              {group.matches.filter(m => m.status === 'completed').map(m => (
                <KyorugiMatchRow key={m.id} match={m} />
              ))}
              {group.matches.filter(m => m.status === 'cancelled').map(m => (
                <KyorugiMatchRow key={m.id} match={m} />
              ))}
            </>
          )}
          {group.discipline === 'poomsae' && group.athletes && (
            <div className="space-y-1.5">
              {group.athletes.map((a, i) => (
                <PoomsaeAthleteRow key={a.id} athlete={a} rank={i + 1} />
              ))}
              {group.athletes.length === 0 && (
                <p className="text-center text-sm text-slate-400 py-4">Aucun athlète dans cette catégorie</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AthleteCoachLiveScoresPage() {
  const { profile } = useAuth();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');
  const [discipline, setDiscipline] = useState<Discipline>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [kyorugiMatches, setKyorugiMatches] = useState<KyorugiMatch[]>([]);
  const [poomsaeRegs, setPoomsaeRegs] = useState<PoomsaeReg[]>([]);
  const [poomsaeScores, setPoomsaeScores] = useState<PoomsaeScore[]>([]);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Load competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    async function loadComps() {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, status, date_start, location')
        .in('status', ['active', 'ongoing', 'published', 'in_progress', 'registration_open', 'registration_closed', 'draw_done', 'bracket_approved', 'tatami_assigned', 'scoring'])
        .order('date_start', { ascending: false })
        .limit(20);
      if (data && data.length > 0) {
        setCompetitions(data);
        setSelectedComp(data[0].id);
      } else {
        // fallback: load any recent competitions
        const { data: all } = await supabase
          .from('competitions')
          .select('id, name, status, date_start, location')
          .order('date_start', { ascending: false })
          .limit(10);
        if (all && all.length > 0) {
          setCompetitions(all);
          setSelectedComp(all[0].id);
        }
      }
    }
    loadComps();
  }, []);

  // ── Load match data ────────────────────────────────────────────────────────
  const loadData = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    try {
      const [kyorugiRes, poomsaeRegRes, poomsaeScoreRes] = await Promise.all([
        supabase
          .from('kyorugi_match_pairings')
          .select('*')
          .eq('competition_id', selectedComp)
          .order('round_number', { ascending: true })
          .order('match_number', { ascending: true }),
        supabase
          .from('athlete_competition_entries')
          .select('id, competition_id, athlete_name, club_name, belt_grade, age_category, poomsae_pattern, registration_status')
          .eq('competition_id', selectedComp)
          .in('registration_status', ['approved', 'confirmed']),
        supabase
          .from('poomsae_judge_scores')
          .select('id, registration_id, round_number, judge_number, score_accuracy, score_presentation, technique_quality, deductions, is_locked, updated_at')
          .order('updated_at', { ascending: false }),
      ]);

      if (kyorugiRes.data) setKyorugiMatches(kyorugiRes.data);
      if (poomsaeRegRes.data) {
        // Compute totals from scores
        const regs = poomsaeRegRes.data as PoomsaeReg[];
        const scores = (poomsaeScoreRes.data ?? []) as PoomsaeScore[];
        const enriched = regs.map(r => {
          const myScores = scores.filter(s => s.registration_id === r.id);
          const total = myScores.reduce((sum, s) => sum + (s.score_accuracy || 0) + (s.score_presentation || 0) + (s.technique_quality || 0) - (s.deductions || 0), 0);
          return { ...r, total_score: total };
        });
        setPoomsaeRegs(enriched);
        setPoomsaeScores(scores);
      }
      setLastUpdate(new Date());
    } finally {
      setLoading(false);
    }
  }, [selectedComp]);

  useEffect(() => {
    if (selectedComp) loadData();
  }, [selectedComp, loadData]);

  // ── Realtime subscription ──────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedComp) return;

    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
    }

    const channel = supabase
      .channel(`live-scores-${selectedComp}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'kyorugi_match_pairings',
        filter: `competition_id=eq.${selectedComp}`,
      }, () => {
        setConnected(true);
        loadData();
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'poomsae_judge_scores',
      }, () => {
        setConnected(true);
        loadData();
      })
      .subscribe(status => {
        setConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [selectedComp, loadData]);

  // ── Build category groups ──────────────────────────────────────────────────
  const categoryGroups: CategoryGroup[] = React.useMemo(() => {
    const groups: CategoryGroup[] = [];

    // Kyorugi groups
    if (discipline !== 'poomsae') {
      const kyorugiMap = new Map<string, KyorugiMatch[]>();
      kyorugiMatches.forEach(m => {
        const key = `${m.weight_category}|${m.age_category}|${m.gender}`;
        if (!kyorugiMap.has(key)) kyorugiMap.set(key, []);
        kyorugiMap.get(key)!.push(m);
      });
      kyorugiMap.forEach((matches, key) => {
        const [weight, age, gender] = key.split('|');
        const label = `${weight} · ${age} · ${gender === 'H' ? 'Hommes' : gender === 'F' ? 'Femmes' : 'Mixte'}`;
        if (categoryFilter && !label.toLowerCase().includes(categoryFilter.toLowerCase())) return;
        groups.push({
          key: `kyorugi-${key}`,
          label,
          discipline: 'kyorugi',
          matches,
          liveCount: matches.filter(m => m.status === 'in_progress').length,
          completedCount: matches.filter(m => m.status === 'completed').length,
          totalCount: matches.length,
        });
      });
    }

    // Poomsae groups
    if (discipline !== 'kyorugi') {
      const poomsaeMap = new Map<string, PoomsaeReg[]>();
      poomsaeRegs.forEach(r => {
        const key = `${r.belt_grade}|${r.age_category}`;
        if (!poomsaeMap.has(key)) poomsaeMap.set(key, []);
        poomsaeMap.get(key)!.push(r);
      });
      poomsaeMap.forEach((athletes, key) => {
        const [belt, age] = key.split('|');
        const label = `Poomsae · ${belt} · ${age}`;
        if (categoryFilter && !label.toLowerCase().includes(categoryFilter.toLowerCase())) return;
        const sorted = [...athletes].sort((a, b) => (b.total_score ?? 0) - (a.total_score ?? 0));
        groups.push({
          key: `poomsae-${key}`,
          label,
          discipline: 'poomsae',
          athletes: sorted,
          liveCount: 0,
          completedCount: sorted.filter(a => (a.total_score ?? 0) > 0).length,
          totalCount: sorted.length,
        });
      });
    }

    // Sort: live first, then by label
    return groups.sort((a, b) => b.liveCount - a.liveCount || a.label.localeCompare(b.label));
  }, [kyorugiMatches, poomsaeRegs, discipline, categoryFilter]);

  const totalLive = kyorugiMatches.filter(m => m.status === 'in_progress').length;
  const totalDone = kyorugiMatches.filter(m => m.status === 'completed').length;
  const totalMatches = kyorugiMatches.length;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <LivePulseBanner liveCount={totalLive} />

      <div className="max-w-4xl mx-auto px-4 py-6 space-y-5">

        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-800 text-slate-900 leading-tight">
              Scores en Direct
            </h1>
            <p className="text-sm text-slate-500 font-500 mt-0.5">
              Résultats temps réel par catégorie — lecture seule
            </p>
          </div>
          <div className="flex items-center gap-2">
            {connected ? (
              <span className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-700">
                <Wifi size={12} />
                Connecté
              </span>
            ) : (
              <span className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-red-100 text-red-600 text-xs font-700">
                <WifiOff size={12} />
                Déconnecté
              </span>
            )}
            <button
              onClick={loadData}
              disabled={loading}
              className="p-2 rounded-xl bg-white border border-slate-200 text-slate-500 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* KPI strip */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { icon: <Radio size={16} />, label: 'En direct', value: totalLive, color: 'orange' },
            { icon: <CheckCircle2 size={16} />, label: 'Terminés', value: totalDone, color: 'emerald' },
            { icon: <Activity size={16} />, label: 'Total matchs', value: totalMatches, color: 'slate' },
          ].map(kpi => (
            <div key={kpi.label} className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center gap-3">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                kpi.color === 'orange' ? 'bg-orange-100 text-orange-600' :
                kpi.color === 'emerald'? 'bg-emerald-100 text-emerald-600' : 'bg-slate-100 text-slate-500'
              }`}>
                {kpi.icon}
              </div>
              <div>
                <p className="text-xl font-800 text-slate-800">{kpi.value}</p>
                <p className="text-xs text-slate-400 font-500">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          {/* Competition selector */}
          <div>
            <label className="block text-xs font-700 text-slate-500 uppercase tracking-wide mb-1.5">
              Compétition
            </label>
            <div className="relative">
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="w-full appearance-none bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-600 text-slate-700 pr-8 focus:outline-none focus:ring-2 focus:ring-orange-300"
              >
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
                {competitions.length === 0 && (
                  <option value="">Aucune compétition disponible</option>
                )}
              </select>
              <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>

          <div className="flex gap-3">
            {/* Discipline filter */}
            <div className="flex-1">
              <label className="block text-xs font-700 text-slate-500 uppercase tracking-wide mb-1.5">
                Discipline
              </label>
              <div className="flex gap-1.5">
                {([['all', 'Toutes'], ['kyorugi', 'Kyorugi'], ['poomsae', 'Poomsae']] as [Discipline, string][]).map(([val, lbl]) => (
                  <button
                    key={val}
                    onClick={() => setDiscipline(val)}
                    className={`flex-1 py-2 rounded-xl text-xs font-700 transition-colors ${
                      discipline === val
                        ? 'bg-orange-500 text-white' :'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* Category search */}
            <div className="flex-1">
              <label className="block text-xs font-700 text-slate-500 uppercase tracking-wide mb-1.5">
                Filtrer catégorie
              </label>
              <input
                type="text"
                value={categoryFilter}
                onChange={e => setCategoryFilter(e.target.value)}
                placeholder="Poids, âge, ceinture…"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-300"
              />
            </div>
          </div>
        </div>

        {/* Last update */}
        {lastUpdate && (
          <p className="text-xs text-slate-400 font-500 text-right">
            Dernière mise à jour : {lastUpdate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </p>
        )}

        {/* Category groups */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <div className="w-10 h-10 rounded-full border-2 border-orange-500 border-t-transparent animate-spin" />
            <p className="text-sm text-slate-400 font-600">Chargement des scores…</p>
          </div>
        ) : categoryGroups.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
            <Eye size={32} className="text-slate-300 mx-auto mb-3" />
            <p className="text-base font-700 text-slate-500">Aucun match trouvé</p>
            <p className="text-sm text-slate-400 mt-1">
              {selectedComp ? 'Aucun match disponible pour cette compétition et ces filtres.' : 'Sélectionnez une compétition.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {categoryGroups.map(group => (
              <CategoryCard key={group.key} group={group} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

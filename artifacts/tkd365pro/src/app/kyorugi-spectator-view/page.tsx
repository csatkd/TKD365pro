'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from '@/lib/next-compat/link';
import { Swords, Trophy, RefreshCw, Play, CheckCircle2, Clock, Eye, ChevronRight, Zap, BarChart2, Radio, Filter, Star, Target, Activity } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import Icon from '../../components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  status: string;
  date_start: string;
  location?: string;
}

interface KyorugiCategory {
  id: string;
  name: string;
  gender: string;
  age_group: string;
  weight_min: number;
  weight_max: number;
}

interface KyorugiMatch {
  id: string;
  competition_id: string;
  category_id: string | null;
  round_name: string;
  match_number: number;
  tatami: number;
  scheduled_time: string | null;
  red_name: string;
  red_club: string;
  red_score: number;
  red_penalties: number;
  blue_name: string;
  blue_club: string;
  blue_score: number;
  blue_penalties: number;
  winner_side: string | null;
  win_method: string;
  match_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
}

// ─── Constants ────────────────────────────────────────────────────────────────

const ROUND_ORDER = ['Poules', 'Quarts de finale', 'Demi-finales', 'Petite finale', 'Finale'];

const statusConfig = {
  scheduled:   { label: 'Planifié',  badge: 'bg-slate-100 text-slate-600 border-slate-200',   dot: 'bg-slate-400' },
  in_progress: { label: 'En cours',  badge: 'bg-orange-100 text-orange-700 border-orange-200', dot: 'bg-orange-500 animate-pulse' },
  completed:   { label: 'Terminé',   badge: 'bg-emerald-100 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  cancelled:   { label: 'Annulé',    badge: 'bg-red-100 text-red-500 border-red-200',          dot: 'bg-red-400' },
};

// ─── Live Score Ticker ────────────────────────────────────────────────────────

function LiveScoreTicker({ liveMatches }: { liveMatches: KyorugiMatch[] }) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (liveMatches.length <= 1) return;
    const t = setInterval(() => setIdx(i => (i + 1) % liveMatches.length), 4000);
    return () => clearInterval(t);
  }, [liveMatches.length]);

  if (liveMatches.length === 0) return null;
  const m = liveMatches[idx];

  return (
    <div className="bg-orange-600 text-white px-4 py-2 flex items-center gap-3 overflow-hidden">
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
        <span className="text-xs font-700 uppercase tracking-widest">Live</span>
        {liveMatches.length > 1 && (
          <span className="text-xs opacity-70 font-500">{idx + 1}/{liveMatches.length}</span>
        )}
      </div>
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <span className="text-xs font-600 opacity-80 shrink-0">T{m.tatami} · {m.round_name}</span>
        <span className="text-sm font-700 truncate">{m.red_name || 'Rouge'}</span>
        <span className="flex items-center gap-1 shrink-0">
          <span className="font-800 text-lg text-red-200">{m.red_score}</span>
          <span className="text-xs opacity-60 font-500">vs</span>
          <span className="font-800 text-lg text-blue-200">{m.blue_score}</span>
        </span>
        <span className="text-sm font-700 truncate">{m.blue_name || 'Bleu'}</span>
      </div>
    </div>
  );
}

// ─── Tatami Card ──────────────────────────────────────────────────────────────

function TatamiCard({ tatamiNum, matches }: { tatamiNum: number; matches: KyorugiMatch[] }) {
  const liveMatch = matches.find(m => m.match_status === 'in_progress');
  const nextMatch = matches.find(m => m.match_status === 'scheduled');
  const doneCount = matches.filter(m => m.match_status === 'completed').length;

  return (
    <div className={`bg-white rounded-2xl border overflow-hidden transition-all duration-300 ${
      liveMatch ? 'border-orange-300 shadow-lg shadow-orange-100 ring-1 ring-orange-200' : 'border-slate-200 shadow-sm'
    }`}>
      {/* Tatami header */}
      <div className={`px-4 py-3 flex items-center justify-between border-b ${
        liveMatch ? 'bg-orange-50 border-orange-100' : 'bg-slate-50 border-slate-100'
      }`}>
        <div className="flex items-center gap-2">
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-800 text-sm ${
            liveMatch ? 'bg-orange-500 text-white' : 'bg-slate-200 text-slate-600'
          }`}>
            {tatamiNum}
          </div>
          <div>
            <p className={`text-sm font-700 ${liveMatch ? 'text-orange-800' : 'text-slate-700'}`}>
              Tatami {tatamiNum}
            </p>
            <p className="text-xs text-slate-400 font-500">{doneCount}/{matches.length} terminés</p>
          </div>
        </div>
        {liveMatch && (
          <span className="flex items-center gap-1 px-2 py-1 rounded-full bg-orange-500 text-white text-xs font-700">
            <Radio size={10} />
            En direct
          </span>
        )}
      </div>

      <div className="p-4 space-y-3">
        {/* Live match */}
        {liveMatch && (
          <div className="rounded-xl border border-orange-200 bg-orange-50 overflow-hidden">
            <div className="px-3 py-1.5 bg-orange-100 border-b border-orange-200">
              <span className="text-xs font-700 text-orange-700">#{liveMatch.match_number} · {liveMatch.round_name}</span>
            </div>
            <div className="p-3 space-y-2">
              <AthleteScoreRow
                name={liveMatch.red_name}
                club={liveMatch.red_club}
                score={liveMatch.red_score}
                penalties={liveMatch.red_penalties}
                color="red"
                isWinner={liveMatch.winner_side === 'red'}
              />
              <div className="flex items-center gap-2">
                <div className="flex-1 h-px bg-orange-200" />
                <span className="text-xs font-700 text-orange-500">VS</span>
                <div className="flex-1 h-px bg-orange-200" />
              </div>
              <AthleteScoreRow
                name={liveMatch.blue_name}
                club={liveMatch.blue_club}
                score={liveMatch.blue_score}
                penalties={liveMatch.blue_penalties}
                color="blue"
                isWinner={liveMatch.winner_side === 'blue'}
              />
            </div>
          </div>
        )}

        {/* Next match */}
        {nextMatch && !liveMatch && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-600 text-slate-400 mb-2 flex items-center gap-1">
              <Clock size={10} />
              Prochain match — #{nextMatch.match_number}
            </p>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-700 text-slate-700 truncate">{nextMatch.red_name || 'À déterminer'}</span>
              <span className="text-xs font-700 text-slate-400 shrink-0">vs</span>
              <span className="text-sm font-700 text-slate-700 truncate text-right">{nextMatch.blue_name || 'À déterminer'}</span>
            </div>
            <p className="text-xs text-slate-400 mt-1">{nextMatch.round_name}</p>
          </div>
        )}

        {!liveMatch && !nextMatch && (
          <div className="text-center py-4">
            <CheckCircle2 size={20} className="text-emerald-400 mx-auto mb-1" />
            <p className="text-xs text-slate-400 font-600">Tous les matchs terminés</p>
          </div>
        )}

        {/* Progress bar */}
        {matches.length > 0 && (
          <div className="space-y-1">
            <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-500 transition-all duration-700"
                style={{ width: `${Math.round((doneCount / matches.length) * 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Athlete Score Row ────────────────────────────────────────────────────────

function AthleteScoreRow({
  name, club, score, penalties, color, isWinner
}: {
  name: string; club: string; score: number; penalties: number;
  color: 'red' | 'blue'; isWinner: boolean;
}) {
  const colorMap = {
    red: { dot: 'bg-red-500', name: isWinner ? 'text-red-700 font-800' : 'text-slate-700 font-700', score: isWinner ? 'text-red-600' : 'text-slate-700', pen: 'text-red-400' },
    blue: { dot: 'bg-blue-500', name: isWinner ? 'text-blue-700 font-800' : 'text-slate-700 font-700', score: isWinner ? 'text-blue-600' : 'text-slate-700', pen: 'text-blue-400' },
  };
  const c = colorMap[color];

  return (
    <div className={`flex items-center justify-between gap-2 ${isWinner ? 'opacity-100' : 'opacity-80'}`}>
      <div className="flex items-center gap-2 min-w-0">
        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${c.dot}`} />
        <div className="min-w-0">
          <p className={`text-sm truncate ${c.name}`}>{name || <span className="italic text-slate-400 font-500 text-xs">À déterminer</span>}</p>
          {club && <p className="text-xs text-slate-400 truncate">{club}</p>}
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {penalties > 0 && <span className={`text-xs font-600 ${c.pen}`}>-{penalties}G</span>}
        <span className={`font-800 text-xl ${c.score}`}>{score}</span>
        {isWinner && <Trophy size={12} className="text-yellow-500" />}
      </div>
    </div>
  );
}

// ─── Bracket Match Card ───────────────────────────────────────────────────────

function BracketMatchCard({ match }: { match: KyorugiMatch }) {
  const sc = statusConfig[match.match_status] ?? statusConfig.scheduled;
  const redWon = match.winner_side === 'red';
  const blueWon = match.winner_side === 'blue';
  const isLive = match.match_status === 'in_progress';
  const isDone = match.match_status === 'completed';

  return (
    <div className={`bg-white rounded-xl border overflow-hidden transition-all duration-200 ${
      isLive ? 'border-orange-300 shadow-md shadow-orange-100 ring-1 ring-orange-200' :
      isDone ? 'border-emerald-200' : 'border-slate-200'
    }`}>
      <div className={`flex items-center justify-between px-3 py-1.5 border-b ${
        isLive ? 'bg-orange-50 border-orange-100' : isDone ? 'bg-emerald-50 border-emerald-100' : 'bg-slate-50 border-slate-100'
      }`}>
        <div className="flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
          <span className={`text-xs font-700 ${isLive ? 'text-orange-700' : isDone ? 'text-emerald-700' : 'text-slate-500'}`}>{sc.label}</span>
          {match.tatami > 0 && <span className="text-xs text-slate-400">· T{match.tatami}</span>}
        </div>
        <span className="text-xs text-slate-400 font-500">#{match.match_number}</span>
      </div>

      <div className={`flex items-center justify-between px-3 py-2.5 border-b border-slate-50 ${redWon ? 'bg-red-50' : ''}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
          <div className="min-w-0">
            <p className={`text-sm font-700 truncate ${redWon ? 'text-red-700' : 'text-slate-800'}`}>
              {match.red_name || <span className="text-slate-300 italic text-xs font-500">À déterminer</span>}
            </p>
            {match.red_club && <p className="text-xs text-slate-400 truncate">{match.red_club}</p>}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {match.red_penalties > 0 && <span className="text-xs text-red-400 font-600">-{match.red_penalties}G</span>}
          <span className={`font-800 text-xl ${redWon ? 'text-red-600' : 'text-slate-700'}`}>{match.red_score}</span>
          {redWon && <Trophy size={12} className="text-yellow-500" />}
        </div>
      </div>

      <div className={`flex items-center justify-between px-3 py-2.5 ${blueWon ? 'bg-blue-50' : ''}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
          <div className="min-w-0">
            <p className={`text-sm font-700 truncate ${blueWon ? 'text-blue-700' : 'text-slate-800'}`}>
              {match.blue_name || <span className="text-slate-300 italic text-xs font-500">À déterminer</span>}
            </p>
            {match.blue_club && <p className="text-xs text-slate-400 truncate">{match.blue_club}</p>}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {match.blue_penalties > 0 && <span className="text-xs text-blue-400 font-600">-{match.blue_penalties}G</span>}
          <span className={`font-800 text-xl ${blueWon ? 'text-blue-600' : 'text-slate-700'}`}>{match.blue_score}</span>
          {blueWon && <Trophy size={12} className="text-yellow-500" />}
        </div>
      </div>

      {match.win_method && isDone && (
        <div className="px-3 py-1.5 bg-emerald-50 border-t border-emerald-100">
          <span className="text-xs text-emerald-600 font-600">{match.win_method}</span>
        </div>
      )}
    </div>
  );
}

// ─── Podium ───────────────────────────────────────────────────────────────────

function PodiumDisplay({ finaleMatch, petiteFinaleMatch }: { finaleMatch: KyorugiMatch; petiteFinaleMatch?: KyorugiMatch }) {
  const gold = finaleMatch.winner_side === 'red'
    ? { name: finaleMatch.red_name, club: finaleMatch.red_club }
    : { name: finaleMatch.blue_name, club: finaleMatch.blue_club };
  const silver = finaleMatch.winner_side === 'red'
    ? { name: finaleMatch.blue_name, club: finaleMatch.blue_club }
    : { name: finaleMatch.red_name, club: finaleMatch.red_club };
  const bronze = petiteFinaleMatch
    ? petiteFinaleMatch.winner_side === 'red'
      ? { name: petiteFinaleMatch.red_name, club: petiteFinaleMatch.red_club }
      : { name: petiteFinaleMatch.blue_name, club: petiteFinaleMatch.blue_club }
    : null;

  return (
    <div className="bg-gradient-to-br from-amber-50 via-yellow-50 to-orange-50 rounded-2xl border border-yellow-200 p-5">
      <div className="flex items-center gap-2 mb-4">
        <Star size={16} className="text-yellow-500 fill-yellow-500" />
        <h3 className="font-800 text-slate-800 text-sm">Podium Final</h3>
      </div>
      <div className="flex items-end justify-center gap-3">
        <div className="flex flex-col items-center gap-2 flex-1">
          <span className="text-2xl">🥈</span>
          <div className="text-center">
            <p className="font-700 text-slate-800 text-xs truncate max-w-[90px]">{silver.name || '—'}</p>
            <p className="text-xs text-slate-400 truncate max-w-[90px]">{silver.club}</p>
          </div>
          <div className="w-full h-14 bg-slate-200 rounded-t-xl flex items-center justify-center">
            <span className="font-800 text-slate-500 text-lg">2</span>
          </div>
        </div>
        <div className="flex flex-col items-center gap-2 flex-1">
          <span className="text-3xl">🥇</span>
          <div className="text-center">
            <p className="font-700 text-slate-800 text-xs truncate max-w-[90px]">{gold.name || '—'}</p>
            <p className="text-xs text-slate-400 truncate max-w-[90px]">{gold.club}</p>
          </div>
          <div className="w-full h-20 bg-yellow-300 rounded-t-xl flex items-center justify-center">
            <span className="font-800 text-yellow-700 text-xl">1</span>
          </div>
        </div>
        {bronze ? (
          <div className="flex flex-col items-center gap-2 flex-1">
            <span className="text-2xl">🥉</span>
            <div className="text-center">
              <p className="font-700 text-slate-800 text-xs truncate max-w-[90px]">{bronze.name || '—'}</p>
              <p className="text-xs text-slate-400 truncate max-w-[90px]">{bronze.club}</p>
            </div>
            <div className="w-full h-9 bg-orange-200 rounded-t-xl flex items-center justify-center">
              <span className="font-800 text-orange-600 text-base">3</span>
            </div>
          </div>
        ) : <div className="flex-1" />}
      </div>
    </div>
  );
}

// ─── View Modes ───────────────────────────────────────────────────────────────

type ViewMode = 'bracket' | 'tatami' | 'live';

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function KyorugiSpectatorViewPage() {
  const supabase = createClient();
  const lastUpdatedRef = useRef<Date | null>(null);

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [categories, setCategories] = useState<KyorugiCategory[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<KyorugiCategory | null>(null);
  const [matches, setMatches] = useState<KyorugiMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('bracket');
  const [roundFilter, setRoundFilter] = useState<string>('all');
  const [lastUpdatedDisplay, setLastUpdatedDisplay] = useState<string>('');
  const [realtimePulse, setRealtimePulse] = useState(false);

  // ── Fetch competitions ─────────────────────────────────────────────────────
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, status, date_start, location')
        .eq('comp_type', 'Kyorugi')
        .order('date_start', { ascending: false });
      if (data) {
        setCompetitions(data);
        if (data.length > 0) setSelectedComp(data[0]);
      }
    };
    fetchComps();
  }, []);

  // ── Fetch categories + matches ─────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    const [catRes, matchRes] = await Promise.all([
      supabase.from('kyorugi_categories').select('*').eq('competition_id', selectedComp.id).order('weight_min'),
      supabase.from('kyorugi_matches').select('*').eq('competition_id', selectedComp.id).order('match_number'),
    ]);
    if (catRes.data) {
      setCategories(catRes.data);
      if (catRes.data.length > 0 && !selectedCategory) setSelectedCategory(catRes.data[0]);
    }
    if (matchRes.data) setMatches(matchRes.data);
    lastUpdatedRef.current = new Date();
    setLastUpdatedDisplay(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Real-time subscription ─────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedComp) return;
    const ch = supabase
      .channel(`spectator-kyorugi-${selectedComp.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyorugi_matches', filter: `competition_id=eq.${selectedComp.id}` }, () => {
        setRealtimePulse(true);
        fetchData();
        setTimeout(() => setRealtimePulse(false), 2000);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [selectedComp, fetchData]);

  // ── Derived data ───────────────────────────────────────────────────────────
  const categoryMatches = matches.filter(m => !selectedCategory || m.category_id === selectedCategory.id);
  const liveMatches = categoryMatches.filter(m => m.match_status === 'in_progress');
  const allLiveMatches = matches.filter(m => m.match_status === 'in_progress');
  const completedMatches = categoryMatches.filter(m => m.match_status === 'completed').length;
  const totalMatches = categoryMatches.length;
  const progressPct = totalMatches > 0 ? Math.round((completedMatches / totalMatches) * 100) : 0;

  const rounds = ROUND_ORDER.filter(r => categoryMatches.some(m => m.round_name === r));
  const matchesByRound = rounds.reduce<Record<string, KyorugiMatch[]>>((acc, r) => {
    acc[r] = categoryMatches.filter(m => m.round_name === r);
    return acc;
  }, {});

  const filteredMatches = roundFilter === 'all' ? categoryMatches : categoryMatches.filter(m => m.round_name === roundFilter);

  const finaleMatch = categoryMatches.find(m => m.round_name === 'Finale' && m.match_status === 'completed');
  const petiteFinaleMatch = categoryMatches.find(m => m.round_name === 'Petite finale' && m.match_status === 'completed');

  const tatamiNumbers = [...new Set(matches.filter(m => m.tatami > 0).map(m => m.tatami))].sort((a, b) => a - b);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* ── Live Ticker ── */}
      <LiveScoreTicker liveMatches={allLiveMatches} />

      {/* ── Public Nav ── */}
      <nav className="sticky top-0 z-50 bg-white/95 backdrop-blur-sm border-b border-slate-200 shadow-sm">
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="flex items-center gap-2 shrink-0">
              <img src="/assets/images/tkd365-pro_logo-1787957938428.jpg" alt="Logo TKD365 pro" className="h-8 w-auto" />
              <span className="font-700 text-slate-700 text-sm hidden sm:block">TKD365 pro</span>
            </Link>
            <ChevronRight size={14} className="text-slate-300 hidden sm:block shrink-0" />
            <span className="text-sm font-600 text-slate-600 hidden sm:block truncate">Vue Spectateurs — Kyorugi</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {realtimePulse && (
              <span className="flex items-center gap-1 px-2 py-1 rounded-full bg-orange-100 text-orange-600 text-xs font-700">
                <Zap size={10} />
                Mise à jour
              </span>
            )}
            <Link
              href="/kyorugi-bracket-public"
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-600 hover:bg-slate-50 transition-all"
            >
              <Swords size={12} />
              Vue Bracket
            </Link>
            <Link
              href="/sign-up-login-screen"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-600 text-white text-xs font-600 hover:bg-primary-700 transition-all"
            >
              Connexion
              <ChevronRight size={12} />
            </Link>
          </div>
        </div>
      </nav>

      {/* ── Hero Header ── */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/3 w-80 h-80 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-64 h-64 bg-orange-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 py-8 lg:py-10">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-5">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-primary-500/20 border border-primary-500/30">
                  <Eye size={20} className="text-primary-300" />
                </div>
                <div>
                  <h1 className="text-2xl lg:text-3xl font-800 text-white">Vue Spectateurs — Kyorugi</h1>
                  <p className="text-slate-400 text-sm mt-0.5">
                    Suivi en temps réel · Lecture seule
                    {lastUpdatedDisplay && (
                      <span className="ml-2 opacity-70">· {lastUpdatedDisplay}</span>
                    )}
                  </p>
                </div>
              </div>
              {allLiveMatches.length > 0 && (
                <div className="flex items-center gap-2 mt-3">
                  <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-orange-500/20 border border-orange-400/30 text-orange-300 text-xs font-700">
                    <span className="w-2 h-2 rounded-full bg-orange-400 animate-pulse" />
                    {allLiveMatches.length} match{allLiveMatches.length > 1 ? 's' : ''} en cours
                  </span>
                </div>
              )}
            </div>

            {/* Competition selector + controls */}
            <div className="flex flex-col gap-2 sm:items-end">
              <select
                value={selectedComp?.id || ''}
                onChange={e => {
                  const comp = competitions.find(c => c.id === e.target.value) || null;
                  setSelectedComp(comp);
                  setSelectedCategory(null);
                  setRoundFilter('all');
                }}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none focus:ring-2 focus:ring-white/30 min-w-[220px]"
              >
                <option value="">Sélectionner une compétition…</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id} className="text-slate-800 bg-white">{c.name}</option>
                ))}
              </select>
              <div className="flex items-center gap-2">
                {/* View mode toggle */}
                <div className="flex items-center gap-1 bg-white/10 rounded-xl p-1 border border-white/20">
                  {([
                    { mode: 'bracket' as ViewMode, icon: Swords, label: 'Bracket' },
                    { mode: 'tatami' as ViewMode, icon: Target, label: 'Tatamis' },
                    { mode: 'live' as ViewMode, icon: Activity, label: 'Live' },
                  ] as const).map(({ mode, icon: Icon, label }) => (
                    <button
                      key={mode}
                      onClick={() => setViewMode(mode)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-700 transition-all ${
                        viewMode === mode ? 'bg-white text-slate-800' : 'text-white/70 hover:text-white'
                      }`}
                    >
                      <Icon size={12} />
                      <span className="hidden sm:inline">{label}</span>
                    </button>
                  ))}
                </div>
                <button
                  onClick={fetchData}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all"
                  title="Actualiser"
                >
                  <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Main Content ── */}
      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 py-6 lg:py-8">
        {!selectedComp ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center shadow-sm">
            <Swords size={48} className="text-slate-200 mx-auto mb-4" />
            <p className="text-slate-500 font-700 text-lg mb-1">Sélectionnez une compétition</p>
            <p className="text-slate-400 text-sm">Choisissez une compétition Kyorugi pour suivre les matchs en direct</p>
          </div>
        ) : (
          <>
            {/* ── KPI Strip ── */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
              {[
                { label: 'Total matchs', value: totalMatches, icon: Swords, color: 'bg-slate-50 text-slate-700 border-slate-200' },
                { label: 'En cours', value: liveMatches.length, icon: Radio, color: liveMatches.length > 0 ? 'bg-orange-50 text-orange-700 border-orange-200' : 'bg-slate-50 text-slate-500 border-slate-200' },
                { label: 'Terminés', value: completedMatches, icon: CheckCircle2, color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                { label: 'Progression', value: `${progressPct}%`, icon: BarChart2, color: 'bg-primary-50 text-primary-700 border-primary-200' },
              ].map(kpi => {
                const KpiIcon = kpi.icon;
                return (
                  <div key={kpi.label} className={`rounded-2xl p-4 border ${kpi.color}`}>
                    <div className="flex items-center gap-2 mb-1">
                      <KpiIcon size={14} />
                      <span className="text-xs font-600">{kpi.label}</span>
                    </div>
                    <p className="text-2xl font-800">{kpi.value}</p>
                  </div>
                );
              })}
            </div>

            {/* ── Progress bar ── */}
            {totalMatches > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-6 shadow-sm">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-700 text-slate-700">Progression — {selectedCategory?.name || 'Toutes catégories'}</p>
                  <span className="text-sm font-800 text-primary-600">{progressPct}%</span>
                </div>
                <div className="h-3 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-primary-500 to-primary-600 transition-all duration-700"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <p className="text-xs text-slate-400 mt-1.5">{completedMatches} / {totalMatches} matchs terminés</p>
              </div>
            )}

            <div className="flex flex-col lg:flex-row gap-6">
              {/* ── Left Sidebar ── */}
              <div className="lg:w-64 xl:w-72 shrink-0 space-y-4">
                {/* Category filter */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-slate-100 flex items-center gap-2">
                    <Filter size={13} className="text-slate-400" />
                    <p className="text-sm font-700 text-slate-800">Catégories</p>
                  </div>
                  <div className="p-2">
                    {categories.length === 0 && !loading && (
                      <p className="text-xs text-slate-400 text-center py-4">Aucune catégorie</p>
                    )}
                    {categories.map(cat => {
                      const catMatches = matches.filter(m => m.category_id === cat.id);
                      const catDone = catMatches.filter(m => m.match_status === 'completed').length;
                      const catLive = catMatches.filter(m => m.match_status === 'in_progress').length;
                      return (
                        <button
                          key={cat.id}
                          onClick={() => { setSelectedCategory(cat); setRoundFilter('all'); }}
                          className={`w-full text-left px-3 py-3 rounded-xl transition-all mb-1 ${
                            selectedCategory?.id === cat.id
                              ? 'bg-primary-50 border border-primary-200' :'hover:bg-slate-50 border border-transparent'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <p className={`text-sm font-700 truncate ${selectedCategory?.id === cat.id ? 'text-primary-700' : 'text-slate-800'}`}>
                              {cat.name}
                            </p>
                            <div className="flex items-center gap-1 shrink-0">
                              {catLive > 0 && <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />}
                              <span className={`px-1.5 py-0.5 rounded-full text-xs font-600 ${
                                cat.gender === 'H' ? 'bg-blue-100 text-blue-700' :
                                cat.gender === 'F' ? 'bg-pink-100 text-pink-700' : 'bg-purple-100 text-purple-700'
                              }`}>{cat.gender}</span>
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-xs text-slate-400">
                            <span>{cat.weight_min}–{cat.weight_max === 999 ? '+' : cat.weight_max}kg</span>
                            {catMatches.length > 0 && <span className="font-600">{catDone}/{catMatches.length}</span>}
                          </div>
                          {catMatches.length > 0 && (
                            <div className="mt-1.5 h-1 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-primary-500 transition-all duration-500"
                                style={{ width: `${Math.round((catDone / catMatches.length) * 100)}%` }}
                              />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Podium */}
                {finaleMatch && (
                  <PodiumDisplay finaleMatch={finaleMatch} petiteFinaleMatch={petiteFinaleMatch} />
                )}

                {/* Live indicator */}
                {allLiveMatches.length > 0 && (
                  <div className="bg-orange-50 rounded-2xl border border-orange-200 p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
                      <p className="text-sm font-700 text-orange-800">Matchs en direct</p>
                    </div>
                    <div className="space-y-2">
                      {allLiveMatches.slice(0, 4).map(m => (
                        <div key={m.id} className="bg-white rounded-xl border border-orange-200 p-2.5">
                          <p className="text-xs font-600 text-orange-600 mb-1">T{m.tatami} · {m.round_name}</p>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-700 text-slate-700 truncate">{m.red_name || 'Rouge'}</span>
                            <span className="text-xs font-800 text-slate-600 shrink-0">{m.red_score}–{m.blue_score}</span>
                            <span className="text-xs font-700 text-slate-700 truncate text-right">{m.blue_name || 'Bleu'}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* ── Main Panel ── */}
              <div className="flex-1 min-w-0">

                {/* ── TATAMI VIEW ── */}
                {viewMode === 'tatami' && (
                  <div>
                    <div className="flex items-center gap-2 mb-4">
                      <Target size={16} className="text-slate-500" />
                      <h2 className="text-base font-700 text-slate-800">Vue par Tatami</h2>
                      <span className="text-xs text-slate-400 font-500">{tatamiNumbers.length} tatami{tatamiNumbers.length > 1 ? 's' : ''}</span>
                    </div>
                    {tatamiNumbers.length === 0 ? (
                      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
                        <Target size={36} className="text-slate-200 mx-auto mb-3" />
                        <p className="text-slate-500 font-600">Aucun tatami assigné</p>
                        <p className="text-slate-400 text-sm mt-1">Les tatamis apparaîtront une fois les matchs programmés</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                        {tatamiNumbers.map(tNum => (
                          <TatamiCard
                            key={tNum}
                            tatamiNum={tNum}
                            matches={matches.filter(m => m.tatami === tNum)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ── LIVE VIEW ── */}
                {viewMode === 'live' && (
                  <div>
                    <div className="flex items-center gap-2 mb-4">
                      <Activity size={16} className="text-orange-500" />
                      <h2 className="text-base font-700 text-slate-800">Matchs en cours</h2>
                      {liveMatches.length > 0 && (
                        <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 text-xs font-700">
                          <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />
                          {liveMatches.length} live
                        </span>
                      )}
                    </div>
                    {liveMatches.length === 0 ? (
                      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
                        <Play size={36} className="text-slate-200 mx-auto mb-3" />
                        <p className="text-slate-500 font-600">Aucun match en cours</p>
                        <p className="text-slate-400 text-sm mt-1">Les matchs en direct apparaîtront ici automatiquement</p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {liveMatches.map(m => (
                          <div key={m.id} className="bg-white rounded-2xl border border-orange-300 shadow-lg shadow-orange-100 ring-1 ring-orange-200 overflow-hidden">
                            <div className="px-5 py-3 bg-orange-50 border-b border-orange-100 flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
                                <span className="text-sm font-700 text-orange-800">Match #{m.match_number} · {m.round_name}</span>
                                {m.tatami > 0 && <span className="text-xs text-orange-600 font-600 bg-orange-100 px-2 py-0.5 rounded-full">Tatami {m.tatami}</span>}
                              </div>
                              <span className="text-xs text-orange-600 font-600">En cours</span>
                            </div>
                            <div className="p-5">
                              <div className="flex items-center gap-4">
                                {/* Red */}
                                <div className="flex-1 text-center">
                                  <div className="w-12 h-12 rounded-full bg-red-100 border-2 border-red-300 flex items-center justify-center mx-auto mb-2">
                                    <span className="w-4 h-4 rounded-full bg-red-500" />
                                  </div>
                                  <p className="font-800 text-slate-800 text-sm truncate">{m.red_name || 'Rouge'}</p>
                                  <p className="text-xs text-slate-400 truncate">{m.red_club}</p>
                                  {m.red_penalties > 0 && <p className="text-xs text-red-400 font-600 mt-0.5">-{m.red_penalties} Gamjeom</p>}
                                </div>
                                {/* Score */}
                                <div className="text-center shrink-0">
                                  <div className="flex items-center gap-3">
                                    <span className="text-4xl font-900 text-red-600">{m.red_score}</span>
                                    <span className="text-xl font-700 text-slate-300">:</span>
                                    <span className="text-4xl font-900 text-blue-600">{m.blue_score}</span>
                                  </div>
                                  <p className="text-xs text-slate-400 font-500 mt-1">Score en direct</p>
                                </div>
                                {/* Blue */}
                                <div className="flex-1 text-center">
                                  <div className="w-12 h-12 rounded-full bg-blue-100 border-2 border-blue-300 flex items-center justify-center mx-auto mb-2">
                                    <span className="w-4 h-4 rounded-full bg-blue-500" />
                                  </div>
                                  <p className="font-800 text-slate-800 text-sm truncate">{m.blue_name || 'Bleu'}</p>
                                  <p className="text-xs text-slate-400 truncate">{m.blue_club}</p>
                                  {m.blue_penalties > 0 && <p className="text-xs text-blue-400 font-600 mt-0.5">-{m.blue_penalties} Gamjeom</p>}
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Recently completed */}
                    {categoryMatches.filter(m => m.match_status === 'completed').length > 0 && (
                      <div className="mt-6">
                        <div className="flex items-center gap-2 mb-3">
                          <CheckCircle2 size={14} className="text-emerald-500" />
                          <h3 className="text-sm font-700 text-slate-700">Derniers résultats</h3>
                        </div>
                        <div className="space-y-2">
                          {categoryMatches
                            .filter(m => m.match_status === 'completed')
                            .slice(-5)
                            .reverse()
                            .map(m => (
                              <div key={m.id} className="bg-white rounded-xl border border-emerald-200 px-4 py-3 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2 min-w-0">
                                  <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                                  <span className="text-xs text-slate-500 font-600 shrink-0">{m.round_name}</span>
                                </div>
                                <div className="flex items-center gap-2 flex-1 min-w-0 justify-center">
                                  <span className={`text-sm font-700 truncate ${m.winner_side === 'red' ? 'text-red-700' : 'text-slate-600'}`}>{m.red_name || 'Rouge'}</span>
                                  <span className="text-sm font-800 text-slate-600 shrink-0">{m.red_score}–{m.blue_score}</span>
                                  <span className={`text-sm font-700 truncate ${m.winner_side === 'blue' ? 'text-blue-700' : 'text-slate-600'}`}>{m.blue_name || 'Bleu'}</span>
                                </div>
                                {m.win_method && (
                                  <span className="text-xs text-emerald-600 font-600 shrink-0 hidden sm:block">{m.win_method}</span>
                                )}
                              </div>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ── BRACKET VIEW ── */}
                {viewMode === 'bracket' && (
                  <div>
                    {/* Round filter */}
                    {rounds.length > 0 && (
                      <div className="flex gap-1.5 flex-wrap mb-5">
                        <button
                          onClick={() => setRoundFilter('all')}
                          className={`px-3 py-2 rounded-lg text-xs font-700 border transition-all ${
                            roundFilter === 'all' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          Tous les tours
                        </button>
                        {rounds.map(r => {
                          const liveInRound = categoryMatches.filter(m => m.round_name === r && m.match_status === 'in_progress').length;
                          return (
                            <button
                              key={r}
                              onClick={() => setRoundFilter(r)}
                              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-700 border transition-all ${
                                roundFilter === r ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {liveInRound > 0 && <span className="w-1.5 h-1.5 rounded-full bg-orange-500 animate-pulse" />}
                              {r}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {categoryMatches.length === 0 && !loading && (
                      <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center shadow-sm">
                        <Swords size={40} className="text-slate-200 mx-auto mb-3" />
                        <p className="text-slate-500 font-600">Aucun match pour cette catégorie</p>
                        <p className="text-slate-400 text-sm mt-1">Les matchs apparaîtront ici une fois programmés</p>
                      </div>
                    )}

                    {/* All rounds horizontal scroll */}
                    {roundFilter === 'all' && rounds.length > 0 && (
                      <div className="overflow-x-auto pb-4">
                        <div className="flex gap-5 min-w-max">
                          {rounds.map(round => {
                            const roundMatches = matchesByRound[round] || [];
                            const liveCount = roundMatches.filter(m => m.match_status === 'in_progress').length;
                            return (
                              <div key={round} className="flex flex-col gap-3" style={{ minWidth: '260px' }}>
                                <div className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-700 text-sm ${
                                  round === 'Finale' ? 'bg-yellow-100 text-yellow-800 border border-yellow-200' :
                                  round === 'Demi-finales'? 'bg-primary-100 text-primary-800 border border-primary-200' : 'bg-slate-100 text-slate-700 border border-slate-200'
                                }`}>
                                  {round === 'Finale' && <Trophy size={14} className="text-yellow-600" />}
                                  {round}
                                  {liveCount > 0 && <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse ml-1" />}
                                  <span className="ml-auto text-xs font-600 opacity-60">{roundMatches.length}</span>
                                </div>
                                <div className="flex flex-col gap-3">
                                  {roundMatches.map(match => (
                                    <BracketMatchCard key={match.id} match={match} />
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Single round */}
                    {roundFilter !== 'all' && (
                      <div className="space-y-3">
                        {filteredMatches.map(match => (
                          <BracketMatchCard key={match.id} match={match} />
                        ))}
                        {filteredMatches.length === 0 && (
                          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-400 shadow-sm">
                            Aucun match pour ce tour
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Live update notice */}
                <div className="mt-6 flex items-center gap-2 p-3 rounded-xl bg-slate-100 border border-slate-200">
                  <Zap size={13} className="text-slate-400 shrink-0" />
                  <p className="text-xs text-slate-500 font-500">
                    Les scores et résultats se mettent à jour automatiquement en temps réel via Supabase Realtime.
                  </p>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

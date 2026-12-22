'use client';
import React, { useState, useEffect, useCallback } from 'react';
import Link from '@/lib/next-compat/link';
import { Star, Trophy, RefreshCw, Filter, CheckCircle2, ChevronRight, BarChart2, Award } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  status: string;
  date_start: string;
  location: string;
}

interface PoomsaeReg {
  id: string;
  competition_id: string;
  athlete_name: string;
  club_name: string;
  registrant_type: string;
  belt_grade: string;
  age_category: string;
  poomsae_pattern: string;
  registration_status: string;
  team_name: string;
}

interface PoomsaeScore {
  id: string;
  registration_id: string;
  round_number: number;
  score_accuracy: number;
  score_presentation: number;
  score_total: number;
  deductions: number;
  final_score: number | null;
  rank_position: number | null;
  judge_notes: string;
}

interface RegWithScores extends PoomsaeReg {
  scores: PoomsaeScore[];
  bestScore: number;
  totalRounds: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const BELT_COLOR: Record<string, string> = {
  'Blanche': 'bg-gray-100 text-gray-700 border-gray-300',
  'Jaune': 'bg-yellow-100 text-yellow-700 border-yellow-300',
  'Orange': 'bg-orange-100 text-orange-700 border-orange-300',
  'Verte': 'bg-green-100 text-green-700 border-green-300',
  'Bleue': 'bg-blue-100 text-blue-700 border-blue-300',
  'Rouge': 'bg-red-100 text-red-700 border-red-300',
  '1er Dan': 'bg-navy-100 text-navy-700 border-navy-300',
  '2e Dan': 'bg-navy-100 text-navy-700 border-navy-300',
  '3e Dan': 'bg-navy-100 text-navy-700 border-navy-300',
  '4e Dan': 'bg-navy-100 text-navy-700 border-navy-300',
  '5e Dan': 'bg-navy-100 text-navy-700 border-navy-300',
  '6e Dan': 'bg-navy-100 text-navy-700 border-navy-300',
};

function getBeltColor(belt: string): string {
  return BELT_COLOR[belt] ?? 'bg-gray-100 text-gray-600 border-gray-200';
}

function getMedalEmoji(rank: number | null): string {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  return '';
}

// ─── Score Bar ────────────────────────────────────────────────────────────────

function ScoreBar({ score, max = 10, color = 'bg-primary-500' }: { score: number; max?: number; color?: string }) {
  const pct = Math.min(100, (score / max) * 100);
  return (
    <div className="h-1.5 rounded-full bg-navy-100 overflow-hidden">
      <div className={`h-full rounded-full ${color} transition-all duration-500`} style={{ width: `${pct}%` }} />
    </div>
  );
}

// ─── Athlete Score Card ───────────────────────────────────────────────────────

function AthleteScoreCard({ reg, maxRounds }: { reg: RegWithScores; maxRounds: number }) {
  const [expanded, setExpanded] = useState(false);
  const rank = reg.scores.find((s) => s.rank_position != null)?.rank_position ?? null;
  const latestScore = reg.scores.length > 0
    ? reg.scores.reduce((best, s) => (s.final_score ?? s.score_total) > (best.final_score ?? best.score_total) ? s : best, reg.scores[0])
    : null;
  const displayScore = latestScore ? (latestScore.final_score ?? latestScore.score_total) : null;

  return (
    <div className={`bg-white rounded-xl border overflow-hidden transition-all duration-150 ${
      rank === 1 ? 'border-yellow-300 shadow-md shadow-yellow-50 ring-1 ring-yellow-200' :
      rank === 2 ? 'border-gray-300' :
      rank === 3 ? 'border-orange-200' : 'border-navy-200'
    }`}>
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 bg-navy-50 border-b border-navy-100">
        <div className="flex items-center gap-2 min-w-0">
          {rank && rank <= 3 && (
            <span className="text-base shrink-0">{getMedalEmoji(rank)}</span>
          )}
          {rank && rank > 3 && (
            <span className="text-xs font-700 text-navy-500 shrink-0">#{rank}</span>
          )}
          <div className="min-w-0">
            <p className="font-700 text-sm text-navy-800 truncate">
              {reg.registrant_type === 'team' ? reg.team_name || reg.athlete_name : reg.athlete_name}
            </p>
            <p className="text-xs text-navy-400 truncate">{reg.club_name}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {displayScore != null && (
            <span className={`font-800 text-lg ${rank === 1 ? 'text-yellow-600' : rank === 2 ? 'text-gray-600' : rank === 3 ? 'text-orange-600' : 'text-navy-700'}`}>
              {displayScore.toFixed(2)}
            </span>
          )}
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-navy-400 hover:text-navy-600 transition-colors"
            aria-label="Voir détails"
          >
            <BarChart2 size={14} />
          </button>
        </div>
      </div>

      {/* Pattern + Belt */}
      <div className="px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Star size={11} className="text-primary-400 shrink-0" />
          <span className="text-xs text-navy-600 font-600 truncate">{reg.poomsae_pattern || '—'}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className={`text-xs font-600 px-2 py-0.5 rounded-full border ${getBeltColor(reg.belt_grade)}`}>
            {reg.belt_grade}
          </span>
          <span className="text-xs text-navy-400">{reg.age_category}</span>
        </div>
      </div>

      {/* Round progress dots */}
      {maxRounds > 0 && (
        <div className="px-3 pb-2 flex items-center gap-1.5">
          {Array.from({ length: maxRounds }).map((_, i) => {
            const roundScore = reg.scores.find((s) => s.round_number === i + 1);
            return (
              <div
                key={i}
                className={`flex-1 h-1.5 rounded-full transition-all duration-300 ${
                  roundScore ? 'bg-primary-500' : 'bg-navy-100'
                }`}
                title={roundScore ? `Tour ${i + 1}: ${(roundScore.final_score ?? roundScore.score_total).toFixed(2)}` : `Tour ${i + 1}: En attente`}
              />
            );
          })}
          <span className="text-xs text-navy-400 ml-1 shrink-0">{reg.scores.length}/{maxRounds}</span>
        </div>
      )}

      {/* Expanded round details */}
      {expanded && reg.scores.length > 0 && (
        <div className="border-t border-navy-100 px-3 py-3 space-y-3 bg-navy-50/50">
          {reg.scores
            .slice()
            .sort((a, b) => a.round_number - b.round_number)
            .map((s) => (
              <div key={s.id} className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-700 text-navy-600">Tour {s.round_number}</span>
                  <span className="text-xs font-800 text-primary-700">{(s.final_score ?? s.score_total).toFixed(2)}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-xs text-navy-400 mb-0.5">
                      <span>Précision</span>
                      <span className="font-600">{s.score_accuracy.toFixed(2)}</span>
                    </div>
                    <ScoreBar score={s.score_accuracy} color="bg-blue-500" />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-navy-400 mb-0.5">
                      <span>Présentation</span>
                      <span className="font-600">{s.score_presentation.toFixed(2)}</span>
                    </div>
                    <ScoreBar score={s.score_presentation} color="bg-purple-500" />
                  </div>
                </div>
                {s.deductions > 0 && (
                  <p className="text-xs text-red-500 font-600">Déductions: -{s.deductions.toFixed(2)}</p>
                )}
                {s.judge_notes && (
                  <p className="text-xs text-navy-400 italic">{s.judge_notes}</p>
                )}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

// ─── Podium Component ─────────────────────────────────────────────────────────

function PoomsaePodium({ regs }: { regs: RegWithScores[] }) {
  const ranked = regs
    .filter((r) => r.scores.some((s) => s.rank_position != null))
    .sort((a, b) => {
      const ra = a.scores.find((s) => s.rank_position != null)?.rank_position ?? 99;
      const rb = b.scores.find((s) => s.rank_position != null)?.rank_position ?? 99;
      return ra - rb;
    })
    .slice(0, 3);

  if (ranked.length < 1) return null;

  const gold = ranked[0];
  const silver = ranked[1];
  const bronze = ranked[2];

  const getName = (r: RegWithScores) =>
    r.registrant_type === 'team' ? r.team_name || r.athlete_name : r.athlete_name;

  const getScore = (r: RegWithScores) => {
    const s = r.scores.find((sc) => sc.rank_position != null);
    return s ? (s.final_score ?? s.score_total).toFixed(2) : '—';
  };

  return (
    <div className="bg-gradient-to-br from-yellow-50 to-amber-50 rounded-2xl border border-yellow-200 p-6">
      <div className="flex items-center gap-2 mb-5">
        <Trophy size={18} className="text-yellow-500" />
        <h3 className="font-800 text-navy-800 text-base">Podium Final</h3>
      </div>
      <div className="flex items-end justify-center gap-4">
        {/* Silver */}
        {silver ? (
          <div className="flex flex-col items-center gap-2 flex-1">
            <div className="w-14 h-14 rounded-full bg-gray-100 border-2 border-gray-300 flex items-center justify-center text-2xl">🥈</div>
            <div className="text-center">
              <p className="font-700 text-navy-800 text-sm truncate max-w-[100px]">{getName(silver)}</p>
              <p className="text-xs text-navy-400 truncate max-w-[100px]">{silver.club_name}</p>
              <p className="text-xs font-700 text-gray-600 mt-0.5">{getScore(silver)}</p>
            </div>
            <div className="w-full h-16 bg-gray-200 rounded-t-xl flex items-center justify-center">
              <span className="font-800 text-gray-500 text-xl">2</span>
            </div>
          </div>
        ) : <div className="flex-1" />}

        {/* Gold */}
        <div className="flex flex-col items-center gap-2 flex-1">
          <div className="w-16 h-16 rounded-full bg-yellow-100 border-2 border-yellow-400 flex items-center justify-center text-3xl shadow-md">🥇</div>
          <div className="text-center">
            <p className="font-700 text-navy-800 text-sm truncate max-w-[100px]">{getName(gold)}</p>
            <p className="text-xs text-navy-400 truncate max-w-[100px]">{gold.club_name}</p>
            <p className="text-xs font-700 text-yellow-600 mt-0.5">{getScore(gold)}</p>
          </div>
          <div className="w-full h-24 bg-yellow-300 rounded-t-xl flex items-center justify-center">
            <span className="font-800 text-yellow-700 text-2xl">1</span>
          </div>
        </div>

        {/* Bronze */}
        {bronze ? (
          <div className="flex flex-col items-center gap-2 flex-1">
            <div className="w-14 h-14 rounded-full bg-orange-100 border-2 border-orange-300 flex items-center justify-center text-2xl">🥉</div>
            <div className="text-center">
              <p className="font-700 text-navy-800 text-sm truncate max-w-[100px]">{getName(bronze)}</p>
              <p className="text-xs text-navy-400 truncate max-w-[100px]">{bronze.club_name}</p>
              <p className="text-xs font-700 text-orange-600 mt-0.5">{getScore(bronze)}</p>
            </div>
            <div className="w-full h-10 bg-orange-200 rounded-t-xl flex items-center justify-center">
              <span className="font-800 text-orange-600 text-lg">3</span>
            </div>
          </div>
        ) : <div className="flex-1" />}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function PoomsaeBracketPublicPage() {
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [registrations, setRegistrations] = useState<PoomsaeReg[]>([]);
  const [scores, setScores] = useState<PoomsaeScore[]>([]);
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [ageFilter, setAgeFilter] = useState<string>('all');
  const [beltFilter, setBeltFilter] = useState<string>('all');
  const [roundView, setRoundView] = useState<number | 'all'>('all');

  // ── Fetch competitions ─────────────────────────────────────────────────────
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase
        .from('competitions')
        .select('id, name, status, date_start, location')
        .eq('comp_type', 'Poomsae')
        .order('date_start', { ascending: false });
      if (data) {
        setCompetitions(data);
        if (data.length > 0) setSelectedComp(data[0]);
      }
    };
    fetchComps();
  }, []);

  // ── Fetch registrations + scores ───────────────────────────────────────────
  const fetchData = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    const [regRes, scoreRes] = await Promise.all([
      supabase
        .from('poomsae_registrations')
        .select('id, competition_id, athlete_name, club_name, registrant_type, belt_grade, age_category, poomsae_pattern, registration_status, team_name')
        .eq('competition_id', selectedComp.id)
        .eq('registration_status', 'approved')
        .order('athlete_name'),
      supabase
        .from('poomsae_scores')
        .select('*')
        .order('round_number'),
    ]);
    if (regRes.data) setRegistrations(regRes.data);
    if (scoreRes.data) setScores(scoreRes.data);
    setLastUpdated(new Date());
    setLoading(false);
  }, [selectedComp]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Real-time subscription ─────────────────────────────────────────────────
  useEffect(() => {
    if (!selectedComp) return;
    const ch = supabase
      .channel(`public-poomsae-${selectedComp.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'poomsae_scores' }, fetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'poomsae_registrations' }, fetchData)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [selectedComp, fetchData]);

  // ── Derived data ───────────────────────────────────────────────────────────
  const regsWithScores: RegWithScores[] = registrations.map((reg) => {
    const regScores = scores.filter((s) => s.registration_id === reg.id);
    const bestScore = regScores.length > 0
      ? Math.max(...regScores.map((s) => s.final_score ?? s.score_total))
      : 0;
    return { ...reg, scores: regScores, bestScore, totalRounds: regScores.length };
  });

  const ageCategories = [...new Set(registrations.map((r) => r.age_category).filter(Boolean))].sort();
  const beltCategories = [...new Set(registrations.map((r) => r.belt_grade).filter(Boolean))].sort();
  const maxRounds = scores.length > 0 ? Math.max(...scores.map((s) => s.round_number)) : 0;
  const allRounds = Array.from({ length: maxRounds }, (_, i) => i + 1);

  const filteredRegs = regsWithScores.filter((r) => {
    if (ageFilter !== 'all' && r.age_category !== ageFilter) return false;
    if (beltFilter !== 'all' && r.belt_grade !== beltFilter) return false;
    return true;
  });

  const rankedRegs = [...filteredRegs].sort((a, b) => b.bestScore - a.bestScore);

  const totalParticipants = filteredRegs.length;
  const scoredParticipants = filteredRegs.filter((r) => r.scores.length > 0).length;
  const progressPct = totalParticipants > 0 ? Math.round((scoredParticipants / totalParticipants) * 100) : 0;
  const hasPodium = filteredRegs.some((r) => r.scores.some((s) => s.rank_position != null));

  // Round-specific view
  const regsForRound = roundView === 'all'
    ? rankedRegs
    : rankedRegs.filter((r) => r.scores.some((s) => s.round_number === roundView));

  return (
    <div className="min-h-screen bg-slate-50">
      {/* ── Public Nav ── */}
      <nav className="sticky top-0 z-50 bg-white/95 backdrop-blur-sm border-b border-navy-100 shadow-sm">
        <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2">
              <img src="/assets/images/tkd365-pro_logo-1787957938428.jpg" alt="Logo TKD365 pro" className="h-8 w-auto" />
              <span className="font-700 text-navy-700 text-sm hidden sm:block">TKD365 pro</span>
            </Link>
            <span className="text-navy-200 hidden sm:block">›</span>
            <span className="text-sm font-600 text-navy-600 hidden sm:block">Tableau Poomsae</span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/kyorugi-bracket-public"
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-navy-200 text-navy-600 text-xs font-600 hover:bg-navy-50 transition-all"
            >
              Tableau Kyorugi
            </Link>
            <Link
              href="/sign-up-login-screen"
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 transition-all"
            >
              Connexion
              <ChevronRight size={14} />
            </Link>
          </div>
        </div>
      </nav>

      {/* ── Header ── */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-80 h-80 bg-violet-600 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-8 lg:py-10">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-2 rounded-xl bg-violet-500/20 border border-violet-500/30">
                  <Star size={20} className="text-violet-300" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Tableau Poomsae — En Direct</h1>
                {scoredParticipants > 0 && scoredParticipants < totalParticipants && (
                  <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-500/20 border border-orange-400/30 text-orange-300 text-xs font-600">
                    <span className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-pulse" />
                    En cours
                  </span>
                )}
              </div>
              <p className="text-navy-300 text-sm">
                Suivez les scores Poomsae en temps réel · Vue publique en lecture seule
                {lastUpdated && (
                  <span className="ml-2 opacity-70">· Mis à jour {lastUpdated.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={selectedComp?.id || ''}
                onChange={(e) => {
                  const comp = competitions.find((c) => c.id === e.target.value) || null;
                  setSelectedComp(comp);
                  setAgeFilter('all');
                  setBeltFilter('all');
                }}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none focus:ring-2 focus:ring-white/30"
              >
                <option value="">Sélectionner une compétition...</option>
                {competitions.map((c) => (
                  <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>
                ))}
              </select>
              <button
                onClick={fetchData}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-600 hover:bg-white/20 transition-all"
                title="Actualiser"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-4 lg:px-8 xl:px-10 2xl:px-16 py-6 lg:py-8">
        {!selectedComp ? (
          <div className="bg-white rounded-2xl border border-navy-100 p-16 text-center">
            <Star size={48} className="text-navy-200 mx-auto mb-4" />
            <p className="text-navy-500 font-600 text-lg mb-1">Sélectionnez une compétition</p>
            <p className="text-navy-400 text-sm">Choisissez une compétition Poomsae pour afficher le tableau</p>
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row gap-6">
            {/* Left Sidebar */}
            <div className="lg:w-64 xl:w-72 shrink-0 space-y-4">
              {/* Filters */}
              <div className="bg-white rounded-2xl border border-navy-200 card-shadow-sm overflow-hidden">
                <div className="p-4 border-b border-navy-100 flex items-center gap-2">
                  <Filter size={13} className="text-navy-400" />
                  <p className="text-sm font-700 text-navy-800">Filtres</p>
                </div>
                <div className="p-3 space-y-3">
                  {/* Age category */}
                  <div>
                    <p className="text-xs font-600 text-navy-500 mb-1.5">Catégorie d'âge</p>
                    <div className="flex flex-col gap-1">
                      <button
                        onClick={() => setAgeFilter('all')}
                        className={`w-full text-left px-3 py-2 rounded-lg text-xs font-600 transition-all ${ageFilter === 'all' ? 'bg-primary-50 text-primary-700 border border-primary-200' : 'text-navy-600 hover:bg-navy-50 border border-transparent'}`}
                      >
                        Toutes les catégories
                      </button>
                      {ageCategories.map((cat) => (
                        <button
                          key={cat}
                          onClick={() => setAgeFilter(cat)}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs font-600 transition-all ${ageFilter === cat ? 'bg-primary-50 text-primary-700 border border-primary-200' : 'text-navy-600 hover:bg-navy-50 border border-transparent'}`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Belt */}
                  {beltCategories.length > 0 && (
                    <div>
                      <p className="text-xs font-600 text-navy-500 mb-1.5">Ceinture</p>
                      <div className="flex flex-col gap-1">
                        <button
                          onClick={() => setBeltFilter('all')}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs font-600 transition-all ${beltFilter === 'all' ? 'bg-primary-50 text-primary-700 border border-primary-200' : 'text-navy-600 hover:bg-navy-50 border border-transparent'}`}
                        >
                          Toutes les ceintures
                        </button>
                        {beltCategories.map((belt) => (
                          <button
                            key={belt}
                            onClick={() => setBeltFilter(belt)}
                            className={`w-full text-left px-3 py-2 rounded-lg text-xs font-600 transition-all ${beltFilter === belt ? 'bg-primary-50 text-primary-700 border border-primary-200' : 'text-navy-600 hover:bg-navy-50 border border-transparent'}`}
                          >
                            <span className={`inline-block px-1.5 py-0.5 rounded text-xs border ${getBeltColor(belt)}`}>{belt}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Podium */}
              {hasPodium && <PoomsaePodium regs={filteredRegs} />}
            </div>

            {/* Main Content */}
            <div className="flex-1 min-w-0">
              {/* KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">
                {[
                  { label: 'Participants', value: totalParticipants, icon: Award, color: 'bg-navy-50 text-navy-700' },
                  { label: 'Scorés', value: scoredParticipants, icon: CheckCircle2, color: 'bg-green-50 text-green-700' },
                  { label: 'Tours max', value: maxRounds, icon: BarChart2, color: 'bg-violet-50 text-violet-700' },
                ].map((kpi) => {
                  const KpiIcon = kpi.icon;
                  return (
                    <div key={kpi.label} className={`rounded-2xl p-4 ${kpi.color} border border-current/10`}>
                      <div className="flex items-center gap-2 mb-1">
                        <KpiIcon size={15} />
                        <span className="text-xs font-600">{kpi.label}</span>
                      </div>
                      <p className="text-2xl font-800">{kpi.value}</p>
                    </div>
                  );
                })}
              </div>

              {/* Progress bar */}
              {totalParticipants > 0 && (
                <div className="bg-white rounded-2xl border border-navy-200 p-4 mb-5">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-700 text-navy-700">Progression de la compétition</p>
                    <span className="text-sm font-800 text-primary-600">{progressPct}%</span>
                  </div>
                  <div className="h-3 rounded-full bg-navy-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-500 to-primary-600 transition-all duration-700"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <p className="text-xs text-navy-400 mt-1.5">{scoredParticipants} / {totalParticipants} participants scorés</p>
                </div>
              )}

              {/* Round filter tabs */}
              {allRounds.length > 0 && (
                <div className="flex gap-1 flex-wrap mb-5">
                  <button
                    onClick={() => setRoundView('all')}
                    className={`px-3 py-2 rounded-lg text-xs font-600 border transition-all ${
                      roundView === 'all' ? 'bg-navy-700 text-white border-navy-700' : 'bg-white text-navy-600 border-navy-200 hover:bg-navy-50'
                    }`}
                  >
                    Tous les tours
                  </button>
                  {allRounds.map((r) => {
                    const scoredInRound = filteredRegs.filter((reg) => reg.scores.some((s) => s.round_number === r)).length;
                    return (
                      <button
                        key={r}
                        onClick={() => setRoundView(r)}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-600 border transition-all ${
                          roundView === r ? 'bg-navy-700 text-white border-navy-700' : 'bg-white text-navy-600 border-navy-200 hover:bg-navy-50'
                        }`}
                      >
                        Tour {r}
                        {scoredInRound > 0 && (
                          <span className={`text-xs px-1.5 py-0.5 rounded-full font-700 ${roundView === r ? 'bg-white/20 text-white' : 'bg-navy-100 text-navy-600'}`}>
                            {scoredInRound}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Classement header */}
              {regsForRound.length > 0 && (
                <div className="flex items-center gap-2 mb-3">
                  <Trophy size={14} className="text-yellow-500" />
                  <p className="text-sm font-700 text-navy-700">
                    Classement {roundView !== 'all' ? `— Tour ${roundView}` : '— Général'}
                  </p>
                  <span className="text-xs text-navy-400">({regsForRound.length} participant{regsForRound.length > 1 ? 's' : ''})</span>
                </div>
              )}

              {/* Athlete cards */}
              {registrations.length === 0 && !loading ? (
                <div className="bg-white rounded-2xl border border-navy-100 p-16 text-center">
                  <Star size={40} className="text-navy-200 mx-auto mb-3" />
                  <p className="text-navy-500 font-600">Aucun participant approuvé</p>
                  <p className="text-navy-400 text-sm mt-1">Les participants apparaîtront ici une fois leurs inscriptions approuvées</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {regsForRound.map((reg, idx) => (
                    <AthleteScoreCard
                      key={reg.id}
                      reg={{ ...reg, scores: roundView === 'all' ? reg.scores : reg.scores.filter((s) => s.round_number === roundView) }}
                      maxRounds={roundView === 'all' ? maxRounds : 1}
                    />
                  ))}
                </div>
              )}

              {regsForRound.length === 0 && registrations.length > 0 && (
                <div className="bg-white rounded-2xl border border-navy-100 p-8 text-center text-sm text-navy-400">
                  Aucun participant pour ce filtre
                </div>
              )}

              {/* Live indicator */}
              {scoredParticipants > 0 && scoredParticipants < totalParticipants && (
                <div className="mt-6 flex items-center gap-2 p-3 rounded-xl bg-orange-50 border border-orange-200">
                  <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse shrink-0" />
                  <p className="text-sm text-orange-700 font-600">
                    Compétition en cours · Les scores se mettent à jour automatiquement
                  </p>
                </div>
              )}

              {hasPodium && (
                <div className="mt-6 flex items-center gap-2 p-3 rounded-xl bg-yellow-50 border border-yellow-200">
                  <Trophy size={15} className="text-yellow-600 shrink-0" />
                  <p className="text-sm text-yellow-700 font-600">
                    Compétition terminée · Podium final disponible dans le panneau latéral
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

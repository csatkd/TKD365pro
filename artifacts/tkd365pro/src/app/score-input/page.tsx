'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useScoreEntryGuard } from '@/hooks/useRefereeGuard';
import { Swords, Star, Flame, Trophy, RefreshCw, Wifi, WifiOff, Save, Zap, CheckCircle2, Clock, Play, Pause, GitBranch, ChevronDown, ChevronRight, Edit2, Target, TrendingUp, Users, Filter,  } from 'lucide-react';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import ActiveCompetitionBadge from '@/components/ActiveCompetitionBadge';


// ─── Types ────────────────────────────────────────────────────────────────────
type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type MatchStatus = 'pending' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
type BracketSide = 'winners' | 'losers' | 'grand_final';
type MatchFormat = 'round_robin' | 'knockout' | 'double_elimination';

interface Competition { id: string; name: string; }

// Kyorugi match (from kyorugi_match_pairings)
interface KyorugiMatch {
  id: string;
  competition_id: string;
  weight_category: string;
  age_category: string;
  gender: string;
  format: MatchFormat;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string;
  athlete2_name: string;
  athlete2_club: string;
  is_bye: boolean;
  tatami: string;
  status: MatchStatus;
  winner_name: string;
  score_athlete1: string;
  score_athlete2: string;
  notes: string;
  bracket_side?: BracketSide;
}

// Poomsae match (from poomsae_match_pairings)
interface PoomsaeMatch {
  id: string;
  competition_id: string;
  belt_grade: string;
  age_category: string;
  gender: string;
  performance_type: string;
  format: MatchFormat;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string;
  athlete2_name: string;
  athlete2_club: string;
  is_bye: boolean;
  tatami: string;
  status: MatchStatus;
  winner_name: string;
  score_athlete1: string;
  score_athlete2: string;
  notes: string;
  bracket_side?: BracketSide;
}

// Cassé match (from casse_match_pairings)
interface CasseMatch {
  id: string;
  competition_id: string;
  belt_grade: string;
  weight_category: string;
  board_difficulty: string;
  age_category: string;
  gender: string;
  format: MatchFormat;
  round_number: number;
  match_number: number;
  athlete1_name: string;
  athlete1_club: string;
  athlete2_name: string;
  athlete2_club: string;
  is_bye: boolean;
  tatami: string;
  status: MatchStatus;
  winner_name: string;
  score_athlete1: string;
  score_athlete2: string;
  notes: string;
  bracket_side?: BracketSide;
}

type AnyMatch = KyorugiMatch | PoomsaeMatch | CasseMatch;

// Score entry state per match
interface ScoreEntry {
  matchId: string;
  score1: string;
  score2: string;
  winner: string;
  notes: string;
  saving: boolean;
  editing: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────
const DISCIPLINE_CONFIG: Record<Discipline, {
  label: string; icon: React.ReactNode; color: string; bg: string;
  border: string; gradient: string; table: string; scoreLabel: string;
}> = {
  kyorugi: {
    label: 'Kyorugi', icon: <Swords size={16} />,
    color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200',
    gradient: 'from-red-600 to-red-800', table: 'kyorugi_match_pairings',
    scoreLabel: 'Points',
  },
  poomsae: {
    label: 'Poomsae', icon: <Star size={16} />,
    color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200',
    gradient: 'from-purple-600 to-purple-800', table: 'poomsae_match_pairings',
    scoreLabel: 'Score',
  },
  casse: {
    label: 'Cassé', icon: <Flame size={16} />,
    color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200',
    gradient: 'from-orange-600 to-orange-800', table: 'casse_match_pairings',
    scoreLabel: 'Score',
  },
};

const STATUS_CONFIG: Record<MatchStatus, { label: string; color: string }> = {
  pending: { label: 'En attente', color: 'bg-slate-100 text-slate-600' },
  in_progress: { label: 'En cours', color: 'bg-green-100 text-green-700' },
  paused: { label: 'Pause', color: 'bg-amber-100 text-amber-700' },
  completed: { label: 'Terminé', color: 'bg-blue-100 text-blue-700' },
  cancelled: { label: 'Annulé', color: 'bg-red-100 text-red-600' },
};

const FORMAT_LABELS: Record<MatchFormat, string> = {
  round_robin: 'Round-Robin',
  knockout: 'Élimination Directe',
  double_elimination: 'Double Élimination',
};

const BRACKET_SIDE_LABELS: Record<BracketSide, string> = {
  winners: 'Tableau Gagnants',
  losers: 'Tableau Perdants',
  grand_final: 'Grande Finale',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getMatchCategory(match: AnyMatch, discipline: Discipline): string {
  if (discipline === 'kyorugi') {
    const m = match as KyorugiMatch;
    return `${m.weight_category} · ${m.age_category} · ${m.gender}`;
  }
  if (discipline === 'poomsae') {
    const m = match as PoomsaeMatch;
    return `${m.belt_grade} · ${m.age_category} · ${m.performance_type}`;
  }
  const m = match as CasseMatch;
  return `${m.belt_grade} · ${m.weight_category} · ${m.board_difficulty}`;
}

function computeWinner(score1: string, score2: string, athlete1: string, athlete2: string): string {
  const s1 = parseFloat(score1) || 0;
  const s2 = parseFloat(score2) || 0;
  if (s1 > s2) return athlete1;
  if (s2 > s1) return athlete2;
  return '';
}

// ─── Score Input Row ──────────────────────────────────────────────────────────
function ScoreRow({
  match, discipline, entry, onUpdate, onSave, onToggleEdit,
}: {
  match: AnyMatch;
  discipline: Discipline;
  entry: ScoreEntry;
  onUpdate: (field: keyof ScoreEntry, value: string | boolean) => void;
  onSave: () => void;
  onToggleEdit: () => void;
}) {
  const cfg = DISCIPLINE_CONFIG[discipline];
  const statusCfg = STATUS_CONFIG[match.status];
  const category = getMatchCategory(match, discipline);
  const autoWinner = computeWinner(entry.score1, entry.score2, match.athlete1_name, match.athlete2_name);

  const s1 = parseFloat(entry.score1) || 0;
  const s2 = parseFloat(entry.score2) || 0;
  const total = s1 + s2;
  const pct1 = total > 0 ? (s1 / total) * 100 : 50;

  return (
    <div className={`rounded-2xl border ${entry.editing ? 'border-primary-300 shadow-lg shadow-primary-100' : 'border-navy-100'} bg-white overflow-hidden transition-all`}>
      {/* Header */}
      <div className={`px-4 py-3 flex items-center justify-between gap-3 ${entry.editing ? 'bg-primary-50' : 'bg-slate-50'}`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-700 ${cfg.bg} ${cfg.color} ${cfg.border} border`}>
            {cfg.icon} R{match.round_number} · M{match.match_number}
          </span>
          {match.bracket_side && (
            <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-purple-50 text-purple-700 border border-purple-200">
              {BRACKET_SIDE_LABELS[match.bracket_side]}
            </span>
          )}
          <span className="text-xs text-navy-500 truncate">{category}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`px-2 py-0.5 rounded-full text-xs font-600 ${statusCfg.color}`}>{statusCfg.label}</span>
          {match.tatami && (
            <span className="px-2 py-0.5 rounded-full text-xs font-600 bg-navy-50 text-navy-600 border border-navy-100">{match.tatami}</span>
          )}
          <button
            onClick={onToggleEdit}
            className={`p-1.5 rounded-lg transition-colors ${entry.editing ? 'bg-primary-100 text-primary-700' : 'hover:bg-navy-100 text-navy-400'}`}
          >
            <Edit2 size={13} />
          </button>
        </div>
      </div>

      {/* Athletes & Scores */}
      <div className="p-4">
        {match.is_bye ? (
          <div className="text-center py-3 text-sm text-navy-400 italic">BYE — {match.athlete1_name} passe automatiquement</div>
        ) : (
          <>
            {/* Score bar */}
            {(s1 > 0 || s2 > 0) && (
              <div className="mb-3 h-2 rounded-full bg-slate-100 overflow-hidden flex">
                <div className="bg-red-400 transition-all duration-500 rounded-l-full" style={{ width: `${pct1}%` }} />
                <div className="bg-blue-400 transition-all duration-500 rounded-r-full flex-1" />
              </div>
            )}

            <div className="grid grid-cols-[1fr_auto_1fr] gap-3 items-center">
              {/* Athlete 1 */}
              <div className={`rounded-xl p-3 border-2 transition-all ${entry.winner === match.athlete1_name ? 'border-green-400 bg-green-50' : 'border-transparent bg-slate-50'}`}>
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-7 h-7 rounded-full bg-red-100 flex items-center justify-center text-xs font-800 text-red-700">R</div>
                  <div className="min-w-0">
                    <p className="text-sm font-700 text-navy-800 truncate">{match.athlete1_name || '—'}</p>
                    <p className="text-xs text-navy-400 truncate">{match.athlete1_club}</p>
                  </div>
                  {entry.winner === match.athlete1_name && <Trophy size={14} className="text-green-600 shrink-0 ml-auto" />}
                </div>
                {entry.editing ? (
                  <input
                    type="number" step="0.1" min="0"
                    value={entry.score1}
                    onChange={e => onUpdate('score1', e.target.value)}
                    placeholder="0.0"
                    className="w-full px-3 py-2 rounded-xl border border-navy-200 text-center text-lg font-800 text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  />
                ) : (
                  <div className="text-center text-2xl font-800 text-navy-800 py-1">
                    {entry.score1 || match.score_athlete1 || '—'}
                  </div>
                )}
              </div>

              {/* VS */}
              <div className="flex flex-col items-center gap-1">
                <span className="text-xs font-800 text-navy-300">VS</span>
                {entry.editing && autoWinner && (
                  <div className="flex flex-col gap-1">
                    <button
                      onClick={() => onUpdate('winner', match.athlete1_name)}
                      className={`px-2 py-1 rounded-lg text-xs font-700 transition-colors ${entry.winner === match.athlete1_name ? 'bg-red-500 text-white' : 'bg-red-50 text-red-700 hover:bg-red-100'}`}
                    >R</button>
                    <button
                      onClick={() => onUpdate('winner', match.athlete2_name)}
                      className={`px-2 py-1 rounded-lg text-xs font-700 transition-colors ${entry.winner === match.athlete2_name ? 'bg-blue-500 text-white' : 'bg-blue-50 text-blue-700 hover:bg-blue-100'}`}
                    >B</button>
                  </div>
                )}
              </div>

              {/* Athlete 2 */}
              <div className={`rounded-xl p-3 border-2 transition-all ${entry.winner === match.athlete2_name ? 'border-green-400 bg-green-50' : 'border-transparent bg-slate-50'}`}>
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-7 h-7 rounded-full bg-blue-100 flex items-center justify-center text-xs font-800 text-blue-700">B</div>
                  <div className="min-w-0">
                    <p className="text-sm font-700 text-navy-800 truncate">{match.athlete2_name || '—'}</p>
                    <p className="text-xs text-navy-400 truncate">{match.athlete2_club}</p>
                  </div>
                  {entry.winner === match.athlete2_name && <Trophy size={14} className="text-green-600 shrink-0 ml-auto" />}
                </div>
                {entry.editing ? (
                  <input
                    type="number" step="0.1" min="0"
                    value={entry.score2}
                    onChange={e => onUpdate('score2', e.target.value)}
                    placeholder="0.0"
                    className="w-full px-3 py-2 rounded-xl border border-navy-200 text-center text-lg font-800 text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white"
                  />
                ) : (
                  <div className="text-center text-2xl font-800 text-navy-800 py-1">
                    {entry.score2 || match.score_athlete2 || '—'}
                  </div>
                )}
              </div>
            </div>

            {/* Auto-winner suggestion */}
            {entry.editing && autoWinner && entry.winner !== autoWinner && (
              <div className="mt-2 flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200">
                <Zap size={13} className="text-amber-600 shrink-0" />
                <span className="text-xs text-amber-700">Vainqueur suggéré: <strong>{autoWinner}</strong></span>
                <button onClick={() => onUpdate('winner', autoWinner)} className="ml-auto text-xs font-700 text-amber-700 hover:text-amber-900 underline">Appliquer</button>
              </div>
            )}

            {/* Winner display (saved) */}
            {match.winner_name && !entry.editing && (
              <div className="mt-2 flex items-center gap-2 px-3 py-2 rounded-xl bg-green-50 border border-green-200">
                <Trophy size={13} className="text-green-600" />
                <span className="text-xs text-green-700 font-700">Vainqueur: {match.winner_name}</span>
              </div>
            )}

            {/* Notes */}
            {entry.editing && (
              <textarea
                value={entry.notes}
                onChange={e => onUpdate('notes', e.target.value)}
                placeholder="Notes (optionnel)..."
                rows={2}
                className="mt-2 w-full px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700 placeholder-navy-300 focus:outline-none focus:ring-2 focus:ring-primary-300 bg-white resize-none"
              />
            )}

            {/* Save button */}
            {entry.editing && (
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() => onUpdate('editing', false)}
                  className="flex-1 py-2 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors"
                >
                  Annuler
                </button>
                <button
                  onClick={onSave}
                  disabled={entry.saving}
                  className="flex-1 py-2 rounded-xl bg-primary-600 text-white text-sm font-700 hover:bg-primary-700 disabled:opacity-50 flex items-center justify-center gap-2 transition-colors"
                >
                  {entry.saving ? <RefreshCw size={13} className="animate-spin" /> : <Save size={13} />}
                  Enregistrer
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function ScoreInputPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useScoreEntryGuard();
  const { toasts, addToast, removeToast } = useToast();
  const { activeCompetition } = useActiveCompetition();

  const [selectedComp, setSelectedComp] = useState('');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [discipline, setDiscipline] = useState<Discipline>('kyorugi');
  const [matches, setMatches] = useState<AnyMatch[]>([]);
  const [scoreEntries, setScoreEntries] = useState<Record<string, ScoreEntry>>({});
  const [loading, setLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [realtimePulse, setRealtimePulse] = useState(false);
  const [filterStatus, setFilterStatus] = useState<MatchStatus | 'all'>('all');
  const [filterRound, setFilterRound] = useState<number | 'all'>('all');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const realtimeRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ─── Online detection ────────────────────────────────────────────────────────
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    setIsOnline(navigator.onLine);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, []);

  // ─── Fetch competitions ──────────────────────────────────────────────────────
  useEffect(() => {
    supabase.from('competitions').select('id, name').order('date_start', { ascending: false })
      .then(({ data }) => { if (data) setCompetitions(data as Competition[]); });
  }, []);

  // ─── Sync active competition ─────────────────────────────────────────────────
  useEffect(() => {
    if (activeCompetition?.id && activeCompetition.id !== selectedComp) {
      setSelectedComp(activeCompetition.id);
    }
  }, [activeCompetition]);

  // ─── Fetch matches ───────────────────────────────────────────────────────────
  const fetchMatches = useCallback(async () => {
    setLoading(true);
    const table = DISCIPLINE_CONFIG[discipline].table;
    let q = supabase.from(table).select('*').order('round_number').order('match_number');
    if (selectedComp) q = q.eq('competition_id', selectedComp);
    if (filterStatus !== 'all') q = q.eq('status', filterStatus);
    if (filterRound !== 'all') q = q.eq('round_number', filterRound);
    const { data, error } = await q;
    if (error) { addToast({ type: 'error', message: error.message }); setLoading(false); return; }
    const list = (data as AnyMatch[]) || [];
    setMatches(list);

    // Initialize score entries for new matches
    setScoreEntries(prev => {
      const next = { ...prev };
      list.forEach(m => {
        if (!next[m.id]) {
          next[m.id] = {
            matchId: m.id,
            score1: m.score_athlete1 || '',
            score2: m.score_athlete2 || '',
            winner: m.winner_name || '',
            notes: m.notes || '',
            saving: false,
            editing: false,
          };
        } else {
          // Sync from DB if not currently editing
          if (!next[m.id].editing) {
            next[m.id] = {
              ...next[m.id],
              score1: m.score_athlete1 || '',
              score2: m.score_athlete2 || '',
              winner: m.winner_name || '',
              notes: m.notes || '',
            };
          }
        }
      });
      return next;
    });

    // Auto-expand all categories
    const cats = new Set<string>();
    list.forEach(m => cats.add(getMatchCategory(m, discipline)));
    setExpandedCategories(cats);

    setLoading(false);
  }, [selectedComp, discipline, filterStatus, filterRound]);

  useEffect(() => { fetchMatches(); }, [fetchMatches]);

  // ─── Realtime subscription ───────────────────────────────────────────────────
  useEffect(() => {
    if (realtimeRef.current) supabase.removeChannel(realtimeRef.current);
    const table = DISCIPLINE_CONFIG[discipline].table;
    const ch = supabase.channel(`score-input-rt-${discipline}`)
      .on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        fetchMatches();
        setRealtimePulse(true);
        setTimeout(() => setRealtimePulse(false), 1200);
      })
      .subscribe();
    realtimeRef.current = ch;
    return () => { supabase.removeChannel(ch); };
  }, [discipline, selectedComp]);

  // ─── Score entry handlers ────────────────────────────────────────────────────
  const updateEntry = (matchId: string, field: keyof ScoreEntry, value: string | boolean) => {
    setScoreEntries(prev => ({
      ...prev,
      [matchId]: { ...prev[matchId], [field]: value },
    }));
  };

  const saveScore = async (matchId: string) => {
    const entry = scoreEntries[matchId];
    if (!entry) return;
    const match = matches.find(m => m.id === matchId);
    if (!match) return;

    updateEntry(matchId, 'saving', true);

    const s1 = parseFloat(entry.score1) || 0;
    const s2 = parseFloat(entry.score2) || 0;
    const winner = entry.winner || computeWinner(entry.score1, entry.score2, match.athlete1_name, match.athlete2_name);
    const newStatus: MatchStatus = winner ? 'completed' : s1 > 0 || s2 > 0 ? 'in_progress' : match.status;

    const table = DISCIPLINE_CONFIG[discipline].table;
    const { error } = await supabase.from(table).update({
      score_athlete1: entry.score1,
      score_athlete2: entry.score2,
      winner_name: winner,
      notes: entry.notes,
      status: newStatus,
    }).eq('id', matchId);

    updateEntry(matchId, 'saving', false);

    if (error) { addToast({ type: 'error', message: error.message }); return; }

    addToast({ type: 'success', message: winner ? `✓ Vainqueur: ${winner}` : '✓ Score enregistré' });
    updateEntry(matchId, 'editing', false);

    // Auto-advance bracket
    if (winner && match.competition_id) {
      try {
        const advanceResponse = await fetch('/api/competition/auto-advance-bracket', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            competition_id: match.competition_id,
            bout_id: matchId,
            winner: winner === match.athlete1_name ? 'red' : 'blue',
            red_athlete_name: match.athlete1_name,
            blue_athlete_name: match.athlete2_name,
            category_name: getMatchCategory(match, discipline),
            round_number: match.round_number,
            discipline,
          }),
        });
        const advanceResult = await advanceResponse.json().catch(() => null);
        if (!advanceResponse.ok || !advanceResult?.success || !advanceResult?.advanced) {
          addToast({
            type: 'error',
            message: advanceResult?.message || advanceResult?.error || 'Score enregistré, mais le tableau n’a pas avancé.',
          });
        }
      } catch {
        addToast({ type: 'error', message: 'Score enregistré, mais le tableau n’a pas pu être actualisé.' });
      }
    }

    fetchMatches();
  };

  // ─── Derived data ─────────────────────────────────────────────────────────────
  const rounds = [...new Set(matches.map(m => m.round_number))].sort((a, b) => a - b);
  const totalCompleted = matches.filter(m => m.status === 'completed').length;
  const totalPending = matches.filter(m => m.status === 'pending').length;
  const totalInProgress = matches.filter(m => m.status === 'in_progress').length;
  const progressPct = matches.length > 0 ? Math.round((totalCompleted / matches.length) * 100) : 0;

  // Group by category
  const grouped = matches.reduce<Record<string, AnyMatch[]>>((acc, m) => {
    const key = getMatchCategory(m, discipline);
    if (!acc[key]) acc[key] = [];
    acc[key].push(m);
    return acc;
  }, {});

  const cfg = DISCIPLINE_CONFIG[discipline];

  if (guardLoading || !isAuthorized) return null;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* ── Header ── */}
      <div className="gradient-navy relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 pointer-events-none">
          <div className="absolute top-0 right-1/4 w-96 h-96 bg-primary-500 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-1/3 w-64 h-64 bg-red-500 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-screen-xl mx-auto px-4 lg:px-8 py-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-1.5">
                <div className="p-2 rounded-xl bg-white/10 border border-white/20">
                  <Target size={20} className="text-white" />
                </div>
                <h1 className="text-2xl lg:text-3xl font-800 text-white">Saisie des Scores</h1>
                {selectedComp && (
                  <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border transition-all duration-300 ${realtimePulse ? 'bg-orange-400/30 text-orange-200 border-orange-400/50 scale-110' : 'bg-white/10 text-white/60 border-white/20'}`}>
                    <Zap size={10} /> Temps réel
                  </span>
                )}
              </div>
              <p className="text-navy-300 text-sm">Kyorugi · Poomsae · Cassé — Calcul automatique & progression brackets</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-600 border ${isOnline ? 'bg-green-500/20 text-green-300 border-green-500/30' : 'bg-red-500/20 text-red-300 border-red-500/30'}`}>
                {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
                {isOnline ? 'En ligne' : 'Hors-ligne'}
              </span>
              <select
                value={selectedComp}
                onChange={e => setSelectedComp(e.target.value)}
                className="px-3 py-2 rounded-xl border border-white/20 bg-white/10 text-white text-sm focus:outline-none min-w-[180px]"
              >
                <option value="">Toutes compétitions</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id} className="text-navy-800 bg-white">{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Active competition badge */}
          {activeCompetition && (
            <div className="mt-3">
              <ActiveCompetitionBadge />
            </div>
          )}

          {/* KPIs */}
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Total matchs', value: matches.length, icon: <Users size={14} />, color: 'text-white' },
              { label: 'En attente', value: totalPending, icon: <Clock size={14} />, color: 'text-amber-300' },
              { label: 'En cours', value: totalInProgress, icon: <Play size={14} />, color: 'text-green-300' },
              { label: 'Terminés', value: totalCompleted, icon: <CheckCircle2 size={14} />, color: 'text-blue-300' },
            ].map(kpi => (
              <div key={kpi.label} className="bg-white/10 border border-white/15 rounded-xl px-4 py-3">
                <div className={`flex items-center gap-1.5 text-xs font-600 mb-1 ${kpi.color}`}>
                  {kpi.icon} {kpi.label}
                </div>
                <div className="text-2xl font-800 text-white">{kpi.value}</div>
              </div>
            ))}
          </div>

          {/* Progress bar */}
          {matches.length > 0 && (
            <div className="mt-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs text-navy-300 font-600">Progression</span>
                <span className="text-xs text-white font-700">{progressPct}%</span>
              </div>
              <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-green-400 to-emerald-500 rounded-full transition-all duration-700"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Body ── */}
      <div className="max-w-screen-xl mx-auto px-4 lg:px-8 py-6">

        {/* Discipline tabs */}
        <div className="flex gap-2 mb-5 overflow-x-auto pb-1">
          {(Object.keys(DISCIPLINE_CONFIG) as Discipline[]).map(d => {
            const c = DISCIPLINE_CONFIG[d];
            const isActive = discipline === d;
            return (
              <button
                key={d}
                onClick={() => { setDiscipline(d); setFilterStatus('all'); setFilterRound('all'); }}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-700 border transition-all whitespace-nowrap ${
                  isActive
                    ? `bg-gradient-to-r ${c.gradient} text-white border-transparent shadow-md`
                    : `bg-white ${c.color} ${c.border} hover:${c.bg}`
                }`}
              >
                {c.icon} {c.label}
              </button>
            );
          })}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-2 mb-5">
          <div className="flex items-center gap-1.5 bg-white border border-navy-100 rounded-xl px-3 py-2 text-sm">
            <Filter size={13} className="text-navy-400" />
            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value as MatchStatus | 'all')}
              className="text-sm text-navy-700 focus:outline-none bg-transparent"
            >
              <option value="all">Tous statuts</option>
              {(Object.keys(STATUS_CONFIG) as MatchStatus[]).map(s => (
                <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5 bg-white border border-navy-100 rounded-xl px-3 py-2 text-sm">
            <TrendingUp size={13} className="text-navy-400" />
            <select
              value={filterRound}
              onChange={e => setFilterRound(e.target.value === 'all' ? 'all' : parseInt(e.target.value))}
              className="text-sm text-navy-700 focus:outline-none bg-transparent"
            >
              <option value="all">Tous rounds</option>
              {rounds.map(r => <option key={r} value={r}>Round {r}</option>)}
            </select>
          </div>
          <button
            onClick={fetchMatches}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-navy-100 text-sm text-navy-600 hover:bg-navy-50 transition-colors"
          >
            <RefreshCw size={13} /> Actualiser
          </button>
          <div className="ml-auto flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-navy-100 text-xs text-navy-500">
            <span className={`w-2 h-2 rounded-full ${cfg.bg.replace('bg-', 'bg-').replace('-50', '-400')}`} />
            {FORMAT_LABELS[matches[0]?.format || 'knockout']}
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <RefreshCw size={24} className="animate-spin text-primary-500" />
          </div>
        ) : matches.length === 0 ? (
          <div className="text-center py-20">
            <div className={`w-16 h-16 rounded-2xl ${cfg.bg} ${cfg.border} border flex items-center justify-center mx-auto mb-4`}>
              <span className={cfg.color}>{cfg.icon}</span>
            </div>
            <h3 className="text-lg font-700 text-navy-700 mb-2">Aucun match {cfg.label}</h3>
            <p className="text-sm text-navy-400">
              {selectedComp ? 'Aucun match trouvé pour cette compétition.' : 'Sélectionnez une compétition pour voir les matchs.'}
            </p>
            <p className="text-xs text-navy-300 mt-1">Générez les appariements depuis la page dédiée.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {Object.entries(grouped).map(([category, catMatches]) => {
              const isExpanded = expandedCategories.has(category);
              const catCompleted = catMatches.filter(m => m.status === 'completed').length;
              const catTotal = catMatches.length;

              return (
                <div key={category} className="bg-white rounded-2xl border border-navy-100 overflow-hidden shadow-sm">
                  {/* Category header */}
                  <button
                    onClick={() => setExpandedCategories(prev => {
                      const next = new Set(prev);
                      if (next.has(category)) next.delete(category);
                      else next.add(category);
                      return next;
                    })}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-xl ${cfg.bg} ${cfg.border} border`}>
                        <span className={cfg.color}>{cfg.icon}</span>
                      </div>
                      <div className="text-left">
                        <p className="text-sm font-700 text-navy-800">{category}</p>
                        <p className="text-xs text-navy-400">{catTotal} matchs · {catCompleted} terminés</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      {/* Mini progress */}
                      <div className="hidden sm:flex items-center gap-2">
                        <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-green-400 rounded-full transition-all"
                            style={{ width: `${catTotal > 0 ? (catCompleted / catTotal) * 100 : 0}%` }}
                          />
                        </div>
                        <span className="text-xs text-navy-400 font-600">{catTotal > 0 ? Math.round((catCompleted / catTotal) * 100) : 0}%</span>
                      </div>
                      {isExpanded ? <ChevronDown size={16} className="text-navy-400" /> : <ChevronRight size={16} className="text-navy-400" />}
                    </div>
                  </button>

                  {/* Matches */}
                  {isExpanded && (
                    <div className="px-4 pb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {catMatches.map(match => {
                        const entry = scoreEntries[match.id] || {
                          matchId: match.id, score1: match.score_athlete1 || '',
                          score2: match.score_athlete2 || '', winner: match.winner_name || '',
                          notes: match.notes || '', saving: false, editing: false,
                        };
                        return (
                          <ScoreRow
                            key={match.id}
                            match={match}
                            discipline={discipline}
                            entry={entry}
                            onUpdate={(field, value) => updateEntry(match.id, field, value)}
                            onSave={() => saveScore(match.id)}
                            onToggleEdit={() => updateEntry(match.id, 'editing', !entry.editing)}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Bracket progression info */}
        {matches.length > 0 && (
          <div className="mt-6 bg-white rounded-2xl border border-navy-100 p-5">
            <div className="flex items-center gap-2 mb-4">
              <GitBranch size={16} className="text-primary-600" />
              <h3 className="text-sm font-700 text-navy-800">Progression des Brackets</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {rounds.map(round => {
                const roundMatches = matches.filter(m => m.round_number === round);
                const roundCompleted = roundMatches.filter(m => m.status === 'completed').length;
                const allDone = roundCompleted === roundMatches.length;
                return (
                  <div key={round} className={`rounded-xl p-4 border ${allDone ? 'bg-green-50 border-green-200' : 'bg-slate-50 border-navy-100'}`}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-700 text-navy-700">Round {round}</span>
                      {allDone && <CheckCircle2 size={14} className="text-green-600" />}
                    </div>
                    <div className="text-2xl font-800 text-navy-800 mb-1">{roundCompleted}<span className="text-sm font-600 text-navy-400">/{roundMatches.length}</span></div>
                    <div className="h-1.5 bg-white rounded-full overflow-hidden border border-navy-100">
                      <div
                        className={`h-full rounded-full transition-all ${allDone ? 'bg-green-400' : 'bg-primary-400'}`}
                        style={{ width: `${roundMatches.length > 0 ? (roundCompleted / roundMatches.length) * 100 : 0}%` }}
                      />
                    </div>
                    <p className="text-xs text-navy-400 mt-1.5">
                      {allDone ? '✓ Round terminé — avancement auto' : `${roundMatches.length - roundCompleted} match(s) restant(s)`}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

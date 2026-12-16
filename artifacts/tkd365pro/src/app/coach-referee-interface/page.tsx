'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import ActiveCompetitionBadge from '@/components/ActiveCompetitionBadge';
import { useActiveCompetition } from '@/contexts/ActiveCompetitionContext';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import { Shield, Swords, Trophy, RefreshCw, Wifi, WifiOff, Save, CheckCircle2, Clock, Play, Target, Radio, Crown, AlertTriangle, MapPin, BarChart2, Edit3, X, Plus, Minus, Flag, Layers } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type MatchStatus = 'pending' | 'in_progress' | 'paused' | 'completed' | 'cancelled';
type UserMode = 'coach' | 'referee';

interface Competition { id: string; name: string; }

interface MatchScore {
  id: string;
  round_id: string;
  match_number: number;
  athlete_red_name: string;
  athlete_blue_name: string;
  athlete_red_club: string | null;
  athlete_blue_club: string | null;
  score_red: number;
  score_blue: number;
  penalties_red: number;
  penalties_blue: number;
  winner_side: 'red' | 'blue' | 'draw' | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface MatchRound {
  id: string;
  competition_id: string;
  event_type: 'Kyorugi' | 'Poomsae';
  category: string;
  stage: string;
  round_number: number;
  status: 'pending' | 'in_progress' | 'completed';
}

interface TatamiSlot {
  id: string;
  competition_id: string;
  tatami_number: number;
  category_name: string;
  match_id: string;
  red_athlete: string;
  blue_athlete: string;
  round_name: string;
  scheduled_time: string;
  slot_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
}

interface AthleteAssignment {
  id: string;
  competition_id: string;
  discipline: Discipline;
  tatami_number: number;
  athlete_name: string;
  athlete_club: string;
  category_name: string;
  time_slot_start: string | null;
  time_slot_end: string | null;
  assignment_status: string;
  conflict_detected: boolean;
  conflict_reason: string | null;
}

interface PoomsaeRanking {
  id: string;
  round_id: string;
  athlete_name: string;
  athlete_club: string | null;
  poomsae_name: string;
  score_accuracy: number;
  score_presentation: number;
  score_total: number;
  deductions: number;
  final_score: number | null;
  rank_position: number | null;
}

interface ScoreEntry {
  scoreRed: number;
  scoreBlue: number;
  penaltiesRed: number;
  penaltiesBlue: number;
  winner: 'red' | 'blue' | 'draw' | '';
  notes: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const DISCIPLINE_LABELS: Record<Discipline, string> = {
  kyorugi: 'Kyorugi',
  poomsae: 'Poomsae',
  casse: 'Casse',
};

const DISCIPLINE_COLORS: Record<Discipline, string> = {
  kyorugi: 'bg-red-50 text-red-700 border-red-200',
  poomsae: 'bg-purple-50 text-purple-700 border-purple-200',
  casse: 'bg-orange-50 text-orange-700 border-orange-200',
};

const STATUS_COLORS: Record<string, string> = {
  pending: 'bg-slate-100 text-slate-600',
  scheduled: 'bg-slate-100 text-slate-600',
  in_progress: 'bg-blue-100 text-blue-700',
  en_cours: 'bg-blue-100 text-blue-700',
  paused: 'bg-amber-100 text-amber-700',
  completed: 'bg-green-100 text-green-700',
  terminé: 'bg-green-100 text-green-700',
  cancelled: 'bg-red-100 text-red-600',
  annulé: 'bg-red-100 text-red-600',
  conflit: 'bg-red-100 text-red-700',
  confirmé: 'bg-teal-100 text-teal-700',
  planifié: 'bg-slate-100 text-slate-600',
};

function formatTime(ts: string | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function formatDate(ts: string): string {
  return new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// ─── Score Button ─────────────────────────────────────────────────────────────
function ScoreBtn({ label, onClick, color, disabled = false }: {
  label: React.ReactNode; onClick: () => void; color: string; disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`h-12 w-12 rounded-2xl font-black flex items-center justify-center transition-all active:scale-90 shadow-md disabled:opacity-40 disabled:cursor-not-allowed select-none touch-manipulation text-xl ${color}`}
    >
      {label}
    </button>
  );
}

// ─── Tatami Badge ─────────────────────────────────────────────────────────────
function TatamiBadge({ number, active = false }: { number: number; active?: boolean }) {
  return (
    <span className={`inline-flex items-center justify-center w-8 h-8 rounded-xl text-sm font-black border-2 ${active ? 'bg-[#1e3a5f] text-white border-[#1e3a5f]' : 'bg-white text-[#1e3a5f] border-[#1e3a5f]/30'}`}>
      {number}
    </span>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function CoachRefereeInterface() {
  const { user, profile } = useAuth();
  const { addToast, toasts, removeToast } = useToast();
  const { activeCompetition } = useActiveCompetition();

  // Determine user mode based on role
  const [mode, setMode] = useState<UserMode>(() => {
    if (profile?.role === 'arbitre') return 'referee';
    return 'coach';
  });

  const [activeTab, setActiveTab] = useState<'scores' | 'rankings' | 'tatami' | 'outcomes'>('scores');
  const [discipline, setDiscipline] = useState<Discipline>('kyorugi');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [rounds, setRounds] = useState<MatchRound[]>([]);
  const [selectedRoundId, setSelectedRoundId] = useState<string>('');
  const [matches, setMatches] = useState<MatchScore[]>([]);
  const [tatamiSlots, setTatamiSlots] = useState<TatamiSlot[]>([]);
  const [athleteAssignments, setAthleteAssignments] = useState<AthleteAssignment[]>([]);
  const [rankings, setRankings] = useState<PoomsaeRanking[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [online, setOnline] = useState(true);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [editingMatchId, setEditingMatchId] = useState<string | null>(null);
  const [scoreEntries, setScoreEntries] = useState<Record<string, ScoreEntry>>({});
  const [filterTatami, setFilterTatami] = useState<number | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>('all');

  // ─── Fetch competitions ──────────────────────────────────────────────────
  const fetchCompetitions = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('competitions')
      .select('id, name')
      .order('created_at', { ascending: false })
      .limit(20);
    if (data) {
      setCompetitions(data);
      if (!selectedCompId && data.length > 0) {
        const active = activeCompetition?.id ?? data[0].id;
        setSelectedCompId(active);
      }
    }
  }, [selectedCompId, activeCompetition]);

  // ─── Fetch rounds ────────────────────────────────────────────────────────
  const fetchRounds = useCallback(async () => {
    if (!selectedCompId) return;
    const supabase = createClient();
    const { data } = await supabase
      .from('match_rounds')
      .select('id, competition_id, event_type, category, stage, round_number, status')
      .eq('competition_id', selectedCompId)
      .order('round_number', { ascending: true });
    if (data) {
      setRounds(data);
      if (!selectedRoundId && data.length > 0) setSelectedRoundId(data[0].id);
    }
  }, [selectedCompId, selectedRoundId]);

  // ─── Fetch matches ───────────────────────────────────────────────────────
  const fetchMatches = useCallback(async () => {
    if (!selectedRoundId) return;
    setLoading(true);
    const supabase = createClient();
    const { data } = await supabase
      .from('match_scores')
      .select('*')
      .eq('round_id', selectedRoundId)
      .order('match_number', { ascending: true });
    if (data) {
      setMatches(data);
      setLastSync(new Date());
    }
    setLoading(false);
  }, [selectedRoundId]);

  // ─── Fetch tatami slots ──────────────────────────────────────────────────
  const fetchTatamiSlots = useCallback(async () => {
    if (!selectedCompId) return;
    const supabase = createClient();
    const { data } = await supabase
      .from('tatami_match_slots')
      .select('*')
      .eq('competition_id', selectedCompId)
      .order('tatami_number', { ascending: true })
      .order('scheduled_time', { ascending: true });
    if (data) setTatamiSlots(data);
  }, [selectedCompId]);

  // ─── Fetch athlete assignments ───────────────────────────────────────────
  const fetchAthleteAssignments = useCallback(async () => {
    if (!selectedCompId) return;
    const supabase = createClient();
    let query = supabase
      .from('athlete_tatami_assignments')
      .select('*')
      .eq('competition_id', selectedCompId)
      .order('tatami_number', { ascending: true })
      .order('time_slot_start', { ascending: true });
    if (filterTatami) query = query.eq('tatami_number', filterTatami);
    if (filterStatus !== 'all') query = query.eq('assignment_status', filterStatus);
    const { data } = await query;
    if (data) setAthleteAssignments(data);
  }, [selectedCompId, filterTatami, filterStatus]);

  // ─── Fetch rankings ──────────────────────────────────────────────────────
  const fetchRankings = useCallback(async () => {
    if (!selectedRoundId) return;
    const supabase = createClient();
    const { data } = await supabase
      .from('poomsae_rankings')
      .select('*')
      .eq('round_id', selectedRoundId)
      .order('rank_position', { ascending: true, nullsFirst: false });
    if (data) setRankings(data);
  }, [selectedRoundId]);

  // ─── Initial load ────────────────────────────────────────────────────────
  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);
  useEffect(() => { fetchRounds(); }, [fetchRounds]);
  useEffect(() => {
    fetchMatches();
    fetchTatamiSlots();
    fetchAthleteAssignments();
    fetchRankings();
  }, [fetchMatches, fetchTatamiSlots, fetchAthleteAssignments, fetchRankings]);

  // ─── Realtime sync ───────────────────────────────────────────────────────
  useRealtimeSync('match_scores', () => { fetchMatches(); setLastSync(new Date()); });
  useRealtimeSync('tatami_match_slots', () => { fetchTatamiSlots(); setLastSync(new Date()); });
  useRealtimeSync('athlete_tatami_assignments', () => { fetchAthleteAssignments(); setLastSync(new Date()); });

  // ─── Online/offline detection ────────────────────────────────────────────
  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => { window.removeEventListener('online', handleOnline); window.removeEventListener('offline', handleOffline); };
  }, []);

  // ─── Score entry helpers ─────────────────────────────────────────────────
  function getEntry(matchId: string): ScoreEntry {
    return scoreEntries[matchId] ?? {
      scoreRed: 0, scoreBlue: 0, penaltiesRed: 0, penaltiesBlue: 0, winner: '', notes: ''
    };
  }

  function updateEntry(matchId: string, patch: Partial<ScoreEntry>) {
    setScoreEntries(prev => ({
      ...prev,
      [matchId]: { ...getEntry(matchId), ...patch }
    }));
  }

  function startEditing(match: MatchScore) {
    setEditingMatchId(match.id);
    setScoreEntries(prev => ({
      ...prev,
      [match.id]: {
        scoreRed: match.score_red,
        scoreBlue: match.score_blue,
        penaltiesRed: match.penalties_red,
        penaltiesBlue: match.penalties_blue,
        winner: match.winner_side ?? '',
        notes: match.notes ?? '',
      }
    }));
  }

  // ─── Save match score ────────────────────────────────────────────────────
  async function saveScore(matchId: string) {
    const entry = getEntry(matchId);
    if (!entry.winner) { addToast('Sélectionnez un vainqueur avant de sauvegarder.', 'error'); return; }
    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase
      .from('match_scores')
      .update({
        score_red: entry.scoreRed,
        score_blue: entry.scoreBlue,
        penalties_red: entry.penaltiesRed,
        penalties_blue: entry.penaltiesBlue,
        winner_side: entry.winner || null,
        notes: entry.notes || null,
        recorded_by: user?.id ?? null,
      })
      .eq('id', matchId);
    setSaving(false);
    if (error) { addToast('Erreur lors de la sauvegarde.', 'error'); return; }
    addToast('Score enregistré avec succès.', 'success');
    setEditingMatchId(null);
    fetchMatches();
  }

  // ─── Update tatami slot status ───────────────────────────────────────────
  async function updateSlotStatus(slotId: string, status: TatamiSlot['slot_status']) {
    const supabase = createClient();
    const { error } = await supabase
      .from('tatami_match_slots')
      .update({ slot_status: status })
      .eq('id', slotId);
    if (error) { addToast('Erreur lors de la mise à jour.', 'error'); return; }
    addToast('Statut mis à jour.', 'success');
    fetchTatamiSlots();
  }

  // ─── Unique tatami numbers ───────────────────────────────────────────────
  const uniqueTatamis = Array.from(new Set(athleteAssignments.map(a => a.tatami_number))).sort((a, b) => a - b);

  // ─── Filtered assignments ────────────────────────────────────────────────
  const filteredAssignments = athleteAssignments.filter(a => {
    if (filterTatami && a.tatami_number !== filterTatami) return false;
    if (filterStatus !== 'all' && a.assignment_status !== filterStatus) return false;
    return true;
  });

  // ─── Outcome stats ───────────────────────────────────────────────────────
  const completedMatches = matches.filter(m => m.winner_side);
  const redWins = completedMatches.filter(m => m.winner_side === 'red').length;
  const blueWins = completedMatches.filter(m => m.winner_side === 'blue').length;
  const draws = completedMatches.filter(m => m.winner_side === 'draw').length;

  const isReferee = profile?.role === 'arbitre' || profile?.role === 'federation' || profile?.role === 'ligue';
  const isCoach = profile?.role === 'coach' || profile?.role === 'federation' || profile?.role === 'ligue' || profile?.role === 'club' || profile?.role === 'maitre';
  const canEdit = mode === 'referee' && isReferee;

  return (
    <div className="min-h-screen bg-[#f0f4f8]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">

        {/* ─── Header ─────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black text-[#1e3a5f] flex items-center gap-2">
              {mode === 'referee' ? <Shield size={24} className="text-[#1e3a5f]" /> : <Swords size={24} className="text-[#1e3a5f]" />}
              Interface {mode === 'referee' ? 'Arbitre' : 'Coach'} — Temps Réel
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">Saisie scores, classements & synchronisation tatamis</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Mode toggle */}
            <div className="flex items-center bg-white rounded-2xl border border-slate-200 p-1 shadow-sm">
              {isCoach && (
                <button
                  onClick={() => setMode('coach')}
                  className={`px-3 py-1.5 rounded-xl text-sm font-semibold transition-all ${mode === 'coach' ? 'bg-[#1e3a5f] text-white shadow' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  Coach
                </button>
              )}
              {isReferee && (
                <button
                  onClick={() => setMode('referee')}
                  className={`px-3 py-1.5 rounded-xl text-sm font-semibold transition-all ${mode === 'referee' ? 'bg-[#1e3a5f] text-white shadow' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  Arbitre
                </button>
              )}
            </div>
            {/* Online indicator */}
            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-2xl text-xs font-semibold border ${online ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-600 border-red-200'}`}>
              {online ? <Wifi size={13} /> : <WifiOff size={13} />}
              {online ? 'En ligne' : 'Hors ligne'}
            </div>
            {lastSync && (
              <span className="text-xs text-slate-400 flex items-center gap-1">
                <Radio size={11} className="animate-pulse text-green-500" />
                {lastSync.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
            <ActiveCompetitionBadge />
          </div>
        </div>

        {/* ─── Competition & Round Selectors ──────────────────────────── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
            <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5 block">Compétition</label>
            <select
              value={selectedCompId}
              onChange={e => { setSelectedCompId(e.target.value); setSelectedRoundId(''); }}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20"
            >
              <option value="">— Sélectionner une compétition —</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
            <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5 block">Round / Catégorie</label>
            <select
              value={selectedRoundId}
              onChange={e => setSelectedRoundId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20"
              disabled={!selectedCompId}
            >
              <option value="">— Sélectionner un round —</option>
              {rounds.map(r => (
                <option key={r.id} value={r.id}>{r.event_type} — {r.category} — Round {r.round_number} ({r.stage})</option>
              ))}
            </select>
          </div>
        </div>

        {/* ─── KPI Strip ──────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Matchs Total', value: matches.length, icon: <Swords size={16} />, color: 'text-[#1e3a5f]', bg: 'bg-blue-50' },
            { label: 'Terminés', value: completedMatches.length, icon: <CheckCircle2 size={16} />, color: 'text-green-700', bg: 'bg-green-50' },
            { label: 'Tatamis Actifs', value: tatamiSlots.filter(s => s.slot_status === 'in_progress').length, icon: <Layers size={16} />, color: 'text-amber-700', bg: 'bg-amber-50' },
            { label: 'Conflits', value: athleteAssignments.filter(a => a.conflict_detected).length, icon: <AlertTriangle size={16} />, color: 'text-red-600', bg: 'bg-red-50' },
          ].map((kpi, i) => (
            <div key={i} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex items-center gap-3">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${kpi.bg} ${kpi.color}`}>{kpi.icon}</div>
              <div>
                <div className={`text-xl font-black ${kpi.color}`}>{kpi.value}</div>
                <div className="text-xs text-slate-500">{kpi.label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* ─── Tabs ───────────────────────────────────────────────────── */}
        <div className="flex gap-1 bg-white rounded-2xl border border-slate-200 shadow-sm p-1.5 overflow-x-auto">
          {[
            { key: 'scores', label: 'Scores Matchs', icon: <Swords size={14} /> },
            { key: 'rankings', label: 'Classements', icon: <Trophy size={14} /> },
            { key: 'tatami', label: 'Tatamis', icon: <MapPin size={14} /> },
            { key: 'outcomes', label: 'Résultats', icon: <BarChart2 size={14} /> },
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as typeof activeTab)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap transition-all ${activeTab === tab.key ? 'bg-[#1e3a5f] text-white shadow' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'}`}
            >
              {tab.icon}{tab.label}
            </button>
          ))}
        </div>

        {/* ─── Tab: Scores Matchs ─────────────────────────────────────── */}
        {activeTab === 'scores' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1e3a5f]">Saisie Scores — {rounds.find(r => r.id === selectedRoundId)?.category ?? 'Sélectionner un round'}</h2>
              <button onClick={fetchMatches} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-all shadow-sm">
                <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Actualiser
              </button>
            </div>

            {!selectedRoundId ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400">
                <Swords size={32} className="mx-auto mb-2 opacity-30" />
                <p className="text-sm">Sélectionnez une compétition et un round pour afficher les matchs.</p>
              </div>
            ) : loading ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400">
                <RefreshCw size={24} className="mx-auto mb-2 animate-spin opacity-40" />
                <p className="text-sm">Chargement des matchs...</p>
              </div>
            ) : matches.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400">
                <Swords size={32} className="mx-auto mb-2 opacity-30" />
                <p className="text-sm">Aucun match trouvé pour ce round.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {matches.map(match => {
                  const isEditing = editingMatchId === match.id;
                  const entry = getEntry(match.id);
                  return (
                    <div key={match.id} className={`bg-white rounded-2xl border-2 shadow-sm transition-all ${match.winner_side ? 'border-green-200' : isEditing ? 'border-[#1e3a5f]' : 'border-slate-200'}`}>
                      {/* Match header */}
                      <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-500">Match #{match.match_number}</span>
                          {match.winner_side && (
                            <span className="flex items-center gap-1 text-xs font-semibold text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
                              <CheckCircle2 size={10} /> Terminé
                            </span>
                          )}
                          {isEditing && (
                            <span className="flex items-center gap-1 text-xs font-semibold text-[#1e3a5f] bg-blue-50 px-2 py-0.5 rounded-full">
                              <Radio size={10} className="animate-pulse" /> Saisie en cours
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          {!isEditing && canEdit && (
                            <button onClick={() => startEditing(match)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-[#1e3a5f] transition-all">
                              <Edit3 size={14} />
                            </button>
                          )}
                          {isEditing && (
                            <button onClick={() => setEditingMatchId(null)} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-all">
                              <X size={14} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="p-4 space-y-3">
                        {/* Athletes */}
                        <div className="space-y-2">
                          {/* Red athlete */}
                          <div className={`flex items-center justify-between rounded-xl px-3 py-2.5 ${match.winner_side === 'red' || entry.winner === 'red' ? 'bg-red-100 border border-red-300' : 'bg-red-50'}`}>
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-3 h-3 rounded-full bg-red-500 flex-shrink-0" />
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-800 truncate">{match.athlete_red_name}</p>
                                {match.athlete_red_club && <p className="text-xs text-slate-500 truncate">{match.athlete_red_club}</p>}
                              </div>
                              {(match.winner_side === 'red' || entry.winner === 'red') && <Crown size={14} className="text-amber-500 flex-shrink-0" />}
                            </div>
                            {isEditing ? (
                              <div className="flex items-center gap-1.5 flex-shrink-0">
                                <ScoreBtn label={<Minus size={14} />} onClick={() => updateEntry(match.id, { scoreRed: Math.max(0, entry.scoreRed - 1) })} color="bg-red-100 text-red-700 hover:bg-red-200" />
                                <span className="text-2xl font-black text-red-600 w-10 text-center">{entry.scoreRed}</span>
                                <ScoreBtn label={<Plus size={14} />} onClick={() => updateEntry(match.id, { scoreRed: entry.scoreRed + 1 })} color="bg-red-500 text-white hover:bg-red-600" />
                              </div>
                            ) : (
                              <span className="text-2xl font-black text-red-600">{match.score_red}</span>
                            )}
                          </div>

                          {/* Blue athlete */}
                          <div className={`flex items-center justify-between rounded-xl px-3 py-2.5 ${match.winner_side === 'blue' || entry.winner === 'blue' ? 'bg-blue-100 border border-blue-300' : 'bg-blue-50'}`}>
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-3 h-3 rounded-full bg-blue-500 flex-shrink-0" />
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-800 truncate">{match.athlete_blue_name}</p>
                                {match.athlete_blue_club && <p className="text-xs text-slate-500 truncate">{match.athlete_blue_club}</p>}
                              </div>
                              {(match.winner_side === 'blue' || entry.winner === 'blue') && <Crown size={14} className="text-amber-500 flex-shrink-0" />}
                            </div>
                            {isEditing ? (
                              <div className="flex items-center gap-1.5 flex-shrink-0">
                                <ScoreBtn label={<Minus size={14} />} onClick={() => updateEntry(match.id, { scoreBlue: Math.max(0, entry.scoreBlue - 1) })} color="bg-blue-100 text-blue-700 hover:bg-blue-200" />
                                <span className="text-2xl font-black text-blue-600 w-10 text-center">{entry.scoreBlue}</span>
                                <ScoreBtn label={<Plus size={14} />} onClick={() => updateEntry(match.id, { scoreBlue: entry.scoreBlue + 1 })} color="bg-blue-500 text-white hover:bg-blue-600" />
                              </div>
                            ) : (
                              <span className="text-2xl font-black text-blue-600">{match.score_blue}</span>
                            )}
                          </div>
                        </div>

                        {/* Penalties row (edit mode) */}
                        {isEditing && (
                          <div className="grid grid-cols-2 gap-2">
                            <div className="bg-amber-50 rounded-xl p-2.5">
                              <p className="text-xs font-semibold text-amber-700 mb-1.5 flex items-center gap-1"><Flag size={10} /> Pénalités Rouge</p>
                              <div className="flex items-center gap-2">
                                <button onClick={() => updateEntry(match.id, { penaltiesRed: Math.max(0, entry.penaltiesRed - 1) })} className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 font-bold flex items-center justify-center hover:bg-amber-200 transition-all">−</button>
                                <span className="text-lg font-black text-amber-700 flex-1 text-center">{entry.penaltiesRed}</span>
                                <button onClick={() => updateEntry(match.id, { penaltiesRed: entry.penaltiesRed + 1 })} className="w-7 h-7 rounded-lg bg-amber-500 text-white font-bold flex items-center justify-center hover:bg-amber-600 transition-all">+</button>
                              </div>
                            </div>
                            <div className="bg-amber-50 rounded-xl p-2.5">
                              <p className="text-xs font-semibold text-amber-700 mb-1.5 flex items-center gap-1"><Flag size={10} /> Pénalités Bleu</p>
                              <div className="flex items-center gap-2">
                                <button onClick={() => updateEntry(match.id, { penaltiesBlue: Math.max(0, entry.penaltiesBlue - 1) })} className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 font-bold flex items-center justify-center hover:bg-amber-200 transition-all">−</button>
                                <span className="text-lg font-black text-amber-700 flex-1 text-center">{entry.penaltiesBlue}</span>
                                <button onClick={() => updateEntry(match.id, { penaltiesBlue: entry.penaltiesBlue + 1 })} className="w-7 h-7 rounded-lg bg-amber-500 text-white font-bold flex items-center justify-center hover:bg-amber-600 transition-all">+</button>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Winner selection (edit mode) */}
                        {isEditing && (
                          <div>
                            <p className="text-xs font-semibold text-slate-500 mb-1.5">Vainqueur</p>
                            <div className="flex gap-2">
                              {(['red', 'blue', 'draw'] as const).map(w => (
                                <button
                                  key={w}
                                  onClick={() => updateEntry(match.id, { winner: w })}
                                  className={`flex-1 py-2 rounded-xl text-xs font-bold border-2 transition-all ${entry.winner === w
                                    ? w === 'red' ? 'bg-red-500 text-white border-red-500' : w === 'blue' ? 'bg-blue-500 text-white border-blue-500' : 'bg-slate-500 text-white border-slate-500' :'bg-white text-slate-500 border-slate-200 hover:border-slate-300'}`}
                                >
                                  {w === 'red' ? '🔴 Rouge' : w === 'blue' ? '🔵 Bleu' : '🤝 Nul'}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Notes (edit mode) */}
                        {isEditing && (
                          <textarea
                            value={entry.notes}
                            onChange={e => updateEntry(match.id, { notes: e.target.value })}
                            placeholder="Notes (optionnel)..."
                            rows={2}
                            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-700 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 resize-none"
                          />
                        )}

                        {/* Penalties display (view mode) */}
                        {!isEditing && (match.penalties_red > 0 || match.penalties_blue > 0) && (
                          <div className="flex gap-2 text-xs text-amber-700">
                            {match.penalties_red > 0 && <span className="bg-amber-50 px-2 py-0.5 rounded-full">🔴 {match.penalties_red} pén.</span>}
                            {match.penalties_blue > 0 && <span className="bg-amber-50 px-2 py-0.5 rounded-full">🔵 {match.penalties_blue} pén.</span>}
                          </div>
                        )}

                        {/* Save button */}
                        {isEditing && (
                          <button
                            onClick={() => saveScore(match.id)}
                            disabled={saving || !entry.winner}
                            className="w-full py-2.5 rounded-xl bg-[#1e3a5f] text-white text-sm font-bold flex items-center justify-center gap-2 hover:bg-[#162d4a] transition-all disabled:opacity-50 shadow-md"
                          >
                            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                            Enregistrer le Score
                          </button>
                        )}

                        {/* View mode winner */}
                        {!isEditing && match.winner_side && (
                          <div className={`text-center py-1.5 rounded-xl text-xs font-bold ${match.winner_side === 'red' ? 'bg-red-50 text-red-700' : match.winner_side === 'blue' ? 'bg-blue-50 text-blue-700' : 'bg-slate-50 text-slate-600'}`}>
                            <Crown size={12} className="inline mr-1" />
                            Vainqueur: {match.winner_side === 'red' ? match.athlete_red_name : match.winner_side === 'blue' ? match.athlete_blue_name : 'Match nul'}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ─── Tab: Classements ───────────────────────────────────────── */}
        {activeTab === 'rankings' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1e3a5f]">Classements Athlètes</h2>
              <button onClick={fetchRankings} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-all shadow-sm">
                <RefreshCw size={12} /> Actualiser
              </button>
            </div>

            {rankings.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400">
                <Trophy size={32} className="mx-auto mb-2 opacity-30" />
                <p className="text-sm">Aucun classement disponible pour ce round.</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <th className="text-left px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Rang</th>
                        <th className="text-left px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Athlète</th>
                        <th className="text-left px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Club</th>
                        <th className="text-left px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Poomsae</th>
                        <th className="text-right px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Précision</th>
                        <th className="text-right px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Présentation</th>
                        <th className="text-right px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Déductions</th>
                        <th className="text-right px-4 py-3 text-xs font-bold text-slate-500 uppercase tracking-wide">Score Final</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rankings.map((r, idx) => (
                        <tr key={r.id} className={`hover:bg-slate-50 transition-colors ${idx === 0 ? 'bg-amber-50/50' : idx === 1 ? 'bg-slate-50/50' : idx === 2 ? 'bg-orange-50/50' : ''}`}>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              {idx === 0 && <span className="text-lg">🥇</span>}
                              {idx === 1 && <span className="text-lg">🥈</span>}
                              {idx === 2 && <span className="text-lg">🥉</span>}
                              {idx > 2 && <span className="text-sm font-bold text-slate-500">#{r.rank_position ?? idx + 1}</span>}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-800">{r.athlete_name}</td>
                          <td className="px-4 py-3 text-slate-500">{r.athlete_club ?? '—'}</td>
                          <td className="px-4 py-3 text-slate-600">{r.poomsae_name}</td>
                          <td className="px-4 py-3 text-right font-mono text-slate-700">{r.score_accuracy.toFixed(2)}</td>
                          <td className="px-4 py-3 text-right font-mono text-slate-700">{r.score_presentation.toFixed(2)}</td>
                          <td className="px-4 py-3 text-right font-mono text-red-500">-{r.deductions.toFixed(2)}</td>
                          <td className="px-4 py-3 text-right font-black text-[#1e3a5f]">{(r.final_score ?? r.score_total).toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ─── Tab: Tatamis ───────────────────────────────────────────── */}
        {activeTab === 'tatami' && (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#1e3a5f]">Assignations Tatamis — Temps Réel</h2>
              <div className="flex items-center gap-2 flex-wrap">
                {/* Tatami filter */}
                <select
                  value={filterTatami ?? ''}
                  onChange={e => setFilterTatami(e.target.value ? Number(e.target.value) : null)}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20"
                >
                  <option value="">Tous les tatamis</option>
                  {uniqueTatamis.map(t => <option key={t} value={t}>Tatami {t}</option>)}
                </select>
                {/* Status filter */}
                <select
                  value={filterStatus}
                  onChange={e => setFilterStatus(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20"
                >
                  <option value="all">Tous statuts</option>
                  <option value="planifié">Planifié</option>
                  <option value="confirmé">Confirmé</option>
                  <option value="en_cours">En cours</option>
                  <option value="terminé">Terminé</option>
                  <option value="conflit">Conflit</option>
                </select>
                <button onClick={fetchAthleteAssignments} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-all shadow-sm">
                  <RefreshCw size={12} /> Sync
                </button>
              </div>
            </div>

            {/* Tatami slots grid */}
            {tatamiSlots.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {tatamiSlots.slice(0, 9).map(slot => (
                  <div key={slot.id} className={`bg-white rounded-2xl border-2 shadow-sm p-4 ${slot.slot_status === 'in_progress' ? 'border-blue-300 ring-2 ring-blue-100' : slot.slot_status === 'completed' ? 'border-green-200' : 'border-slate-200'}`}>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <TatamiBadge number={slot.tatami_number} active={slot.slot_status === 'in_progress'} />
                        <span className="text-sm font-bold text-slate-700">{slot.category_name}</span>
                      </div>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_COLORS[slot.slot_status] ?? 'bg-slate-100 text-slate-600'}`}>
                        {slot.slot_status}
                      </span>
                    </div>
                    <div className="space-y-1.5 mb-3">
                      <div className="flex items-center gap-2 bg-red-50 rounded-xl px-2.5 py-1.5">
                        <div className="w-2 h-2 rounded-full bg-red-500" />
                        <span className="text-xs font-semibold text-slate-700 truncate">{slot.red_athlete || '—'}</span>
                      </div>
                      <div className="flex items-center gap-2 bg-blue-50 rounded-xl px-2.5 py-1.5">
                        <div className="w-2 h-2 rounded-full bg-blue-500" />
                        <span className="text-xs font-semibold text-slate-700 truncate">{slot.blue_athlete || '—'}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-3">
                      <span className="flex items-center gap-1"><Clock size={10} /> {formatTime(slot.scheduled_time)}</span>
                      <span className="text-slate-400">{slot.round_name}</span>
                    </div>
                    {canEdit && slot.slot_status !== 'completed' && (
                      <div className="flex gap-1.5">
                        {slot.slot_status === 'scheduled' && (
                          <button onClick={() => updateSlotStatus(slot.id, 'in_progress')} className="flex-1 py-1.5 rounded-xl bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-1 hover:bg-blue-600 transition-all">
                            <Play size={10} /> Démarrer
                          </button>
                        )}
                        {slot.slot_status === 'in_progress' && (
                          <button onClick={() => updateSlotStatus(slot.id, 'completed')} className="flex-1 py-1.5 rounded-xl bg-green-500 text-white text-xs font-bold flex items-center justify-center gap-1 hover:bg-green-600 transition-all">
                            <CheckCircle2 size={10} /> Terminer
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Athlete assignments table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-700">Assignations Athlètes ({filteredAssignments.length})</h3>
                {filteredAssignments.filter(a => a.conflict_detected).length > 0 && (
                  <span className="flex items-center gap-1 text-xs font-semibold text-red-600 bg-red-50 px-2 py-0.5 rounded-full">
                    <AlertTriangle size={10} /> {filteredAssignments.filter(a => a.conflict_detected).length} conflit(s)
                  </span>
                )}
              </div>
              {filteredAssignments.length === 0 ? (
                <div className="p-8 text-center text-slate-400">
                  <MapPin size={24} className="mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Aucune assignation trouvée.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100">
                        <th className="text-left px-4 py-2.5 text-xs font-bold text-slate-500 uppercase tracking-wide">Tatami</th>
                        <th className="text-left px-4 py-2.5 text-xs font-bold text-slate-500 uppercase tracking-wide">Athlète</th>
                        <th className="text-left px-4 py-2.5 text-xs font-bold text-slate-500 uppercase tracking-wide">Club</th>
                        <th className="text-left px-4 py-2.5 text-xs font-bold text-slate-500 uppercase tracking-wide">Catégorie</th>
                        <th className="text-left px-4 py-2.5 text-xs font-bold text-slate-500 uppercase tracking-wide">Discipline</th>
                        <th className="text-left px-4 py-2.5 text-xs font-bold text-slate-500 uppercase tracking-wide">Horaire</th>
                        <th className="text-left px-4 py-2.5 text-xs font-bold text-slate-500 uppercase tracking-wide">Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {filteredAssignments.map(a => (
                        <tr key={a.id} className={`hover:bg-slate-50 transition-colors ${a.conflict_detected ? 'bg-red-50/50' : ''}`}>
                          <td className="px-4 py-2.5">
                            <TatamiBadge number={a.tatami_number} active={a.assignment_status === 'en_cours'} />
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-slate-800">
                            {a.athlete_name}
                            {a.conflict_detected && <AlertTriangle size={12} className="inline ml-1 text-red-500" role="img" aria-label={a.conflict_reason ?? 'Conflit détecté'} />}
                          </td>
                          <td className="px-4 py-2.5 text-slate-500">{a.athlete_club}</td>
                          <td className="px-4 py-2.5 text-slate-600">{a.category_name}</td>
                          <td className="px-4 py-2.5">
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${DISCIPLINE_COLORS[a.discipline as Discipline] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                              {DISCIPLINE_LABELS[a.discipline as Discipline] ?? a.discipline}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-slate-500 text-xs">
                            {formatTime(a.time_slot_start)}
                            {a.time_slot_end && <> → {formatTime(a.time_slot_end)}</>}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_COLORS[a.assignment_status] ?? 'bg-slate-100 text-slate-600'}`}>
                              {a.assignment_status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ─── Tab: Résultats ─────────────────────────────────────────── */}
        {activeTab === 'outcomes' && (
          <div className="space-y-3">
            <h2 className="text-base font-bold text-[#1e3a5f]">Résultats de Compétition</h2>

            {/* Stats cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Matchs joués', value: completedMatches.length, color: 'text-[#1e3a5f]', bg: 'bg-blue-50', icon: <Swords size={16} /> },
                { label: 'Victoires Rouge', value: redWins, color: 'text-red-600', bg: 'bg-red-50', icon: <Crown size={16} /> },
                { label: 'Victoires Bleu', value: blueWins, color: 'text-blue-600', bg: 'bg-blue-50', icon: <Crown size={16} /> },
                { label: 'Matchs nuls', value: draws, color: 'text-slate-600', bg: 'bg-slate-50', icon: <Target size={16} /> },
              ].map((s, i) => (
                <div key={i} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${s.bg} ${s.color}`}>{s.icon}</div>
                  <div>
                    <div className={`text-2xl font-black ${s.color}`}>{s.value}</div>
                    <div className="text-xs text-slate-500">{s.label}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Win rate bar */}
            {completedMatches.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3">Répartition des Victoires</p>
                <div className="flex rounded-xl overflow-hidden h-8">
                  {redWins > 0 && (
                    <div className="bg-red-500 flex items-center justify-center text-white text-xs font-bold transition-all" style={{ width: `${(redWins / completedMatches.length) * 100}%` }}>
                      {Math.round((redWins / completedMatches.length) * 100)}%
                    </div>
                  )}
                  {draws > 0 && (
                    <div className="bg-slate-400 flex items-center justify-center text-white text-xs font-bold transition-all" style={{ width: `${(draws / completedMatches.length) * 100}%` }}>
                      {Math.round((draws / completedMatches.length) * 100)}%
                    </div>
                  )}
                  {blueWins > 0 && (
                    <div className="bg-blue-500 flex items-center justify-center text-white text-xs font-bold transition-all" style={{ width: `${(blueWins / completedMatches.length) * 100}%` }}>
                      {Math.round((blueWins / completedMatches.length) * 100)}%
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-4 mt-2 text-xs text-slate-500">
                  <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-red-500 inline-block" /> Rouge</span>
                  {draws > 0 && <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-slate-400 inline-block" /> Nul</span>}
                  <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-blue-500 inline-block" /> Bleu</span>
                </div>
              </div>
            )}

            {/* Completed matches list */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-700">Résultats Détaillés ({completedMatches.length})</h3>
              </div>
              {completedMatches.length === 0 ? (
                <div className="p-8 text-center text-slate-400">
                  <Trophy size={24} className="mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Aucun résultat disponible pour ce round.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-50">
                  {completedMatches.map(m => (
                    <div key={m.id} className="px-4 py-3 flex items-center gap-3 hover:bg-slate-50 transition-colors">
                      <span className="text-xs font-bold text-slate-400 w-12">#{m.match_number}</span>
                      <div className="flex-1 grid grid-cols-3 gap-2 items-center">
                        <div className={`text-right ${m.winner_side === 'red' ? 'font-black text-red-600' : 'text-slate-600'}`}>
                          <p className="text-sm truncate">{m.athlete_red_name}</p>
                          {m.athlete_red_club && <p className="text-xs text-slate-400 truncate">{m.athlete_red_club}</p>}
                        </div>
                        <div className="text-center">
                          <div className="flex items-center justify-center gap-2">
                            <span className={`text-xl font-black ${m.winner_side === 'red' ? 'text-red-600' : 'text-slate-400'}`}>{m.score_red}</span>
                            <span className="text-slate-300 font-bold">—</span>
                            <span className={`text-xl font-black ${m.winner_side === 'blue' ? 'text-blue-600' : 'text-slate-400'}`}>{m.score_blue}</span>
                          </div>
                          {m.winner_side && (
                            <span className={`text-xs font-semibold ${m.winner_side === 'red' ? 'text-red-500' : m.winner_side === 'blue' ? 'text-blue-500' : 'text-slate-500'}`}>
                              {m.winner_side === 'draw' ? 'Nul' : `Vict. ${m.winner_side === 'red' ? 'Rouge' : 'Bleu'}`}
                            </span>
                          )}
                        </div>
                        <div className={`text-left ${m.winner_side === 'blue' ? 'font-black text-blue-600' : 'text-slate-600'}`}>
                          <p className="text-sm truncate">{m.athlete_blue_name}</p>
                          {m.athlete_blue_club && <p className="text-xs text-slate-400 truncate">{m.athlete_blue_club}</p>}
                        </div>
                      </div>
                      {m.winner_side && m.winner_side !== 'draw' && (
                        <Crown size={14} className={m.winner_side === 'red' ? 'text-red-400' : 'text-blue-400'} />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

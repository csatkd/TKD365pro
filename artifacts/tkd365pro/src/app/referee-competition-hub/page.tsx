'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { syncKyorugiProgression } from '@/lib/syncKyorugiProgression';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useRefereeGuard } from '@/hooks/useRefereeGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Shield, Calendar, Swords, Trophy, Clock, MapPin, RefreshCw, CheckCircle2, XCircle, ChevronDown, ChevronUp, Target, Save, X, Plus, Minus, Filter, Activity,  } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type AssignmentStatus = 'pending' | 'confirmed' | 'declined' | 'completed';
type RefereeRoleType = 'arbitre_central' | 'arbitre_lateral' | 'juge_poomsae' | 'superviseur';
type MatchStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
type ActiveTab = 'assignments' | 'schedule' | 'score_entry' | 'results';

interface Competition {
  id: string;
  name: string;
  status: string | null;
  date_start: string | null;
  date_end: string | null;
  location: string | null;
  city: string | null;
  comp_type: string | null;
}

interface RefereeAssignment {
  id: string;
  referee_id: string | null;
  competition_id: string | null;
  referee_role: RefereeRoleType;
  assignment_status: AssignmentStatus;
  assigned_date: string;
  match_date: string | null;
  location: string | null;
  notes: string | null;
  confirmed_at: string | null;
  created_at: string;
  competition?: Competition | null;
}

interface KyorugiMatch {
  id: string;
  competition_id: string;
  round_name: string;
  match_number: number;
  tatami: number | null;
  scheduled_time: string | null;
  red_name: string | null;
  red_club: string | null;
  red_score: number;
  red_penalties: number;
  blue_name: string | null;
  blue_club: string | null;
  blue_score: number;
  blue_penalties: number;
  winner_side: string | null;
  win_method: string | null;
  match_status: MatchStatus;
  competition?: { name: string } | null;
}

interface ScoreEntryState {
  matchId: string;
  redScore: number;
  redPenalties: number;
  blueScore: number;
  bluePenalties: number;
  winnerSide: 'red' | 'blue' | 'draw' | '';
  winMethod: string;
  matchStatus: MatchStatus;
}

interface CompetitionResult {
  id: string;
  competition_id: string | null;
  category_name: string;
  event_type: string;
  athlete_name: string;
  athlete_club: string | null;
  final_rank: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  total_score: number | null;
  ranking_points_awarded: number;
  competition?: { name: string } | null;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<AssignmentStatus, { label: string; color: string; bg: string; icon: React.ElementType }> = {
  pending:   { label: 'En attente',  color: 'text-amber-700',  bg: 'bg-amber-50 border-amber-200',  icon: Clock },
  confirmed: { label: 'Confirmé',    color: 'text-blue-700',   bg: 'bg-blue-50 border-blue-200',    icon: CheckCircle2 },
  declined:  { label: 'Refusé',      color: 'text-red-700',    bg: 'bg-red-50 border-red-200',      icon: XCircle },
  completed: { label: 'Terminé',     color: 'text-green-700',  bg: 'bg-green-50 border-green-200',  icon: CheckCircle2 },
};

const ROLE_CONFIG: Record<RefereeRoleType, { label: string; color: string; bg: string }> = {
  arbitre_central: { label: 'Arbitre Central',  color: 'text-primary-700', bg: 'bg-primary-100' },
  arbitre_lateral: { label: 'Arbitre Latéral',  color: 'text-blue-700',    bg: 'bg-blue-100' },
  juge_poomsae:    { label: 'Juge Poomsae',     color: 'text-purple-700',  bg: 'bg-purple-100' },
  superviseur:     { label: 'Superviseur',       color: 'text-navy-700',    bg: 'bg-navy-100' },
};

const MATCH_STATUS_CONFIG: Record<MatchStatus, { label: string; color: string; bg: string; pulse?: boolean }> = {
  scheduled:   { label: 'Programmé',  color: 'text-slate-600',  bg: 'bg-slate-100' },
  in_progress: { label: 'En cours',   color: 'text-green-700',  bg: 'bg-green-100', pulse: true },
  completed:   { label: 'Terminé',    color: 'text-blue-700',   bg: 'bg-blue-100' },
  cancelled:   { label: 'Annulé',     color: 'text-red-600',    bg: 'bg-red-100' },
};

const WIN_METHODS = ['', 'points', 'gam_jeom', 'RSC', 'DSQ', 'withdrawal'];
const WIN_METHOD_LABELS: Record<string, string> = {
  '': '—',
  points: 'Points',
  gam_jeom: 'Gam-Jeom',
  RSC: 'RSC',
  DSQ: 'Disqualification',
  withdrawal: 'Abandon',
};

const MEDAL_CONFIG = {
  gold:   { label: '🥇 Or',    color: 'text-yellow-700', bg: 'bg-yellow-50 border-yellow-200' },
  silver: { label: '🥈 Argent', color: 'text-slate-600',  bg: 'bg-slate-50 border-slate-200' },
  bronze: { label: '🥉 Bronze', color: 'text-amber-700',  bg: 'bg-amber-50 border-amber-200' },
};

const TABS: { key: ActiveTab; label: string; icon: React.ElementType }[] = [
  { key: 'assignments', label: 'Désignations',    icon: Shield },
  { key: 'schedule',    label: 'Programme',       icon: Calendar },
  { key: 'score_entry', label: 'Saisie Scores',   icon: Swords },
  { key: 'results',     label: 'Résultats',       icon: Trophy },
];

// ─── Score Entry Modal ────────────────────────────────────────────────────────

function ScoreEntryModal({
  match,
  onClose,
  onSave,
}: {
  match: KyorugiMatch;
  onClose: () => void;
  onSave: (state: ScoreEntryState) => Promise<void>;
}) {
  const [state, setState] = useState<ScoreEntryState>({
    matchId: match.id,
    redScore: match.red_score,
    redPenalties: match.red_penalties,
    blueScore: match.blue_score,
    bluePenalties: match.blue_penalties,
    winnerSide: (match.winner_side as 'red' | 'blue' | 'draw' | '') || '',
    winMethod: match.win_method || '',
    matchStatus: match.match_status,
  });
  const [saving, setSaving] = useState(false);

  const adj = (field: keyof ScoreEntryState, delta: number) => {
    setState(prev => {
      const cur = prev[field] as number;
      return { ...prev, [field]: Math.max(0, cur + delta) };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    await onSave(state);
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-900/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-100">
          <div>
            <p className="text-xs text-navy-400 font-500 uppercase tracking-wide">Match #{match.match_number} — {match.round_name}</p>
            <h3 className="text-base font-700 text-navy-800">{match.competition?.name || 'Compétition'}</h3>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-navy-50 text-navy-400 hover:text-navy-700 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Scores */}
        <div className="px-6 py-5 grid grid-cols-2 gap-4">
          {/* Red */}
          <div className="rounded-xl bg-red-50 border border-red-200 p-4">
            <p className="text-xs font-700 text-red-700 uppercase tracking-wide mb-1">Rouge</p>
            <p className="text-sm font-600 text-navy-800 truncate mb-3">{match.red_name || '—'}</p>
            <p className="text-xs text-navy-500 mb-1">Score</p>
            <div className="flex items-center gap-2 mb-3">
              <button onClick={() => adj('redScore', -1)} className="w-7 h-7 rounded-lg bg-white border border-red-200 flex items-center justify-center text-red-600 hover:bg-red-100 transition-colors"><Minus size={13} /></button>
              <span className="text-2xl font-800 text-red-700 w-10 text-center">{state.redScore}</span>
              <button onClick={() => adj('redScore', 1)} className="w-7 h-7 rounded-lg bg-white border border-red-200 flex items-center justify-center text-red-600 hover:bg-red-100 transition-colors"><Plus size={13} /></button>
            </div>
            <p className="text-xs text-navy-500 mb-1">Gam-Jeom</p>
            <div className="flex items-center gap-2">
              <button onClick={() => adj('redPenalties', -1)} className="w-7 h-7 rounded-lg bg-white border border-red-200 flex items-center justify-center text-red-600 hover:bg-red-100 transition-colors"><Minus size={13} /></button>
              <span className="text-lg font-700 text-red-600 w-10 text-center">{state.redPenalties}</span>
              <button onClick={() => adj('redPenalties', 1)} className="w-7 h-7 rounded-lg bg-white border border-red-200 flex items-center justify-center text-red-600 hover:bg-red-100 transition-colors"><Plus size={13} /></button>
            </div>
          </div>

          {/* Blue */}
          <div className="rounded-xl bg-blue-50 border border-blue-200 p-4">
            <p className="text-xs font-700 text-blue-700 uppercase tracking-wide mb-1">Bleu</p>
            <p className="text-sm font-600 text-navy-800 truncate mb-3">{match.blue_name || '—'}</p>
            <p className="text-xs text-navy-500 mb-1">Score</p>
            <div className="flex items-center gap-2 mb-3">
              <button onClick={() => adj('blueScore', -1)} className="w-7 h-7 rounded-lg bg-white border border-blue-200 flex items-center justify-center text-blue-600 hover:bg-blue-100 transition-colors"><Minus size={13} /></button>
              <span className="text-2xl font-800 text-blue-700 w-10 text-center">{state.blueScore}</span>
              <button onClick={() => adj('blueScore', 1)} className="w-7 h-7 rounded-lg bg-white border border-blue-200 flex items-center justify-center text-blue-600 hover:bg-blue-100 transition-colors"><Plus size={13} /></button>
            </div>
            <p className="text-xs text-navy-500 mb-1">Gam-Jeom</p>
            <div className="flex items-center gap-2">
              <button onClick={() => adj('bluePenalties', -1)} className="w-7 h-7 rounded-lg bg-white border border-blue-200 flex items-center justify-center text-blue-600 hover:bg-blue-100 transition-colors"><Minus size={13} /></button>
              <span className="text-lg font-700 text-blue-600 w-10 text-center">{state.bluePenalties}</span>
              <button onClick={() => adj('bluePenalties', 1)} className="w-7 h-7 rounded-lg bg-white border border-blue-200 flex items-center justify-center text-blue-600 hover:bg-blue-100 transition-colors"><Plus size={13} /></button>
            </div>
          </div>
        </div>

        {/* Winner & Method */}
        <div className="px-6 pb-4 grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-600 text-navy-600 mb-1.5 block">Vainqueur</label>
            <select
              value={state.winnerSide}
              onChange={e => setState(prev => ({ ...prev, winnerSide: e.target.value as 'red' | 'blue' | 'draw' | '' }))}
              className="w-full text-sm border border-navy-200 rounded-lg px-3 py-2 bg-white text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-400"
            >
              <option value="">— Aucun —</option>
              <option value="red">Rouge</option>
              <option value="blue">Bleu</option>
              <option value="draw">Nul</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-600 text-navy-600 mb-1.5 block">Méthode</label>
            <select
              value={state.winMethod}
              onChange={e => setState(prev => ({ ...prev, winMethod: e.target.value }))}
              className="w-full text-sm border border-navy-200 rounded-lg px-3 py-2 bg-white text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-400"
            >
              {WIN_METHODS.map(m => (
                <option key={m} value={m}>{WIN_METHOD_LABELS[m]}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Status */}
        <div className="px-6 pb-5">
          <label className="text-xs font-600 text-navy-600 mb-1.5 block">Statut du match</label>
          <select
            value={state.matchStatus}
            onChange={e => setState(prev => ({ ...prev, matchStatus: e.target.value as MatchStatus }))}
            className="w-full text-sm border border-navy-200 rounded-lg px-3 py-2 bg-white text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-400"
          >
            <option value="scheduled">Programmé</option>
            <option value="in_progress">En cours</option>
            <option value="completed">Terminé</option>
            <option value="cancelled">Annulé</option>
          </select>
        </div>

        {/* Actions */}
        <div className="flex gap-3 px-6 pb-5">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl border border-navy-200 text-sm font-600 text-navy-600 hover:bg-navy-50 transition-colors">
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-600 hover:bg-primary-700 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
          >
            {saving ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function RefereeCompetitionHubPage() {
  const { user, profile, loading: authLoading, isSuperAdmin } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useRefereeGuard();
  const supabase = createClient();
  const { toasts, removeToast, success: toastSuccess, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('assignments');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [assignments, setAssignments] = useState<RefereeAssignment[]>([]);
  const [matches, setMatches] = useState<KyorugiMatch[]>([]);
  const [results, setResults] = useState<CompetitionResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [scoreModal, setScoreModal] = useState<KyorugiMatch | null>(null);
  const [statusFilter, setStatusFilter] = useState<MatchStatus | 'all'>('all');
  const [expandedAssignment, setExpandedAssignment] = useState<string | null>(null);

  const isAllowed = !authLoading && (isSuperAdmin || (profile && ['arbitre', 'federation', 'ligue'].includes(profile.role)));

  // ─── Fetch ────────────────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, status, date_start, date_end, location, city, comp_type')
      .order('date_start', { ascending: false });
    const list = (data || []) as Competition[];
    setCompetitions(list);
    if (list.length > 0 && !selectedCompId) setSelectedCompId(list[0].id);
  }, [supabase, selectedCompId]);

  const fetchAssignments = useCallback(async () => {
    if (!user) return;
    const query = supabase
      .from('referee_assignments')
      .select('*, competition:competitions(id, name, status, date_start, date_end, location, city, comp_type)')
      .order('match_date', { ascending: true });
    if (!isSuperAdmin && profile?.role === 'arbitre') {
      query.eq('referee_id', profile.id);
    }
    const { data, error } = await query;
    if (error) { toastError('Erreur lors du chargement des désignations'); return; }
    setAssignments((data || []) as RefereeAssignment[]);
  }, [user, profile, isSuperAdmin, supabase]);

  const fetchMatches = useCallback(async () => {
    if (!selectedCompId) return;
    const { data, error } = await supabase
      .from('kyorugi_matches')
      .select('*, competition:competitions!kyorugi_matches_competition_id_fkey(name)')
      .eq('competition_id', selectedCompId)
      .order('tatami', { ascending: true })
      .order('match_number', { ascending: true });
    if (error) { toastError('Erreur lors du chargement des matchs'); return; }
    setMatches((data || []) as KyorugiMatch[]);
  }, [selectedCompId, supabase]);

  const fetchResults = useCallback(async () => {
    if (!selectedCompId) return;
    const { data, error } = await supabase
      .from('competition_final_results')
      .select('*, competition:competitions(name)')
      .eq('competition_id', selectedCompId)
      .order('final_rank', { ascending: true });
    if (error) { toastError('Erreur lors du chargement des résultats'); return; }
    setResults((data || []) as CompetitionResult[]);
  }, [selectedCompId, supabase]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await fetchCompetitions();
    await fetchAssignments();
    setLoading(false);
  }, [fetchCompetitions, fetchAssignments]);

  useEffect(() => {
    if (!authLoading && user) loadAll();
    else if (!authLoading && !user) setLoading(false);
  }, [authLoading, user, loadAll]);

  useEffect(() => {
    if (selectedCompId) {
      fetchMatches();
      fetchResults();
    }
  }, [selectedCompId, fetchMatches, fetchResults]);

  // ─── Actions ──────────────────────────────────────────────────────────────

  const handleAssignmentStatus = async (id: string, newStatus: AssignmentStatus) => {
    setUpdatingId(id);
    const updateData: Record<string, unknown> = { assignment_status: newStatus };
    if (newStatus === 'confirmed') updateData.confirmed_at = new Date().toISOString();
    const { error } = await supabase.from('referee_assignments').update(updateData).eq('id', id);
    if (error) toastError('Erreur lors de la mise à jour');
    else {
      toastSuccess(newStatus === 'confirmed' ? 'Désignation confirmée ✓' : 'Désignation refusée');
      await fetchAssignments();
    }
    setUpdatingId(null);
  };

  const handleSaveScore = async (state: ScoreEntryState) => {
    const { error } = await supabase
      .from('kyorugi_matches')
      .update({
        red_score: state.redScore,
        red_penalties: state.redPenalties,
        blue_score: state.blueScore,
        blue_penalties: state.bluePenalties,
        winner_side: state.winnerSide || null,
        win_method: state.winMethod || '',
        match_status: state.matchStatus,
      })
      .eq('id', state.matchId);
    if (error) { toastError('Erreur lors de la sauvegarde'); return; }
    toastSuccess('Score enregistré ✓');
    const warning = await syncKyorugiProgression(selectedCompId);
    if (warning) toastError(warning);
    setScoreModal(null);
    await fetchMatches();
  };

  // ─── Derived ──────────────────────────────────────────────────────────────

  const filteredMatches = matches.filter(m =>
    statusFilter === 'all' || m.match_status === statusFilter
  );

  const pendingCount = assignments.filter(a => a.assignment_status === 'pending').length;
  const confirmedCount = assignments.filter(a => a.assignment_status === 'confirmed').length;
  const inProgressCount = matches.filter(m => m.match_status === 'in_progress').length;
  const completedMatchCount = matches.filter(m => m.match_status === 'completed').length;

  const formatDate = (d: string | null) => {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const formatTime = (d: string | null) => {
    if (!d) return '—';
    return new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  };

  // ─── Guards ───────────────────────────────────────────────────────────────

  if (authLoading || guardLoading || loading) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-3 border-primary-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-navy-500">Chargement...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!user || !isAllowed) {
    return (
      <div className="min-h-screen bg-navy-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="text-center max-w-sm">
            <div className="w-16 h-16 rounded-2xl bg-amber-100 flex items-center justify-center mx-auto mb-4">
              <Shield size={28} className="text-amber-600" />
            </div>
            <h2 className="text-xl font-700 text-navy-800 mb-2">Accès restreint</h2>
            <p className="text-sm text-navy-500">Cette section est réservée aux arbitres et administrateurs fédéraux.</p>
          </div>
        </div>
      </div>
    );
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      {scoreModal && (
        <ScoreEntryModal
          match={scoreModal}
          onClose={() => setScoreModal(null)}
          onSave={handleSaveScore}
        />
      )}

      <div className="max-w-6xl mx-auto px-4 py-6">
        {/* Page Header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
                <Shield size={16} className="text-primary-600" />
              </div>
              <h1 className="text-xl font-800 text-navy-900">Espace Arbitre — Compétitions</h1>
            </div>
            <p className="text-sm text-navy-500 ml-10">Désignations, programme des matchs et saisie des scores</p>
          </div>
          <button
            onClick={() => { fetchAssignments(); fetchMatches(); fetchResults(); }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-navy-200 text-sm font-500 text-navy-600 hover:bg-white transition-colors"
          >
            <RefreshCw size={14} />
            Actualiser
          </button>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          {[
            { label: 'Désignations en attente', value: pendingCount, icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50 border-amber-200' },
            { label: 'Désignations confirmées', value: confirmedCount, icon: CheckCircle2, color: 'text-blue-600', bg: 'bg-blue-50 border-blue-200' },
            { label: 'Matchs en cours', value: inProgressCount, icon: Activity, color: 'text-green-600', bg: 'bg-green-50 border-green-200' },
            { label: 'Matchs terminés', value: completedMatchCount, icon: Trophy, color: 'text-primary-600', bg: 'bg-primary-50 border-primary-200' },
          ].map(kpi => (
            <div key={kpi.label} className={`rounded-xl border p-4 ${kpi.bg}`}>
              <div className="flex items-center gap-2 mb-1">
                <kpi.icon size={15} className={kpi.color} />
                <span className="text-xs text-navy-500 font-500">{kpi.label}</span>
              </div>
              <p className={`text-2xl font-800 ${kpi.color}`}>{kpi.value}</p>
            </div>
          ))}
        </div>

        {/* Competition Selector (for schedule/score/results tabs) */}
        {(activeTab === 'schedule' || activeTab === 'score_entry' || activeTab === 'results') && (
          <div className="bg-white rounded-xl border border-navy-100 px-4 py-3 mb-4 flex items-center gap-3">
            <Calendar size={16} className="text-navy-400 shrink-0" />
            <label className="text-sm font-600 text-navy-700 shrink-0">Compétition :</label>
            <select
              value={selectedCompId}
              onChange={e => setSelectedCompId(e.target.value)}
              className="flex-1 text-sm border-0 bg-transparent text-navy-800 font-500 focus:outline-none cursor-pointer"
            >
              {competitions.map(c => (
                <option key={c.id} value={c.id}>{c.name} {c.date_start ? `— ${formatDate(c.date_start)}` : ''}</option>
              ))}
            </select>
          </div>
        )}

        {/* Tabs */}
        <div className="bg-white rounded-2xl border border-navy-100 shadow-sm overflow-hidden">
          <div className="flex border-b border-navy-100 overflow-x-auto">
            {TABS.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-5 py-3.5 text-sm font-600 whitespace-nowrap transition-colors border-b-2 ${
                  activeTab === tab.key
                    ? 'border-primary-500 text-primary-700 bg-primary-50/50' :'border-transparent text-navy-500 hover:text-navy-700 hover:bg-navy-50'
                }`}
              >
                <tab.icon size={15} />
                {tab.label}
                {tab.key === 'assignments' && pendingCount > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-700">{pendingCount}</span>
                )}
                {tab.key === 'schedule' && inProgressCount > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full bg-green-500 text-white text-[10px] font-700">{inProgressCount}</span>
                )}
              </button>
            ))}
          </div>

          {/* ── Tab: Assignments ── */}
          {activeTab === 'assignments' && (
            <div className="p-5">
              {assignments.length === 0 ? (
                <div className="text-center py-12">
                  <Shield size={36} className="text-navy-200 mx-auto mb-3" />
                  <p className="text-sm text-navy-400">Aucune désignation trouvée</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {assignments.map(a => {
                    const sc = STATUS_CONFIG[a.assignment_status];
                    const rc = ROLE_CONFIG[a.referee_role];
                    const StatusIcon = sc.icon;
                    const isExpanded = expandedAssignment === a.id;
                    return (
                      <div key={a.id} className={`rounded-xl border ${sc.bg} overflow-hidden`}>
                        <button
                          onClick={() => setExpandedAssignment(isExpanded ? null : a.id)}
                          className="w-full flex items-center gap-3 px-4 py-3 text-left"
                        >
                          <StatusIcon size={16} className={sc.color} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-700 text-navy-800 truncate">
                                {a.competition?.name || 'Compétition inconnue'}
                              </span>
                              <span className={`text-[11px] font-600 px-2 py-0.5 rounded-full ${rc.bg} ${rc.color}`}>
                                {rc.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                              {a.match_date && (
                                <span className="flex items-center gap-1 text-xs text-navy-500">
                                  <Calendar size={11} />
                                  {formatDate(a.match_date)}
                                </span>
                              )}
                              {a.location && (
                                <span className="flex items-center gap-1 text-xs text-navy-500">
                                  <MapPin size={11} />
                                  {a.location}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className={`text-xs font-600 px-2 py-1 rounded-lg ${sc.color} bg-white/70`}>{sc.label}</span>
                          {isExpanded ? <ChevronUp size={15} className="text-navy-400 shrink-0" /> : <ChevronDown size={15} className="text-navy-400 shrink-0" />}
                        </button>

                        {isExpanded && (
                          <div className="px-4 pb-4 border-t border-white/60">
                            {a.notes && (
                              <p className="text-xs text-navy-600 mt-3 mb-3 bg-white/60 rounded-lg px-3 py-2">{a.notes}</p>
                            )}
                            {a.assignment_status === 'pending' && (
                              <div className="flex gap-2 mt-3">
                                <button
                                  onClick={() => handleAssignmentStatus(a.id, 'confirmed')}
                                  disabled={updatingId === a.id}
                                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-600 hover:bg-blue-700 disabled:opacity-60 transition-colors"
                                >
                                  <CheckCircle2 size={13} />
                                  Confirmer
                                </button>
                                <button
                                  onClick={() => handleAssignmentStatus(a.id, 'declined')}
                                  disabled={updatingId === a.id}
                                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-red-200 text-red-600 text-xs font-600 hover:bg-red-50 disabled:opacity-60 transition-colors"
                                >
                                  <XCircle size={13} />
                                  Refuser
                                </button>
                              </div>
                            )}
                            {a.assignment_status === 'confirmed' && a.confirmed_at && (
                              <p className="text-xs text-green-700 mt-3 flex items-center gap-1">
                                <CheckCircle2 size={12} />
                                Confirmé le {formatDate(a.confirmed_at)}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Tab: Schedule ── */}
          {activeTab === 'schedule' && (
            <div className="p-5">
              {/* Filter bar */}
              <div className="flex items-center gap-2 mb-4 flex-wrap">
                <Filter size={14} className="text-navy-400" />
                {(['all', 'scheduled', 'in_progress', 'completed', 'cancelled'] as const).map(s => (
                  <button
                    key={s}
                    onClick={() => setStatusFilter(s)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-600 transition-colors ${
                      statusFilter === s
                        ? 'bg-primary-600 text-white' :'bg-navy-100 text-navy-600 hover:bg-navy-200'
                    }`}
                  >
                    {s === 'all' ? 'Tous' : MATCH_STATUS_CONFIG[s].label}
                  </button>
                ))}
              </div>

              {filteredMatches.length === 0 ? (
                <div className="text-center py-12">
                  <Calendar size={36} className="text-navy-200 mx-auto mb-3" />
                  <p className="text-sm text-navy-400">Aucun match trouvé pour cette compétition</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredMatches.map(m => {
                    const msc = MATCH_STATUS_CONFIG[m.match_status];
                    return (
                      <div key={m.id} className="rounded-xl border border-navy-100 bg-white hover:border-navy-200 transition-colors overflow-hidden">
                        <div className="flex items-center gap-3 px-4 py-3">
                          {/* Match info */}
                          <div className="flex flex-col items-center justify-center w-12 shrink-0">
                            <span className="text-[10px] text-navy-400 font-500">T{m.tatami ?? '—'}</span>
                            <span className="text-xs font-700 text-navy-700">#{m.match_number}</span>
                          </div>

                          {/* Athletes */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-600 text-navy-500 uppercase tracking-wide">{m.round_name}</span>
                              {m.scheduled_time && (
                                <span className="flex items-center gap-1 text-xs text-navy-400">
                                  <Clock size={10} />
                                  {formatTime(m.scheduled_time)}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-sm font-700 text-red-700 truncate max-w-[120px]">{m.red_name || '—'}</span>
                              <span className="text-xs text-navy-400 font-500">vs</span>
                              <span className="text-sm font-700 text-blue-700 truncate max-w-[120px]">{m.blue_name || '—'}</span>
                            </div>
                            {(m.red_club || m.blue_club) && (
                              <p className="text-[11px] text-navy-400 mt-0.5 truncate">
                                {m.red_club || '—'} · {m.blue_club || '—'}
                              </p>
                            )}
                          </div>

                          {/* Score */}
                          {m.match_status === 'completed' || m.match_status === 'in_progress' ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className={`text-lg font-800 ${m.winner_side === 'red' ? 'text-red-600' : 'text-navy-700'}`}>{m.red_score}</span>
                              <span className="text-xs text-navy-300">—</span>
                              <span className={`text-lg font-800 ${m.winner_side === 'blue' ? 'text-blue-600' : 'text-navy-700'}`}>{m.blue_score}</span>
                            </div>
                          ) : null}

                          {/* Status */}
                          <span className={`text-[11px] font-600 px-2 py-1 rounded-lg shrink-0 flex items-center gap-1 ${msc.bg} ${msc.color}`}>
                            {msc.pulse && <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />}
                            {msc.label}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Tab: Score Entry ── */}
          {activeTab === 'score_entry' && (
            <div className="p-5">
              <div className="flex items-center gap-2 mb-4 flex-wrap">
                <Filter size={14} className="text-navy-400" />
                {(['all', 'scheduled', 'in_progress', 'completed'] as const).map(s => (
                  <button
                    key={s}
                    onClick={() => setStatusFilter(s)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-600 transition-colors ${
                      statusFilter === s
                        ? 'bg-primary-600 text-white' :'bg-navy-100 text-navy-600 hover:bg-navy-200'
                    }`}
                  >
                    {s === 'all' ? 'Tous' : MATCH_STATUS_CONFIG[s as MatchStatus].label}
                  </button>
                ))}
              </div>

              {filteredMatches.length === 0 ? (
                <div className="text-center py-12">
                  <Swords size={36} className="text-navy-200 mx-auto mb-3" />
                  <p className="text-sm text-navy-400">Aucun match disponible pour la saisie</p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {filteredMatches.map(m => {
                    const msc = MATCH_STATUS_CONFIG[m.match_status];
                    return (
                      <div key={m.id} className="rounded-xl border border-navy-100 bg-white p-4 hover:border-primary-200 transition-colors">
                        <div className="flex items-start justify-between mb-3">
                          <div>
                            <p className="text-xs text-navy-400 font-500">{m.round_name} · Tatami {m.tatami ?? '—'} · #{m.match_number}</p>
                            {m.scheduled_time && (
                              <p className="text-xs text-navy-400 flex items-center gap-1 mt-0.5">
                                <Clock size={10} />
                                {formatTime(m.scheduled_time)}
                              </p>
                            )}
                          </div>
                          <span className={`text-[11px] font-600 px-2 py-0.5 rounded-lg flex items-center gap-1 ${msc.bg} ${msc.color}`}>
                            {msc.pulse && <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />}
                            {msc.label}
                          </span>
                        </div>

                        {/* VS card */}
                        <div className="flex items-center gap-2 mb-3">
                          <div className="flex-1 rounded-lg bg-red-50 border border-red-100 px-3 py-2 text-center">
                            <p className="text-[10px] font-700 text-red-600 uppercase mb-0.5">Rouge</p>
                            <p className="text-sm font-700 text-navy-800 truncate">{m.red_name || '—'}</p>
                            <p className="text-[11px] text-navy-400 truncate">{m.red_club || ''}</p>
                            {(m.match_status === 'in_progress' || m.match_status === 'completed') && (
                              <p className={`text-xl font-800 mt-1 ${m.winner_side === 'red' ? 'text-red-600' : 'text-navy-700'}`}>{m.red_score}</p>
                            )}
                          </div>
                          <span className="text-xs font-700 text-navy-400">VS</span>
                          <div className="flex-1 rounded-lg bg-blue-50 border border-blue-100 px-3 py-2 text-center">
                            <p className="text-[10px] font-700 text-blue-600 uppercase mb-0.5">Bleu</p>
                            <p className="text-sm font-700 text-navy-800 truncate">{m.blue_name || '—'}</p>
                            <p className="text-[11px] text-navy-400 truncate">{m.blue_club || ''}</p>
                            {(m.match_status === 'in_progress' || m.match_status === 'completed') && (
                              <p className={`text-xl font-800 mt-1 ${m.winner_side === 'blue' ? 'text-blue-600' : 'text-navy-700'}`}>{m.blue_score}</p>
                            )}
                          </div>
                        </div>

                        {m.winner_side && m.win_method && (
                          <p className="text-xs text-navy-500 text-center mb-2">
                            Vainqueur : <span className={`font-700 ${m.winner_side === 'red' ? 'text-red-600' : 'text-blue-600'}`}>{m.winner_side === 'red' ? 'Rouge' : 'Bleu'}</span>
                            {' '}· {WIN_METHOD_LABELS[m.win_method] || m.win_method}
                          </p>
                        )}

                        <button
                          onClick={() => setScoreModal(m)}
                          className="w-full py-2 rounded-lg bg-primary-600 text-white text-xs font-600 hover:bg-primary-700 transition-colors flex items-center justify-center gap-1.5"
                        >
                          <Target size={13} />
                          Saisir / Modifier le score
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Tab: Results ── */}
          {activeTab === 'results' && (
            <div className="p-5">
              {results.length === 0 ? (
                <div className="text-center py-12">
                  <Trophy size={36} className="text-navy-200 mx-auto mb-3" />
                  <p className="text-sm text-navy-400">Aucun résultat final disponible pour cette compétition</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {results.map(r => {
                    const medalCfg = r.medal ? MEDAL_CONFIG[r.medal] : null;
                    return (
                      <div key={r.id} className={`rounded-xl border p-4 flex items-center gap-4 ${medalCfg ? medalCfg.bg : 'bg-white border-navy-100'}`}>
                        <div className="w-10 h-10 rounded-xl bg-white border border-navy-100 flex items-center justify-center shrink-0">
                          {r.final_rank <= 3 ? (
                            <span className="text-lg">{r.final_rank === 1 ? '🥇' : r.final_rank === 2 ? '🥈' : '🥉'}</span>
                          ) : (
                            <span className="text-sm font-800 text-navy-600">#{r.final_rank}</span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-700 text-navy-800 truncate">{r.athlete_name}</p>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            {r.athlete_club && <span className="text-xs text-navy-500">{r.athlete_club}</span>}
                            <span className="text-xs text-navy-400">·</span>
                            <span className="text-xs text-navy-500">{r.category_name}</span>
                            <span className="text-xs text-navy-400">·</span>
                            <span className="text-xs text-navy-400 capitalize">{r.event_type}</span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          {r.total_score != null && (
                            <p className="text-sm font-700 text-navy-700">{r.total_score} pts</p>
                          )}
                          {r.ranking_points_awarded > 0 && (
                            <p className="text-xs text-primary-600 font-600">+{r.ranking_points_awarded} ranking</p>
                          )}
                          {medalCfg && (
                            <span className={`text-xs font-600 ${medalCfg.color}`}>{medalCfg.label}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

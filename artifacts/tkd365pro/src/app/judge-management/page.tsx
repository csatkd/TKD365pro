'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Gavel, Plus, Search, X, Save, RefreshCw, Pencil, Trash2, AlertTriangle, CheckCircle2, Shield, Wifi, WifiOff, Swords, UserX, Activity } from 'lucide-react';
import Icon from '@/components/ui/AppIcon';


// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  date_start: string;
}

interface JudgeAssignment {
  id: string;
  competition_id: string | null;
  match_id: string | null;
  judge_id: string | null;
  judge_name: string;
  judge_role: string;
  tatami_number: number | null;
  session_label: string;
  assignment_status: string;
  conflict_flag: boolean;
  conflict_reason: string | null;
  notes: string | null;
  created_at: string;
}

interface LiveScore {
  id: string;
  match_id: string | null;
  competition_id: string | null;
  judge_name: string;
  athlete_red_name: string | null;
  athlete_blue_name: string | null;
  score_red: number;
  score_blue: number;
  penalties_red: number;
  penalties_blue: number;
  round_number: number;
  match_status: string;
  winner: string | null;
  notes: string | null;
  created_at: string;
}

interface JudgeConflict {
  id: string;
  judge_name: string;
  conflicting_athlete_name: string;
  conflict_type: string;
  conflict_description: string | null;
  competition_id: string | null;
  is_active: boolean;
  resolution_notes: string | null;
  created_at: string;
}

type ActiveTab = 'assignments' | 'scores' | 'conflicts';

const JUDGE_ROLES = ['juge_central', 'juge_lateral_1', 'juge_lateral_2', 'juge_poomsae', 'superviseur'];
const JUDGE_ROLE_LABELS: Record<string, string> = {
  juge_central: 'Juge Central',
  juge_lateral_1: 'Juge Latéral 1',
  juge_lateral_2: 'Juge Latéral 2',
  juge_poomsae: 'Juge Poomsae',
  superviseur: 'Superviseur',
};
const CONFLICT_TYPES = ['club', 'family', 'personal', 'financial', 'other'];
const CONFLICT_TYPE_LABELS: Record<string, string> = {
  club: 'Club', family: 'Famille', personal: 'Personnel', financial: 'Financier', other: 'Autre',
};
const SESSIONS = ['Matin — Session 1', 'Matin — Session 2', 'Après-midi — Session 1', 'Après-midi — Session 2', 'Soirée'];
const OFFLINE_KEY = 'tkd365_offline_judge_assignments';

const statusConfig: Record<string, { label: string; color: string }> = {
  assigned:  { label: 'Assigné',   color: 'bg-blue-100 text-blue-700 border border-blue-200' },
  confirmed: { label: 'Confirmé',  color: 'bg-green-100 text-green-700 border border-green-200' },
  active:    { label: 'En cours',  color: 'bg-amber-100 text-amber-700 border border-amber-200' },
  completed: { label: 'Terminé',   color: 'bg-navy-100 text-navy-600 border border-navy-200' },
  cancelled: { label: 'Annulé',    color: 'bg-red-100 text-red-700 border border-red-200' },
};

const matchStatusConfig: Record<string, { label: string; color: string }> = {
  pending:     { label: 'En attente',  color: 'bg-navy-100 text-navy-600' },
  in_progress: { label: 'En cours',    color: 'bg-amber-100 text-amber-700' },
  completed:   { label: 'Terminé',     color: 'bg-green-100 text-green-700' },
  disputed:    { label: 'Contesté',    color: 'bg-red-100 text-red-700' },
};

function loadOfflineQueue(): Partial<JudgeAssignment>[] {
  if (typeof window === 'undefined') return [];
  try { return JSON.parse(localStorage.getItem(OFFLINE_KEY) || '[]'); } catch { return []; }
}
function saveOfflineQueue(items: Partial<JudgeAssignment>[]) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(OFFLINE_KEY, JSON.stringify(items));
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function JudgeManagementPage() {
  const supabase = createClient();
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('assignments');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');

  // Assignments
  const [assignments, setAssignments] = useState<JudgeAssignment[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<Partial<JudgeAssignment> | null>(null);
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [assignSearch, setAssignSearch] = useState('');

  // Live scores
  const [scores, setScores] = useState<LiveScore[]>([]);
  const [loadingScores, setLoadingScores] = useState(false);
  const [showScoreModal, setShowScoreModal] = useState(false);
  const [editingScore, setEditingScore] = useState<Partial<LiveScore> | null>(null);
  const [savingScore, setSavingScore] = useState(false);
  const [scoreSearch, setScoreSearch] = useState('');

  // Conflicts
  const [conflicts, setConflicts] = useState<JudgeConflict[]>([]);
  const [loadingConflicts, setLoadingConflicts] = useState(false);
  const [showConflictModal, setShowConflictModal] = useState(false);
  const [editingConflict, setEditingConflict] = useState<Partial<JudgeConflict> | null>(null);
  const [savingConflict, setSavingConflict] = useState(false);

  // Online/offline
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<Partial<JudgeAssignment>[]>([]);

  // ─── Online/offline detection ──────────────────────────────────────────────
  useEffect(() => {
    const handleOnline = () => { setIsOnline(true); syncOfflineQueue(); };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    setIsOnline(navigator.onLine);
    setOfflineQueue(loadOfflineQueue());
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    const queue = loadOfflineQueue();
    if (queue.length === 0) return;
    let synced = 0;
    const remaining: Partial<JudgeAssignment>[] = [];
    for (const item of queue) {
      const { error } = await supabase.from('judge_assignments').insert({
        competition_id: item.competition_id || null,
        judge_name: item.judge_name || '',
        judge_role: item.judge_role || 'juge_lateral_1',
        tatami_number: item.tatami_number || null,
        session_label: item.session_label || '',
        assignment_status: item.assignment_status || 'assigned',
        conflict_flag: item.conflict_flag || false,
        notes: item.notes || '',
      });
      if (!error) synced++;
      else remaining.push(item);
    }
    saveOfflineQueue(remaining);
    setOfflineQueue(remaining);
    if (synced > 0) {
      addToast({ type: 'success', message: `${synced} affectation(s) synchronisée(s)` });
      fetchAssignments();
    }
  }, []);

  // ─── Fetch competitions ────────────────────────────────────────────────────
  useEffect(() => {
    const fetchComps = async () => {
      const { data } = await supabase.from('competitions').select('id, name, date_start').order('date_start', { ascending: false });
      if (data) setCompetitions(data as Competition[]);
    };
    fetchComps();
  }, []);

  // ─── Fetch assignments ─────────────────────────────────────────────────────
  const fetchAssignments = useCallback(async () => {
    setLoadingAssignments(true);
    let q = supabase.from('judge_assignments').select('*').order('created_at', { ascending: false });
    if (selectedComp) q = q.eq('competition_id', selectedComp);
    const { data, error } = await q;
    if (error) addToast({ type: 'error', message: error.message });
    else setAssignments((data as JudgeAssignment[]) || []);
    setLoadingAssignments(false);
  }, [selectedComp]);

  // ─── Fetch live scores ─────────────────────────────────────────────────────
  const fetchScores = useCallback(async () => {
    setLoadingScores(true);
    let q = supabase.from('live_match_scores').select('*').order('created_at', { ascending: false });
    if (selectedComp) q = q.eq('competition_id', selectedComp);
    const { data, error } = await q;
    if (error) addToast({ type: 'error', message: error.message });
    else setScores((data as LiveScore[]) || []);
    setLoadingScores(false);
  }, [selectedComp]);

  // ─── Fetch conflicts ───────────────────────────────────────────────────────
  const fetchConflicts = useCallback(async () => {
    setLoadingConflicts(true);
    let q = supabase.from('judge_conflicts').select('*').order('created_at', { ascending: false });
    if (selectedComp) q = q.eq('competition_id', selectedComp);
    const { data, error } = await q;
    if (error) addToast({ type: 'error', message: error.message });
    else setConflicts((data as JudgeConflict[]) || []);
    setLoadingConflicts(false);
  }, [selectedComp]);

  useEffect(() => {
    fetchAssignments();
    fetchScores();
    fetchConflicts();
  }, [fetchAssignments, fetchScores, fetchConflicts]);

  // ─── Real-time subscriptions ───────────────────────────────────────────────
  useEffect(() => {
    const channel = supabase
      .channel('judge-management-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'judge_assignments' }, () => fetchAssignments())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'live_match_scores' }, () => fetchScores())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'judge_conflicts' }, () => fetchConflicts())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchAssignments, fetchScores, fetchConflicts]);

  // ─── Save assignment ───────────────────────────────────────────────────────
  const saveAssignment = async () => {
    if (!editingAssignment?.judge_name?.trim()) {
      addToast({ type: 'error', message: 'Le nom du juge est requis' });
      return;
    }
    if (!editingAssignment?.judge_role) {
      addToast({ type: 'error', message: 'Le rôle du juge est requis' });
      return;
    }
    setSavingAssignment(true);
    const payload = {
      competition_id: editingAssignment.competition_id || selectedComp || null,
      judge_name: editingAssignment.judge_name.trim(),
      judge_role: editingAssignment.judge_role,
      tatami_number: editingAssignment.tatami_number || null,
      session_label: editingAssignment.session_label || '',
      assignment_status: editingAssignment.assignment_status || 'assigned',
      conflict_flag: editingAssignment.conflict_flag || false,
      conflict_reason: editingAssignment.conflict_reason || null,
      notes: editingAssignment.notes || null,
    };

    if (!isOnline && !editingAssignment.id) {
      const offlineItem = { ...payload, id: `offline_${Date.now()}`, created_at: new Date().toISOString() };
      const queue = [...loadOfflineQueue(), offlineItem];
      saveOfflineQueue(queue);
      setOfflineQueue(queue);
      setSavingAssignment(false);
      addToast({ type: 'warning', message: 'Affectation sauvegardée hors-ligne' });
      setShowAssignModal(false);
      setEditingAssignment(null);
      return;
    }

    let assignError;
    if (editingAssignment.id && !String(editingAssignment.id).startsWith('offline_')) {
      const { error } = await supabase.from('judge_assignments').update(payload).eq('id', editingAssignment.id);
      assignError = error;
    } else {
      const { error } = await supabase.from('judge_assignments').insert(payload);
      assignError = error;
    }
    setSavingAssignment(false);
    if (assignError) addToast({ type: 'error', message: assignError.message });
    else {
      addToast({ type: 'success', message: 'Affectation sauvegardée' });
      setShowAssignModal(false);
      setEditingAssignment(null);
      fetchAssignments();
    }
  };

  const deleteAssignment = async (id: string) => {
    if (String(id).startsWith('offline_')) {
      const queue = loadOfflineQueue().filter(i => i.id !== id);
      saveOfflineQueue(queue);
      setOfflineQueue(queue);
      addToast({ type: 'success', message: 'Affectation hors-ligne supprimée' });
      return;
    }
    const { error } = await supabase.from('judge_assignments').delete().eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Affectation supprimée' }); fetchAssignments(); }
  };

  // ─── Save live score ───────────────────────────────────────────────────────
  const saveScore = async () => {
    if (!editingScore?.judge_name?.trim()) {
      addToast({ type: 'error', message: 'Le nom du juge est requis' });
      return;
    }
    setSavingScore(true);
    const payload = {
      competition_id: editingScore.competition_id || selectedComp || null,
      judge_name: editingScore.judge_name.trim(),
      athlete_red_name: editingScore.athlete_red_name || null,
      athlete_blue_name: editingScore.athlete_blue_name || null,
      score_red: editingScore.score_red ?? 0,
      score_blue: editingScore.score_blue ?? 0,
      penalties_red: editingScore.penalties_red ?? 0,
      penalties_blue: editingScore.penalties_blue ?? 0,
      round_number: editingScore.round_number ?? 1,
      match_status: editingScore.match_status || 'pending',
      winner: editingScore.winner || null,
      notes: editingScore.notes || null,
      recorded_by: user?.id || null,
    };
    let scoreError;
    if (editingScore.id) {
      const { error } = await supabase.from('live_match_scores').update(payload).eq('id', editingScore.id);
      scoreError = error;
    } else {
      const { error } = await supabase.from('live_match_scores').insert(payload);
      scoreError = error;
    }
    setSavingScore(false);
    if (scoreError) addToast({ type: 'error', message: scoreError.message });
    else {
      addToast({ type: 'success', message: 'Score enregistré' });
      setShowScoreModal(false);
      setEditingScore(null);
      fetchScores();
    }
  };

  const deleteScore = async (id: string) => {
    const { error } = await supabase.from('live_match_scores').delete().eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Score supprimé' }); fetchScores(); }
  };

  // ─── Save conflict ─────────────────────────────────────────────────────────
  const saveConflict = async () => {
    if (!editingConflict?.judge_name?.trim() || !editingConflict?.conflicting_athlete_name?.trim()) {
      addToast({ type: 'error', message: 'Le nom du juge et de l\'athlète sont requis' });
      return;
    }
    setSavingConflict(true);
    const payload = {
      judge_name: editingConflict.judge_name.trim(),
      conflicting_athlete_name: editingConflict.conflicting_athlete_name.trim(),
      conflict_type: editingConflict.conflict_type || 'club',
      conflict_description: editingConflict.conflict_description || null,
      competition_id: editingConflict.competition_id || selectedComp || null,
      is_active: editingConflict.is_active ?? true,
      resolution_notes: editingConflict.resolution_notes || null,
      reported_by: user?.id || null,
    };
    let conflictError;
    if (editingConflict.id) {
      const { error } = await supabase.from('judge_conflicts').update(payload).eq('id', editingConflict.id);
      conflictError = error;
    } else {
      const { error } = await supabase.from('judge_conflicts').insert(payload);
      conflictError = error;
    }
    setSavingConflict(false);
    if (conflictError) addToast({ type: 'error', message: conflictError.message });
    else {
      addToast({ type: 'success', message: 'Conflit enregistré' });
      setShowConflictModal(false);
      setEditingConflict(null);
      fetchConflicts();
    }
  };

  const resolveConflict = async (id: string) => {
    const { error } = await supabase.from('judge_conflicts').update({ is_active: false, resolved_at: new Date().toISOString(), resolved_by: user?.id }).eq('id', id);
    if (error) addToast({ type: 'error', message: error.message });
    else { addToast({ type: 'success', message: 'Conflit résolu' }); fetchConflicts(); }
  };

  // ─── Filtered data ─────────────────────────────────────────────────────────
  const filteredAssignments = assignments.filter(a =>
    !assignSearch || a.judge_name?.toLowerCase().includes(assignSearch.toLowerCase()) || JUDGE_ROLE_LABELS[a.judge_role]?.toLowerCase().includes(assignSearch.toLowerCase())
  );
  const filteredScores = scores.filter(s =>
    !scoreSearch || s.judge_name?.toLowerCase().includes(scoreSearch.toLowerCase()) || s.athlete_red_name?.toLowerCase().includes(scoreSearch.toLowerCase()) || s.athlete_blue_name?.toLowerCase().includes(scoreSearch.toLowerCase())
  );
  const activeConflicts = conflicts.filter(c => c.is_active);
  const resolvedConflicts = conflicts.filter(c => !c.is_active);

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-navy-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-600" />
      </div>
    );
  }
  if (!isAuthorized) return null;

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-navy-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-navy-900 flex items-center gap-2">
              <Gavel className="w-7 h-7 text-primary-600" />
              Gestion des Juges — Staff
            </h1>
            <p className="text-navy-500 text-sm mt-1">Affectation des juges, scores en direct et gestion des conflits</p>
          </div>
          <div className="flex items-center gap-3">
            {!isOnline ? (
              <span className="flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-full">
                <WifiOff className="w-3.5 h-3.5" /> Hors-ligne {offlineQueue.length > 0 && `(${offlineQueue.length} en attente)`}
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-xs text-green-700 bg-green-50 border border-green-200 px-3 py-1.5 rounded-full">
                <Wifi className="w-3.5 h-3.5" /> En ligne — Temps réel
              </span>
            )}
          </div>
        </div>

        {/* Competition filter */}
        <div className="bg-white rounded-xl border border-navy-200 p-4 mb-6">
          <label className="block text-xs font-semibold text-navy-500 uppercase tracking-wider mb-2">Compétition</label>
          <select
            value={selectedComp}
            onChange={e => setSelectedComp(e.target.value)}
            className="w-full sm:w-80 border border-navy-200 rounded-lg px-3 py-2 text-sm text-navy-800 focus:outline-none focus:ring-2 focus:ring-primary-400"
          >
            <option value="">— Toutes les compétitions —</option>
            {competitions.map(c => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        {/* Stats bar */}
        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-xl border border-navy-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
              <Shield className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-navy-900">{assignments.length}</p>
              <p className="text-xs text-navy-500">Affectations</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-navy-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 bg-amber-100 rounded-lg flex items-center justify-center">
              <Activity className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-navy-900">{scores.filter(s => s.match_status === 'in_progress').length}</p>
              <p className="text-xs text-navy-500">Matchs en cours</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-navy-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 bg-red-100 rounded-lg flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-red-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-navy-900">{activeConflicts.length}</p>
              <p className="text-xs text-navy-500">Conflits actifs</p>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-navy-100 rounded-xl p-1 mb-6">
          {([
            { key: 'assignments', label: 'Affectations', icon: Shield },
            { key: 'scores', label: 'Scores en Direct', icon: Swords },
            { key: 'conflicts', label: 'Conflits', icon: UserX },
          ] as { key: ActiveTab; label: string; icon: any }[]).map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-medium transition-all ${
                activeTab === key ? 'bg-white text-primary-700 shadow-sm' : 'text-navy-500 hover:text-navy-700'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
              {key === 'conflicts' && activeConflicts.length > 0 && (
                <span className="bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center">{activeConflicts.length}</span>
              )}
            </button>
          ))}
        </div>

        {/* ── Tab: Assignments ── */}
        {activeTab === 'assignments' && (
          <div className="bg-white rounded-xl border border-navy-200">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 border-b border-navy-100">
              <div className="relative flex-1 max-w-xs">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-navy-400" />
                <input
                  type="text"
                  placeholder="Rechercher un juge..."
                  value={assignSearch}
                  onChange={e => setAssignSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                />
              </div>
              <div className="flex gap-2">
                <button onClick={fetchAssignments} className="p-2 border border-navy-200 rounded-lg text-navy-500 hover:bg-navy-50 transition-colors">
                  <RefreshCw className="w-4 h-4" />
                </button>
                <button
                  onClick={() => { setEditingAssignment({ assignment_status: 'assigned', judge_role: 'juge_lateral_1', conflict_flag: false }); setShowAssignModal(true); }}
                  className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                  <Plus className="w-4 h-4" /> Nouvelle Affectation
                </button>
              </div>
            </div>

            {loadingAssignments ? (
              <div className="flex items-center justify-center py-16">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
              </div>
            ) : filteredAssignments.length === 0 ? (
              <div className="text-center py-16 text-navy-400">
                <Shield className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p className="font-medium">Aucune affectation trouvée</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-navy-50 text-navy-500 text-xs uppercase tracking-wider">
                      <th className="text-left px-4 py-3">Juge</th>
                      <th className="text-left px-4 py-3">Rôle</th>
                      <th className="text-left px-4 py-3">Tatami</th>
                      <th className="text-left px-4 py-3">Session</th>
                      <th className="text-left px-4 py-3">Statut</th>
                      <th className="text-left px-4 py-3">Conflit</th>
                      <th className="text-right px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-50">
                    {filteredAssignments.map(a => (
                      <tr key={a.id} className="hover:bg-navy-50/50 transition-colors">
                        <td className="px-4 py-3 font-medium text-navy-800">{a.judge_name}</td>
                        <td className="px-4 py-3 text-navy-600">{JUDGE_ROLE_LABELS[a.judge_role] || a.judge_role}</td>
                        <td className="px-4 py-3 text-navy-600">{a.tatami_number ? `Tatami ${a.tatami_number}` : '—'}</td>
                        <td className="px-4 py-3 text-navy-600 max-w-[160px] truncate">{a.session_label || '—'}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${statusConfig[a.assignment_status]?.color || 'bg-navy-100 text-navy-600'}`}>
                            {statusConfig[a.assignment_status]?.label || a.assignment_status}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {a.conflict_flag ? (
                            <span className="inline-flex items-center gap-1 text-xs text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                              <AlertTriangle className="w-3 h-3" /> Conflit
                            </span>
                          ) : (
                            <span className="text-xs text-green-600">✓ OK</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => { setEditingAssignment(a); setShowAssignModal(true); }}
                              className="p-1.5 text-navy-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => deleteAssignment(a.id)}
                              className="p-1.5 text-navy-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Live Scores ── */}
        {activeTab === 'scores' && (
          <div className="bg-white rounded-xl border border-navy-200">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 border-b border-navy-100">
              <div className="relative flex-1 max-w-xs">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-navy-400" />
                <input
                  type="text"
                  placeholder="Rechercher un match..."
                  value={scoreSearch}
                  onChange={e => setScoreSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 border border-navy-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                />
              </div>
              <div className="flex gap-2">
                <button onClick={fetchScores} className="p-2 border border-navy-200 rounded-lg text-navy-500 hover:bg-navy-50 transition-colors">
                  <RefreshCw className="w-4 h-4" />
                </button>
                <button
                  onClick={() => { setEditingScore({ match_status: 'pending', score_red: 0, score_blue: 0, penalties_red: 0, penalties_blue: 0, round_number: 1 }); setShowScoreModal(true); }}
                  className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                  <Plus className="w-4 h-4" /> Nouveau Score
                </button>
              </div>
            </div>

            {loadingScores ? (
              <div className="flex items-center justify-center py-16">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
              </div>
            ) : filteredScores.length === 0 ? (
              <div className="text-center py-16 text-navy-400">
                <Swords className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p className="font-medium">Aucun score enregistré</p>
              </div>
            ) : (
              <div className="divide-y divide-navy-50">
                {filteredScores.map(s => (
                  <div key={s.id} className="p-4 hover:bg-navy-50/50 transition-colors">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${matchStatusConfig[s.match_status]?.color || 'bg-navy-100 text-navy-600'}`}>
                            {matchStatusConfig[s.match_status]?.label || s.match_status}
                          </span>
                          <span className="text-xs text-navy-400">Round {s.round_number} — Juge: {s.judge_name}</span>
                        </div>
                        <div className="flex items-center gap-6">
                          <div className="text-center">
                            <p className="text-xs text-navy-500 mb-1">{s.athlete_red_name || 'Rouge'}</p>
                            <div className="flex items-center gap-2">
                              <span className="text-3xl font-bold text-red-600">{s.score_red}</span>
                              {s.penalties_red > 0 && <span className="text-xs text-red-400">-{s.penalties_red}p</span>}
                            </div>
                          </div>
                          <div className="text-navy-300 font-bold text-lg">VS</div>
                          <div className="text-center">
                            <p className="text-xs text-navy-500 mb-1">{s.athlete_blue_name || 'Bleu'}</p>
                            <div className="flex items-center gap-2">
                              <span className="text-3xl font-bold text-blue-600">{s.score_blue}</span>
                              {s.penalties_blue > 0 && <span className="text-xs text-blue-400">-{s.penalties_blue}p</span>}
                            </div>
                          </div>
                          {s.winner && (
                            <div className="ml-4 text-center">
                              <p className="text-xs text-navy-500 mb-1">Vainqueur</p>
                              <span className={`text-sm font-bold ${s.winner === 'red' ? 'text-red-600' : s.winner === 'blue' ? 'text-blue-600' : 'text-navy-600'}`}>
                                {s.winner === 'red' ? (s.athlete_red_name || 'Rouge') : s.winner === 'blue' ? (s.athlete_blue_name || 'Bleu') : 'Nul'}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => { setEditingScore(s); setShowScoreModal(true); }}
                          className="p-1.5 text-navy-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => deleteScore(s.id)}
                          className="p-1.5 text-navy-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Tab: Conflicts ── */}
        {activeTab === 'conflicts' && (
          <div className="space-y-4">
            <div className="bg-white rounded-xl border border-navy-200">
              <div className="flex items-center justify-between p-4 border-b border-navy-100">
                <h3 className="font-semibold text-navy-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-500" />
                  Conflits Actifs ({activeConflicts.length})
                </h3>
                <div className="flex gap-2">
                  <button onClick={fetchConflicts} className="p-2 border border-navy-200 rounded-lg text-navy-500 hover:bg-navy-50 transition-colors">
                    <RefreshCw className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => { setEditingConflict({ conflict_type: 'club', is_active: true }); setShowConflictModal(true); }}
                    className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                  >
                    <Plus className="w-4 h-4" /> Signaler un Conflit
                  </button>
                </div>
              </div>

              {loadingConflicts ? (
                <div className="flex items-center justify-center py-12">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
                </div>
              ) : activeConflicts.length === 0 ? (
                <div className="text-center py-12 text-navy-400">
                  <CheckCircle2 className="w-12 h-12 mx-auto mb-3 opacity-30 text-green-500" />
                  <p className="font-medium">Aucun conflit actif</p>
                </div>
              ) : (
                <div className="divide-y divide-navy-50">
                  {activeConflicts.map(c => (
                    <div key={c.id} className="p-4 flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-medium text-navy-800">{c.judge_name}</span>
                          <span className="text-navy-400">↔</span>
                          <span className="font-medium text-navy-800">{c.conflicting_athlete_name}</span>
                          <span className="text-xs bg-red-100 text-red-700 border border-red-200 px-2 py-0.5 rounded-full">
                            {CONFLICT_TYPE_LABELS[c.conflict_type] || c.conflict_type}
                          </span>
                        </div>
                        {c.conflict_description && <p className="text-sm text-navy-500">{c.conflict_description}</p>}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => resolveConflict(c.id)}
                          className="flex items-center gap-1.5 text-xs text-green-700 bg-green-50 border border-green-200 px-3 py-1.5 rounded-lg hover:bg-green-100 transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Résoudre
                        </button>
                        <button
                          onClick={() => { setEditingConflict(c); setShowConflictModal(true); }}
                          className="p-1.5 text-navy-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {resolvedConflicts.length > 0 && (
              <div className="bg-white rounded-xl border border-navy-200">
                <div className="p-4 border-b border-navy-100">
                  <h3 className="font-semibold text-navy-600 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-green-500" />
                    Conflits Résolus ({resolvedConflicts.length})
                  </h3>
                </div>
                <div className="divide-y divide-navy-50">
                  {resolvedConflicts.map(c => (
                    <div key={c.id} className="p-4 flex items-start justify-between gap-4 opacity-60">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-medium text-navy-700">{c.judge_name}</span>
                          <span className="text-navy-400">↔</span>
                          <span className="font-medium text-navy-700">{c.conflicting_athlete_name}</span>
                          <span className="text-xs bg-navy-100 text-navy-500 px-2 py-0.5 rounded-full">
                            {CONFLICT_TYPE_LABELS[c.conflict_type] || c.conflict_type}
                          </span>
                        </div>
                        {c.resolution_notes && <p className="text-xs text-navy-400">{c.resolution_notes}</p>}
                      </div>
                      <span className="text-xs text-green-600 flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Résolu</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Modal: Assignment ── */}
      {showAssignModal && editingAssignment && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <h2 className="text-lg font-bold text-navy-900">{editingAssignment.id ? 'Modifier l\'Affectation' : 'Nouvelle Affectation'}</h2>
              <button onClick={() => { setShowAssignModal(false); setEditingAssignment(null); }} className="p-2 hover:bg-navy-100 rounded-lg transition-colors">
                <X className="w-5 h-5 text-navy-500" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-navy-600 mb-1.5">Nom du Juge *</label>
                <input
                  type="text"
                  value={editingAssignment.judge_name || ''}
                  onChange={e => setEditingAssignment(prev => ({ ...prev, judge_name: e.target.value }))}
                  placeholder="Nom complet du juge"
                  className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-navy-600 mb-1.5">Rôle *</label>
                  <select
                    value={editingAssignment.judge_role || 'juge_lateral_1'}
                    onChange={e => setEditingAssignment(prev => ({ ...prev, judge_role: e.target.value }))}
                    className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                  >
                    {JUDGE_ROLES.map(r => <option key={r} value={r}>{JUDGE_ROLE_LABELS[r]}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-navy-600 mb-1.5">Tatami N°</label>
                  <input
                    type="number"
                    min={1}
                    value={editingAssignment.tatami_number || ''}
                    onChange={e => setEditingAssignment(prev => ({ ...prev, tatami_number: parseInt(e.target.value) || null }))}
                    placeholder="Ex: 1"
                    className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-navy-600 mb-1.5">Session</label>
                  <select
                    value={editingAssignment.session_label || ''}
                    onChange={e => setEditingAssignment(prev => ({ ...prev, session_label: e.target.value }))}
                    className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                  >
                    <option value="">— Sélectionner —</option>
                    {SESSIONS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-navy-600 mb-1.5">Statut</label>
                  <select
                    value={editingAssignment.assignment_status || 'assigned'}
                    onChange={e => setEditingAssignment(prev => ({ ...prev, assignment_status: e.target.value }))}
                    className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                  >
                    {Object.entries(statusConfig).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  id="conflict_flag"
                  checked={editingAssignment.conflict_flag || false}
                  onChange={e => setEditingAssignment(prev => ({ ...prev, conflict_flag: e.target.checked }))}
                  className="w-4 h-4 rounded border-navy-300 text-primary-600 focus:ring-primary-400"
                />
                <label htmlFor="conflict_flag" className="text-sm text-navy-700">Signaler un conflit d'intérêt</label>
              </div>
              {editingAssignment.conflict_flag && (
                <div>
                  <label className="block text-xs font-semibold text-navy-600 mb-1.5">Raison du conflit</label>
                  <input
                    type="text"
                    value={editingAssignment.conflict_reason || ''}
                    onChange={e => setEditingAssignment(prev => ({ ...prev, conflict_reason: e.target.value }))}
                    placeholder="Décrire le conflit..."
                    className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-navy-600 mb-1.5">Notes</label>
                <textarea
                  value={editingAssignment.notes || ''}
                  onChange={e => setEditingAssignment(prev => ({ ...prev, notes: e.target.value }))}
                  rows={2}
                  placeholder="Notes optionnelles..."
                  className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 resize-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-navy-100">
              <button onClick={() => { setShowAssignModal(false); setEditingAssignment(null); }} className="px-4 py-2 border border-navy-200 rounded-lg text-sm text-navy-600 hover:bg-navy-50 transition-colors">
                Annuler
              </button>
              <button
                onClick={saveAssignment}
                disabled={savingAssignment}
                className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white px-5 py-2 rounded-lg text-sm font-medium transition-colors"
              >
                {savingAssignment ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Save className="w-4 h-4" />}
                Sauvegarder
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Score ── */}
      {showScoreModal && editingScore && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <h2 className="text-lg font-bold text-navy-900">{editingScore.id ? 'Modifier le Score' : 'Enregistrer un Score'}</h2>
              <button onClick={() => { setShowScoreModal(false); setEditingScore(null); }} className="p-2 hover:bg-navy-100 rounded-lg transition-colors">
                <X className="w-5 h-5 text-navy-500" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-navy-600 mb-1.5">Nom du Juge *</label>
                  <input
                    type="text"
                    value={editingScore.judge_name || ''}
                    onChange={e => setEditingScore(prev => ({ ...prev, judge_name: e.target.value }))}
                    placeholder="Nom du juge"
                    className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-navy-600 mb-1.5">Round</label>
                  <input
                    type="number"
                    min={1}
                    value={editingScore.round_number || 1}
                    onChange={e => setEditingScore(prev => ({ ...prev, round_number: parseInt(e.target.value) || 1 }))}
                    className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-red-600 mb-1.5">Athlète Rouge</label>
                  <input
                    type="text"
                    value={editingScore.athlete_red_name || ''}
                    onChange={e => setEditingScore(prev => ({ ...prev, athlete_red_name: e.target.value }))}
                    placeholder="Nom athlète rouge"
                    className="w-full border border-red-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-blue-600 mb-1.5">Athlète Bleu</label>
                  <input
                    type="text"
                    value={editingScore.athlete_blue_name || ''}
                    onChange={e => setEditingScore(prev => ({ ...prev, athlete_blue_name: e.target.value }))}
                    placeholder="Nom athlète bleu"
                    className="w-full border border-blue-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-red-600 mb-1.5">Score Rouge</label>
                    <input
                      type="number"
                      min={0}
                      value={editingScore.score_red ?? 0}
                      onChange={e => setEditingScore(prev => ({ ...prev, score_red: parseInt(e.target.value) || 0 }))}
                      className="w-full border border-red-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-300 text-center text-xl font-bold text-red-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-red-400 mb-1.5">Pénalités Rouge</label>
                    <input
                      type="number"
                      min={0}
                      value={editingScore.penalties_red ?? 0}
                      onChange={e => setEditingScore(prev => ({ ...prev, penalties_red: parseInt(e.target.value) || 0 }))}
                      className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                    />
                  </div>
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-blue-600 mb-1.5">Score Bleu</label>
                    <input
                      type="number"
                      min={0}
                      value={editingScore.score_blue ?? 0}
                      onChange={e => setEditingScore(prev => ({ ...prev, score_blue: parseInt(e.target.value) || 0 }))}
                      className="w-full border border-blue-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 text-center text-xl font-bold text-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-blue-400 mb-1.5">Pénalités Bleu</label>
                    <input
                      type="number"
                      min={0}
                      value={editingScore.penalties_blue ?? 0}
                      onChange={e => setEditingScore(prev => ({ ...prev, penalties_blue: parseInt(e.target.value) || 0 }))}
                      className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                    />
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-navy-600 mb-1.5">Statut du Match</label>
                  <select
                    value={editingScore.match_status || 'pending'}
                    onChange={e => setEditingScore(prev => ({ ...prev, match_status: e.target.value }))}
                    className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                  >
                    {Object.entries(matchStatusConfig).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-navy-600 mb-1.5">Vainqueur</label>
                  <select
                    value={editingScore.winner || ''}
                    onChange={e => setEditingScore(prev => ({ ...prev, winner: e.target.value || null }))}
                    className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                  >
                    <option value="">— Non déterminé —</option>
                    <option value="red">Rouge</option>
                    <option value="blue">Bleu</option>
                    <option value="draw">Nul</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-600 mb-1.5">Notes</label>
                <textarea
                  value={editingScore.notes || ''}
                  onChange={e => setEditingScore(prev => ({ ...prev, notes: e.target.value }))}
                  rows={2}
                  placeholder="Notes optionnelles..."
                  className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 resize-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-navy-100">
              <button onClick={() => { setShowScoreModal(false); setEditingScore(null); }} className="px-4 py-2 border border-navy-200 rounded-lg text-sm text-navy-600 hover:bg-navy-50 transition-colors">
                Annuler
              </button>
              <button
                onClick={saveScore}
                disabled={savingScore}
                className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white px-5 py-2 rounded-lg text-sm font-medium transition-colors"
              >
                {savingScore ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Save className="w-4 h-4" />}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Conflict ── */}
      {showConflictModal && editingConflict && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg">
            <div className="flex items-center justify-between p-6 border-b border-navy-100">
              <h2 className="text-lg font-bold text-navy-900">{editingConflict.id ? 'Modifier le Conflit' : 'Signaler un Conflit'}</h2>
              <button onClick={() => { setShowConflictModal(false); setEditingConflict(null); }} className="p-2 hover:bg-navy-100 rounded-lg transition-colors">
                <X className="w-5 h-5 text-navy-500" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-navy-600 mb-1.5">Nom du Juge *</label>
                  <input
                    type="text"
                    value={editingConflict.judge_name || ''}
                    onChange={e => setEditingConflict(prev => ({ ...prev, judge_name: e.target.value }))}
                    placeholder="Nom du juge"
                    className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-navy-600 mb-1.5">Athlète Concerné *</label>
                  <input
                    type="text"
                    value={editingConflict.conflicting_athlete_name || ''}
                    onChange={e => setEditingConflict(prev => ({ ...prev, conflicting_athlete_name: e.target.value }))}
                    placeholder="Nom de l'athlète"
                    className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-600 mb-1.5">Type de Conflit</label>
                <select
                  value={editingConflict.conflict_type || 'club'}
                  onChange={e => setEditingConflict(prev => ({ ...prev, conflict_type: e.target.value }))}
                  className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
                >
                  {CONFLICT_TYPES.map(t => <option key={t} value={t}>{CONFLICT_TYPE_LABELS[t]}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-600 mb-1.5">Description</label>
                <textarea
                  value={editingConflict.conflict_description || ''}
                  onChange={e => setEditingConflict(prev => ({ ...prev, conflict_description: e.target.value }))}
                  rows={3}
                  placeholder="Décrire le conflit d'intérêt..."
                  className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 resize-none"
                />
              </div>
              {editingConflict.id && (
                <div>
                  <label className="block text-xs font-semibold text-navy-600 mb-1.5">Notes de Résolution</label>
                  <textarea
                    value={editingConflict.resolution_notes || ''}
                    onChange={e => setEditingConflict(prev => ({ ...prev, resolution_notes: e.target.value }))}
                    rows={2}
                    placeholder="Comment le conflit a été résolu..."
                    className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 resize-none"
                  />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-navy-100">
              <button onClick={() => { setShowConflictModal(false); setEditingConflict(null); }} className="px-4 py-2 border border-navy-200 rounded-lg text-sm text-navy-600 hover:bg-navy-50 transition-colors">
                Annuler
              </button>
              <button
                onClick={saveConflict}
                disabled={savingConflict}
                className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white px-5 py-2 rounded-lg text-sm font-medium transition-colors"
              >
                {savingConflict ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Save className="w-4 h-4" />}
                Sauvegarder
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

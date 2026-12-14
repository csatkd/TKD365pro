'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { UserCheck, Shield, Gavel, Plus, Search, RefreshCw, Wifi, WifiOff, CheckCircle2, Clock, XCircle, ChevronDown, Save, Loader2, Edit2, Trash2, AlertCircle } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type AvailabilityStatus = 'available' | 'unavailable' | 'tentative';
type AssignmentType = 'referee' | 'judge';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city?: string | null;
  status: string;
}

interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  role: string;
}

interface RefereeAssignment {
  id: string;
  referee_id: string | null;
  competition_id: string | null;
  referee_role: string;
  assignment_status: string;
  availability_status: AvailabilityStatus;
  tatami_number: number | null;
  discipline: string | null;
  location: string | null;
  notes: string | null;
  assigned_by: string | null;
  match_date: string | null;
  created_at: string;
  updated_at: string;
  referee_name?: string;
}

interface JudgeAssignment {
  id: string;
  competition_id: string | null;
  match_id: string | null;
  judge_id: string | null;
  judge_name: string;
  judge_role: string;
  tatami_number: number | null;
  session_label: string | null;
  assignment_status: string;
  availability_status: AvailabilityStatus;
  conflict_flag: boolean | null;
  conflict_reason: string | null;
  notes: string | null;
  assigned_by: string | null;
  created_at: string;
  updated_at: string;
}

interface NewRefereeForm {
  referee_id: string;
  competition_id: string;
  referee_role: string;
  availability_status: AvailabilityStatus;
  tatami_number: string;
  discipline: string;
  location: string;
  notes: string;
}

interface NewJudgeForm {
  judge_id: string;
  judge_name: string;
  competition_id: string;
  judge_role: string;
  tatami_number: string;
  session_label: string;
  availability_status: AvailabilityStatus;
  notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const REFEREE_ROLES = [
  { value: 'arbitre_central', label: 'Arbitre Central' },
  { value: 'arbitre_lateral', label: 'Arbitre Latéral' },
  { value: 'juge_poomsae', label: 'Juge Poomsae' },
  { value: 'superviseur', label: 'Superviseur' },
];

const JUDGE_ROLES = [
  { value: 'juge_central', label: 'Juge Central' },
  { value: 'juge_lateral_1', label: 'Juge Latéral 1' },
  { value: 'juge_lateral_2', label: 'Juge Latéral 2' },
  { value: 'juge_poomsae', label: 'Juge Poomsae' },
  { value: 'superviseur', label: 'Superviseur' },
];

const DISCIPLINES = ['kyorugi', 'poomsae', 'casse'];

const AVAILABILITY_CONFIG: Record<AvailabilityStatus, { label: string; color: string; icon: React.ReactNode }> = {
  available:   { label: 'Disponible',     color: 'bg-emerald-100 text-emerald-700 border-emerald-200', icon: <CheckCircle2 size={12} /> },
  tentative:   { label: 'Sous réserve',   color: 'bg-amber-100 text-amber-700 border-amber-200',       icon: <Clock size={12} /> },
  unavailable: { label: 'Indisponible',   color: 'bg-red-100 text-red-600 border-red-200',             icon: <XCircle size={12} /> },
};

const ASSIGNMENT_STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  pending:   { label: 'En attente',  color: 'bg-slate-100 text-slate-600' },
  confirmed: { label: 'Confirmé',    color: 'bg-blue-100 text-blue-700' },
  declined:  { label: 'Refusé',      color: 'bg-red-100 text-red-600' },
  completed: { label: 'Terminé',     color: 'bg-green-100 text-green-700' },
  assigned:  { label: 'Assigné',     color: 'bg-indigo-100 text-indigo-700' },
  active:    { label: 'Actif',       color: 'bg-amber-100 text-amber-700' },
  cancelled: { label: 'Annulé',      color: 'bg-gray-100 text-gray-500' },
};

// ─── Default form values ──────────────────────────────────────────────────────

const DEFAULT_REFEREE_FORM: NewRefereeForm = {
  referee_id: '', competition_id: '', referee_role: 'arbitre_central',
  availability_status: 'available', tatami_number: '', discipline: 'kyorugi',
  location: '', notes: '',
};

const DEFAULT_JUDGE_FORM: NewJudgeForm = {
  judge_id: '', judge_name: '', competition_id: '', judge_role: 'juge_central',
  tatami_number: '', session_label: '', availability_status: 'available', notes: '',
};

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function RefereeJudgeAssignmentsPage() {
  const { user } = useAuth();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<AssignmentType>('referee');
  const [refereeAssignments, setRefereeAssignments] = useState<RefereeAssignment[]>([]);
  const [judgeAssignments, setJudgeAssignments] = useState<JudgeAssignment[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [userProfiles, setUserProfiles] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isConnected, setIsConnected] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterAvailability, setFilterAvailability] = useState<string>('all');
  const [filterCompetition, setFilterCompetition] = useState<string>('all');
  const [showRefereeModal, setShowRefereeModal] = useState(false);
  const [showJudgeModal, setShowJudgeModal] = useState(false);
  const [editingReferee, setEditingReferee] = useState<RefereeAssignment | null>(null);
  const [editingJudge, setEditingJudge] = useState<JudgeAssignment | null>(null);
  const [refereeForm, setRefereeForm] = useState<NewRefereeForm>(DEFAULT_REFEREE_FORM);
  const [judgeForm, setJudgeForm] = useState<NewJudgeForm>(DEFAULT_JUDGE_FORM);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Data loading ────────────────────────────────────────────────────────────

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [refRes, judgeRes, compRes, userRes] = await Promise.all([
        supabase.from('referee_assignments').select('*').order('created_at', { ascending: false }),
        supabase.from('judge_assignments').select('*').order('created_at', { ascending: false }),
        supabase.from('competitions').select('id, name, date_start, city, status').order('date_start', { ascending: false }),
        supabase.from('user_profiles').select('id, full_name, email, role').order('full_name'),
      ]);

      if (refRes.data) setRefereeAssignments(refRes.data as RefereeAssignment[]);
      if (judgeRes.data) setJudgeAssignments(judgeRes.data as JudgeAssignment[]);
      if (compRes.data) setCompetitions(compRes.data as Competition[]);
      if (userRes.data) setUserProfiles(userRes.data as UserProfile[]);
    } catch {
      showToast('Erreur lors du chargement des données', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  // ── Realtime subscription ───────────────────────────────────────────────────

  useEffect(() => {
    loadData();

    const channel = supabase
      .channel('referee_judge_assignments_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referee_assignments' }, (payload) => {
        setIsConnected(true);
        if (payload.eventType === 'INSERT') {
          setRefereeAssignments(prev => [payload.new as RefereeAssignment, ...prev]);
        } else if (payload.eventType === 'UPDATE') {
          setRefereeAssignments(prev => prev.map(r => r.id === payload.new.id ? payload.new as RefereeAssignment : r));
        } else if (payload.eventType === 'DELETE') {
          setRefereeAssignments(prev => prev.filter(r => r.id !== payload.old.id));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'judge_assignments' }, (payload) => {
        setIsConnected(true);
        if (payload.eventType === 'INSERT') {
          setJudgeAssignments(prev => [payload.new as JudgeAssignment, ...prev]);
        } else if (payload.eventType === 'UPDATE') {
          setJudgeAssignments(prev => prev.map(j => j.id === payload.new.id ? payload.new as JudgeAssignment : j));
        } else if (payload.eventType === 'DELETE') {
          setJudgeAssignments(prev => prev.filter(j => j.id !== payload.old.id));
        }
      })
      .subscribe((status) => {
        setIsConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, []);

  // ── Helpers ─────────────────────────────────────────────────────────────────

  const getCompetitionName = (id: string | null) =>
    competitions.find(c => c.id === id)?.name ?? '—';

  const getUserName = (id: string | null) =>
    userProfiles.find(u => u.id === id)?.full_name ?? '—';

  // ── Filtered lists ──────────────────────────────────────────────────────────

  const filteredReferees = refereeAssignments.filter(r => {
    const name = getUserName(r.referee_id).toLowerCase();
    const comp = getCompetitionName(r.competition_id).toLowerCase();
    const matchSearch = !searchQuery || name.includes(searchQuery.toLowerCase()) || comp.includes(searchQuery.toLowerCase());
    const matchAvail = filterAvailability === 'all' || r.availability_status === filterAvailability;
    const matchComp = filterCompetition === 'all' || r.competition_id === filterCompetition;
    return matchSearch && matchAvail && matchComp;
  });

  const filteredJudges = judgeAssignments.filter(j => {
    const name = (j.judge_name || getUserName(j.judge_id)).toLowerCase();
    const comp = getCompetitionName(j.competition_id).toLowerCase();
    const matchSearch = !searchQuery || name.includes(searchQuery.toLowerCase()) || comp.includes(searchQuery.toLowerCase());
    const matchAvail = filterAvailability === 'all' || j.availability_status === filterAvailability;
    const matchComp = filterCompetition === 'all' || j.competition_id === filterCompetition;
    return matchSearch && matchAvail && matchComp;
  });

  // ── CRUD: Referee ───────────────────────────────────────────────────────────

  const openRefereeModal = (assignment?: RefereeAssignment) => {
    if (assignment) {
      setEditingReferee(assignment);
      setRefereeForm({
        referee_id: assignment.referee_id ?? '',
        competition_id: assignment.competition_id ?? '',
        referee_role: assignment.referee_role,
        availability_status: assignment.availability_status,
        tatami_number: assignment.tatami_number?.toString() ?? '',
        discipline: assignment.discipline ?? 'kyorugi',
        location: assignment.location ?? '',
        notes: assignment.notes ?? '',
      });
    } else {
      setEditingReferee(null);
      setRefereeForm(DEFAULT_REFEREE_FORM);
    }
    setShowRefereeModal(true);
  };

  const saveReferee = async () => {
    if (!refereeForm.referee_id || !refereeForm.competition_id) {
      showToast('Veuillez sélectionner un arbitre et une compétition', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        referee_id: refereeForm.referee_id,
        competition_id: refereeForm.competition_id,
        referee_role: refereeForm.referee_role,
        availability_status: refereeForm.availability_status,
        tatami_number: refereeForm.tatami_number ? parseInt(refereeForm.tatami_number) : null,
        discipline: refereeForm.discipline || null,
        location: refereeForm.location || null,
        notes: refereeForm.notes || null,
        assigned_by: user?.id ?? null,
        updated_at: new Date().toISOString(),
      };

      if (editingReferee) {
        const { error } = await supabase.from('referee_assignments').update(payload).eq('id', editingReferee.id);
        if (error) throw error;
        showToast('Assignation arbitre mise à jour', 'success');
      } else {
        const { error } = await supabase.from('referee_assignments').insert({ ...payload, assignment_status: 'pending' });
        if (error) throw error;
        showToast('Arbitre assigné avec succès', 'success');
      }
      setShowRefereeModal(false);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  };

  const deleteReferee = async (id: string) => {
    if (!confirm('Supprimer cette assignation ?')) return;
    const { error } = await supabase.from('referee_assignments').delete().eq('id', id);
    if (error) showToast('Erreur lors de la suppression', 'error');
    else showToast('Assignation supprimée', 'success');
  };

  const updateRefereeAvailability = async (id: string, status: AvailabilityStatus) => {
    const { error } = await supabase.from('referee_assignments')
      .update({ availability_status: status, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) showToast('Erreur mise à jour disponibilité', 'error');
    else showToast('Disponibilité mise à jour', 'success');
  };

  // ── CRUD: Judge ─────────────────────────────────────────────────────────────

  const openJudgeModal = (assignment?: JudgeAssignment) => {
    if (assignment) {
      setEditingJudge(assignment);
      setJudgeForm({
        judge_id: assignment.judge_id ?? '',
        judge_name: assignment.judge_name,
        competition_id: assignment.competition_id ?? '',
        judge_role: assignment.judge_role,
        tatami_number: assignment.tatami_number?.toString() ?? '',
        session_label: assignment.session_label ?? '',
        availability_status: assignment.availability_status,
        notes: assignment.notes ?? '',
      });
    } else {
      setEditingJudge(null);
      setJudgeForm(DEFAULT_JUDGE_FORM);
    }
    setShowJudgeModal(true);
  };

  const saveJudge = async () => {
    if (!judgeForm.judge_name || !judgeForm.competition_id) {
      showToast('Veuillez renseigner le nom du juge et la compétition', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        judge_id: judgeForm.judge_id || null,
        judge_name: judgeForm.judge_name,
        competition_id: judgeForm.competition_id,
        judge_role: judgeForm.judge_role,
        tatami_number: judgeForm.tatami_number ? parseInt(judgeForm.tatami_number) : null,
        session_label: judgeForm.session_label || null,
        availability_status: judgeForm.availability_status,
        notes: judgeForm.notes || null,
        assigned_by: user?.id ?? null,
        updated_at: new Date().toISOString(),
      };

      if (editingJudge) {
        const { error } = await supabase.from('judge_assignments').update(payload).eq('id', editingJudge.id);
        if (error) throw error;
        showToast('Assignation juge mise à jour', 'success');
      } else {
        const { error } = await supabase.from('judge_assignments').insert({ ...payload, assignment_status: 'assigned' });
        if (error) throw error;
        showToast('Juge assigné avec succès', 'success');
      }
      setShowJudgeModal(false);
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  };

  const deleteJudge = async (id: string) => {
    if (!confirm('Supprimer cette assignation ?')) return;
    const { error } = await supabase.from('judge_assignments').delete().eq('id', id);
    if (error) showToast('Erreur lors de la suppression', 'error');
    else showToast('Assignation supprimée', 'success');
  };

  const updateJudgeAvailability = async (id: string, status: AvailabilityStatus) => {
    const { error } = await supabase.from('judge_assignments')
      .update({ availability_status: status, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) showToast('Erreur mise à jour disponibilité', 'error');
    else showToast('Disponibilité mise à jour', 'success');
  };

  // ── Stats ───────────────────────────────────────────────────────────────────

  const refStats = {
    total: refereeAssignments.length,
    available: refereeAssignments.filter(r => r.availability_status === 'available').length,
    tentative: refereeAssignments.filter(r => r.availability_status === 'tentative').length,
    unavailable: refereeAssignments.filter(r => r.availability_status === 'unavailable').length,
  };

  const judgeStats = {
    total: judgeAssignments.length,
    available: judgeAssignments.filter(j => j.availability_status === 'available').length,
    tentative: judgeAssignments.filter(j => j.availability_status === 'tentative').length,
    unavailable: judgeAssignments.filter(j => j.availability_status === 'unavailable').length,
  };

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <Shield size={26} className="text-indigo-600" />
              Assignation Arbitres & Juges
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Gérez les assignations, suivez les disponibilités et synchronisez en temps réel
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${isConnected ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-600 border-red-200'}`}>
              {isConnected ? <Wifi size={12} /> : <WifiOff size={12} />}
              {isConnected ? 'Sync Live' : 'Déconnecté'}
            </span>
            <button onClick={loadData} className="flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900 px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 transition-colors">
              <RefreshCw size={14} />
              Actualiser
            </button>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Arbitres Total', value: refStats.total, icon: <Shield size={18} className="text-indigo-500" />, color: 'bg-indigo-50 border-indigo-100' },
            { label: 'Disponibles', value: refStats.available + judgeStats.available, icon: <UserCheck size={18} className="text-emerald-500" />, color: 'bg-emerald-50 border-emerald-100' },
            { label: 'Sous réserve', value: refStats.tentative + judgeStats.tentative, icon: <Clock size={18} className="text-amber-500" />, color: 'bg-amber-50 border-amber-100' },
            { label: 'Juges Total', value: judgeStats.total, icon: <Gavel size={18} className="text-purple-500" />, color: 'bg-purple-50 border-purple-100' },
          ].map((stat, i) => (
            <div key={i} className={`rounded-xl border p-4 ${stat.color}`}>
              <div className="flex items-center justify-between mb-2">
                {stat.icon}
                <span className="text-2xl font-bold text-gray-900">{stat.value}</span>
              </div>
              <p className="text-xs font-medium text-gray-600">{stat.label}</p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-6 w-fit">
          {(['referee', 'judge'] as AssignmentType[]).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-medium transition-all ${activeTab === tab ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
            >
              {tab === 'referee' ? <Shield size={15} /> : <Gavel size={15} />}
              {tab === 'referee' ? `Arbitres (${refereeAssignments.length})` : `Juges (${judgeAssignments.length})`}
            </button>
          ))}
        </div>

        {/* Filters + Add Button */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Rechercher par nom ou compétition…"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300"
            />
          </div>
          <div className="flex gap-2">
            <select
              value={filterAvailability}
              onChange={e => setFilterAvailability(e.target.value)}
              className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300"
            >
              <option value="all">Toutes disponibilités</option>
              <option value="available">Disponible</option>
              <option value="tentative">Sous réserve</option>
              <option value="unavailable">Indisponible</option>
            </select>
            <select
              value={filterCompetition}
              onChange={e => setFilterCompetition(e.target.value)}
              className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300"
            >
              <option value="all">Toutes compétitions</option>
              {competitions.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <button
              onClick={() => activeTab === 'referee' ? openRefereeModal() : openJudgeModal()}
              className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
            >
              <Plus size={15} />
              {activeTab === 'referee' ? 'Assigner Arbitre' : 'Assigner Juge'}
            </button>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 size={32} className="animate-spin text-indigo-500" />
          </div>
        ) : activeTab === 'referee' ? (
          <RefereeTable
            assignments={filteredReferees}
            getUserName={getUserName}
            getCompetitionName={getCompetitionName}
            onEdit={openRefereeModal}
            onDelete={deleteReferee}
            onUpdateAvailability={updateRefereeAvailability}
          />
        ) : (
          <JudgeTable
            assignments={filteredJudges}
            getUserName={getUserName}
            getCompetitionName={getCompetitionName}
            onEdit={openJudgeModal}
            onDelete={deleteJudge}
            onUpdateAvailability={updateJudgeAvailability}
          />
        )}
      </div>

      {/* Referee Modal */}
      {showRefereeModal && (
        <AssignmentModal
          title={editingReferee ? 'Modifier Assignation Arbitre' : 'Assigner un Arbitre'}
          onClose={() => setShowRefereeModal(false)}
          onSave={saveReferee}
          saving={saving}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Arbitre *</label>
              <select
                value={refereeForm.referee_id}
                onChange={e => setRefereeForm(f => ({ ...f, referee_id: e.target.value }))}
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              >
                <option value="">Sélectionner un arbitre</option>
                {userProfiles.map(u => (
                  <option key={u.id} value={u.id}>{u.full_name} ({u.role})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Compétition *</label>
              <select
                value={refereeForm.competition_id}
                onChange={e => setRefereeForm(f => ({ ...f, competition_id: e.target.value }))}
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              >
                <option value="">Sélectionner une compétition</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Rôle</label>
              <select
                value={refereeForm.referee_role}
                onChange={e => setRefereeForm(f => ({ ...f, referee_role: e.target.value }))}
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              >
                {REFEREE_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Discipline</label>
              <select
                value={refereeForm.discipline}
                onChange={e => setRefereeForm(f => ({ ...f, discipline: e.target.value }))}
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              >
                {DISCIPLINES.map(d => <option key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Disponibilité</label>
              <select
                value={refereeForm.availability_status}
                onChange={e => setRefereeForm(f => ({ ...f, availability_status: e.target.value as AvailabilityStatus }))}
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              >
                <option value="available">Disponible</option>
                <option value="tentative">Sous réserve</option>
                <option value="unavailable">Indisponible</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Tatami N°</label>
              <input
                type="number"
                min="1"
                value={refereeForm.tatami_number}
                onChange={e => setRefereeForm(f => ({ ...f, tatami_number: e.target.value }))}
                placeholder="Ex: 1"
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-gray-600 mb-1">Lieu</label>
              <input
                type="text"
                value={refereeForm.location}
                onChange={e => setRefereeForm(f => ({ ...f, location: e.target.value }))}
                placeholder="Ex: Salle principale"
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-gray-600 mb-1">Notes</label>
              <textarea
                value={refereeForm.notes}
                onChange={e => setRefereeForm(f => ({ ...f, notes: e.target.value }))}
                rows={2}
                placeholder="Notes optionnelles…"
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300 resize-none"
              />
            </div>
          </div>
        </AssignmentModal>
      )}

      {/* Judge Modal */}
      {showJudgeModal && (
        <AssignmentModal
          title={editingJudge ? 'Modifier Assignation Juge' : 'Assigner un Juge'}
          onClose={() => setShowJudgeModal(false)}
          onSave={saveJudge}
          saving={saving}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Juge (profil) — optionnel</label>
              <select
                value={judgeForm.judge_id}
                onChange={e => {
                  const uid = e.target.value;
                  const name = userProfiles.find(u => u.id === uid)?.full_name ?? '';
                  setJudgeForm(f => ({ ...f, judge_id: uid, judge_name: name || f.judge_name }));
                }}
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              >
                <option value="">Sélectionner (optionnel)</option>
                {userProfiles.map(u => (
                  <option key={u.id} value={u.id}>{u.full_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Nom du juge *</label>
              <input
                type="text"
                value={judgeForm.judge_name}
                onChange={e => setJudgeForm(f => ({ ...f, judge_name: e.target.value }))}
                placeholder="Nom complet"
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Compétition *</label>
              <select
                value={judgeForm.competition_id}
                onChange={e => setJudgeForm(f => ({ ...f, competition_id: e.target.value }))}
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              >
                <option value="">Sélectionner une compétition</option>
                {competitions.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Rôle</label>
              <select
                value={judgeForm.judge_role}
                onChange={e => setJudgeForm(f => ({ ...f, judge_role: e.target.value }))}
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              >
                {JUDGE_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Disponibilité</label>
              <select
                value={judgeForm.availability_status}
                onChange={e => setJudgeForm(f => ({ ...f, availability_status: e.target.value as AvailabilityStatus }))}
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              >
                <option value="available">Disponible</option>
                <option value="tentative">Sous réserve</option>
                <option value="unavailable">Indisponible</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Tatami N°</label>
              <input
                type="number"
                min="1"
                value={judgeForm.tatami_number}
                onChange={e => setJudgeForm(f => ({ ...f, tatami_number: e.target.value }))}
                placeholder="Ex: 1"
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-gray-600 mb-1">Session</label>
              <input
                type="text"
                value={judgeForm.session_label}
                onChange={e => setJudgeForm(f => ({ ...f, session_label: e.target.value }))}
                placeholder="Ex: Session A"
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-gray-600 mb-1">Notes</label>
              <textarea
                value={judgeForm.notes}
                onChange={e => setJudgeForm(f => ({ ...f, notes: e.target.value }))}
                rows={2}
                placeholder="Notes optionnelles…"
                className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300 resize-none"
              />
            </div>
          </div>
        </AssignmentModal>
      )}
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function AvailabilityBadge({ status }: { status: AvailabilityStatus }) {
  const cfg = AVAILABILITY_CONFIG[status] ?? AVAILABILITY_CONFIG.available;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${cfg.color}`}>
      {cfg.icon}{cfg.label}
    </span>
  );
}

function AssignmentStatusBadge({ status }: { status: string }) {
  const cfg = ASSIGNMENT_STATUS_CONFIG[status] ?? { label: status, color: 'bg-gray-100 text-gray-600' };
  return (
    <span className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full ${cfg.color}`}>
      {cfg.label}
    </span>
  );
}

function AvailabilityDropdown({ current, onChange }: { current: AvailabilityStatus; onChange: (s: AvailabilityStatus) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen(o => !o)} className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700">
        <ChevronDown size={12} />
      </button>
      {open && (
        <div className="absolute right-0 top-5 z-20 bg-white border border-gray-200 rounded-lg shadow-lg py-1 min-w-[140px]">
          {(['available', 'tentative', 'unavailable'] as AvailabilityStatus[]).map(s => (
            <button
              key={s}
              onClick={() => { onChange(s); setOpen(false); }}
              className={`w-full text-left px-3 py-1.5 text-xs hover:bg-gray-50 ${current === s ? 'font-semibold text-indigo-600' : 'text-gray-700'}`}
            >
              {AVAILABILITY_CONFIG[s].label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function RefereeTable({
  assignments, getUserName, getCompetitionName, onEdit, onDelete, onUpdateAvailability,
}: {
  assignments: RefereeAssignment[];
  getUserName: (id: string | null) => string;
  getCompetitionName: (id: string | null) => string;
  onEdit: (a: RefereeAssignment) => void;
  onDelete: (id: string) => void;
  onUpdateAvailability: (id: string, s: AvailabilityStatus) => void;
}) {
  if (assignments.length === 0) {
    return (
      <div className="text-center py-16 text-gray-400">
        <Shield size={40} className="mx-auto mb-3 opacity-30" />
        <p className="text-sm">Aucune assignation arbitre trouvée</p>
      </div>
    );
  }
  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              {['Arbitre', 'Compétition', 'Rôle', 'Discipline', 'Tatami', 'Disponibilité', 'Statut', 'Actions'].map(h => (
                <th key={h} className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-4 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {assignments.map(a => (
              <tr key={a.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-900">{getUserName(a.referee_id)}</div>
                  {a.location && <div className="text-xs text-gray-400">{a.location}</div>}
                </td>
                <td className="px-4 py-3 text-gray-700">{getCompetitionName(a.competition_id)}</td>
                <td className="px-4 py-3">
                  <span className="text-xs bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full font-medium">
                    {REFEREE_ROLES.find(r => r.value === a.referee_role)?.label ?? a.referee_role}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-600 capitalize">{a.discipline ?? '—'}</td>
                <td className="px-4 py-3 text-gray-600">{a.tatami_number ?? '—'}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    <AvailabilityBadge status={a.availability_status} />
                    <AvailabilityDropdown current={a.availability_status} onChange={s => onUpdateAvailability(a.id, s)} />
                  </div>
                </td>
                <td className="px-4 py-3"><AssignmentStatusBadge status={a.assignment_status} /></td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <button onClick={() => onEdit(a)} className="text-gray-400 hover:text-indigo-600 transition-colors"><Edit2 size={14} /></button>
                    <button onClick={() => onDelete(a.id)} className="text-gray-400 hover:text-red-500 transition-colors"><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function JudgeTable({
  assignments, getUserName, getCompetitionName, onEdit, onDelete, onUpdateAvailability,
}: {
  assignments: JudgeAssignment[];
  getUserName: (id: string | null) => string;
  getCompetitionName: (id: string | null) => string;
  onEdit: (a: JudgeAssignment) => void;
  onDelete: (id: string) => void;
  onUpdateAvailability: (id: string, s: AvailabilityStatus) => void;
}) {
  if (assignments.length === 0) {
    return (
      <div className="text-center py-16 text-gray-400">
        <Gavel size={40} className="mx-auto mb-3 opacity-30" />
        <p className="text-sm">Aucune assignation juge trouvée</p>
      </div>
    );
  }
  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              {['Juge', 'Compétition', 'Rôle', 'Tatami', 'Session', 'Disponibilité', 'Statut', 'Conflit', 'Actions'].map(h => (
                <th key={h} className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wide px-4 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {assignments.map(a => (
              <tr key={a.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-900">{a.judge_name || getUserName(a.judge_id)}</div>
                </td>
                <td className="px-4 py-3 text-gray-700">{getCompetitionName(a.competition_id)}</td>
                <td className="px-4 py-3">
                  <span className="text-xs bg-purple-50 text-purple-700 px-2 py-0.5 rounded-full font-medium">
                    {JUDGE_ROLES.find(r => r.value === a.judge_role)?.label ?? a.judge_role}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-600">{a.tatami_number ?? '—'}</td>
                <td className="px-4 py-3 text-gray-600">{a.session_label ?? '—'}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    <AvailabilityBadge status={a.availability_status} />
                    <AvailabilityDropdown current={a.availability_status} onChange={s => onUpdateAvailability(a.id, s)} />
                  </div>
                </td>
                <td className="px-4 py-3"><AssignmentStatusBadge status={a.assignment_status} /></td>
                <td className="px-4 py-3">
                  {a.conflict_flag ? (
                    <span className="flex items-center gap-1 text-xs text-red-600">
                      <AlertCircle size={12} /> Conflit
                    </span>
                  ) : (
                    <span className="text-xs text-gray-400">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <button onClick={() => onEdit(a)} className="text-gray-400 hover:text-purple-600 transition-colors"><Edit2 size={14} /></button>
                    <button onClick={() => onDelete(a.id)} className="text-gray-400 hover:text-red-500 transition-colors"><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AssignmentModal({
  title, children, onClose, onSave, saving,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  onSave: () => void;
  saving: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-900">{title}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <XCircle size={20} />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors">
            Annuler
          </button>
          <button
            onClick={onSave}
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2 text-sm font-medium bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-colors disabled:opacity-60"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

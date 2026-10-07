'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import { Shield, Gavel, Search, RefreshCw, Wifi, WifiOff, CheckCircle2, Clock, XCircle, Plus, Save, Loader2, Trash2, Users, MapPin, Award, Edit2, X } from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

type OfficialRole = 'referee' | 'judge';
type AssignmentStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled';

interface Competition {
  id: string;
  name: string;
  date_start: string | null;
  city?: string | null;
  status: string;
}

interface TournamentMatch {
  id: string;
  competition_id: string;
  pool_label: string;
  discipline: string;
  ring_number: string;
  match_date: string | null;
  match_time: string | null;
  round_label: string;
  match_number: number;
  athlete_a_name: string;
  athlete_a_club: string;
  athlete_b_name: string;
  athlete_b_club: string;
  status: string;
}

interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  role: string;
}

interface MatchOfficialAssignment {
  id: string;
  competition_id: string | null;
  match_calendar_id: string | null;
  official_id: string | null;
  official_name: string;
  official_role: OfficialRole;
  ring_number: string;
  round_label: string;
  discipline: string;
  assignment_status: AssignmentStatus;
  notes: string;
  assigned_by: string | null;
  created_at: string;
  updated_at: string;
}

interface AssignmentForm {
  competition_id: string;
  match_calendar_id: string;
  official_id: string;
  official_name: string;
  official_role: OfficialRole;
  ring_number: string;
  round_label: string;
  discipline: string;
  assignment_status: AssignmentStatus;
  notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const OFFICIAL_ROLES: { value: OfficialRole; label: string; icon: React.ReactNode }[] = [
  { value: 'referee', label: 'Arbitre', icon: <Shield size={14} /> },
  { value: 'judge', label: 'Juge', icon: <Gavel size={14} /> },
];

const DISCIPLINES = ['kyorugi', 'poomsae', 'casse'];

const STATUS_CONFIG: Record<AssignmentStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending:   { label: 'En attente',  color: 'bg-amber-100 text-amber-700 border-amber-200',   icon: <Clock size={12} /> },
  confirmed: { label: 'Confirmé',    color: 'bg-emerald-100 text-emerald-700 border-emerald-200', icon: <CheckCircle2 size={12} /> },
  declined:  { label: 'Refusé',      color: 'bg-red-100 text-red-600 border-red-200',         icon: <XCircle size={12} /> },
  cancelled: { label: 'Annulé',      color: 'bg-slate-100 text-slate-500 border-slate-200',   icon: <X size={12} /> },
};

const RING_OPTIONS = ['Ring 1', 'Ring 2', 'Ring 3', 'Ring 4', 'Ring 5', 'Ring 6', 'Ring 7', 'Ring 8'];

const DEFAULT_FORM: AssignmentForm = {
  competition_id: '',
  match_calendar_id: '',
  official_id: '',
  official_name: '',
  official_role: 'referee',
  ring_number: 'Ring 1',
  round_label: '',
  discipline: 'kyorugi',
  assignment_status: 'pending',
  notes: '',
};

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function FederationStaffMatchAssignmentsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const supabase = createClient();

  const [assignments, setAssignments] = useState<MatchOfficialAssignment[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [matches, setMatches] = useState<TournamentMatch[]>([]);
  const [userProfiles, setUserProfiles] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isConnected, setIsConnected] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<MatchOfficialAssignment | null>(null);
  const [form, setForm] = useState<AssignmentForm>(DEFAULT_FORM);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCompetition, setFilterCompetition] = useState('all');
  const [filterRole, setFilterRole] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterRing, setFilterRing] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'assignments' | 'by-ring' | 'by-round'>('assignments');
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Data loading ────────────────────────────────────────────────────────────

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [assignRes, compRes, matchRes, userRes] = await Promise.all([
        supabase.from('match_official_assignments').select('*').order('created_at', { ascending: false }),
        supabase.from('competitions').select('id, name, date_start, city, status').order('date_start', { ascending: false }),
        supabase.from('tournament_match_calendar').select('*').order('match_date').order('match_time'),
        supabase.from('user_profiles').select('id, full_name, email, role').order('full_name'),
      ]);

      if (assignRes.data) setAssignments(assignRes.data as MatchOfficialAssignment[]);
      if (compRes.data) setCompetitions(compRes.data as Competition[]);
      if (matchRes.data) setMatches(matchRes.data as TournamentMatch[]);
      if (userRes.data) setUserProfiles(userRes.data as UserProfile[]);
    } catch {
      showToast('Erreur lors du chargement des données', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  // ── Realtime ────────────────────────────────────────────────────────────────

  useEffect(() => {
    loadData();

    const channel = supabase
      .channel('match_official_assignments_rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_official_assignments' }, (payload) => {
        setIsConnected(true);
        if (payload.eventType === 'INSERT') {
          setAssignments(prev => [payload.new as MatchOfficialAssignment, ...prev]);
        } else if (payload.eventType === 'UPDATE') {
          setAssignments(prev => prev.map(a => a.id === payload.new.id ? payload.new as MatchOfficialAssignment : a));
        } else if (payload.eventType === 'DELETE') {
          setAssignments(prev => prev.filter(a => a.id !== payload.old.id));
        }
      })
      .subscribe((status) => setIsConnected(status === 'SUBSCRIBED'));

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, []);

  // ── Helpers ─────────────────────────────────────────────────────────────────

  const getCompetitionName = (id: string | null) =>
    competitions.find(c => c.id === id)?.name ?? '—';

  const getMatchLabel = (id: string | null) => {
    const m = matches.find(m => m.id === id);
    if (!m) return '—';
    return `${m.round_label} — ${m.athlete_a_name} vs ${m.athlete_b_name}`;
  };

  const getOfficialName = (id: string | null) =>
    userProfiles.find(u => u.id === id)?.full_name ?? '—';

  const filteredMatches = form.competition_id
    ? matches.filter(m => m.competition_id === form.competition_id)
    : matches;

  // ── Filtered assignments ─────────────────────────────────────────────────────

  const filtered = assignments.filter(a => {
    const name = (a.official_name || getOfficialName(a.official_id)).toLowerCase();
    const comp = getCompetitionName(a.competition_id).toLowerCase();
    const matchSearch = !searchQuery || name.includes(searchQuery.toLowerCase()) || comp.includes(searchQuery.toLowerCase()) || a.ring_number.toLowerCase().includes(searchQuery.toLowerCase());
    const matchComp = filterCompetition === 'all' || a.competition_id === filterCompetition;
    const matchRole = filterRole === 'all' || a.official_role === filterRole;
    const matchStatus = filterStatus === 'all' || a.assignment_status === filterStatus;
    const matchRing = filterRing === 'all' || a.ring_number === filterRing;
    return matchSearch && matchComp && matchRole && matchStatus && matchRing;
  });

  // ── By-ring grouping ─────────────────────────────────────────────────────────

  const byRing = filtered.reduce<Record<string, MatchOfficialAssignment[]>>((acc, a) => {
    const key = a.ring_number || 'Non assigné';
    if (!acc[key]) acc[key] = [];
    acc[key].push(a);
    return acc;
  }, {});

  // ── By-round grouping ────────────────────────────────────────────────────────

  const byRound = filtered.reduce<Record<string, MatchOfficialAssignment[]>>((acc, a) => {
    const key = a.round_label || 'Non défini';
    if (!acc[key]) acc[key] = [];
    acc[key].push(a);
    return acc;
  }, {});

  // ── CRUD ─────────────────────────────────────────────────────────────────────

  const openCreate = () => {
    setEditingAssignment(null);
    setForm(DEFAULT_FORM);
    setShowModal(true);
  };

  const openEdit = (a: MatchOfficialAssignment) => {
    setEditingAssignment(a);
    setForm({
      competition_id: a.competition_id ?? '',
      match_calendar_id: a.match_calendar_id ?? '',
      official_id: a.official_id ?? '',
      official_name: a.official_name,
      official_role: a.official_role,
      ring_number: a.ring_number,
      round_label: a.round_label,
      discipline: a.discipline,
      assignment_status: a.assignment_status,
      notes: a.notes,
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!form.competition_id) { showToast('Veuillez sélectionner une compétition', 'error'); return; }
    if (!form.official_name && !form.official_id) { showToast('Veuillez renseigner le nom de l\'officiel', 'error'); return; }

    setSaving(true);
    try {
      const selectedProfile = userProfiles.find(u => u.id === form.official_id);
      const payload = {
        competition_id: form.competition_id,
        match_calendar_id: form.match_calendar_id || null,
        official_id: form.official_id || null,
        official_name: form.official_name || selectedProfile?.full_name || '',
        official_role: form.official_role,
        ring_number: form.ring_number,
        round_label: form.round_label,
        discipline: form.discipline,
        assignment_status: form.assignment_status,
        notes: form.notes,
        assigned_by: user?.id ?? null,
      };

      if (editingAssignment) {
        const { error } = await supabase.from('match_official_assignments').update(payload).eq('id', editingAssignment.id);
        if (error) throw error;
        showToast('Assignation mise à jour', 'success');
      } else {
        const { error } = await supabase.from('match_official_assignments').insert(payload);
        if (error) throw error;
        showToast('Assignation créée avec succès', 'success');
      }
      setShowModal(false);
    } catch (err: unknown) {
      showToast((err as Error).message ?? 'Erreur lors de la sauvegarde', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Supprimer cette assignation ?')) return;
    const { error } = await supabase.from('match_official_assignments').delete().eq('id', id);
    if (error) showToast(error.message, 'error');
    else showToast('Assignation supprimée', 'success');
  };

  const handleStatusChange = async (id: string, status: AssignmentStatus) => {
    const { error } = await supabase.from('match_official_assignments').update({ assignment_status: status }).eq('id', id);
    if (error) showToast(error.message, 'error');
    else showToast('Statut mis à jour', 'success');
  };

  // ── Render ───────────────────────────────────────────────────────────────────

  const uniqueRings = Array.from(new Set(assignments.map(a => a.ring_number).filter(Boolean)));

  return (
    <div className="min-h-screen bg-[#0f1117]">
      <TopBar />
      <ToastContainer />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-700 flex items-center justify-center shadow-lg">
                <Users size={20} className="text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white tracking-tight" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                  Assignation Officiels — Matchs & Rings
                </h1>
                <p className="text-sm text-slate-400">Assignez arbitres et juges aux matchs et rings avant les rounds de tournoi</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border font-medium ${isConnected ? 'bg-emerald-900/40 text-emerald-400 border-emerald-700/50' : 'bg-red-900/40 text-red-400 border-red-700/50'}`}>
              {isConnected ? <Wifi size={12} /> : <WifiOff size={12} />}
              {isConnected ? 'Temps réel' : 'Déconnecté'}
            </span>
            <button
              onClick={loadData}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors border border-slate-700"
              title="Rafraîchir"
            >
              <RefreshCw size={16} />
            </button>
            <button
              onClick={openCreate}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors shadow-lg shadow-violet-900/30"
            >
              <Plus size={16} />
              Nouvelle assignation
            </button>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Total assignations', value: assignments.length, color: 'text-violet-400', bg: 'bg-violet-900/20 border-violet-800/40' },
            { label: 'Confirmées', value: assignments.filter(a => a.assignment_status === 'confirmed').length, color: 'text-emerald-400', bg: 'bg-emerald-900/20 border-emerald-800/40' },
            { label: 'En attente', value: assignments.filter(a => a.assignment_status === 'pending').length, color: 'text-amber-400', bg: 'bg-amber-900/20 border-amber-800/40' },
            { label: 'Rings actifs', value: uniqueRings.length, color: 'text-sky-400', bg: 'bg-sky-900/20 border-sky-800/40' },
          ].map(stat => (
            <div key={stat.label} className={`rounded-xl border p-4 ${stat.bg}`}>
              <div className={`text-2xl font-bold ${stat.color}`}>{stat.value}</div>
              <div className="text-xs text-slate-400 mt-0.5">{stat.label}</div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 mb-6">
          <div className="flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                placeholder="Rechercher officiel, compétition, ring..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-violet-500"
              />
            </div>
            <select
              value={filterCompetition}
              onChange={e => setFilterCompetition(e.target.value)}
              className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-300 focus:outline-none focus:border-violet-500"
            >
              <option value="all">Toutes compétitions</option>
              {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select
              value={filterRole}
              onChange={e => setFilterRole(e.target.value)}
              className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-300 focus:outline-none focus:border-violet-500"
            >
              <option value="all">Tous rôles</option>
              <option value="referee">Arbitres</option>
              <option value="judge">Juges</option>
            </select>
            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value)}
              className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-300 focus:outline-none focus:border-violet-500"
            >
              <option value="all">Tous statuts</option>
              {Object.entries(STATUS_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <select
              value={filterRing}
              onChange={e => setFilterRing(e.target.value)}
              className="px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-300 focus:outline-none focus:border-violet-500"
            >
              <option value="all">Tous rings</option>
              {uniqueRings.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-6 bg-slate-900/60 border border-slate-800 rounded-xl p-1 w-fit">
          {[
            { key: 'assignments', label: 'Liste des assignations' },
            { key: 'by-ring', label: 'Par ring' },
            { key: 'by-round', label: 'Par round' },
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as typeof activeTab)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTab === tab.key ? 'bg-violet-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Content */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 size={32} className="animate-spin text-violet-500" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 rounded-2xl bg-slate-800 flex items-center justify-center mb-4">
              <Users size={28} className="text-slate-600" />
            </div>
            <p className="text-slate-400 font-medium">Aucune assignation trouvée</p>
            <p className="text-slate-600 text-sm mt-1">Créez une nouvelle assignation pour commencer</p>
            <button onClick={openCreate} className="mt-4 flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors">
              <Plus size={16} /> Nouvelle assignation
            </button>
          </div>
        ) : activeTab === 'assignments' ? (
          <AssignmentsTable
            assignments={filtered}
            getCompetitionName={getCompetitionName}
            getMatchLabel={getMatchLabel}
            getOfficialName={getOfficialName}
            onEdit={openEdit}
            onDelete={handleDelete}
            onStatusChange={handleStatusChange}
          />
        ) : activeTab === 'by-ring' ? (
          <ByRingView
            byRing={byRing}
            getCompetitionName={getCompetitionName}
            getOfficialName={getOfficialName}
            onEdit={openEdit}
            onDelete={handleDelete}
          />
        ) : (
          <ByRoundView
            byRound={byRound}
            getCompetitionName={getCompetitionName}
            getOfficialName={getOfficialName}
            onEdit={openEdit}
            onDelete={handleDelete}
          />
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <AssignmentModal
          form={form}
          setForm={setForm}
          competitions={competitions}
          filteredMatches={filteredMatches}
          userProfiles={userProfiles}
          saving={saving}
          isEditing={!!editingAssignment}
          onSave={handleSave}
          onClose={() => setShowModal(false)}
        />
      )}
    </div>
  );
}

// ─── Assignments Table ────────────────────────────────────────────────────────

interface TableProps {
  assignments: MatchOfficialAssignment[];
  getCompetitionName: (id: string | null) => string;
  getMatchLabel: (id: string | null) => string;
  getOfficialName: (id: string | null) => string;
  onEdit: (a: MatchOfficialAssignment) => void;
  onDelete: (id: string) => void;
  onStatusChange: (id: string, status: AssignmentStatus) => void;
}

function AssignmentsTable({ assignments, getCompetitionName, getMatchLabel, getOfficialName, onEdit, onDelete, onStatusChange }: TableProps) {
  return (
    <div className="bg-slate-900/60 border border-slate-800 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-900/80">
              <th className="text-left px-4 py-3 text-slate-400 font-medium">Officiel</th>
              <th className="text-left px-4 py-3 text-slate-400 font-medium">Rôle</th>
              <th className="text-left px-4 py-3 text-slate-400 font-medium">Ring</th>
              <th className="text-left px-4 py-3 text-slate-400 font-medium">Round</th>
              <th className="text-left px-4 py-3 text-slate-400 font-medium">Discipline</th>
              <th className="text-left px-4 py-3 text-slate-400 font-medium">Compétition</th>
              <th className="text-left px-4 py-3 text-slate-400 font-medium">Statut</th>
              <th className="text-right px-4 py-3 text-slate-400 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {assignments.map(a => {
              const sc = STATUS_CONFIG[a.assignment_status] ?? STATUS_CONFIG.pending;
              return (
                <tr key={a.id} className="hover:bg-slate-800/30 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full bg-violet-900/50 flex items-center justify-center text-violet-400 text-xs font-bold">
                        {(a.official_name || getOfficialName(a.official_id)).charAt(0).toUpperCase()}
                      </div>
                      <span className="text-white font-medium">{a.official_name || getOfficialName(a.official_id)}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${a.official_role === 'referee' ? 'bg-sky-900/40 text-sky-400 border-sky-700/50' : 'bg-purple-900/40 text-purple-400 border-purple-700/50'}`}>
                      {a.official_role === 'referee' ? <Shield size={10} /> : <Gavel size={10} />}
                      {a.official_role === 'referee' ? 'Arbitre' : 'Juge'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-1 text-slate-300">
                      <MapPin size={12} className="text-slate-500" />
                      {a.ring_number}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-400 text-xs max-w-[140px] truncate">{a.round_label || '—'}</td>
                  <td className="px-4 py-3">
                    <span className="capitalize text-slate-300 text-xs">{a.discipline}</span>
                  </td>
                  <td className="px-4 py-3 text-slate-400 text-xs max-w-[160px] truncate">{getCompetitionName(a.competition_id)}</td>
                  <td className="px-4 py-3">
                    <select
                      value={a.assignment_status}
                      onChange={e => onStatusChange(a.id, e.target.value as AssignmentStatus)}
                      className={`text-xs px-2 py-1 rounded-full border font-medium bg-transparent cursor-pointer focus:outline-none ${sc.color}`}
                    >
                      {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                        <option key={k} value={k} className="bg-slate-900 text-white">{v.label}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <button onClick={() => onEdit(a)} className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition-colors">
                        <Edit2 size={14} />
                      </button>
                      <button onClick={() => onDelete(a.id)} className="p-1.5 rounded-lg hover:bg-red-900/40 text-slate-400 hover:text-red-400 transition-colors">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── By Ring View ─────────────────────────────────────────────────────────────

interface GroupViewProps {
  byRing?: Record<string, MatchOfficialAssignment[]>;
  byRound?: Record<string, MatchOfficialAssignment[]>;
  getCompetitionName: (id: string | null) => string;
  getOfficialName: (id: string | null) => string;
  onEdit: (a: MatchOfficialAssignment) => void;
  onDelete: (id: string) => void;
}

function ByRingView({ byRing = {}, getCompetitionName, getOfficialName, onEdit, onDelete }: GroupViewProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {Object.entries(byRing).map(([ring, items]) => (
        <div key={ring} className="bg-slate-900/60 border border-slate-800 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/80">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-sky-900/50 flex items-center justify-center">
                <MapPin size={14} className="text-sky-400" />
              </div>
              <span className="text-white font-semibold text-sm">{ring}</span>
            </div>
            <span className="text-xs text-slate-500 bg-slate-800 px-2 py-0.5 rounded-full">{items.length} officiel{items.length > 1 ? 's' : ''}</span>
          </div>
          <div className="divide-y divide-slate-800/60">
            {items.map(a => {
              const sc = STATUS_CONFIG[a.assignment_status] ?? STATUS_CONFIG.pending;
              return (
                <div key={a.id} className="px-4 py-3 hover:bg-slate-800/30 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium ${a.official_role === 'referee' ? 'bg-sky-900/40 text-sky-400' : 'bg-purple-900/40 text-purple-400'}`}>
                          {a.official_role === 'referee' ? <Shield size={9} /> : <Gavel size={9} />}
                          {a.official_role === 'referee' ? 'Arbitre' : 'Juge'}
                        </span>
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs border ${sc.color}`}>
                          {sc.icon} {sc.label}
                        </span>
                      </div>
                      <p className="text-white text-sm font-medium truncate">{a.official_name || getOfficialName(a.official_id)}</p>
                      <p className="text-slate-500 text-xs mt-0.5 truncate">{a.round_label || getCompetitionName(a.competition_id)}</p>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <button onClick={() => onEdit(a)} className="p-1 rounded hover:bg-slate-700 text-slate-500 hover:text-white transition-colors">
                        <Edit2 size={12} />
                      </button>
                      <button onClick={() => onDelete(a.id)} className="p-1 rounded hover:bg-red-900/40 text-slate-500 hover:text-red-400 transition-colors">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── By Round View ────────────────────────────────────────────────────────────

function ByRoundView({ byRound = {}, getCompetitionName, getOfficialName, onEdit, onDelete }: GroupViewProps) {
  return (
    <div className="space-y-4">
      {Object.entries(byRound).map(([round, items]) => (
        <div key={round} className="bg-slate-900/60 border border-slate-800 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/80">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-violet-900/50 flex items-center justify-center">
                <Award size={14} className="text-violet-400" />
              </div>
              <span className="text-white font-semibold text-sm">{round}</span>
            </div>
            <span className="text-xs text-slate-500 bg-slate-800 px-2 py-0.5 rounded-full">{items.length} assignation{items.length > 1 ? 's' : ''}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-0 divide-y divide-slate-800/60 sm:divide-y-0">
            {items.map(a => {
              const sc = STATUS_CONFIG[a.assignment_status] ?? STATUS_CONFIG.pending;
              return (
                <div key={a.id} className="px-4 py-3 hover:bg-slate-800/30 transition-colors border-b border-slate-800/40 sm:border-b-0 sm:border-r sm:border-slate-800/40 last:border-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium ${a.official_role === 'referee' ? 'bg-sky-900/40 text-sky-400' : 'bg-purple-900/40 text-purple-400'}`}>
                          {a.official_role === 'referee' ? <Shield size={9} /> : <Gavel size={9} />}
                          {a.official_role === 'referee' ? 'Arbitre' : 'Juge'}
                        </span>
                        <span className="text-xs text-slate-500 flex items-center gap-0.5">
                          <MapPin size={9} /> {a.ring_number}
                        </span>
                      </div>
                      <p className="text-white text-sm font-medium truncate">{a.official_name || getOfficialName(a.official_id)}</p>
                      <div className="flex items-center gap-1 mt-1">
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs border ${sc.color}`}>
                          {sc.icon} {sc.label}
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <button onClick={() => onEdit(a)} className="p-1 rounded hover:bg-slate-700 text-slate-500 hover:text-white transition-colors">
                        <Edit2 size={12} />
                      </button>
                      <button onClick={() => onDelete(a.id)} className="p-1 rounded hover:bg-red-900/40 text-slate-500 hover:text-red-400 transition-colors">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Assignment Modal ─────────────────────────────────────────────────────────

interface ModalProps {
  form: AssignmentForm;
  setForm: React.Dispatch<React.SetStateAction<AssignmentForm>>;
  competitions: Competition[];
  filteredMatches: TournamentMatch[];
  userProfiles: UserProfile[];
  saving: boolean;
  isEditing: boolean;
  onSave: () => void;
  onClose: () => void;
}

function AssignmentModal({ form, setForm, competitions, filteredMatches, userProfiles, saving, isEditing, onSave, onClose }: ModalProps) {
  const update = (field: keyof AssignmentForm, value: string) =>
    setForm(prev => ({ ...prev, [field]: value }));

  const handleOfficialSelect = (id: string) => {
    const profile = userProfiles.find(u => u.id === id);
    setForm(prev => ({ ...prev, official_id: id, official_name: profile?.full_name ?? '' }));
  };

  const handleMatchSelect = (id: string) => {
    const match = filteredMatches.find(m => m.id === id);
    if (match) {
      setForm(prev => ({
        ...prev,
        match_calendar_id: id,
        ring_number: match.ring_number || prev.ring_number,
        round_label: match.round_label || prev.round_label,
        discipline: match.discipline || prev.discipline,
      }));
    } else {
      update('match_calendar_id', id);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-violet-900/60 flex items-center justify-center">
              <Users size={16} className="text-violet-400" />
            </div>
            <h2 className="text-white font-semibold">{isEditing ? 'Modifier l\'assignation' : 'Nouvelle assignation'}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="px-6 py-5 space-y-4">
          {/* Competition */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Compétition *</label>
            <select
              value={form.competition_id}
              onChange={e => update('competition_id', e.target.value)}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500"
            >
              <option value="">Sélectionner une compétition</option>
              {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>

          {/* Match */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Match (optionnel)</label>
            <select
              value={form.match_calendar_id}
              onChange={e => handleMatchSelect(e.target.value)}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500"
            >
              <option value="">Sélectionner un match</option>
              {filteredMatches.map(m => (
                <option key={m.id} value={m.id}>
                  {m.round_label} — {m.athlete_a_name} vs {m.athlete_b_name} ({m.ring_number})
                </option>
              ))}
            </select>
          </div>

          {/* Official */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Officiel (profil)</label>
            <select
              value={form.official_id}
              onChange={e => handleOfficialSelect(e.target.value)}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500"
            >
              <option value="">Sélectionner un profil</option>
              {userProfiles.map(u => <option key={u.id} value={u.id}>{u.full_name} ({u.role})</option>)}
            </select>
          </div>

          {/* Official Name */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Nom de l'officiel *</label>
            <input
              type="text"
              value={form.official_name}
              onChange={e => update('official_name', e.target.value)}
              placeholder="Nom complet de l'arbitre ou juge"
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-violet-500"
            />
          </div>

          {/* Role + Discipline */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Rôle *</label>
              <div className="flex gap-2">
                {OFFICIAL_ROLES.map(r => (
                  <button
                    key={r.value}
                    type="button"
                    onClick={() => update('official_role', r.value)}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium border transition-colors ${form.official_role === r.value ? 'bg-violet-600 border-violet-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'}`}
                  >
                    {r.icon} {r.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Discipline</label>
              <select
                value={form.discipline}
                onChange={e => update('discipline', e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500"
              >
                {DISCIPLINES.map(d => <option key={d} value={d} className="capitalize">{d}</option>)}
              </select>
            </div>
          </div>

          {/* Ring + Round */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Ring *</label>
              <select
                value={form.ring_number}
                onChange={e => update('ring_number', e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500"
              >
                {RING_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Round / Phase</label>
              <input
                type="text"
                value={form.round_label}
                onChange={e => update('round_label', e.target.value)}
                placeholder="Ex: Tour de qualification"
                className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-violet-500"
              />
            </div>
          </div>

          {/* Status */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Statut</label>
            <div className="flex gap-2 flex-wrap">
              {(Object.entries(STATUS_CONFIG) as [AssignmentStatus, typeof STATUS_CONFIG[AssignmentStatus]][]).map(([k, v]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => update('assignment_status', k)}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${form.assignment_status === k ? v.color + ' ring-1 ring-offset-1 ring-offset-slate-900 ring-current' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'}`}
                >
                  {v.icon} {v.label}
                </button>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Notes</label>
            <textarea
              value={form.notes}
              onChange={e => update('notes', e.target.value)}
              rows={2}
              placeholder="Remarques ou instructions spéciales..."
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-violet-500 resize-none"
            />
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-800">
          <button onClick={onClose} className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium transition-colors">
            Annuler
          </button>
          <button
            onClick={onSave}
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors disabled:opacity-50"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            {isEditing ? 'Mettre à jour' : 'Créer l\'assignation'}
          </button>
        </div>
      </div>
    </div>
  );
}

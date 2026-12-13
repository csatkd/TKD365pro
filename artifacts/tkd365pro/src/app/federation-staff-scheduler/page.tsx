'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Shield, AlertTriangle, CheckCircle2, Loader2, RefreshCw, Clock, Search, Filter, User, Users, MapPin, AlertCircle, X, Plus, Trash2, Layers, BookOpen, Edit2, Save, Eye } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type AvailabilityStatus = 'disponible' | 'indisponible' | 'sous_reserve';
type ConflictType = 'club' | 'ligue' | 'family' | 'personal' | 'other';
type AssignmentStatus = 'en_attente' | 'confirmé' | 'refusé' | 'terminé';
type Discipline = 'kyorugi' | 'poomsae' | 'casse' | 'mixte';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  status: string;
  date_start: string | null;
  date_end: string | null;
  city: string | null;
}

interface Arbiter {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  license_no: string | null;
  certification_level: string | null;
  club_name: string | null;
  ligue_name?: string | null;
  specialties: string[];
  availability_status: AvailabilityStatus;
  notes: string | null;
}

interface ArbiterConflict {
  id: string;
  arbiter_id: string;
  athlete_name: string;
  athlete_club: string | null;
  athlete_ligue: string | null;
  conflict_type: ConflictType;
  competition_id: string | null;
  is_active: boolean;
}

interface SchedulerAssignment {
  id: string;
  competition_id: string;
  arbiter_id: string;
  tatami_number: number;
  discipline: Discipline;
  role: string;
  time_start: string | null;
  time_end: string | null;
  status: AssignmentStatus;
  notes: string | null;
  conflict_detected: boolean;
  conflict_reason: string | null;
  created_at: string;
  arbiter?: Arbiter;
  competition?: Competition;
}

interface ArbiterWithStatus extends Arbiter {
  hasConflict: boolean;
  conflictReasons: string[];
  isAvailable: boolean;
  availabilityNote: string | null;
  certificationMatch: boolean;
  existingAssignments: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: { id: Discipline; label: string; color: string; bg: string; border: string }[] = [
  { id: 'kyorugi', label: 'Kyorugi', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
  { id: 'poomsae', label: 'Poomsae', color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
  { id: 'casse', label: 'Cassé', color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
  { id: 'mixte', label: 'Mixte', color: 'text-purple-700', bg: 'bg-purple-50', border: 'border-purple-200' },
];

const ROLES = ['Arbitre Central', 'Arbitre de Coin', 'Juge Principal', 'Juge Latéral', 'Arbitre de Table', 'Superviseur'];

const CERT_LEVELS = [
  { value: '', label: 'Tous niveaux' },
  { value: 'G1', label: 'G1 — Club' },
  { value: 'G2', label: 'G2 — Régional' },
  { value: 'G3', label: 'G3 — National' },
  { value: 'G4', label: 'G4 — International' },
  { value: 'WT', label: 'WT — World Taekwondo' },
];

const CERT_ORDER: Record<string, number> = { G1: 1, G2: 2, G3: 3, G4: 4, WT: 5 };

const STATUS_CONFIG: Record<AssignmentStatus, { label: string; color: string; bg: string; border: string }> = {
  en_attente: { label: 'En attente', color: 'text-slate-600', bg: 'bg-slate-50', border: 'border-slate-200' },
  confirmé: { label: 'Confirmé', color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  refusé: { label: 'Refusé', color: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
  terminé: { label: 'Terminé', color: 'text-blue-700', bg: 'bg-blue-50', border: 'border-blue-200' },
};

const AVAIL_CONFIG: Record<AvailabilityStatus, { label: string; dot: string; color: string }> = {
  disponible: { label: 'Disponible', dot: 'bg-emerald-500', color: 'text-emerald-700' },
  indisponible: { label: 'Indisponible', dot: 'bg-red-500', color: 'text-red-700' },
  sous_reserve: { label: 'Sous réserve', dot: 'bg-amber-500', color: 'text-amber-700' },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatTime(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function DisciplineBadge({ discipline }: { discipline: Discipline }) {
  const d = DISCIPLINES.find((x) => x.id === discipline) ?? DISCIPLINES[0];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${d.color} ${d.bg} ${d.border}`}>
      {d.label}
    </span>
  );
}

function StatusBadge({ status }: { status: AssignmentStatus }) {
  const s = STATUS_CONFIG[status];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${s.color} ${s.bg} ${s.border}`}>
      {s.label}
    </span>
  );
}

function AvailBadge({ status }: { status: AvailabilityStatus }) {
  const a = AVAIL_CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${a.color}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${a.dot}`} />
      {a.label}
    </span>
  );
}

function CertBadge({ level }: { level: string | null }) {
  if (!level) return <span className="text-xs text-slate-400">—</span>;
  const colors: Record<string, string> = {
    G1: 'bg-slate-100 text-slate-600',
    G2: 'bg-blue-100 text-blue-700',
    G3: 'bg-indigo-100 text-indigo-700',
    G4: 'bg-purple-100 text-purple-700',
    WT: 'bg-amber-100 text-amber-700',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold ${colors[level] ?? 'bg-gray-100 text-gray-600'}`}>
      {level}
    </span>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FederationStaffSchedulerPage() {
  const { user } = useAuth();
  const { guardLoading } = useStaffGuard();
  const supabase = createClient();
  const { toasts, addToast, removeToast } = useToast();

  // ── State ──────────────────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<'schedule' | 'assignments' | 'conflicts'>('schedule');
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [arbiters, setArbiters] = useState<Arbiter[]>([]);
  const [arbiterConflicts, setArbiterConflicts] = useState<ArbiterConflict[]>([]);
  const [assignments, setAssignments] = useState<SchedulerAssignment[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Filters
  const [searchArb, setSearchArb] = useState('');
  const [certFilter, setCertFilter] = useState('');
  const [availFilter, setAvailFilter] = useState<AvailabilityStatus | ''>('');
  const [disciplineFilter, setDisciplineFilter] = useState<Discipline | ''>('');
  const [statusFilter, setStatusFilter] = useState<AssignmentStatus | ''>('');

  // Assignment form
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    arbiter_id: '',
    tatami_number: '',
    discipline: 'kyorugi' as Discipline,
    role: 'Arbitre Central',
    time_start: '',
    time_end: '',
    notes: '',
    status: 'en_attente' as AssignmentStatus,
  });

  // Conflict check
  const [arbiterStatusMap, setArbiterStatusMap] = useState<Map<string, ArbiterWithStatus>>(new Map());
  const [selectedArbiter, setSelectedArbiter] = useState<ArbiterWithStatus | null>(null);
  const [showArbiterPanel, setShowArbiterPanel] = useState(false);

  // KPIs
  const [kpis, setKpis] = useState({ total: 0, confirmed: 0, pending: 0, conflicts: 0, tatamis: 0 });

  // ── Load competitions ──────────────────────────────────────────────────────
  const loadCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, comp_type, status, date_start, date_end, city')
      .in('status', ['draft', 'published', 'registration_open', 'registration_closed', 'in_progress'])
      .order('date_start', { ascending: true });
    setCompetitions(data ?? []);
    if (data && data.length > 0 && !selectedComp) setSelectedComp(data[0]);
  }, [supabase]);

  // ── Load arbiters ──────────────────────────────────────────────────────────
  const loadArbiters = useCallback(async () => {
    const { data } = await supabase
      .from('arbiters')
      .select('id, full_name, email, phone, license_no, certification_level, club_name, specialties, availability_status, notes')
      .order('full_name');
    setArbiters(data ?? []);
  }, [supabase]);

  // ── Load conflicts ─────────────────────────────────────────────────────────
  const loadConflicts = useCallback(async (compId?: string) => {
    let q = supabase
      .from('arbiter_conflicts')
      .select('id, arbiter_id, athlete_name, athlete_club, athlete_ligue, conflict_type, competition_id, is_active')
      .eq('is_active', true);
    if (compId) q = q.or(`competition_id.eq.${compId},competition_id.is.null`);
    const { data } = await q;
    setArbiterConflicts(data ?? []);
  }, [supabase]);

  // ── Load assignments ───────────────────────────────────────────────────────
  const loadAssignments = useCallback(async (compId: string) => {
    setLoading(true);
    try {
      const { data } = await supabase
        .from('scheduler_assignments')
        .select(`
          id, competition_id, arbiter_id, tatami_number, discipline, role,
          time_start, time_end, status, notes, conflict_detected, conflict_reason, created_at,
          arbiters(id, full_name, email, certification_level, club_name, availability_status, specialties)
        `)
        .eq('competition_id', compId)
        .order('tatami_number', { ascending: true });

      const mapped: SchedulerAssignment[] = (data ?? []).map((row: any) => ({
        ...row,
        arbiter: row.arbiters ?? undefined,
      }));
      setAssignments(mapped);

      // Compute KPIs
      const total = mapped.length;
      const confirmed = mapped.filter((a) => a.status === 'confirmé').length;
      const pending = mapped.filter((a) => a.status === 'en_attente').length;
      const conflicts = mapped.filter((a) => a.conflict_detected).length;
      const tatamis = new Set(mapped.map((a) => a.tatami_number)).size;
      setKpis({ total, confirmed, pending, conflicts, tatamis });
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  // ── Build arbiter status map ───────────────────────────────────────────────
  const buildArbiterStatusMap = useCallback(() => {
    const map = new Map<string, ArbiterWithStatus>();
    for (const arb of arbiters) {
      const conflicts = arbiterConflicts.filter((c) => c.arbiter_id === arb.id);
      const hasConflict = conflicts.length > 0;
      const conflictReasons = conflicts.map((c) => {
        const typeLabel = { club: 'Même club', ligue: 'Même ligue', family: 'Familial', personal: 'Personnel', other: 'Autre' }[c.conflict_type] ?? c.conflict_type;
        return `${typeLabel} — ${c.athlete_name}`;
      });
      const existingAssignments = assignments.filter((a) => a.arbiter_id === arb.id).length;
      const certOk = !certFilter || (CERT_ORDER[arb.certification_level ?? ''] ?? 0) >= (CERT_ORDER[certFilter] ?? 0);
      map.set(arb.id, {
        ...arb,
        hasConflict,
        conflictReasons,
        isAvailable: arb.availability_status === 'disponible',
        availabilityNote: arb.availability_status !== 'disponible' ? AVAIL_CONFIG[arb.availability_status]?.label ?? null : null,
        certificationMatch: certOk,
        existingAssignments,
      });
    }
    setArbiterStatusMap(map);
  }, [arbiters, arbiterConflicts, assignments, certFilter]);

  // ── Effects ────────────────────────────────────────────────────────────────
  useEffect(() => { loadCompetitions(); loadArbiters(); }, [loadCompetitions, loadArbiters]);
  useEffect(() => {
    if (selectedComp) {
      loadAssignments(selectedComp.id);
      loadConflicts(selectedComp.id);
    }
  }, [selectedComp, loadAssignments, loadConflicts]);
  useEffect(() => { buildArbiterStatusMap(); }, [buildArbiterStatusMap]);

  // ── Save assignment ────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!selectedComp || !form.arbiter_id || !form.tatami_number) {
      addToast('Veuillez remplir tous les champs obligatoires.', 'error');
      return;
    }
    setSaving(true);
    try {
      const arbStatus = arbiterStatusMap.get(form.arbiter_id);
      const conflictDetected = arbStatus?.hasConflict ?? false;
      const conflictReason = conflictDetected ? arbStatus?.conflictReasons.join('; ') ?? null : null;

      const payload = {
        competition_id: selectedComp.id,
        arbiter_id: form.arbiter_id,
        tatami_number: parseInt(form.tatami_number, 10),
        discipline: form.discipline,
        role: form.role,
        time_start: form.time_start || null,
        time_end: form.time_end || null,
        notes: form.notes || null,
        status: form.status,
        conflict_detected: conflictDetected,
        conflict_reason: conflictReason,
      };

      if (editingId) {
        const { error } = await supabase.from('scheduler_assignments').update(payload).eq('id', editingId);
        if (error) throw error;
        addToast('Assignation mise à jour.', 'success');
      } else {
        const { error } = await supabase.from('scheduler_assignments').insert(payload);
        if (error) throw error;
        addToast(conflictDetected ? 'Assignation créée — conflit détecté !' : 'Assignation créée avec succès.', conflictDetected ? 'warning' : 'success');
      }

      setShowForm(false);
      setEditingId(null);
      resetForm();
      loadAssignments(selectedComp.id);
    } catch (err: any) {
      addToast(err.message ?? 'Erreur lors de la sauvegarde.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Supprimer cette assignation ?')) return;
    const { error } = await supabase.from('scheduler_assignments').delete().eq('id', id);
    if (error) { addToast('Erreur lors de la suppression.', 'error'); return; }
    addToast('Assignation supprimée.', 'success');
    if (selectedComp) loadAssignments(selectedComp.id);
  };

  const handleEdit = (a: SchedulerAssignment) => {
    setForm({
      arbiter_id: a.arbiter_id,
      tatami_number: String(a.tatami_number),
      discipline: a.discipline,
      role: a.role,
      time_start: a.time_start ? a.time_start.slice(0, 16) : '',
      time_end: a.time_end ? a.time_end.slice(0, 16) : '',
      notes: a.notes ?? '',
      status: a.status,
    });
    setEditingId(a.id);
    setShowForm(true);
  };

  const resetForm = () => {
    setForm({ arbiter_id: '', tatami_number: '', discipline: 'kyorugi', role: 'Arbitre Central', time_start: '', time_end: '', notes: '', status: 'en_attente' });
    setEditingId(null);
  };

  // ── Filtered arbiters ──────────────────────────────────────────────────────
  const filteredArbiters = arbiters.filter((a) => {
    const s = arbiterStatusMap.get(a.id);
    if (searchArb && !a.full_name.toLowerCase().includes(searchArb.toLowerCase())) return false;
    if (certFilter && (CERT_ORDER[a.certification_level ?? ''] ?? 0) < (CERT_ORDER[certFilter] ?? 0)) return false;
    if (availFilter && a.availability_status !== availFilter) return false;
    return true;
  });

  // ── Filtered assignments ───────────────────────────────────────────────────
  const filteredAssignments = assignments.filter((a) => {
    if (disciplineFilter && a.discipline !== disciplineFilter) return false;
    if (statusFilter && a.status !== statusFilter) return false;
    return true;
  });

  // ── Group by tatami ────────────────────────────────────────────────────────
  const byTatami = filteredAssignments.reduce<Record<number, SchedulerAssignment[]>>((acc, a) => {
    if (!acc[a.tatami_number]) acc[a.tatami_number] = [];
    acc[a.tatami_number].push(a);
    return acc;
  }, {});

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-[hsl(var(--background))] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--primary))]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[hsl(var(--background))]">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-6">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="w-8 h-8 rounded-lg bg-[hsl(var(--primary))] flex items-center justify-center">
                <Layers className="w-4 h-4 text-white" />
              </div>
              <h1 className="text-xl font-bold text-[hsl(var(--navy))]">Planificateur Staff Fédéral</h1>
            </div>
            <p className="text-sm text-[hsl(var(--muted-foreground))]">
              Assignation des arbitres aux tatamis, compétitions et disciplines — vérification disponibilités & conflits
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { if (selectedComp) { loadAssignments(selectedComp.id); loadConflicts(selectedComp.id); } loadArbiters(); }}
              className="flex items-center gap-1.5 px-3 py-2 text-sm border border-[hsl(var(--border))] rounded-lg hover:bg-[hsl(var(--muted))] transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Actualiser
            </button>
            <button
              onClick={() => { resetForm(); setShowForm(true); }}
              className="flex items-center gap-1.5 px-4 py-2 text-sm bg-[hsl(var(--primary))] text-white rounded-lg hover:opacity-90 transition-opacity font-medium"
            >
              <Plus className="w-4 h-4" /> Nouvelle assignation
            </button>
          </div>
        </div>

        {/* ── Competition selector ── */}
        <div className="bg-white border border-[hsl(var(--border))] rounded-xl p-4 mb-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[hsl(var(--navy))] shrink-0">
              <Trophy className="w-4 h-4 text-[hsl(var(--primary))]" />
              Compétition :
            </div>
            <div className="flex flex-wrap gap-2">
              {competitions.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedComp(c)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-all ${
                    selectedComp?.id === c.id
                      ? 'bg-[hsl(var(--primary))] text-white border-[hsl(var(--primary))]'
                      : 'bg-white text-[hsl(var(--foreground))] border-[hsl(var(--border))] hover:border-[hsl(var(--primary))] hover:text-[hsl(var(--primary))]'
                  }`}
                >
                  {c.name}
                  {c.date_start && (
                    <span className="ml-1.5 opacity-70 text-xs">{formatDate(c.date_start)}</span>
                  )}
                </button>
              ))}
              {competitions.length === 0 && (
                <span className="text-sm text-[hsl(var(--muted-foreground))]">Aucune compétition active</span>
              )}
            </div>
          </div>
        </div>

        {/* ── KPI Strip ── */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-5">
          {[
            { label: 'Total assignations', value: kpis.total, icon: <Users className="w-4 h-4" />, color: 'text-[hsl(var(--navy))]', bg: 'bg-slate-50' },
            { label: 'Confirmées', value: kpis.confirmed, icon: <CheckCircle2 className="w-4 h-4" />, color: 'text-emerald-700', bg: 'bg-emerald-50' },
            { label: 'En attente', value: kpis.pending, icon: <Clock className="w-4 h-4" />, color: 'text-amber-700', bg: 'bg-amber-50' },
            { label: 'Conflits détectés', value: kpis.conflicts, icon: <AlertTriangle className="w-4 h-4" />, color: 'text-red-700', bg: 'bg-red-50' },
            { label: 'Tatamis couverts', value: kpis.tatamis, icon: <MapPin className="w-4 h-4" />, color: 'text-blue-700', bg: 'bg-blue-50' },
          ].map((k) => (
            <div key={k.label} className={`${k.bg} rounded-xl p-3 border border-[hsl(var(--border))]`}>
              <div className={`flex items-center gap-1.5 ${k.color} mb-1`}>
                {k.icon}
                <span className="text-xs font-medium">{k.label}</span>
              </div>
              <div className={`text-2xl font-bold ${k.color}`}>{k.value}</div>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-[hsl(var(--muted))] p-1 rounded-xl mb-5 w-fit">
          {[
            { id: 'schedule', label: 'Planning Tatamis', icon: <Layers className="w-3.5 h-3.5" /> },
            { id: 'assignments', label: 'Liste Assignations', icon: <BookOpen className="w-3.5 h-3.5" /> },
            { id: 'conflicts', label: 'Conflits & Disponibilités', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as typeof activeTab)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === t.id
                  ? 'bg-white text-[hsl(var(--navy))] shadow-sm'
                  : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {/* ── Tab: Planning Tatamis ── */}
        {activeTab === 'schedule' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="flex flex-wrap gap-2 items-center">
              <div className="flex items-center gap-1.5 text-xs text-[hsl(var(--muted-foreground))]">
                <Filter className="w-3.5 h-3.5" /> Filtres :
              </div>
              <select
                value={disciplineFilter}
                onChange={(e) => setDisciplineFilter(e.target.value as Discipline | '')}
                className="text-sm border border-[hsl(var(--border))] rounded-lg px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]"
              >
                <option value="">Toutes disciplines</option>
                {DISCIPLINES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as AssignmentStatus | '')}
                className="text-sm border border-[hsl(var(--border))] rounded-lg px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]"
              >
                <option value="">Tous statuts</option>
                {Object.entries(STATUS_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--primary))]" />
              </div>
            ) : Object.keys(byTatami).length === 0 ? (
              <div className="bg-white border border-[hsl(var(--border))] rounded-xl p-12 text-center">
                <Layers className="w-10 h-10 text-[hsl(var(--muted-foreground))] mx-auto mb-3" />
                <p className="text-[hsl(var(--muted-foreground))] text-sm">Aucune assignation pour cette compétition.</p>
                <button
                  onClick={() => { resetForm(); setShowForm(true); }}
                  className="mt-4 px-4 py-2 bg-[hsl(var(--primary))] text-white rounded-lg text-sm font-medium hover:opacity-90"
                >
                  Créer la première assignation
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
                {Object.entries(byTatami)
                  .sort(([a], [b]) => Number(a) - Number(b))
                  .map(([tatami, items]) => (
                    <div key={tatami} className="bg-white border border-[hsl(var(--border))] rounded-xl shadow-sm overflow-hidden">
                      <div className="flex items-center justify-between px-4 py-3 bg-[hsl(var(--navy))] text-white">
                        <div className="flex items-center gap-2">
                          <MapPin className="w-4 h-4 opacity-80" />
                          <span className="font-bold text-sm">Tatami {tatami}</span>
                        </div>
                        <span className="text-xs opacity-70">{items.length} arbitre{items.length > 1 ? 's' : ''}</span>
                      </div>
                      <div className="divide-y divide-[hsl(var(--border))]">
                        {items.map((a) => {
                          const arbStatus = arbiterStatusMap.get(a.arbiter_id);
                          return (
                            <div key={a.id} className={`p-3 ${a.conflict_detected ? 'bg-red-50' : ''}`}>
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap mb-1">
                                    <span className="font-semibold text-sm text-[hsl(var(--navy))] truncate">
                                      {a.arbiter?.full_name ?? '—'}
                                    </span>
                                    <CertBadge level={a.arbiter?.certification_level ?? null} />
                                    {a.conflict_detected && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-red-100 text-red-700 rounded text-xs font-medium">
                                        <AlertTriangle className="w-3 h-3" /> Conflit
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap gap-2 items-center text-xs text-[hsl(var(--muted-foreground))]">
                                    <DisciplineBadge discipline={a.discipline} />
                                    <StatusBadge status={a.status} />
                                    <span className="flex items-center gap-1">
                                      <User className="w-3 h-3" /> {a.role}
                                    </span>
                                  </div>
                                  {(a.time_start || a.time_end) && (
                                    <div className="flex items-center gap-1 mt-1 text-xs text-[hsl(var(--muted-foreground))]">
                                      <Clock className="w-3 h-3" />
                                      {formatTime(a.time_start)} – {formatTime(a.time_end)}
                                    </div>
                                  )}
                                  {a.conflict_detected && a.conflict_reason && (
                                    <p className="mt-1 text-xs text-red-600">{a.conflict_reason}</p>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    onClick={() => handleEdit(a)}
                                    className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleDelete(a.id)}
                                    className="p-1.5 rounded-lg hover:bg-red-50 text-[hsl(var(--muted-foreground))] hover:text-red-600 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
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
            )}
          </div>
        )}

        {/* ── Tab: Assignments List ── */}
        {activeTab === 'assignments' && (
          <div className="bg-white border border-[hsl(var(--border))] rounded-xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-[hsl(var(--border))] flex flex-wrap gap-2 items-center">
              <select
                value={disciplineFilter}
                onChange={(e) => setDisciplineFilter(e.target.value as Discipline | '')}
                className="text-sm border border-[hsl(var(--border))] rounded-lg px-3 py-1.5 bg-white focus:outline-none"
              >
                <option value="">Toutes disciplines</option>
                {DISCIPLINES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as AssignmentStatus | '')}
                className="text-sm border border-[hsl(var(--border))] rounded-lg px-3 py-1.5 bg-white focus:outline-none"
              >
                <option value="">Tous statuts</option>
                {Object.entries(STATUS_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
              <span className="ml-auto text-xs text-[hsl(var(--muted-foreground))]">{filteredAssignments.length} résultat(s)</span>
            </div>
            {loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--primary))]" />
              </div>
            ) : filteredAssignments.length === 0 ? (
              <div className="py-12 text-center text-sm text-[hsl(var(--muted-foreground))]">Aucune assignation trouvée.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[hsl(var(--muted))] text-xs text-[hsl(var(--muted-foreground))] uppercase tracking-wide">
                    <tr>
                      <th className="px-4 py-3 text-left">Arbitre</th>
                      <th className="px-4 py-3 text-left">Tatami</th>
                      <th className="px-4 py-3 text-left">Discipline</th>
                      <th className="px-4 py-3 text-left">Rôle</th>
                      <th className="px-4 py-3 text-left">Horaire</th>
                      <th className="px-4 py-3 text-left">Statut</th>
                      <th className="px-4 py-3 text-left">Conflit</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[hsl(var(--border))]">
                    {filteredAssignments.map((a) => (
                      <tr key={a.id} className={`hover:bg-[hsl(var(--muted))] transition-colors ${a.conflict_detected ? 'bg-red-50' : ''}`}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[hsl(var(--navy))]">{a.arbiter?.full_name ?? '—'}</div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <CertBadge level={a.arbiter?.certification_level ?? null} />
                            {a.arbiter?.availability_status && <AvailBadge status={a.arbiter.availability_status} />}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1 font-semibold text-[hsl(var(--navy))]">
                            <MapPin className="w-3.5 h-3.5 text-[hsl(var(--primary))]" /> {a.tatami_number}
                          </span>
                        </td>
                        <td className="px-4 py-3"><DisciplineBadge discipline={a.discipline} /></td>
                        <td className="px-4 py-3 text-[hsl(var(--muted-foreground))]">{a.role}</td>
                        <td className="px-4 py-3 text-[hsl(var(--muted-foreground))]">
                          {a.time_start ? `${formatTime(a.time_start)} – ${formatTime(a.time_end)}` : '—'}
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={a.status} /></td>
                        <td className="px-4 py-3">
                          {a.conflict_detected ? (
                            <span className="inline-flex items-center gap-1 text-xs text-red-600 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5" /> Oui
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-600 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Non
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => handleEdit(a)} className="p-1.5 rounded hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]">
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => handleDelete(a.id)} className="p-1.5 rounded hover:bg-red-50 text-[hsl(var(--muted-foreground))] hover:text-red-600">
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

        {/* ── Tab: Conflicts & Availability ── */}
        {activeTab === 'conflicts' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Arbiters availability panel */}
            <div className="bg-white border border-[hsl(var(--border))] rounded-xl shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-[hsl(var(--border))] bg-[hsl(var(--muted))]">
                <h3 className="font-semibold text-sm text-[hsl(var(--navy))] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[hsl(var(--primary))]" /> Disponibilités des arbitres
                </h3>
              </div>
              <div className="p-3 border-b border-[hsl(var(--border))] flex flex-wrap gap-2">
                <div className="relative flex-1 min-w-[160px]">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
                  <input
                    type="text"
                    placeholder="Rechercher arbitre..."
                    value={searchArb}
                    onChange={(e) => setSearchArb(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 text-sm border border-[hsl(var(--border))] rounded-lg focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]"
                  />
                </div>
                <select
                  value={certFilter}
                  onChange={(e) => setCertFilter(e.target.value)}
                  className="text-sm border border-[hsl(var(--border))] rounded-lg px-2 py-1.5 bg-white focus:outline-none"
                >
                  {CERT_LEVELS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
                <select
                  value={availFilter}
                  onChange={(e) => setAvailFilter(e.target.value as AvailabilityStatus | '')}
                  className="text-sm border border-[hsl(var(--border))] rounded-lg px-2 py-1.5 bg-white focus:outline-none"
                >
                  <option value="">Toutes dispo.</option>
                  {Object.entries(AVAIL_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
              <div className="divide-y divide-[hsl(var(--border))] max-h-[500px] overflow-y-auto">
                {filteredArbiters.length === 0 ? (
                  <div className="py-8 text-center text-sm text-[hsl(var(--muted-foreground))]">Aucun arbitre trouvé.</div>
                ) : filteredArbiters.map((arb) => {
                  const s = arbiterStatusMap.get(arb.id);
                  return (
                    <div
                      key={arb.id}
                      onClick={() => { setSelectedArbiter(s ?? null); setShowArbiterPanel(true); }}
                      className={`px-4 py-3 cursor-pointer hover:bg-[hsl(var(--muted))] transition-colors ${s?.hasConflict ? 'border-l-2 border-red-400' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium text-sm text-[hsl(var(--navy))] truncate">{arb.full_name}</span>
                            <CertBadge level={arb.certification_level} />
                          </div>
                          <div className="flex items-center gap-3 mt-1">
                            <AvailBadge status={arb.availability_status} />
                            {s?.hasConflict && (
                              <span className="inline-flex items-center gap-1 text-xs text-red-600 font-medium">
                                <AlertTriangle className="w-3 h-3" /> {s.conflictReasons.length} conflit(s)
                              </span>
                            )}
                            {(s?.existingAssignments ?? 0) > 0 && (
                              <span className="text-xs text-[hsl(var(--muted-foreground))]">
                                {s?.existingAssignments} assignation(s)
                              </span>
                            )}
                          </div>
                        </div>
                        <Eye className="w-4 h-4 text-[hsl(var(--muted-foreground))] shrink-0" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Conflict details panel */}
            <div className="bg-white border border-[hsl(var(--border))] rounded-xl shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-[hsl(var(--border))] bg-[hsl(var(--muted))]">
                <h3 className="font-semibold text-sm text-[hsl(var(--navy))] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-500" /> Conflits d'intérêt enregistrés
                </h3>
              </div>
              {showArbiterPanel && selectedArbiter ? (
                <div className="p-4">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h4 className="font-bold text-[hsl(var(--navy))]">{selectedArbiter.full_name}</h4>
                      <div className="flex items-center gap-2 mt-1">
                        <CertBadge level={selectedArbiter.certification_level} />
                        <AvailBadge status={selectedArbiter.availability_status} />
                      </div>
                    </div>
                    <button onClick={() => setShowArbiterPanel(false)} className="p-1.5 rounded hover:bg-[hsl(var(--muted))]">
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {selectedArbiter.club_name && (
                    <div className="flex items-center gap-2 text-sm text-[hsl(var(--muted-foreground))] mb-3">
                      <Shield className="w-3.5 h-3.5" /> Club : <span className="font-medium text-[hsl(var(--foreground))]">{selectedArbiter.club_name}</span>
                    </div>
                  )}

                  <div className="mb-4">
                    <p className="text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-2">Assignations sur cette compétition</p>
                    {assignments.filter((a) => a.arbiter_id === selectedArbiter.id).length === 0 ? (
                      <p className="text-sm text-[hsl(var(--muted-foreground))]">Aucune assignation.</p>
                    ) : (
                      <div className="space-y-2">
                        {assignments.filter((a) => a.arbiter_id === selectedArbiter.id).map((a) => (
                          <div key={a.id} className="flex items-center gap-2 p-2 bg-[hsl(var(--muted))] rounded-lg text-sm">
                            <MapPin className="w-3.5 h-3.5 text-[hsl(var(--primary))]" />
                            <span>Tatami {a.tatami_number}</span>
                            <DisciplineBadge discipline={a.discipline} />
                            <StatusBadge status={a.status} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-2">Conflits d'intérêt</p>
                    {selectedArbiter.conflictReasons.length === 0 ? (
                      <div className="flex items-center gap-2 text-sm text-emerald-600">
                        <CheckCircle2 className="w-4 h-4" /> Aucun conflit détecté
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {arbiterConflicts.filter((c) => c.arbiter_id === selectedArbiter.id).map((c) => (
                          <div key={c.id} className="p-2 bg-red-50 border border-red-100 rounded-lg text-sm">
                            <div className="flex items-center gap-2 font-medium text-red-700">
                              <AlertTriangle className="w-3.5 h-3.5" /> {c.athlete_name}
                            </div>
                            <div className="text-xs text-red-600 mt-0.5">
                              {c.athlete_club && `Club : ${c.athlete_club}`}
                              {c.athlete_ligue && ` — Ligue : ${c.athlete_ligue}`}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-[hsl(var(--border))] max-h-[500px] overflow-y-auto">
                  {arbiterConflicts.length === 0 ? (
                    <div className="py-8 text-center">
                      <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                      <p className="text-sm text-[hsl(var(--muted-foreground))]">Aucun conflit enregistré pour cette compétition.</p>
                    </div>
                  ) : arbiterConflicts.map((c) => {
                    const arb = arbiters.find((a) => a.id === c.arbiter_id);
                    return (
                      <div key={c.id} className="px-4 py-3">
                        <div className="flex items-start gap-3">
                          <div className="w-7 h-7 rounded-full bg-red-100 flex items-center justify-center shrink-0 mt-0.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm text-[hsl(var(--navy))]">{arb?.full_name ?? '—'}</span>
                              <span className="text-xs text-[hsl(var(--muted-foreground))]">↔</span>
                              <span className="font-medium text-sm text-red-700">{c.athlete_name}</span>
                            </div>
                            <div className="flex items-center gap-2 mt-1 flex-wrap">
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                                { club: 'bg-orange-100 text-orange-700', ligue: 'bg-yellow-100 text-yellow-700', family: 'bg-purple-100 text-purple-700', personal: 'bg-pink-100 text-pink-700', other: 'bg-gray-100 text-gray-600' }[c.conflict_type]
                              }`}>
                                {{ club: 'Même club', ligue: 'Même ligue', family: 'Familial', personal: 'Personnel', other: 'Autre' }[c.conflict_type]}
                              </span>
                              {c.athlete_club && <span className="text-xs text-[hsl(var(--muted-foreground))]">{c.athlete_club}</span>}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Assignment Form Modal ── */}
        {showForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between px-6 py-4 border-b border-[hsl(var(--border))]">
                <h2 className="font-bold text-[hsl(var(--navy))]">
                  {editingId ? 'Modifier l\'assignation' : 'Nouvelle assignation'}
                </h2>
                <button onClick={() => { setShowForm(false); resetForm(); }} className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))]">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                {/* Competition info */}
                {selectedComp && (
                  <div className="p-3 bg-[hsl(var(--muted))] rounded-lg text-sm">
                    <span className="font-medium text-[hsl(var(--navy))]">{selectedComp.name}</span>
                    {selectedComp.date_start && <span className="text-[hsl(var(--muted-foreground))] ml-2">{formatDate(selectedComp.date_start)}</span>}
                  </div>
                )}

                {/* Arbiter selector */}
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-1.5">
                    Arbitre <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={form.arbiter_id}
                    onChange={(e) => setForm((f) => ({ ...f, arbiter_id: e.target.value }))}
                    className="w-full text-sm border border-[hsl(var(--border))] rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]"
                  >
                    <option value="">— Sélectionner un arbitre —</option>
                    {arbiters.map((a) => {
                      const s = arbiterStatusMap.get(a.id);
                      const warn = s?.hasConflict ? ' ⚠ CONFLIT' : s?.availability_status !== 'disponible' ? ' ⚡ Indispo.' : '';
                      return (
                        <option key={a.id} value={a.id}>
                          {a.full_name} [{a.certification_level ?? '?'}]{warn}
                        </option>
                      );
                    })}
                  </select>
                  {/* Conflict warning */}
                  {form.arbiter_id && arbiterStatusMap.get(form.arbiter_id)?.hasConflict && (
                    <div className="mt-2 p-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">Conflit d'intérêt détecté !</span>
                        <ul className="mt-1 space-y-0.5">
                          {arbiterStatusMap.get(form.arbiter_id)?.conflictReasons.map((r, i) => (
                            <li key={i}>• {r}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                  {form.arbiter_id && arbiterStatusMap.get(form.arbiter_id)?.availability_status !== 'disponible' && (
                    <div className="mt-2 p-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700 flex items-center gap-2">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      Disponibilité : {AVAIL_CONFIG[arbiterStatusMap.get(form.arbiter_id)?.availability_status ?? 'disponible']?.label}
                    </div>
                  )}
                </div>

                {/* Tatami + Discipline */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-1.5">
                      N° Tatami <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={form.tatami_number}
                      onChange={(e) => setForm((f) => ({ ...f, tatami_number: e.target.value }))}
                      placeholder="Ex: 1"
                      className="w-full text-sm border border-[hsl(var(--border))] rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-1.5">
                      Discipline
                    </label>
                    <select
                      value={form.discipline}
                      onChange={(e) => setForm((f) => ({ ...f, discipline: e.target.value as Discipline }))}
                      className="w-full text-sm border border-[hsl(var(--border))] rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]"
                    >
                      {DISCIPLINES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                    </select>
                  </div>
                </div>

                {/* Role + Status */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-1.5">Rôle</label>
                    <select
                      value={form.role}
                      onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                      className="w-full text-sm border border-[hsl(var(--border))] rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]"
                    >
                      {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-1.5">Statut</label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as AssignmentStatus }))}
                      className="w-full text-sm border border-[hsl(var(--border))] rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]"
                    >
                      {Object.entries(STATUS_CONFIG).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </select>
                  </div>
                </div>

                {/* Time range */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-1.5">Début</label>
                    <input
                      type="datetime-local"
                      value={form.time_start}
                      onChange={(e) => setForm((f) => ({ ...f, time_start: e.target.value }))}
                      className="w-full text-sm border border-[hsl(var(--border))] rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-1.5">Fin</label>
                    <input
                      type="datetime-local"
                      value={form.time_end}
                      onChange={(e) => setForm((f) => ({ ...f, time_end: e.target.value }))}
                      className="w-full text-sm border border-[hsl(var(--border))] rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]"
                    />
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label className="block text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-1.5">Notes</label>
                  <textarea
                    value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    rows={2}
                    placeholder="Remarques optionnelles..."
                    className="w-full text-sm border border-[hsl(var(--border))] rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[hsl(var(--primary))] resize-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[hsl(var(--border))] bg-[hsl(var(--muted))]">
                <button
                  onClick={() => { setShowForm(false); resetForm(); }}
                  className="px-4 py-2 text-sm border border-[hsl(var(--border))] rounded-lg hover:bg-white transition-colors"
                >
                  Annuler
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="flex items-center gap-2 px-5 py-2 bg-[hsl(var(--primary))] text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-60 transition-opacity"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {editingId ? 'Mettre à jour' : 'Créer l\'assignation'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Missing import fix
function Trophy({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 21h8m-4-4v4M7 3H5a2 2 0 00-2 2v3c0 3.314 2.686 6 6 6h2c3.314 0 6-2.686 6-6V5a2 2 0 00-2-2h-2M7 3V1m10 2V1" />
    </svg>
  );
}

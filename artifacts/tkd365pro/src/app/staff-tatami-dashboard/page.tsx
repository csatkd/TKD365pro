'use client';
import { withStandardFooterText } from '@/lib/footerBranding';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TopBar from '@/components/TopBar';
import { ToastContainer, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { Plus, Search, RefreshCw, Edit2, Trash2, Loader2, Save, X, AlertTriangle, CheckCircle2, Clock, MapPin, Users, Printer, Swords, Star, Zap, LayoutGrid, List, AlertCircle } from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

type Discipline = 'kyorugi' | 'poomsae' | 'casse';
type AssignmentStatus = 'planifié' | 'confirmé' | 'en_cours' | 'terminé' | 'annulé' | 'conflit';
type ViewMode = 'grid' | 'list' | 'timeline';

interface Competition {
  id: string;
  name: string;
  comp_type: string;
  date_start: string | null;
  city: string | null;
}

interface TatamiAssignment {
  id: string;
  competition_id: string;
  discipline: Discipline;
  tatami_number: number;
  athlete_name: string;
  athlete_club: string;
  category_name: string;
  time_slot_start: string | null;
  time_slot_end: string | null;
  slot_order: number;
  assignment_status: AssignmentStatus;
  conflict_detected: boolean;
  conflict_reason: string | null;
  notes: string | null;
  assigned_by: string | null;
  created_at: string;
  updated_at: string;
}

interface AssignmentForm {
  discipline: Discipline;
  tatami_number: number | '';
  athlete_name: string;
  athlete_club: string;
  category_name: string;
  time_slot_start: string;
  time_slot_end: string;
  slot_order: number | '';
  assignment_status: AssignmentStatus;
  notes: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DISCIPLINES: { value: Discipline; label: string; color: string; icon: React.ReactNode }[] = [
  { value: 'kyorugi', label: 'Kyorugi', color: 'red', icon: <Swords size={14} /> },
  { value: 'poomsae', label: 'Poomsae', color: 'violet', icon: <Star size={14} /> },
  { value: 'casse', label: 'Casse', color: 'amber', icon: <Zap size={14} /> },
];

const STATUS_CONFIG: Record<AssignmentStatus, { label: string; bg: string; text: string; dot: string }> = {
  planifié:  { label: 'Planifié',  bg: 'bg-blue-50',   text: 'text-blue-700',   dot: 'bg-blue-400' },
  confirmé:  { label: 'Confirmé',  bg: 'bg-green-50',  text: 'text-green-700',  dot: 'bg-green-400' },
  en_cours:  { label: 'En cours',  bg: 'bg-orange-50', text: 'text-orange-700', dot: 'bg-orange-400' },
  terminé:   { label: 'Terminé',   bg: 'bg-slate-50',  text: 'text-slate-600',  dot: 'bg-slate-400' },
  annulé:    { label: 'Annulé',    bg: 'bg-red-50',    text: 'text-red-600',    dot: 'bg-red-400' },
  conflit:   { label: 'Conflit',   bg: 'bg-rose-50',   text: 'text-rose-700',   dot: 'bg-rose-500' },
};

const DISC_COLORS: Record<Discipline, { badge: string; border: string; header: string }> = {
  kyorugi: { badge: 'bg-red-100 text-red-700',    border: 'border-red-200',   header: 'bg-red-50' },
  poomsae: { badge: 'bg-violet-100 text-violet-700', border: 'border-violet-200', header: 'bg-violet-50' },
  casse:   { badge: 'bg-amber-100 text-amber-700', border: 'border-amber-200', header: 'bg-amber-50' },
};

const EMPTY_FORM: AssignmentForm = {
  discipline: 'kyorugi',
  tatami_number: '',
  athlete_name: '',
  athlete_club: '',
  category_name: '',
  time_slot_start: '',
  time_slot_end: '',
  slot_order: '',
  assignment_status: 'planifié',
  notes: '',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function StaffTatamiDashboard() {
  const { user } = useAuth();
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const { showToast, toasts, removeToast } = useToast();
  const supabase = createClient();
  const printRef = useRef<HTMLDivElement>(null);

  // Data
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [assignments, setAssignments] = useState<TatamiAssignment[]>([]);
  const [selectedComp, setSelectedComp] = useState<string>('');

  // UI state
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [disciplineFilter, setDisciplineFilter] = useState<Discipline | 'all'>('all');
  const [tatamiFilter, setTatamiFilter] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showConflictsOnly, setShowConflictsOnly] = useState(false);

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AssignmentForm>(EMPTY_FORM);
  const [formError, setFormError] = useState('');

  // ─── Fetch competitions ──────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    const { data, error } = await supabase
      .from('competitions')
      .select('id, name, comp_type, date_start, city')
      .order('date_start', { ascending: false })
      .limit(30);
    if (error) { showToast('Erreur chargement compétitions', 'error'); return; }
    setCompetitions(data || []);
    if (data && data.length > 0 && !selectedComp) setSelectedComp(data[0].id);
  }, [supabase, showToast, selectedComp]);

  // ─── Fetch assignments ───────────────────────────────────────────────────────

  const fetchAssignments = useCallback(async () => {
    if (!selectedComp) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('athlete_tatami_assignments')
      .select('*')
      .eq('competition_id', selectedComp)
      .order('tatami_number', { ascending: true })
      .order('time_slot_start', { ascending: true });
    setLoading(false);
    if (error) { showToast('Erreur chargement assignations', 'error'); return; }
    setAssignments(data || []);
  }, [supabase, selectedComp, showToast]);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);
  useEffect(() => { if (selectedComp) fetchAssignments(); }, [selectedComp, fetchAssignments]);

  // ─── Conflict detection ──────────────────────────────────────────────────────

  function detectConflict(
    tatami: number,
    discipline: Discipline,
    start: string,
    end: string,
    excludeId?: string
  ): { conflict: boolean; reason: string } {
    if (!start || !end) return { conflict: false, reason: '' };
    const newStart = new Date(start).getTime();
    const newEnd = new Date(end).getTime();

    for (const a of assignments) {
      if (excludeId && a.id === excludeId) continue;
      if (a.tatami_number !== tatami) continue;
      if (!a.time_slot_start || !a.time_slot_end) continue;
      const aStart = new Date(a.time_slot_start).getTime();
      const aEnd = new Date(a.time_slot_end).getTime();
      if (newStart < aEnd && newEnd > aStart) {
        return {
          conflict: true,
          reason: `Chevauchement avec ${a.athlete_name} (${fmtTime(a.time_slot_start)}–${fmtTime(a.time_slot_end)})`,
        };
      }
    }

    // Same athlete double-booked across tatamis
    for (const a of assignments) {
      if (excludeId && a.id === excludeId) continue;
      if (a.athlete_name.toLowerCase() !== form.athlete_name.toLowerCase()) continue;
      if (!a.time_slot_start || !a.time_slot_end) continue;
      const aStart = new Date(a.time_slot_start).getTime();
      const aEnd = new Date(a.time_slot_end).getTime();
      if (newStart < aEnd && newEnd > aStart) {
        return {
          conflict: true,
          reason: `Athlète ${a.athlete_name} déjà assigné(e) sur Tatami ${a.tatami_number} à ce créneau`,
        };
      }
    }

    return { conflict: false, reason: '' };
  }

  // ─── Save assignment ─────────────────────────────────────────────────────────

  async function handleSave() {
    setFormError('');
    if (!form.athlete_name.trim()) { setFormError('Nom de l\'athlète requis'); return; }
    if (!form.tatami_number) { setFormError('Numéro de tatami requis'); return; }
    if (!form.category_name.trim()) { setFormError('Catégorie requise'); return; }

    const { conflict, reason } = detectConflict(
      Number(form.tatami_number),
      form.discipline,
      form.time_slot_start,
      form.time_slot_end,
      editingId || undefined
    );

    setSaving(true);
    const payload = {
      competition_id: selectedComp,
      discipline: form.discipline,
      tatami_number: Number(form.tatami_number),
      athlete_name: form.athlete_name.trim(),
      athlete_club: form.athlete_club.trim(),
      category_name: form.category_name.trim(),
      time_slot_start: form.time_slot_start || null,
      time_slot_end: form.time_slot_end || null,
      slot_order: Number(form.slot_order) || 1,
      assignment_status: conflict ? 'conflit' as AssignmentStatus : form.assignment_status,
      conflict_detected: conflict,
      conflict_reason: conflict ? reason : null,
      notes: form.notes.trim() || null,
      assigned_by: user?.id || null,
    };

    let dbError;
    if (editingId) {
      const { error } = await supabase.from('athlete_tatami_assignments').update(payload).eq('id', editingId);
      dbError = error;
    } else {
      const { error } = await supabase.from('athlete_tatami_assignments').insert(payload);
      dbError = error;
    }
    setSaving(false);

    if (dbError) { showToast('Erreur lors de la sauvegarde', 'error'); return; }
    showToast(
      conflict
        ? `Assignation sauvegardée avec conflit détecté`
        : `Assignation ${editingId ? 'mise à jour' : 'créée'} avec succès`,
      conflict ? 'warning' : 'success'
    );
    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    fetchAssignments();
  }

  // ─── Delete ──────────────────────────────────────────────────────────────────

  async function handleDelete(id: string) {
    if (!confirm('Supprimer cette assignation ?')) return;
    const { error } = await supabase.from('athlete_tatami_assignments').delete().eq('id', id);
    if (error) { showToast('Erreur suppression', 'error'); return; }
    showToast('Assignation supprimée', 'success');
    fetchAssignments();
  }

  // ─── Edit ────────────────────────────────────────────────────────────────────

  function handleEdit(a: TatamiAssignment) {
    setForm({
      discipline: a.discipline,
      tatami_number: a.tatami_number,
      athlete_name: a.athlete_name,
      athlete_club: a.athlete_club,
      category_name: a.category_name,
      time_slot_start: toLocalDatetimeInput(a.time_slot_start),
      time_slot_end: toLocalDatetimeInput(a.time_slot_end),
      slot_order: a.slot_order,
      assignment_status: a.assignment_status,
      notes: a.notes || '',
    });
    setEditingId(a.id);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ─── Print ───────────────────────────────────────────────────────────────────

  function handlePrint() {
    window.print();
  }

  // ─── Filtered data ───────────────────────────────────────────────────────────

  const filtered = assignments.filter(a => {
    if (disciplineFilter !== 'all' && a.discipline !== disciplineFilter) return false;
    if (tatamiFilter !== 'all' && a.tatami_number !== tatamiFilter) return false;
    if (showConflictsOnly && !a.conflict_detected) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (
        !a.athlete_name.toLowerCase().includes(q) &&
        !a.athlete_club.toLowerCase().includes(q) &&
        !a.category_name.toLowerCase().includes(q)
      ) return false;
    }
    return true;
  });

  // Group by tatami
  const byTatami: Record<number, TatamiAssignment[]> = {};
  filtered.forEach(a => {
    if (!byTatami[a.tatami_number]) byTatami[a.tatami_number] = [];
    byTatami[a.tatami_number].push(a);
  });
  const tatamiNumbers = Object.keys(byTatami).map(Number).sort((a, b) => a - b);

  // KPIs
  const totalAssignments = assignments.length;
  const conflictCount = assignments.filter(a => a.conflict_detected).length;
  const confirmedCount = assignments.filter(a => a.assignment_status === 'confirmé').length;
  const uniqueTatamis = new Set(assignments.map(a => a.tatami_number)).size;

  const allTatamiNums = [...new Set(assignments.map(a => a.tatami_number))].sort((a, b) => a - b);

  const selectedCompObj = competitions.find(c => c.id === selectedComp);

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 size={32} className="animate-spin text-orange-500" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      {/* Print styles */}
      <style>{`
        @media print {
          .no-print { display: none !important; }
          .print-area { padding: 0 !important; }
          body { background: white !important; }
        }
      `}</style>

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8 print-area">

        {/* ─── Header ─────────────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8 no-print">
          <div>
            <h1 className="text-2xl font-700 text-slate-900 tracking-tight">
              Planification Tatamis & Rings
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Assignation des athlètes aux tatamis, créneaux horaires et détection de conflits
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-500 hover:bg-slate-50 transition-colors"
            >
              <Printer size={15} />
              Imprimer
            </button>
            <button
              onClick={() => { setShowForm(true); setEditingId(null); setForm(EMPTY_FORM); }}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-600 transition-colors shadow-sm"
            >
              <Plus size={15} />
              Nouvelle assignation
            </button>
          </div>
        </div>

        {/* ─── Competition selector ────────────────────────────────────────────── */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-6 no-print">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <label className="text-sm font-600 text-slate-700 shrink-0">Compétition :</label>
            <select
              value={selectedComp}
              onChange={e => setSelectedComp(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-orange-300"
            >
              {competitions.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} — {c.comp_type} {c.date_start ? `(${fmtDate(c.date_start)})` : ''} {c.city ? `· ${c.city}` : ''}
                </option>
              ))}
            </select>
            <button
              onClick={fetchAssignments}
              className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 text-slate-600 text-sm hover:bg-slate-50 transition-colors"
            >
              <RefreshCw size={14} />
              Actualiser
            </button>
          </div>
        </div>

        {/* ─── KPIs ────────────────────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6 no-print">
          {[
            { label: 'Assignations totales', value: totalAssignments, icon: <Users size={18} />, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Tatamis actifs', value: uniqueTatamis, icon: <MapPin size={18} />, color: 'text-violet-600', bg: 'bg-violet-50' },
            { label: 'Confirmées', value: confirmedCount, icon: <CheckCircle2 size={18} />, color: 'text-green-600', bg: 'bg-green-50' },
            { label: 'Conflits détectés', value: conflictCount, icon: <AlertTriangle size={18} />, color: conflictCount > 0 ? 'text-rose-600' : 'text-slate-400', bg: conflictCount > 0 ? 'bg-rose-50' : 'bg-slate-50' },
          ].map((kpi, i) => (
            <div key={i} className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl ${kpi.bg} flex items-center justify-center ${kpi.color}`}>
                {kpi.icon}
              </div>
              <div>
                <p className="text-2xl font-700 text-slate-900">{kpi.value}</p>
                <p className="text-xs text-slate-500 leading-tight">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ─── Conflict banner ─────────────────────────────────────────────────── */}
        {conflictCount > 0 && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 mb-6 flex items-start gap-3 no-print">
            <AlertTriangle size={18} className="text-rose-500 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-600 text-rose-700">
                {conflictCount} conflit{conflictCount > 1 ? 's' : ''} de créneau détecté{conflictCount > 1 ? 's' : ''}
              </p>
              <p className="text-xs text-rose-600 mt-0.5">
                Vérifiez les assignations marquées en rouge et résolvez les chevauchements horaires.
              </p>
            </div>
            <button
              onClick={() => setShowConflictsOnly(v => !v)}
              className="ml-auto text-xs font-600 text-rose-600 hover:text-rose-800 underline underline-offset-2 shrink-0"
            >
              {showConflictsOnly ? 'Voir tout' : 'Voir conflits'}
            </button>
          </div>
        )}

        {/* ─── Form ────────────────────────────────────────────────────────────── */}
        {showForm && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 mb-6 no-print">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-700 text-slate-900">
                {editingId ? 'Modifier l\'assignation' : 'Nouvelle assignation'}
              </h2>
              <button onClick={() => { setShowForm(false); setEditingId(null); setForm(EMPTY_FORM); setFormError(''); }}>
                <X size={18} className="text-slate-400 hover:text-slate-700" />
              </button>
            </div>

            {formError && (
              <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-2.5 text-sm text-red-700 mb-4 flex items-center gap-2">
                <AlertCircle size={14} />
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Discipline */}
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Discipline *</label>
                <div className="flex gap-2">
                  {DISCIPLINES.map(d => (
                    <button
                      key={d.value}
                      onClick={() => setForm(f => ({ ...f, discipline: d.value }))}
                      className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-600 transition-colors ${
                        form.discipline === d.value
                          ? DISC_COLORS[d.value].badge + ' ' + DISC_COLORS[d.value].border + ' border-2'
                          : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                      }`}
                    >
                      {d.icon} {d.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tatami */}
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">N° Tatami / Ring *</label>
                <input
                  type="number" min={1} max={20}
                  value={form.tatami_number}
                  onChange={e => setForm(f => ({ ...f, tatami_number: e.target.value === '' ? '' : Number(e.target.value) }))}
                  placeholder="Ex: 1"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
                />
              </div>

              {/* Athlete name */}
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Nom de l'athlète *</label>
                <input
                  type="text"
                  value={form.athlete_name}
                  onChange={e => setForm(f => ({ ...f, athlete_name: e.target.value }))}
                  placeholder="Prénom Nom"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
                />
              </div>

              {/* Club */}
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Club</label>
                <input
                  type="text"
                  value={form.athlete_club}
                  onChange={e => setForm(f => ({ ...f, athlete_club: e.target.value }))}
                  placeholder="Nom du club"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
                />
              </div>

              {/* Category */}
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Catégorie *</label>
                <input
                  type="text"
                  value={form.category_name}
                  onChange={e => setForm(f => ({ ...f, category_name: e.target.value }))}
                  placeholder="Ex: -58kg Cadet Homme"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
                />
              </div>

              {/* Slot order */}
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Ordre dans le créneau</label>
                <input
                  type="number" min={1}
                  value={form.slot_order}
                  onChange={e => setForm(f => ({ ...f, slot_order: e.target.value === '' ? '' : Number(e.target.value) }))}
                  placeholder="1"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
                />
              </div>

              {/* Time start */}
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Début du créneau</label>
                <input
                  type="datetime-local"
                  value={form.time_slot_start}
                  onChange={e => setForm(f => ({ ...f, time_slot_start: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
                />
              </div>

              {/* Time end */}
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Fin du créneau</label>
                <input
                  type="datetime-local"
                  value={form.time_slot_end}
                  onChange={e => setForm(f => ({ ...f, time_slot_end: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
                />
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Statut</label>
                <select
                  value={form.assignment_status}
                  onChange={e => setForm(f => ({ ...f, assignment_status: e.target.value as AssignmentStatus }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-300"
                >
                  {Object.entries(STATUS_CONFIG).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>

              {/* Notes */}
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-600 text-slate-600 mb-1.5">Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="Remarques logistiques..."
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-orange-300"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 mt-5 pt-4 border-t border-slate-100">
              <button
                onClick={() => { setShowForm(false); setEditingId(null); setForm(EMPTY_FORM); setFormError(''); }}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-500 hover:bg-slate-50 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-600 transition-colors disabled:opacity-60"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {editingId ? 'Mettre à jour' : 'Enregistrer'}
              </button>
            </div>
          </div>
        )}

        {/* ─── Filters ─────────────────────────────────────────────────────────── */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-6 no-print">
          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
            {/* Search */}
            <div className="relative flex-1 min-w-0">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Rechercher athlète, club, catégorie..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
              />
            </div>

            {/* Discipline filter */}
            <div className="flex gap-1.5 flex-wrap">
              <button
                onClick={() => setDisciplineFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-600 border transition-colors ${disciplineFilter === 'all' ? 'bg-slate-800 text-white border-slate-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
              >
                Toutes
              </button>
              {DISCIPLINES.map(d => (
                <button
                  key={d.value}
                  onClick={() => setDisciplineFilter(d.value)}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-600 border transition-colors ${disciplineFilter === d.value ? DISC_COLORS[d.value].badge + ' ' + DISC_COLORS[d.value].border : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                >
                  {d.icon} {d.label}
                </button>
              ))}
            </div>

            {/* Tatami filter */}
            {allTatamiNums.length > 0 && (
              <select
                value={tatamiFilter}
                onChange={e => setTatamiFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-300"
              >
                <option value="all">Tous tatamis</option>
                {allTatamiNums.map(n => <option key={n} value={n}>Tatami {n}</option>)}
              </select>
            )}

            {/* View mode */}
            <div className="flex gap-1 border border-slate-200 rounded-xl p-1">
              {([['grid', <LayoutGrid size={14} />], ['list', <List size={14} />], ['timeline', <Clock size={14} />]] as [ViewMode, React.ReactNode][]).map(([mode, icon]) => (
                <button
                  key={mode}
                  onClick={() => setViewMode(mode)}
                  className={`p-1.5 rounded-lg transition-colors ${viewMode === mode ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-100'}`}
                >
                  {icon}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ─── Content ─────────────────────────────────────────────────────────── */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 size={28} className="animate-spin text-orange-500" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
            <MapPin size={36} className="mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500 font-500">Aucune assignation trouvée</p>
            <p className="text-xs text-slate-400 mt-1">Créez une nouvelle assignation pour commencer la planification</p>
          </div>
        ) : viewMode === 'grid' ? (
          // ─── Grid view (by tatami) ─────────────────────────────────────────
          <div ref={printRef} className="space-y-6">
            {/* Print header */}
            <div className="hidden print:block mb-6">
              <h2 className="text-xl font-700 text-slate-900">Planning Tatamis — {selectedCompObj?.name}</h2>
              <p className="text-sm text-slate-500">{fmtDate(selectedCompObj?.date_start || null)} · {selectedCompObj?.city}</p>
            </div>

            {tatamiNumbers.map(tNum => {
              const slots = byTatami[tNum];
              const hasConflict = slots.some(s => s.conflict_detected);
              const discSet = [...new Set(slots.map(s => s.discipline))];
              return (
                <div key={tNum} className={`bg-white rounded-2xl border-2 overflow-hidden ${hasConflict ? 'border-rose-200' : 'border-slate-200'}`}>
                  {/* Tatami header */}
                  <div className={`px-5 py-3.5 flex items-center justify-between ${hasConflict ? 'bg-rose-50' : 'bg-slate-50'} border-b border-slate-200`}>
                    <div className="flex items-center gap-3">
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-700 text-sm ${hasConflict ? 'bg-rose-500 text-white' : 'bg-slate-800 text-white'}`}>
                        {tNum}
                      </div>
                      <div>
                        <p className="font-700 text-slate-900 text-sm">Tatami / Ring {tNum}</p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {discSet.map(d => (
                            <span key={d} className={`text-xs px-2 py-0.5 rounded-full font-600 ${DISC_COLORS[d].badge}`}>
                              {DISCIPLINES.find(x => x.value === d)?.label}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-500">
                      {hasConflict && (
                        <span className="flex items-center gap-1 text-rose-600 font-600">
                          <AlertTriangle size={12} />
                          Conflit
                        </span>
                      )}
                      <span>{slots.length} athlète{slots.length > 1 ? 's' : ''}</span>
                    </div>
                  </div>

                  {/* Slots */}
                  <div className="divide-y divide-slate-100">
                    {slots.sort((a, b) => (a.time_slot_start || '').localeCompare(b.time_slot_start || '')).map(slot => {
                      const sc = STATUS_CONFIG[slot.assignment_status];
                      return (
                        <div
                          key={slot.id}
                          className={`px-5 py-4 flex items-start gap-4 ${slot.conflict_detected ? 'bg-rose-50/50' : 'hover:bg-slate-50/50'} transition-colors`}
                        >
                          {/* Time */}
                          <div className="w-20 shrink-0 text-center">
                            <p className="text-sm font-700 text-slate-800">{fmtTime(slot.time_slot_start)}</p>
                            <p className="text-xs text-slate-400">{fmtTime(slot.time_slot_end)}</p>
                          </div>

                          {/* Discipline dot */}
                          <div className={`w-2 h-2 rounded-full mt-2 shrink-0 ${
                            slot.discipline === 'kyorugi' ? 'bg-red-400' :
                            slot.discipline === 'poomsae' ? 'bg-violet-400' : 'bg-amber-400'
                          }`} />

                          {/* Info */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-600 text-slate-900 text-sm">{slot.athlete_name}</p>
                              {slot.conflict_detected && (
                                <span className="flex items-center gap-1 text-xs text-rose-600 font-600 bg-rose-100 px-2 py-0.5 rounded-full">
                                  <AlertTriangle size={10} />
                                  Conflit
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">{slot.athlete_club} · {slot.category_name}</p>
                            {slot.conflict_reason && (
                              <p className="text-xs text-rose-600 mt-1 italic">{slot.conflict_reason}</p>
                            )}
                            {slot.notes && (
                              <p className="text-xs text-slate-400 mt-1">{slot.notes}</p>
                            )}
                          </div>

                          {/* Status */}
                          <span className={`shrink-0 flex items-center gap-1.5 text-xs font-600 px-2.5 py-1 rounded-full ${sc.bg} ${sc.text}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
                            {sc.label}
                          </span>

                          {/* Actions */}
                          <div className="flex items-center gap-1 shrink-0 no-print">
                            <button
                              onClick={() => handleEdit(slot)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                              title="Modifier"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              onClick={() => handleDelete(slot.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                              title="Supprimer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : viewMode === 'list' ? (
          // ─── List view ────────────────────────────────────────────────────────
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  {['Tatami', 'Discipline', 'Athlète', 'Club', 'Catégorie', 'Début', 'Fin', 'Statut', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-700 text-slate-600 uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.sort((a, b) => a.tatami_number - b.tatami_number || (a.time_slot_start || '').localeCompare(b.time_slot_start || '')).map(slot => {
                  const sc = STATUS_CONFIG[slot.assignment_status];
                  const dc = DISC_COLORS[slot.discipline];
                  return (
                    <tr key={slot.id} className={`${slot.conflict_detected ? 'bg-rose-50/40' : 'hover:bg-slate-50/50'} transition-colors`}>
                      <td className="px-4 py-3 font-700 text-slate-800">{slot.tatami_number}</td>
                      <td className="px-4 py-3">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-600 ${dc.badge}`}>
                          {DISCIPLINES.find(d => d.value === slot.discipline)?.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-600 text-slate-900">{slot.athlete_name}</span>
                          {slot.conflict_detected && <AlertTriangle size={12} className="text-rose-500" />}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{slot.athlete_club}</td>
                      <td className="px-4 py-3 text-slate-600">{slot.category_name}</td>
                      <td className="px-4 py-3 text-slate-700 font-500">{fmtTime(slot.time_slot_start)}</td>
                      <td className="px-4 py-3 text-slate-700 font-500">{fmtTime(slot.time_slot_end)}</td>
                      <td className="px-4 py-3">
                        <span className={`flex items-center gap-1.5 text-xs font-600 px-2.5 py-1 rounded-full w-fit ${sc.bg} ${sc.text}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
                          {sc.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 no-print">
                        <div className="flex items-center gap-1">
                          <button onClick={() => handleEdit(slot)} className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors">
                            <Edit2 size={13} />
                          </button>
                          <button onClick={() => handleDelete(slot.id)} className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          // ─── Timeline view ────────────────────────────────────────────────────
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
              <p className="text-sm font-700 text-slate-700">Vue Chronologique — Créneaux par Tatami</p>
            </div>
            <div className="p-5 space-y-4">
              {tatamiNumbers.map(tNum => {
                const slots = byTatami[tNum].sort((a, b) => (a.time_slot_start || '').localeCompare(b.time_slot_start || ''));
                return (
                  <div key={tNum} className="flex gap-4 items-start">
                    <div className="w-16 shrink-0 text-center">
                      <div className="w-10 h-10 rounded-xl bg-slate-800 text-white flex items-center justify-center font-700 text-sm mx-auto">
                        {tNum}
                      </div>
                      <p className="text-xs text-slate-500 mt-1">Tatami</p>
                    </div>
                    <div className="flex-1 flex gap-2 flex-wrap">
                      {slots.map(slot => {
                        const dc = DISC_COLORS[slot.discipline];
                        return (
                          <div
                            key={slot.id}
                            className={`border-2 rounded-xl px-3 py-2.5 min-w-[140px] ${slot.conflict_detected ? 'border-rose-300 bg-rose-50' : dc.border + ' ' + dc.header}`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className={`text-xs font-700 ${DISC_COLORS[slot.discipline].badge.split(' ')[1]}`}>
                                {fmtTime(slot.time_slot_start)}
                              </span>
                              {slot.conflict_detected && <AlertTriangle size={11} className="text-rose-500" />}
                            </div>
                            <p className="text-xs font-600 text-slate-800 leading-tight">{slot.athlete_name}</p>
                            <p className="text-xs text-slate-500 leading-tight mt-0.5">{slot.category_name}</p>
                            <div className="flex items-center gap-1 mt-1.5 no-print">
                              <button onClick={() => handleEdit(slot)} className="p-1 rounded text-slate-400 hover:text-blue-600 transition-colors">
                                <Edit2 size={11} />
                              </button>
                              <button onClick={() => handleDelete(slot.id)} className="p-1 rounded text-slate-400 hover:text-red-600 transition-colors">
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ─── Print footer ────────────────────────────────────────────────────── */}
        <div className="hidden print:block mt-8 pt-4 border-t border-slate-200 text-xs text-slate-400 text-center">
          {withStandardFooterText(`Planning généré le ${new Date().toLocaleDateString('fr-FR')}`)}
        </div>
      </div>
    </div>
  );
}

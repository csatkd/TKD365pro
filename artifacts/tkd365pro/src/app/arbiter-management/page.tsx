'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Shield, Plus, Search, X, CheckCircle2, AlertCircle, Edit2, Trash2, Loader2, RefreshCw, Star, Calendar, Users, ClipboardList, MapPin, Clock, BarChart2, Check, XCircle, AlertTriangle, Filter } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

type AvailabilityStatus = 'disponible' | 'indisponible' | 'sous_reserve';
type AssignmentStatus = 'en_attente' | 'confirmé' | 'refusé' | 'terminé';
type CompetitionType = 'kyorugi' | 'poomsae' | 'mixte' | 'stage' | 'examen';
type EvalDecision = 'excellent' | 'satisfaisant' | 'insuffisant';

interface Arbiter {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  license_no: string | null;
  certification_level: string | null;
  club_name: string | null;
  specialties: string[];
  availability_status: AvailabilityStatus;
  notes: string | null;
  created_at: string;
}

interface ArbiterAvailability {
  id: string;
  arbiter_id: string;
  period_start: string;
  period_end: string;
  status: AvailabilityStatus;
  notes: string | null;
  arbiter?: Arbiter;
}

interface ArbiterAssignment {
  id: string;
  arbiter_id: string;
  competition_name: string;
  competition_type: CompetitionType;
  competition_date: string;
  location: string | null;
  role: string | null;
  status: AssignmentStatus;
  notes: string | null;
  assigned_by: string | null;
  created_at: string;
  arbiter?: Arbiter;
}

interface ArbiterEvaluation {
  id: string;
  arbiter_id: string;
  assignment_id: string | null;
  competition_name: string;
  competition_date: string;
  evaluator_name: string | null;
  technical_score: number;
  impartiality_score: number;
  communication_score: number;
  overall_score: number;
  decision: EvalDecision;
  comments: string | null;
  created_at: string;
  arbiter?: Arbiter;
}

// ─── Additional Types ─────────────────────────────────────────────────────────

interface ArbiterAvailabilitySlot {
  id: string;
  arbiter_id: string;
  competition_id: string | null;
  tatami_number: number | null;
  date_start: string;
  date_end: string;
  status: AvailabilityStatus;
  notes: string | null;
  arbiter?: Arbiter;
}

interface ArbiterConflict {
  id: string;
  arbiter_id: string;
  athlete_name: string;
  athlete_club: string | null;
  athlete_ligue: string | null;
  conflict_type: 'club' | 'ligue' | 'family' | 'personal' | 'other';
  competition_id: string | null;
  is_active: boolean;
  resolution_notes: string | null;
  created_at: string;
  arbiter?: Arbiter;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const COMPETITION_TYPES: { id: CompetitionType; label: string; color: string; bg: string }[] = [
  { id: 'kyorugi',  label: 'Kyorugi',  color: 'text-red-700',    bg: 'bg-red-50 border-red-200' },
  { id: 'poomsae',  label: 'Poomsae',  color: 'text-blue-700',   bg: 'bg-blue-50 border-blue-200' },
  { id: 'mixte',    label: 'Mixte',    color: 'text-purple-700', bg: 'bg-purple-50 border-purple-200' },
  { id: 'stage',    label: 'Stage',    color: 'text-amber-700',  bg: 'bg-amber-50 border-amber-200' },
  { id: 'examen',   label: 'Examen',   color: 'text-teal-700',   bg: 'bg-teal-50 border-teal-200' },
];

const AVAILABILITY_CONFIG: Record<AvailabilityStatus, { label: string; color: string; bg: string; border: string; dot: string }> = {
  disponible:    { label: 'Disponible',    color: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-200', dot: 'bg-green-500' },
  indisponible:  { label: 'Indisponible',  color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200',   dot: 'bg-red-500' },
  sous_reserve:  { label: 'Sous réserve', color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-200', dot: 'bg-amber-500' },
};

const ASSIGNMENT_STATUS_CONFIG: Record<AssignmentStatus, { label: string; color: string; bg: string; border: string }> = {
  en_attente: { label: 'En attente', color: 'text-slate-600',  bg: 'bg-slate-50',  border: 'border-slate-200' },
  confirmé:   { label: 'Confirmé',   color: 'text-green-700',  bg: 'bg-green-50',  border: 'border-green-200' },
  refusé:     { label: 'Refusé',     color: 'text-red-700',    bg: 'bg-red-50',    border: 'border-red-200' },
  terminé:    { label: 'Terminé',    color: 'text-blue-700',   bg: 'bg-blue-50',   border: 'border-blue-200' },
};

const EVAL_DECISION_CONFIG: Record<EvalDecision, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  excellent:     { label: 'Excellent',     color: 'text-green-700',  bg: 'bg-green-50',  icon: <Star size={12} className="fill-green-500 text-green-500" /> },
  satisfaisant:  { label: 'Satisfaisant',  color: 'text-blue-700',   bg: 'bg-blue-50',   icon: <Check size={12} className="text-blue-500" /> },
  insuffisant:   { label: 'Insuffisant',   color: 'text-red-700',    bg: 'bg-red-50',    icon: <XCircle size={12} className="text-red-500" /> },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function AvailabilityBadge({ status }: { status: AvailabilityStatus }) {
  const cfg = AVAILABILITY_CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.color} ${cfg.bg} ${cfg.border}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

function AssignmentBadge({ status }: { status: AssignmentStatus }) {
  const cfg = ASSIGNMENT_STATUS_CONFIG[status];
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.color} ${cfg.bg} ${cfg.border}`}>
      {cfg.label}
    </span>
  );
}

function CompTypeBadge({ type }: { type: CompetitionType }) {
  const cfg = COMPETITION_TYPES.find((t) => t.id === type) ?? COMPETITION_TYPES[0];
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${cfg.color} ${cfg.bg}`}>
      {cfg.label}
    </span>
  );
}

function ScoreDots({ score, max = 10 }: { score: number; max?: number }) {
  const pct = Math.round((score / max) * 5);
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className={`w-2 h-2 rounded-full ${i < pct ? 'bg-[#1e3a5f]' : 'bg-slate-200'}`} />
      ))}
      <span className="ml-1.5 text-xs font-semibold text-slate-700">{score}/{max}</span>
    </div>
  );
}

// ─── Conflict Detection ───────────────────────────────────────────────────────

function detectConflicts(arbiter: Arbiter, athletes: { name: string; club: string; ligue: string }[]): { hasConflict: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!arbiter.club_name) return { hasConflict: false, reasons: [] };

  for (const athlete of athletes) {
    if (arbiter.club_name && athlete.club && arbiter.club_name.toLowerCase() === athlete.club.toLowerCase()) {
      reasons.push(`Même club que ${athlete.name} (${athlete.club})`);
    }
  }
  return { hasConflict: reasons.length > 0, reasons };
}

// ─── Availability Calendar Component ─────────────────────────────────────────

function AvailabilityCalendar({
  slots,
  arbiters,
  competitions,
  onAddSlot,
  onDeleteSlot,
}: {
  slots: ArbiterAvailabilitySlot[];
  arbiters: Arbiter[];
  competitions: { id: string; name: string; date_start: string }[];
  onAddSlot: (slot: Omit<ArbiterAvailabilitySlot, 'id' | 'created_at' | 'arbiter'>) => void;
  onDeleteSlot: (id: string) => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [filterArbiter, setFilterArbiter] = useState('all');
  const [filterTatami, setFilterTatami] = useState('all');
  const [form, setForm] = useState({
    arbiter_id: '',
    competition_id: '',
    tatami_number: '',
    date_start: '',
    date_end: '',
    status: 'disponible' as AvailabilityStatus,
    notes: '',
  });

  const filtered = slots.filter(s => {
    const matchArbiter = filterArbiter === 'all' || s.arbiter_id === filterArbiter;
    const matchTatami = filterTatami === 'all' || String(s.tatami_number) === filterTatami;
    return matchArbiter && matchTatami;
  });

  const tatamiNumbers = [...new Set(slots.map(s => s.tatami_number).filter(Boolean))].sort() as number[];

  const handleSubmit = () => {
    if (!form.arbiter_id || !form.date_start || !form.date_end) return;
    onAddSlot({
      arbiter_id: form.arbiter_id,
      competition_id: form.competition_id || null,
      tatami_number: form.tatami_number ? parseInt(form.tatami_number) : null,
      date_start: form.date_start,
      date_end: form.date_end,
      status: form.status,
      notes: form.notes || null,
    });
    setForm({ arbiter_id: '', competition_id: '', tatami_number: '', date_start: '', date_end: '', status: 'disponible', notes: '' });
    setShowForm(false);
  };

  const inputCls = 'w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white';

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <select value={filterArbiter} onChange={e => setFilterArbiter(e.target.value)} className={inputCls + ' max-w-[200px]'}>
          <option value="all">Tous les arbitres</option>
          {arbiters.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
        </select>
        <select value={filterTatami} onChange={e => setFilterTatami(e.target.value)} className={inputCls + ' max-w-[160px]'}>
          <option value="all">Tous les tatamis</option>
          {tatamiNumbers.map(t => <option key={t} value={String(t)}>Tatami {t}</option>)}
        </select>
        <button onClick={() => setShowForm(v => !v)}
          className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e] text-white text-sm font-semibold rounded-xl hover:opacity-90 ml-auto">
          <Plus size={15} /> Ajouter disponibilité
        </button>
      </div>

      {/* Add form */}
      {showForm && (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-3">
          <h4 className="text-sm font-semibold text-slate-700 flex items-center gap-2"><Calendar size={14} /> Nouvelle plage de disponibilité</h4>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Arbitre *</label>
              <select value={form.arbiter_id} onChange={e => setForm(f => ({ ...f, arbiter_id: e.target.value }))} className={inputCls}>
                <option value="">Sélectionner…</option>
                {arbiters.map(a => <option key={a.id} value={a.id}>{a.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Compétition</label>
              <select value={form.competition_id} onChange={e => setForm(f => ({ ...f, competition_id: e.target.value }))} className={inputCls}>
                <option value="">— Aucune —</option>
                {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Tatami</label>
              <input type="number" min="1" max="20" placeholder="N° tatami" value={form.tatami_number}
                onChange={e => setForm(f => ({ ...f, tatami_number: e.target.value }))} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Début *</label>
              <input type="datetime-local" value={form.date_start} onChange={e => setForm(f => ({ ...f, date_start: e.target.value }))} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Fin *</label>
              <input type="datetime-local" value={form.date_end} onChange={e => setForm(f => ({ ...f, date_end: e.target.value }))} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Statut</label>
              <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value as AvailabilityStatus }))} className={inputCls}>
                <option value="disponible">Disponible</option>
                <option value="indisponible">Indisponible</option>
                <option value="sous_reserve">Sous réserve</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Notes</label>
            <input type="text" placeholder="Remarques…" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} className={inputCls} />
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-200 rounded-xl">Annuler</button>
            <button onClick={handleSubmit} disabled={!form.arbiter_id || !form.date_start || !form.date_end}
              className="flex items-center gap-2 px-4 py-2 bg-[#1e3a5f] text-white text-sm font-semibold rounded-xl hover:opacity-90 disabled:opacity-50">
              <Check size={14} /> Enregistrer
            </button>
          </div>
        </div>
      )}

      {/* Slots list */}
      {filtered.length === 0 ? (
        <div className="text-center py-12 text-slate-400">
          <Calendar size={36} className="mx-auto mb-3 opacity-30" />
          <p className="font-medium">Aucune disponibilité enregistrée</p>
          <p className="text-sm mt-1">Ajoutez des plages de disponibilité liées aux tatamis.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="text-left py-3 px-3 text-xs font-semibold text-slate-500 uppercase">Arbitre</th>
                <th className="text-left py-3 px-3 text-xs font-semibold text-slate-500 uppercase">Tatami</th>
                <th className="text-left py-3 px-3 text-xs font-semibold text-slate-500 uppercase">Compétition</th>
                <th className="text-left py-3 px-3 text-xs font-semibold text-slate-500 uppercase">Début</th>
                <th className="text-left py-3 px-3 text-xs font-semibold text-slate-500 uppercase">Fin</th>
                <th className="text-left py-3 px-3 text-xs font-semibold text-slate-500 uppercase">Statut</th>
                <th className="py-3 px-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.map(slot => {
                const arbiter = slot.arbiter;
                const comp = competitions.find(c => c.id === slot.competition_id);
                return (
                  <tr key={slot.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-3 font-medium text-slate-800">{arbiter?.full_name ?? '—'}</td>
                    <td className="py-3 px-3">
                      {slot.tatami_number ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#1e3a5f]/10 text-[#1e3a5f] text-xs font-semibold">
                          <MapPin size={10} /> Tatami {slot.tatami_number}
                        </span>
                      ) : <span className="text-slate-400 text-xs">—</span>}
                    </td>
                    <td className="py-3 px-3 text-slate-600 text-xs">{comp?.name ?? '—'}</td>
                    <td className="py-3 px-3 text-slate-600 text-xs whitespace-nowrap">{new Date(slot.date_start).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                    <td className="py-3 px-3 text-slate-600 text-xs whitespace-nowrap">{new Date(slot.date_end).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                    <td className="py-3 px-3"><AvailabilityBadge status={slot.status} /></td>
                    <td className="py-3 px-3">
                      <button onClick={() => onDeleteSlot(slot.id)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ─── Conflicts Tab Component ──────────────────────────────────────────────────

function ConflictsTab({
  conflicts,
  arbiters,
  competitions,
  onAddConflict,
  onResolveConflict,
  onDeleteConflict,
}: {
  conflicts: ArbiterConflict[];
  arbiters: Arbiter[];
  competitions: { id: string; name: string }[];
  onAddConflict: (c: Omit<ArbiterConflict, 'id' | 'created_at' | 'arbiter'>) => void;
  onResolveConflict: (id: string, notes: string) => void;
  onDeleteConflict: (id: string) => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [filterActive, setFilterActive] = useState<'all' | 'active' | 'resolved'>('active');
  const [form, setForm] = useState({
    arbiter_id: '',
    athlete_name: '',
    athlete_club: '',
    athlete_ligue: '',
    conflict_type: 'club' as ArbiterConflict['conflict_type'],
    competition_id: '',
    is_active: true,
    resolution_notes: '',
  });

  const filtered = conflicts.filter(c => {
    if (filterActive === 'active') return c.is_active;
    if (filterActive === 'resolved') return !c.is_active;
    return true;
  });

  const activeCount = conflicts.filter(c => c.is_active).length;

  const CONFLICT_TYPE_LABELS: Record<ArbiterConflict['conflict_type'], string> = {
    club: 'Même club',
    ligue: 'Même ligue',
    family: 'Familial',
    personal: 'Personnel',
    other: 'Autre',
  };

  const CONFLICT_TYPE_COLORS: Record<ArbiterConflict['conflict_type'], string> = {
    club: 'bg-red-100 text-red-700 border-red-200',
    ligue: 'bg-orange-100 text-orange-700 border-orange-200',
    family: 'bg-purple-100 text-purple-700 border-purple-200',
    personal: 'bg-amber-100 text-amber-700 border-amber-200',
    other: 'bg-slate-100 text-slate-600 border-slate-200',
  };

  const inputCls = 'w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white';

  const handleSubmit = () => {
    if (!form.arbiter_id || !form.athlete_name.trim()) return;
    onAddConflict({
      arbiter_id: form.arbiter_id,
      athlete_name: form.athlete_name.trim(),
      athlete_club: form.athlete_club || null,
      athlete_ligue: form.athlete_ligue || null,
      conflict_type: form.conflict_type,
      competition_id: form.competition_id || null,
      is_active: true,
      resolution_notes: null,
    });
    setForm({ arbiter_id: '', athlete_name: '', athlete_club: '', athlete_ligue: '', conflict_type: 'club', competition_id: '', is_active: true, resolution_notes: '' });
    setShowForm(false);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 bg-slate-100 rounded-xl p-1">
          {(['all', 'active', 'resolved'] as const).map(f => (
            <button key={f} onClick={() => setFilterActive(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${filterActive === f ? 'bg-white text-[#1e3a5f] shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
              {f === 'all' ? 'Tous' : f === 'active' ? `Actifs (${activeCount})` : 'Résolus'}
            </button>
          ))}
        </div>
        <button onClick={() => setShowForm(v => !v)}
          className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-red-500 to-red-600 text-white text-sm font-semibold rounded-xl hover:opacity-90 ml-auto">
          <Plus size={15} /> Signaler un conflit
        </button>
      </div>

      {/* Add form */}
      {showForm && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-5 space-y-3">
          <h4 className="text-sm font-semibold text-red-700 flex items-center gap-2"><AlertTriangle size={14} /> Signaler un conflit d'intérêt</h4>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Arbitre *</label>
              <select value={form.arbiter_id} onChange={e => setForm(f => ({ ...f, arbiter_id: e.target.value }))} className={inputCls}>
                <option value="">Sélectionner…</option>
                {arbiters.map(a => <option key={a.id} value={a.id}>{a.full_name}{a.club_name ? ` (${a.club_name})` : ''}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Athlète concerné *</label>
              <input type="text" placeholder="Nom de l'athlète" value={form.athlete_name}
                onChange={e => setForm(f => ({ ...f, athlete_name: e.target.value }))} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Type de conflit</label>
              <select value={form.conflict_type} onChange={e => setForm(f => ({ ...f, conflict_type: e.target.value as ArbiterConflict['conflict_type'] }))} className={inputCls}>
                {Object.entries(CONFLICT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Club athlète</label>
              <input type="text" placeholder="Club" value={form.athlete_club}
                onChange={e => setForm(f => ({ ...f, athlete_club: e.target.value }))} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Ligue athlète</label>
              <input type="text" placeholder="Ligue / région" value={form.athlete_ligue}
                onChange={e => setForm(f => ({ ...f, athlete_ligue: e.target.value }))} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Compétition</label>
              <select value={form.competition_id} onChange={e => setForm(f => ({ ...f, competition_id: e.target.value }))} className={inputCls}>
                <option value="">— Aucune —</option>
                {competitions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-200 rounded-xl">Annuler</button>
            <button onClick={handleSubmit} disabled={!form.arbiter_id || !form.athlete_name.trim()}
              className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white text-sm font-semibold rounded-xl hover:bg-red-700 disabled:opacity-50">
              <AlertTriangle size={14} /> Signaler
            </button>
          </div>
        </div>
      )}

      {/* Conflicts list */}
      {filtered.length === 0 ? (
        <div className="text-center py-12 text-slate-400">
          <CheckCircle2 size={36} className="mx-auto mb-3 opacity-30 text-green-400" />
          <p className="font-medium">{filterActive === 'active' ? 'Aucun conflit actif' : 'Aucun conflit trouvé'}</p>
          <p className="text-sm mt-1">Les conflits d'intérêt détectés apparaîtront ici.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(conflict => {
            const arbiter = conflict.arbiter;
            return (
              <div key={conflict.id} className={`rounded-2xl border p-4 ${conflict.is_active ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-semibold text-slate-800 text-sm">{arbiter?.full_name ?? '—'}</span>
                      <span className="text-slate-400 text-xs">vs</span>
                      <span className="font-semibold text-slate-700 text-sm">{conflict.athlete_name}</span>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${CONFLICT_TYPE_COLORS[conflict.conflict_type]}`}>
                        {CONFLICT_TYPE_LABELS[conflict.conflict_type]}
                      </span>
                      {conflict.is_active ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700 border border-red-200">
                          <AlertTriangle size={10} /> Actif
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700 border border-green-200">
                          <CheckCircle2 size={10} /> Résolu
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-slate-500 flex-wrap">
                      {conflict.athlete_club && <span>Club athlète: <strong>{conflict.athlete_club}</strong></span>}
                      {conflict.athlete_ligue && <span>Ligue: <strong>{conflict.athlete_ligue}</strong></span>}
                      {arbiter?.club_name && <span>Club arbitre: <strong>{arbiter.club_name}</strong></span>}
                    </div>
                    {conflict.resolution_notes && (
                      <p className="text-xs text-slate-500 mt-1 italic">Résolution: {conflict.resolution_notes}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {conflict.is_active && (
                      <button onClick={() => {
                        const notes = prompt('Notes de résolution:') || 'Résolu';
                        onResolveConflict(conflict.id, notes);
                      }} className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-green-700 bg-green-50 border border-green-200 rounded-lg hover:bg-green-100">
                        <CheckCircle2 size={12} /> Résoudre
                      </button>
                    )}
                    <button onClick={() => onDeleteConflict(conflict.id)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Arbiter Form Modal ───────────────────────────────────────────────────────

function ArbiterFormModal({ arbiter, onClose, onSave }: { arbiter: Partial<Arbiter> | null; onClose: () => void; onSave: () => void }) {
  const supabase = createClient();
  const isNew = !arbiter?.id;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    full_name: arbiter?.full_name ?? '',
    email: arbiter?.email ?? '',
    phone: arbiter?.phone ?? '',
    license_no: arbiter?.license_no ?? '',
    certification_level: arbiter?.certification_level ?? '',
    club_name: arbiter?.club_name ?? '',
    availability_status: arbiter?.availability_status ?? 'disponible' as AvailabilityStatus,
    notes: arbiter?.notes ?? '',
  });

  const handleSave = async () => {
    if (!form.full_name.trim()) { setError('Le nom complet est obligatoire.'); return; }
    setSaving(true); setError('');
    try {
      const payload = {
        full_name: form.full_name.trim(),
        email: form.email || null,
        phone: form.phone || null,
        license_no: form.license_no || null,
        certification_level: form.certification_level || null,
        club_name: form.club_name || null,
        availability_status: form.availability_status,
        notes: form.notes || null,
      };
      if (isNew) {
        const { error: err } = await supabase.from('arbiters').insert(payload);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from('arbiters').update(payload).eq('id', arbiter!.id!);
        if (err) throw err;
      }
      onSave();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde');
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center">
              <Shield size={20} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">{isNew ? 'Ajouter un arbitre' : 'Modifier l\'arbitre'}</h2>
              <p className="text-xs text-slate-500">Fiche arbitre</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"><X size={18} /></button>
        </div>
        <div className="p-6 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
              <AlertCircle size={16} className="shrink-0" />{error}
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Nom complet *</label>
              <input type="text" value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                placeholder="Prénom Nom" className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="arbitre@email.com" className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Téléphone</label>
              <input type="tel" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="+33 6 00 00 00 00" className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">N° Licence</label>
              <input type="text" value={form.license_no} onChange={(e) => setForm((f) => ({ ...f, license_no: e.target.value }))}
                placeholder="ARB-2024-001" className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Niveau de certification</label>
              <input type="text" value={form.certification_level} onChange={(e) => setForm((f) => ({ ...f, certification_level: e.target.value }))}
                placeholder="National, International…" className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Club</label>
              <input type="text" value={form.club_name} onChange={(e) => setForm((f) => ({ ...f, club_name: e.target.value }))}
                placeholder="Nom du club" className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Disponibilité</label>
              <select value={form.availability_status} onChange={(e) => setForm((f) => ({ ...f, availability_status: e.target.value as AvailabilityStatus }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white">
                <option value="disponible">Disponible</option>
                <option value="indisponible">Indisponible</option>
                <option value="sous_reserve">Sous réserve</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Notes</label>
              <textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                rows={2} placeholder="Informations complémentaires…"
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] resize-none" />
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving}
            className="flex items-center gap-2 px-5 py-2 bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e] text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity disabled:opacity-50">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            {isNew ? 'Ajouter' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Assignment Form Modal ────────────────────────────────────────────────────

function AssignmentFormModal({ assignment, arbiters, onClose, onSave }: {
  assignment: Partial<ArbiterAssignment> | null;
  arbiters: Arbiter[];
  onClose: () => void;
  onSave: () => void;
}) {
  const supabase = createClient();
  const { user } = useAuth();
  const isNew = !assignment?.id;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    arbiter_id: assignment?.arbiter_id ?? '',
    competition_name: assignment?.competition_name ?? '',
    competition_type: assignment?.competition_type ?? 'kyorugi' as CompetitionType,
    competition_date: assignment?.competition_date ?? '',
    location: assignment?.location ?? '',
    role: assignment?.role ?? '',
    status: assignment?.status ?? 'en_attente' as AssignmentStatus,
    notes: assignment?.notes ?? '',
  });

  const handleSave = async () => {
    if (!form.arbiter_id || !form.competition_name.trim() || !form.competition_date) {
      setError('Arbitre, nom de la compétition et date sont obligatoires.'); return;
    }
    setSaving(true); setError('');
    try {
      const payload = {
        arbiter_id: form.arbiter_id,
        competition_name: form.competition_name.trim(),
        competition_type: form.competition_type,
        competition_date: form.competition_date,
        location: form.location || null,
        role: form.role || null,
        status: form.status,
        notes: form.notes || null,
        assigned_by: user?.id ?? null,
      };
      if (isNew) {
        const { error: err } = await supabase.from('arbiter_assignments').insert(payload);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from('arbiter_assignments').update(payload).eq('id', assignment!.id!);
        if (err) throw err;
      }
      onSave();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde');
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 flex items-center justify-center">
              <Calendar size={20} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">{isNew ? 'Affecter un arbitre' : 'Modifier l\'affectation'}</h2>
              <p className="text-xs text-slate-500">Affectation à une compétition</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"><X size={18} /></button>
        </div>
        <div className="p-6 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
              <AlertCircle size={16} className="shrink-0" />{error}
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Arbitre *</label>
              <select value={form.arbiter_id} onChange={(e) => setForm((f) => ({ ...f, arbiter_id: e.target.value }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white">
                <option value="">Sélectionner un arbitre…</option>
                {arbiters.map((a) => <option key={a.id} value={a.id}>{a.full_name}{a.certification_level ? ` — ${a.certification_level}` : ''}</option>)}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Nom de la compétition *</label>
              <input type="text" value={form.competition_name} onChange={(e) => setForm((f) => ({ ...f, competition_name: e.target.value }))}
                placeholder="Ex: Championnat Régional Kyorugi 2026" className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Type de compétition *</label>
              <select value={form.competition_type} onChange={(e) => setForm((f) => ({ ...f, competition_type: e.target.value as CompetitionType }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white">
                {COMPETITION_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Date *</label>
              <input type="date" value={form.competition_date} onChange={(e) => setForm((f) => ({ ...f, competition_date: e.target.value }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Lieu</label>
              <input type="text" value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                placeholder="Ville, salle…" className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Rôle</label>
              <input type="text" value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                placeholder="Arbitre central, juge…" className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Statut</label>
              <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as AssignmentStatus }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white">
                <option value="en_attente">En attente</option>
                <option value="confirmé">Confirmé</option>
                <option value="refusé">Refusé</option>
                <option value="terminé">Terminé</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Notes</label>
              <textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                rows={2} placeholder="Informations complémentaires…"
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] resize-none" />
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving}
            className="flex items-center gap-2 px-5 py-2 bg-gradient-to-r from-amber-500 to-orange-500 text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity disabled:opacity-50">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            {isNew ? 'Affecter' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Evaluation Form Modal ────────────────────────────────────────────────────

function EvaluationFormModal({ evaluation, arbiters, onClose, onSave }: {
  evaluation: Partial<ArbiterEvaluation> | null;
  arbiters: Arbiter[];
  onClose: () => void;
  onSave: () => void;
}) {
  const supabase = createClient();
  const { user } = useAuth();
  const isNew = !evaluation?.id;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    arbiter_id: evaluation?.arbiter_id ?? '',
    competition_name: evaluation?.competition_name ?? '',
    competition_date: evaluation?.competition_date ?? '',
    evaluator_name: evaluation?.evaluator_name ?? '',
    technical_score: evaluation?.technical_score?.toString() ?? '7',
    impartiality_score: evaluation?.impartiality_score?.toString() ?? '7',
    communication_score: evaluation?.communication_score?.toString() ?? '7',
    decision: evaluation?.decision ?? 'satisfaisant' as EvalDecision,
    comments: evaluation?.comments ?? '',
  });

  const overall = Math.round(
    (parseInt(form.technical_score || '0') + parseInt(form.impartiality_score || '0') + parseInt(form.communication_score || '0')) / 3
  );

  const handleSave = async () => {
    if (!form.arbiter_id || !form.competition_name.trim() || !form.competition_date) {
      setError('Arbitre, compétition et date sont obligatoires.'); return;
    }
    setSaving(true); setError('');
    try {
      const payload = {
        arbiter_id: form.arbiter_id,
        competition_name: form.competition_name.trim(),
        competition_date: form.competition_date,
        evaluator_name: form.evaluator_name || null,
        technical_score: parseInt(form.technical_score) || 7,
        impartiality_score: parseInt(form.impartiality_score) || 7,
        communication_score: parseInt(form.communication_score) || 7,
        overall_score: overall,
        decision: form.decision,
        comments: form.comments || null,
        evaluated_by: user?.id ?? null,
      };
      if (isNew) {
        const { error: err } = await supabase.from('arbiter_evaluations').insert(payload);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from('arbiter_evaluations').update(payload).eq('id', evaluation!.id!);
        if (err) throw err;
      }
      onSave();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde');
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center">
              <Star size={20} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">{isNew ? 'Nouvelle évaluation' : 'Modifier l\'évaluation'}</h2>
              <p className="text-xs text-slate-500">Évaluation post-événement</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"><X size={18} /></button>
        </div>
        <div className="p-6 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
              <AlertCircle size={16} className="shrink-0" />{error}
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Arbitre *</label>
              <select value={form.arbiter_id} onChange={(e) => setForm((f) => ({ ...f, arbiter_id: e.target.value }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white">
                <option value="">Sélectionner un arbitre…</option>
                {arbiters.map((a) => <option key={a.id} value={a.id}>{a.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Compétition *</label>
              <input type="text" value={form.competition_name} onChange={(e) => setForm((f) => ({ ...f, competition_name: e.target.value }))}
                placeholder="Nom de la compétition" className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Date *</label>
              <input type="date" value={form.competition_date} onChange={(e) => setForm((f) => ({ ...f, competition_date: e.target.value }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]" />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Évaluateur</label>
              <input type="text" value={form.evaluator_name} onChange={(e) => setForm((f) => ({ ...f, evaluator_name: e.target.value }))}
                placeholder="Nom de l'évaluateur" className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]" />
            </div>
            {/* Scores */}
            <div className="col-span-2">
              <p className="text-sm font-semibold text-slate-700 mb-3">Scores (sur 10)</p>
              <div className="space-y-3">
                {[
                  { key: 'technical_score', label: 'Technique' },
                  { key: 'impartiality_score', label: 'Impartialité' },
                  { key: 'communication_score', label: 'Communication' },
                ].map(({ key, label }) => (
                  <div key={key} className="flex items-center gap-4">
                    <span className="text-sm text-slate-600 w-28 shrink-0">{label}</span>
                    <input type="range" min="0" max="10" value={form[key as keyof typeof form]}
                      onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                      className="flex-1 accent-[#1e3a5f]" />
                    <span className="text-sm font-bold text-[#1e3a5f] w-8 text-right">{form[key as keyof typeof form]}/10</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <BarChart2 size={16} className="text-slate-500" />
                <span className="text-sm text-slate-600">Score global :</span>
                <span className="text-sm font-bold text-[#1e3a5f]">{overall}/10</span>
              </div>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Décision</label>
              <select value={form.decision} onChange={(e) => setForm((f) => ({ ...f, decision: e.target.value as EvalDecision }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white">
                <option value="excellent">Excellent</option>
                <option value="satisfaisant">Satisfaisant</option>
                <option value="insuffisant">Insuffisant</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Commentaires</label>
              <textarea value={form.comments} onChange={(e) => setForm((f) => ({ ...f, comments: e.target.value }))}
                rows={3} placeholder="Observations, points forts, axes d'amélioration…"
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] resize-none" />
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors">Annuler</button>
          <button onClick={handleSave} disabled={saving}
            className="flex items-center gap-2 px-5 py-2 bg-gradient-to-r from-teal-500 to-emerald-600 text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity disabled:opacity-50">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            {isNew ? 'Enregistrer' : 'Mettre à jour'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type TabId = 'arbiters' | 'assignments' | 'evaluations' | 'availability' | 'conflicts';

export default function ArbiterManagementPage() {
  const { isAuthorized, isLoading: guardLoading } = useStaffGuard();
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState<TabId>('arbiters');
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterCertLevel, setFilterCertLevel] = useState<string>('all');

  // Data
  const [arbiters, setArbiters] = useState<Arbiter[]>([]);
  const [assignments, setAssignments] = useState<ArbiterAssignment[]>([]);
  const [evaluations, setEvaluations] = useState<ArbiterEvaluation[]>([]);
  const [availabilitySlots, setAvailabilitySlots] = useState<ArbiterAvailabilitySlot[]>([]);
  const [arbiterConflicts, setArbiterConflicts] = useState<ArbiterConflict[]>([]);
  const [competitions, setCompetitions] = useState<{ id: string; name: string; date_start: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Modals
  const [arbiterModal, setArbiterModal] = useState<{ open: boolean; data: Partial<Arbiter> | null }>({ open: false, data: null });
  const [assignmentModal, setAssignmentModal] = useState<{ open: boolean; data: Partial<ArbiterAssignment> | null }>({ open: false, data: null });
  const [evaluationModal, setEvaluationModal] = useState<{ open: boolean; data: Partial<ArbiterEvaluation> | null }>({ open: false, data: null });

  const fetchData = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [arbResult, asgnResult, evalsResult, compResult] = await Promise.all([
        supabase.from('arbiters').select('*').order('full_name'),
        supabase.from('arbiter_assignments').select('*, arbiter:arbiters(id,full_name,certification_level)').order('competition_date', { ascending: false }),
        supabase.from('arbiter_evaluations').select('*, arbiter:arbiters(id,full_name)').order('competition_date', { ascending: false }),
        supabase.from('competitions').select('id, name, date_start').order('date_start', { ascending: false }).limit(30),
      ]);
      setArbiters(arbResult.data ?? []);
      setAssignments(asgnResult.data ?? []);
      setEvaluations(evalsResult.data ?? []);
      setCompetitions(compResult.data ?? []);

      // Fetch availability slots
      const { data: slotsData } = await supabase
        .from('arbiter_availability_slots')
        .select('*, arbiter:arbiters(id,full_name,club_name)')
        .order('date_start', { ascending: true });
      setAvailabilitySlots(slotsData ?? []);

      // Fetch conflicts
      const { data: conflictsData } = await supabase
        .from('arbiter_conflicts')
        .select('*, arbiter:arbiters(id,full_name,club_name)')
        .order('created_at', { ascending: false });
      setArbiterConflicts(conflictsData ?? []);

    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement');
    } finally { setLoading(false); }
  }, [supabase]);

  useEffect(() => { if (isAuthorized) fetchData(); }, [isAuthorized, fetchData]);

  const handleDelete = async (table: string, id: string) => {
    if (!confirm('Supprimer cet élément ?')) return;
    await supabase.from(table).delete().eq('id', id);
    fetchData();
  };

  // ── Availability slot handlers ────────────────────────────────────────────
  const handleAddAvailabilitySlot = async (slot: Omit<ArbiterAvailabilitySlot, 'id' | 'created_at' | 'arbiter'>) => {
    const { error } = await supabase.from('arbiter_availability_slots').insert(slot);
    if (!error) fetchData();
  };

  const handleDeleteAvailabilitySlot = async (id: string) => {
    await supabase.from('arbiter_availability_slots').delete().eq('id', id);
    fetchData();
  };

  // ── Conflict handlers ─────────────────────────────────────────────────────
  const handleAddConflict = async (conflict: Omit<ArbiterConflict, 'id' | 'created_at' | 'arbiter'>) => {
    const { error } = await supabase.from('arbiter_conflicts').insert(conflict);
    if (!error) fetchData();
  };

  const handleResolveConflict = async (id: string, notes: string) => {
    await supabase.from('arbiter_conflicts').update({ is_active: false, resolution_notes: notes }).eq('id', id);
    fetchData();
  };

  const handleDeleteConflict = async (id: string) => {
    await supabase.from('arbiter_conflicts').delete().eq('id', id);
    fetchData();
  };

  // KPIs
  const kpis = {
    total: arbiters.length,
    disponibles: arbiters.filter((a) => a.availability_status === 'disponible').length,
    assignmentsActive: assignments.filter((a) => a.status === 'confirmé').length,
    avgScore: evaluations.length
      ? Math.round(evaluations.reduce((s, e) => s + e.overall_score, 0) / evaluations.length * 10) / 10
      : 0,
    activeConflicts: arbiterConflicts.filter(c => c.is_active).length,
  };

  // Unique certification levels for filter
  const certLevels = [...new Set(arbiters.map(a => a.certification_level).filter(Boolean))] as string[];

  // Filtered data
  const filteredArbiters = arbiters.filter((a) => {
    const matchSearch = !search || a.full_name.toLowerCase().includes(search.toLowerCase()) || (a.club_name ?? '').toLowerCase().includes(search.toLowerCase());
    const matchStatus = filterStatus === 'all' || a.availability_status === filterStatus;
    const matchCert = filterCertLevel === 'all' || a.certification_level === filterCertLevel;
    return matchSearch && matchStatus && matchCert;
  });

  const filteredAssignments = assignments.filter((a) => {
    const matchSearch = !search || a.competition_name.toLowerCase().includes(search.toLowerCase()) || (a.arbiter as any)?.full_name?.toLowerCase().includes(search.toLowerCase());
    const matchType = filterType === 'all' || a.competition_type === filterType;
    const matchStatus = filterStatus === 'all' || a.status === filterStatus;
    return matchSearch && matchType && matchStatus;
  });

  const filteredEvaluations = evaluations.filter((e) => {
    const matchSearch = !search || e.competition_name.toLowerCase().includes(search.toLowerCase()) || (e.arbiter as any)?.full_name?.toLowerCase().includes(search.toLowerCase());
    return matchSearch;
  });

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 size={32} className="animate-spin text-[#1e3a5f]" />
      </div>
    );
  }

  if (!isAuthorized) return null;

  const tabs: { id: TabId; label: string; icon: React.ReactNode; count: number; badge?: number }[] = [
    { id: 'arbiters',     label: 'Arbitres',        icon: <Shield size={16} />,        count: arbiters.length },
    { id: 'assignments',  label: 'Affectations',    icon: <Calendar size={16} />,      count: assignments.length },
    { id: 'availability', label: 'Disponibilités',  icon: <Clock size={16} />,         count: availabilitySlots.length },
    { id: 'conflicts',    label: 'Conflits',         icon: <AlertTriangle size={16} />, count: arbiterConflicts.length, badge: kpis.activeConflicts },
    { id: 'evaluations',  label: 'Évaluations',     icon: <ClipboardList size={16} />, count: evaluations.length },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-4 mb-2">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center shadow-lg">
              <Shield size={24} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Gestion des Arbitres</h1>
              <p className="text-sm text-slate-500">Disponibilités tatami, affectations, conflits d'intérêt et évaluations post-événement</p>
            </div>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
          {[
            { label: 'Total arbitres', value: kpis.total, icon: <Users size={18} />, color: 'from-[#1e3a5f] to-[#2d5a8e]', text: 'text-white' },
            { label: 'Disponibles', value: kpis.disponibles, icon: <CheckCircle2 size={18} />, color: 'from-green-500 to-emerald-600', text: 'text-white' },
            { label: 'Affectations actives', value: kpis.assignmentsActive, icon: <Calendar size={18} />, color: 'from-amber-500 to-orange-500', text: 'text-white' },
            { label: 'Conflits actifs', value: kpis.activeConflicts, icon: <AlertTriangle size={18} />, color: kpis.activeConflicts > 0 ? 'from-red-500 to-red-600' : 'from-slate-400 to-slate-500', text: 'text-white' },
            { label: 'Score moyen', value: kpis.avgScore > 0 ? `${kpis.avgScore}/10` : '—', icon: <Star size={18} />, color: 'from-teal-500 to-emerald-600', text: 'text-white' },
          ].map((kpi) => (
            <div key={kpi.label} className={`bg-gradient-to-br ${kpi.color} rounded-2xl p-5 shadow-sm`}>
              <div className={`flex items-center gap-2 mb-2 ${kpi.text} opacity-80`}>
                {kpi.icon}
                <span className="text-xs font-medium">{kpi.label}</span>
              </div>
              <div className={`text-3xl font-bold ${kpi.text}`}>{kpi.value}</div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
          {/* Tab Bar */}
          <div className="flex items-center border-b border-slate-100 px-6 pt-4 gap-1 overflow-x-auto">
            {tabs.map((tab) => (
              <button key={tab.id} onClick={() => { setActiveTab(tab.id); setSearch(''); setFilterStatus('all'); setFilterType('all'); setFilterCertLevel('all'); }}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-sm font-semibold transition-colors border-b-2 -mb-px whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'border-[#1e3a5f] text-[#1e3a5f] bg-slate-50'
                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50'
                }`}>
                {tab.icon}
                {tab.label}
                <span className={`px-1.5 py-0.5 rounded-full text-xs ${activeTab === tab.id ? 'bg-[#1e3a5f] text-white' : 'bg-slate-100 text-slate-500'}`}>
                  {tab.count}
                </span>
                {tab.badge && tab.badge > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-xs bg-red-500 text-white animate-pulse">{tab.badge}</span>
                )}
              </button>
            ))}
          </div>

          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-3 px-6 py-4 border-b border-slate-50">
            <div className="relative flex-1 min-w-48">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher…"
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]" />
            </div>

            {activeTab === 'arbiters' && (
              <>
                <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20">
                  <option value="all">Toutes disponibilités</option>
                  <option value="disponible">Disponible</option>
                  <option value="indisponible">Indisponible</option>
                  <option value="sous_reserve">Sous réserve</option>
                </select>
                {/* Certification level filter */}
                <select value={filterCertLevel} onChange={(e) => setFilterCertLevel(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20">
                  <option value="all">Tous niveaux certification</option>
                  {certLevels.map(l => <option key={l} value={l}>{l}</option>)}
                </select>
              </>
            )}

            {activeTab === 'assignments' && (
              <>
                <select value={filterType} onChange={(e) => setFilterType(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20">
                  <option value="all">Tous types</option>
                  {COMPETITION_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
                <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20">
                  <option value="all">Tous statuts</option>
                  <option value="en_attente">En attente</option>
                  <option value="confirmé">Confirmé</option>
                  <option value="refusé">Refusé</option>
                  <option value="terminé">Terminé</option>
                </select>
              </>
            )}

            <button onClick={fetchData} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">
              <RefreshCw size={16} />
            </button>

            {activeTab === 'arbiters' && (
              <button onClick={() => setArbiterModal({ open: true, data: null })}
                className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e] text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity">
                <Plus size={15} />Ajouter un arbitre
              </button>
            )}
            {activeTab === 'assignments' && (
              <button onClick={() => setAssignmentModal({ open: true, data: null })}
                className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity">
                <Plus size={15} />Affecter
              </button>
            )}
            {activeTab === 'evaluations' && (
              <button onClick={() => setEvaluationModal({ open: true, data: null })}
                className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-teal-500 to-emerald-600 text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity">
                <Plus size={15} />Nouvelle évaluation
              </button>
            )}
          </div>

          {/* Content */}
          <div className="p-6">
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 size={28} className="animate-spin text-[#1e3a5f]" />
              </div>
            ) : error ? (
              <div className="flex items-center gap-2 p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
                <AlertCircle size={16} />{error}
              </div>
            ) : (
              <>
                {/* ── Arbiters Tab ── */}
                {activeTab === 'arbiters' && (
                  <div>
                    {filterCertLevel !== 'all' && (
                      <div className="flex items-center gap-2 mb-4 p-3 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-700">
                        <Filter size={14} />
                        Filtre actif: certification <strong>{filterCertLevel}</strong> — {filteredArbiters.length} arbitre(s)
                      </div>
                    )}
                    {filteredArbiters.length === 0 ? (
                      <div className="text-center py-16 text-slate-400">
                        <Shield size={40} className="mx-auto mb-3 opacity-30" />
                        <p className="font-medium">Aucun arbitre trouvé</p>
                        <p className="text-sm mt-1">Ajoutez votre premier arbitre avec le bouton ci-dessus.</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        {filteredArbiters.map((arbiter) => {
                          const hasActiveConflict = arbiterConflicts.some(c => c.arbiter_id === arbiter.id && c.is_active);
                          return (
                            <div key={arbiter.id} className={`bg-slate-50 border rounded-2xl p-5 hover:shadow-sm transition-all ${hasActiveConflict ? 'border-red-300 bg-red-50' : 'border-slate-200 hover:border-[#1e3a5f]/30'}`}>
                              <div className="flex items-start justify-between mb-3">
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center text-white font-bold text-sm">
                                    {arbiter.full_name.split(' ').map((n) => n[0]).slice(0, 2).join('')}
                                  </div>
                                  <div>
                                    <p className="font-semibold text-slate-800 text-sm">{arbiter.full_name}</p>
                                    {arbiter.certification_level && (
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold bg-[#1e3a5f]/10 text-[#1e3a5f]">
                                        {arbiter.certification_level}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1">
                                  {hasActiveConflict && (
                                    <span title="Conflit d'intérêt actif" className="p-1 rounded-lg bg-red-100 text-red-600">
                                      <AlertTriangle size={13} />
                                    </span>
                                  )}
                                  <button onClick={() => setArbiterModal({ open: true, data: arbiter })}
                                    className="p-1.5 text-slate-400 hover:text-[#1e3a5f] hover:bg-white rounded-lg transition-colors">
                                    <Edit2 size={14} />
                                  </button>
                                  <button onClick={() => handleDelete('arbiters', arbiter.id)}
                                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </div>
                              <div className="space-y-1.5 mb-3">
                                {arbiter.club_name && (
                                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                                    <MapPin size={12} />{arbiter.club_name}
                                  </div>
                                )}
                                {arbiter.license_no && (
                                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                                    <Shield size={12} />Licence : {arbiter.license_no}
                                  </div>
                                )}
                                {arbiter.email && (
                                  <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate">
                                    <span className="shrink-0">✉</span>{arbiter.email}
                                  </div>
                                )}
                              </div>
                              <AvailabilityBadge status={arbiter.availability_status} />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* ── Availability Tab ── */}
                {activeTab === 'availability' && (
                  <AvailabilityCalendar
                    slots={availabilitySlots}
                    arbiters={arbiters}
                    competitions={competitions}
                    onAddSlot={handleAddAvailabilitySlot}
                    onDeleteSlot={handleDeleteAvailabilitySlot}
                  />
                )}

                {/* ── Conflicts Tab ── */}
                {activeTab === 'conflicts' && (
                  <ConflictsTab
                    conflicts={arbiterConflicts}
                    arbiters={arbiters}
                    competitions={competitions}
                    onAddConflict={handleAddConflict}
                    onResolveConflict={handleResolveConflict}
                    onDeleteConflict={handleDeleteConflict}
                  />
                )}

                {/* ── Assignments Tab ── */}
                {activeTab === 'assignments' && (
                  <div className="overflow-x-auto">
                    {filteredAssignments.length === 0 ? (
                      <div className="text-center py-16 text-slate-400">
                        <Calendar size={40} className="mx-auto mb-3 opacity-30" />
                        <p className="font-medium">Aucune affectation trouvée</p>
                        <p className="text-sm mt-1">Créez une affectation avec le bouton ci-dessus.</p>
                      </div>
                    ) : (
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-slate-100">
                            <th className="text-left py-3 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Arbitre</th>
                            <th className="text-left py-3 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Compétition</th>
                            <th className="text-left py-3 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Type</th>
                            <th className="text-left py-3 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Date</th>
                            <th className="text-left py-3 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Lieu</th>
                            <th className="text-left py-3 px-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                            <th className="py-3 px-3" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {filteredAssignments.map((asgn) => {
                            const hasConflict = arbiterConflicts.some(c => c.arbiter_id === asgn.arbiter_id && c.is_active);
                            return (
                              <tr key={asgn.id} className={`hover:bg-slate-50 transition-colors ${hasConflict ? 'bg-red-50/50' : ''}`}>
                                <td className="py-3 px-3">
                                  <div className="flex items-center gap-2">
                                    <div className="font-medium text-slate-800">{(asgn.arbiter as any)?.full_name ?? '—'}</div>
                                    {hasConflict && <AlertTriangle size={12} className="text-red-500" role="img" aria-label="Conflit d'intérêt actif" />}
                                  </div>
                                  {(asgn.arbiter as any)?.certification_level && (
                                    <div className="text-xs text-slate-400">{(asgn.arbiter as any).certification_level}</div>
                                  )}
                                </td>
                                <td className="py-3 px-3">
                                  <div className="font-medium text-slate-700">{asgn.competition_name}</div>
                                  {asgn.role && <div className="text-xs text-slate-400">{asgn.role}</div>}
                                </td>
                                <td className="py-3 px-3"><CompTypeBadge type={asgn.competition_type} /></td>
                                <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                                  <div className="flex items-center gap-1.5">
                                    <Clock size={13} className="text-slate-400" />
                                    {new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(asgn.competition_date))}
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-slate-500 text-xs">{asgn.location ?? '—'}</td>
                                <td className="py-3 px-3"><AssignmentBadge status={asgn.status} /></td>
                                <td className="py-3 px-3">
                                  <div className="flex items-center gap-1">
                                    <button onClick={() => setAssignmentModal({ open: true, data: asgn })}
                                      className="p-1.5 text-slate-400 hover:text-[#1e3a5f] hover:bg-slate-100 rounded-lg transition-colors">
                                      <Edit2 size={14} />
                                    </button>
                                    <button onClick={() => handleDelete('arbiter_assignments', asgn.id)}
                                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}

                {/* ── Evaluations Tab ── */}
                {activeTab === 'evaluations' && (
                  <div className="space-y-4">
                    {filteredEvaluations.length === 0 ? (
                      <div className="text-center py-16 text-slate-400">
                        <ClipboardList size={40} className="mx-auto mb-3 opacity-30" />
                        <p className="font-medium">Aucune évaluation trouvée</p>
                        <p className="text-sm mt-1">Ajoutez une évaluation post-événement avec le bouton ci-dessus.</p>
                      </div>
                    ) : (
                      filteredEvaluations.map((ev) => {
                        const decCfg = EVAL_DECISION_CONFIG[ev.decision];
                        return (
                          <div key={ev.id} className="bg-slate-50 border border-slate-200 rounded-2xl p-5 hover:border-[#1e3a5f]/30 hover:shadow-sm transition-all">
                            <div className="flex items-start justify-between mb-4">
                              <div>
                                <div className="flex items-center gap-2 mb-1">
                                  <p className="font-semibold text-slate-800">{(ev.arbiter as any)?.full_name ?? '—'}</p>
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${decCfg.color} ${decCfg.bg}`}>
                                    {decCfg.icon}{decCfg.label}
                                  </span>
                                </div>
                                <p className="text-sm text-slate-600">{ev.competition_name}</p>
                                <p className="text-xs text-slate-400 mt-0.5">
                                  {new Intl.DateTimeFormat('fr-CI', { timeZone: 'Africa/Abidjan', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(ev.competition_date))}
                                  {ev.evaluator_name && ` · Évalué par ${ev.evaluator_name}`}
                                </p>
                              </div>
                              <div className="flex items-center gap-1">
                                <button onClick={() => setEvaluationModal({ open: true, data: ev })}
                                  className="p-1.5 text-slate-400 hover:text-[#1e3a5f] hover:bg-white rounded-lg transition-colors">
                                  <Edit2 size={14} />
                                </button>
                                <button onClick={() => handleDelete('arbiter_evaluations', ev.id)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                              {[
                                { label: 'Technique', score: ev.technical_score },
                                { label: 'Impartialité', score: ev.impartiality_score },
                                { label: 'Communication', score: ev.communication_score },
                                { label: 'Score global', score: ev.overall_score },
                              ].map(({ label, score }) => (
                                <div key={label} className="bg-white rounded-xl p-3 border border-slate-100">
                                  <p className="text-xs text-slate-500 mb-1.5">{label}</p>
                                  <ScoreDots score={score} />
                                </div>
                              ))}
                            </div>
                            {ev.comments && (
                              <p className="mt-3 text-sm text-slate-600 italic border-t border-slate-100 pt-3">"{ev.comments}"</p>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Modals */}
      {arbiterModal.open && (
        <ArbiterFormModal
          arbiter={arbiterModal.data}
          onClose={() => setArbiterModal({ open: false, data: null })}
          onSave={() => { setArbiterModal({ open: false, data: null }); fetchData(); }}
        />
      )}
      {assignmentModal.open && (
        <AssignmentFormModal
          assignment={assignmentModal.data}
          arbiters={arbiters}
          onClose={() => setAssignmentModal({ open: false, data: null })}
          onSave={() => { setAssignmentModal({ open: false, data: null }); fetchData(); }}
        />
      )}
      {evaluationModal.open && (
        <EvaluationFormModal
          evaluation={evaluationModal.data}
          arbiters={arbiters}
          onClose={() => setEvaluationModal({ open: false, data: null })}
          onSave={() => { setEvaluationModal({ open: false, data: null }); fetchData(); }}
        />
      )}
    </div>
  );
}

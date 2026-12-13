'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { Award, Plus, Calendar, Users, MapPin, Clock, Search, X, Mail, CheckCircle2, AlertCircle, Edit2, Trash2, Send, Loader2, RefreshCw, Star, Shield } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';

// ─── Types ────────────────────────────────────────────────────────────────────

type SessionStatus = 'planifié' | 'en_cours' | 'terminé' | 'annulé';
type CandidateStatus = 'invité' | 'confirmé' | 'absent' | 'reçu' | 'ajourné';

interface BeltExamSession {
  id: string;
  title: string;
  exam_date: string;
  exam_time: string | null;
  location: string | null;
  target_belt_id: string;
  belt_category: string;
  age_category: string;
  min_age: number | null;
  max_age: number | null;
  max_candidates: number;
  status: SessionStatus;
  notes: string | null;
  created_at: string;
  candidate_count?: number;
}

interface BeltExamCandidate {
  id: string;
  session_id: string;
  athlete_id: string | null;
  full_name: string;
  email: string | null;
  license_no: string | null;
  club_name: string | null;
  current_belt: string | null;
  age: number | null;
  invitation_sent: boolean;
  invitation_sent_at: string | null;
  candidate_status: CandidateStatus;
  result_notes: string | null;
}

// ─── Belt Config ──────────────────────────────────────────────────────────────

const BELT_LEVELS = [
  { id: 'blanche', label: 'Blanche', category: 'couleur', hex: '#f8fafc', text: '#1e293b', border: '#cbd5e1' },
  { id: 'jaune', label: 'Jaune', category: 'couleur', hex: '#fef9c3', text: '#854d0e', border: '#fde047' },
  { id: 'orange', label: 'Orange', category: 'couleur', hex: '#fff7ed', text: '#9a3412', border: '#fdba74' },
  { id: 'verte', label: 'Verte', category: 'couleur', hex: '#f0fdf4', text: '#166534', border: '#86efac' },
  { id: 'bleue', label: 'Bleue', category: 'couleur', hex: '#eff6ff', text: '#1e40af', border: '#93c5fd' },
  { id: 'rouge', label: 'Rouge', category: 'couleur', hex: '#fef2f2', text: '#991b1b', border: '#fca5a5' },
  { id: '1dan', label: '1er Dan', category: 'noire', hex: '#1e293b', text: '#f1f5f9', border: '#475569', dan: 1 },
  { id: '2dan', label: '2e Dan', category: 'noire', hex: '#1e293b', text: '#f1f5f9', border: '#475569', dan: 2 },
  { id: '3dan', label: '3e Dan', category: 'noire', hex: '#0f172a', text: '#e2e8f0', border: '#334155', dan: 3 },
  { id: '4dan', label: '4e Dan', category: 'noire', hex: '#0f172a', text: '#e2e8f0', border: '#334155', dan: 4 },
  { id: '5dan', label: '5e Dan', category: 'noire', hex: '#0f172a', text: '#fde047', border: '#ca8a04', dan: 5 },
  { id: '6dan', label: '6e Dan', category: 'noire', hex: '#0f172a', text: '#fde047', border: '#ca8a04', dan: 6 },
];

const AGE_CATEGORIES = [
  { id: 'tous', label: 'Toutes catégories' },
  { id: 'poussins', label: 'Poussins (6–9 ans)', min: 6, max: 9 },
  { id: 'benjamins', label: 'Benjamins (10–13 ans)', min: 10, max: 13 },
  { id: 'cadets', label: 'Cadets (14–17 ans)', min: 14, max: 17 },
  { id: 'cadets_juniors', label: 'Cadets & Juniors (14–20 ans)', min: 14, max: 20 },
  { id: 'juniors', label: 'Juniors (15–20 ans)', min: 15, max: 20 },
  { id: 'seniors', label: 'Seniors (21+ ans)', min: 21, max: null },
  { id: 'veterans', label: 'Vétérans (40+ ans)', min: 40, max: null },
];

const getBelt = (id: string) => BELT_LEVELS.find((b) => b.id === id) ?? BELT_LEVELS[0];

// ─── Belt Badge ───────────────────────────────────────────────────────────────

function BeltBadge({ beltId, size = 'sm' }: { beltId: string; size?: 'xs' | 'sm' | 'md' }) {
  const belt = getBelt(beltId);
  const px = size === 'xs' ? 'px-1.5 py-0.5 text-xs' : size === 'md' ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-semibold border ${px}`}
      style={{ backgroundColor: belt.hex, color: belt.text, borderColor: belt.border }}
    >
      {belt.category === 'noire' && (belt as any).dan && (
        <span className="flex gap-0.5">
          {Array.from({ length: Math.min((belt as any).dan, 3) }).map((_: unknown, i: number) => (
            <Star key={i} size={7} className="fill-current" />
          ))}
        </span>
      )}
      {belt.label}
    </span>
  );
}

// ─── Status Badge ─────────────────────────────────────────────────────────────

const SESSION_STATUS_CONFIG: Record<SessionStatus, { label: string; color: string; bg: string; border: string }> = {
  planifié:  { label: 'Planifié',  color: 'text-blue-700',  bg: 'bg-blue-50',  border: 'border-blue-200' },
  en_cours:  { label: 'En cours',  color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
  terminé:   { label: 'Terminé',   color: 'text-green-700', bg: 'bg-green-50', border: 'border-green-200' },
  annulé:    { label: 'Annulé',    color: 'text-red-700',   bg: 'bg-red-50',   border: 'border-red-200' },
};

const CANDIDATE_STATUS_CONFIG: Record<CandidateStatus, { label: string; color: string; bg: string }> = {
  invité:    { label: 'Invité',    color: 'text-slate-600', bg: 'bg-slate-100' },
  confirmé:  { label: 'Confirmé',  color: 'text-blue-700',  bg: 'bg-blue-100' },
  absent:    { label: 'Absent',    color: 'text-red-700',   bg: 'bg-red-100' },
  reçu:      { label: 'Reçu ✓',   color: 'text-green-700', bg: 'bg-green-100' },
  ajourné:   { label: 'Ajourné',   color: 'text-orange-700',bg: 'bg-orange-100' },
};

// ─── Session Form Modal ───────────────────────────────────────────────────────

interface SessionFormProps {
  session: Partial<BeltExamSession> | null;
  onClose: () => void;
  onSave: () => void;
}

function SessionFormModal({ session, onClose, onSave }: SessionFormProps) {
  const supabase = createClient();
  const { user } = useAuth();
  const isNew = !session?.id;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    title: session?.title ?? '',
    exam_date: session?.exam_date ?? '',
    exam_time: session?.exam_time ?? '',
    location: session?.location ?? '',
    target_belt_id: session?.target_belt_id ?? 'verte',
    belt_category: session?.belt_category ?? 'couleur',
    age_category: session?.age_category ?? 'tous',
    min_age: session?.min_age?.toString() ?? '',
    max_age: session?.max_age?.toString() ?? '',
    max_candidates: session?.max_candidates?.toString() ?? '30',
    status: session?.status ?? 'planifié' as SessionStatus,
    notes: session?.notes ?? '',
  });

  const handleBeltChange = (beltId: string) => {
    const belt = getBelt(beltId);
    setForm((f) => ({ ...f, target_belt_id: beltId, belt_category: belt.category }));
  };

  const handleAgeCategoryChange = (catId: string) => {
    const cat = AGE_CATEGORIES.find((c) => c.id === catId);
    setForm((f) => ({
      ...f,
      age_category: catId,
      min_age: cat?.min?.toString() ?? '',
      max_age: cat?.max?.toString() ?? '',
    }));
  };

  const handleSave = async () => {
    if (!form.title.trim() || !form.exam_date || !form.target_belt_id) {
      setError('Titre, date et ceinture cible sont obligatoires.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        title: form.title.trim(),
        exam_date: form.exam_date,
        exam_time: form.exam_time || null,
        location: form.location || null,
        target_belt_id: form.target_belt_id,
        belt_category: form.belt_category,
        age_category: form.age_category,
        min_age: form.min_age ? parseInt(form.min_age) : null,
        max_age: form.max_age ? parseInt(form.max_age) : null,
        max_candidates: parseInt(form.max_candidates) || 30,
        status: form.status,
        notes: form.notes || null,
        created_by: user?.id ?? null,
      };

      if (isNew) {
        const { error: err } = await supabase.from('belt_exam_sessions').insert(payload);
        if (err) throw err;
      } else {
        const { error: err } = await supabase.from('belt_exam_sessions').update(payload).eq('id', session!.id!);
        if (err) throw err;
      }
      onSave();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center">
              <Award size={20} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-800">{isNew ? 'Planifier un examen' : 'Modifier l\'examen'}</h2>
              <p className="text-xs text-slate-500">Passage de ceinture</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
              <AlertCircle size={16} className="shrink-0" />
              {error}
            </div>
          )}

          {/* Title */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Titre de l'examen *</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="Ex: Examen Ceinture Verte — Benjamins"
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]"
            />
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Date *</label>
              <input
                type="date"
                value={form.exam_date}
                onChange={(e) => setForm((f) => ({ ...f, exam_date: e.target.value }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Heure</label>
              <input
                type="time"
                value={form.exam_time}
                onChange={(e) => setForm((f) => ({ ...f, exam_time: e.target.value }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]"
              />
            </div>
          </div>

          {/* Location */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Lieu</label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              placeholder="Salle, dojo, adresse..."
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]"
            />
          </div>

          {/* Belt Target */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-2">Ceinture cible *</label>
            <div className="grid grid-cols-3 gap-2">
              {BELT_LEVELS.map((belt) => (
                <button
                  key={belt.id}
                  type="button"
                  onClick={() => handleBeltChange(belt.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border-2 text-xs font-semibold transition-all ${
                    form.target_belt_id === belt.id ? 'border-[#1e3a5f] shadow-md scale-105' : 'border-slate-200 hover:border-slate-300'
                  }`}
                  style={{ backgroundColor: belt.hex, color: belt.text }}
                >
                  {belt.category === 'noire' && (belt as any).dan && (
                    <Star size={10} className="fill-current shrink-0" />
                  )}
                  {belt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Age Category */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Catégorie d'âge *</label>
            <select
              value={form.age_category}
              onChange={(e) => handleAgeCategoryChange(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white"
            >
              {AGE_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.label}</option>
              ))}
            </select>
          </div>

          {/* Max Candidates & Status */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Nb. max candidats</label>
              <input
                type="number"
                min={1}
                value={form.max_candidates}
                onChange={(e) => setForm((f) => ({ ...f, max_candidates: e.target.value }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">Statut</label>
              <select
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as SessionStatus }))}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] bg-white"
              >
                <option value="planifié">Planifié</option>
                <option value="en_cours">En cours</option>
                <option value="terminé">Terminé</option>
                <option value="annulé">Annulé</option>
              </select>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Notes</label>
            <textarea
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              rows={3}
              placeholder="Instructions, prérequis, informations complémentaires..."
              className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f] resize-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-100">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors">
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2 bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e] text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity disabled:opacity-60"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
            {isNew ? 'Créer l\'examen' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Candidates Panel ─────────────────────────────────────────────────────────

interface CandidatesPanelProps {
  session: BeltExamSession;
  onClose: () => void;
}

function CandidatesPanel({ session, onClose }: CandidatesPanelProps) {
  const supabase = createClient();
  const [candidates, setCandidates] = useState<BeltExamCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<{ sent: number; failed: number } | null>(null);
  const [addForm, setAddForm] = useState({ full_name: '', email: '', license_no: '', club_name: '', current_belt: '', age: '' });
  const [addError, setAddError] = useState('');
  const [addLoading, setAddLoading] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('belt_exam_candidates')
      .select('*')
      .eq('session_id', session.id)
      .order('created_at', { ascending: true });
    setCandidates(data ?? []);
    setLoading(false);
  }, [session.id, supabase]);

  useEffect(() => { loadCandidates(); }, [loadCandidates]);

  const handleAddCandidate = async () => {
    if (!addForm.full_name.trim()) { setAddError('Le nom est obligatoire.'); return; }
    setAddLoading(true);
    setAddError('');
    const { error } = await supabase.from('belt_exam_candidates').insert({
      session_id: session.id,
      full_name: addForm.full_name.trim(),
      email: addForm.email || null,
      license_no: addForm.license_no || null,
      club_name: addForm.club_name || null,
      current_belt: addForm.current_belt || null,
      age: addForm.age ? parseInt(addForm.age) : null,
    });
    if (error) { setAddError(error.message); }
    else {
      setAddForm({ full_name: '', email: '', license_no: '', club_name: '', current_belt: '', age: '' });
      setShowAddForm(false);
      loadCandidates();
    }
    setAddLoading(false);
  };

  const handleRemoveCandidate = async (id: string) => {
    await supabase.from('belt_exam_candidates').delete().eq('id', id);
    loadCandidates();
  };

  const handleUpdateStatus = async (id: string, status: CandidateStatus) => {
    await supabase.from('belt_exam_candidates').update({ candidate_status: status }).eq('id', id);
    loadCandidates();
  };

  const handleSendInvitations = async () => {
    const toSend = candidates.filter((c) => c.email && !c.invitation_sent);
    if (!toSend.length) return;
    setSending(true);
    setSendResult(null);
    try {
      const res = await fetch('/api/email/belt-exam-invitation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.id,
          sessionTitle: session.title,
          examDate: session.exam_date,
          examTime: session.exam_time,
          location: session.location,
          targetBelt: getBelt(session.target_belt_id).label,
          ageCategory: AGE_CATEGORIES.find((c) => c.id === session.age_category)?.label ?? session.age_category,
          candidates: toSend.map((c) => ({
            id: c.id,
            fullName: c.full_name,
            email: c.email,
            currentBelt: c.current_belt ? getBelt(c.current_belt).label : 'Non renseignée',
          })),
        }),
      });
      const data = await res.json();
      setSendResult({ sent: data.sent ?? 0, failed: data.failed ?? 0 });
      loadCandidates();
    } catch {
      setSendResult({ sent: 0, failed: toSend.length });
    } finally {
      setSending(false);
    }
  };

  const pendingInvitations = candidates.filter((c) => c.email && !c.invitation_sent).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-slate-100 shrink-0">
          <div>
            <h2 className="text-lg font-bold text-slate-800">{session.title}</h2>
            <div className="flex items-center gap-3 mt-1">
              <span className="flex items-center gap-1 text-xs text-slate-500">
                <Calendar size={12} /> {new Date(session.exam_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}
              </span>
              <BeltBadge beltId={session.target_belt_id} size="xs" />
              <span className="text-xs text-slate-500">{candidates.length} / {session.max_candidates} candidats</span>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        {/* Actions bar */}
        <div className="flex items-center justify-between px-6 py-3 bg-slate-50 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2">
            {sendResult && (
              <div className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg ${sendResult.failed === 0 ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                <CheckCircle2 size={13} />
                {sendResult.sent} envoyé(s){sendResult.failed > 0 ? `, ${sendResult.failed} échoué(s)` : ''}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowAddForm((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1e3a5f] bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors border border-blue-200"
            >
              <Plus size={14} /> Ajouter
            </button>
            <button
              onClick={handleSendInvitations}
              disabled={sending || pendingInvitations === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e] rounded-lg hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {sending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
              Envoyer invitations ({pendingInvitations})
            </button>
          </div>
        </div>

        {/* Add form */}
        {showAddForm && (
          <div className="px-6 py-4 bg-blue-50/50 border-b border-blue-100 shrink-0">
            <p className="text-xs font-semibold text-slate-700 mb-3">Nouveau candidat</p>
            {addError && <p className="text-xs text-red-600 mb-2">{addError}</p>}
            <div className="grid grid-cols-2 gap-3">
              <input type="text" placeholder="Nom complet *" value={addForm.full_name} onChange={(e) => setAddForm((f) => ({ ...f, full_name: e.target.value }))} className="px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-[#1e3a5f]" />
              <input type="email" placeholder="Email" value={addForm.email} onChange={(e) => setAddForm((f) => ({ ...f, email: e.target.value }))} className="px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-[#1e3a5f]" />
              <input type="text" placeholder="N° licence" value={addForm.license_no} onChange={(e) => setAddForm((f) => ({ ...f, license_no: e.target.value }))} className="px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-[#1e3a5f]" />
              <input type="text" placeholder="Club" value={addForm.club_name} onChange={(e) => setAddForm((f) => ({ ...f, club_name: e.target.value }))} className="px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-[#1e3a5f]" />
              <select value={addForm.current_belt} onChange={(e) => setAddForm((f) => ({ ...f, current_belt: e.target.value }))} className="px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-[#1e3a5f] bg-white">
                <option value="">Ceinture actuelle</option>
                {BELT_LEVELS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
              </select>
              <input type="number" placeholder="Âge" value={addForm.age} onChange={(e) => setAddForm((f) => ({ ...f, age: e.target.value }))} className="px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-[#1e3a5f]" />
            </div>
            <div className="flex gap-2 mt-3">
              <button onClick={() => setShowAddForm(false)} className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">Annuler</button>
              <button onClick={handleAddCandidate} disabled={addLoading} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#1e3a5f] rounded-lg hover:opacity-90 transition-opacity disabled:opacity-60">
                {addLoading ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />} Ajouter
              </button>
            </div>
          </div>
        )}

        {/* Candidates list */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 size={24} className="animate-spin text-[#1e3a5f]" />
            </div>
          ) : candidates.length === 0 ? (
            <div className="text-center py-12">
              <Users size={40} className="mx-auto text-slate-300 mb-3" />
              <p className="text-sm text-slate-500">Aucun candidat inscrit</p>
              <p className="text-xs text-slate-400 mt-1">Ajoutez des candidats pour leur envoyer des invitations</p>
            </div>
          ) : (
            <div className="space-y-2">
              {candidates.map((c) => {
                const statusCfg = CANDIDATE_STATUS_CONFIG[c.candidate_status];
                return (
                  <div key={c.id} className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100 hover:border-slate-200 transition-colors">
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center shrink-0">
                      <span className="text-white text-xs font-bold">{c.full_name.charAt(0).toUpperCase()}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-800 truncate">{c.full_name}</p>
                        {c.current_belt && <BeltBadge beltId={c.current_belt} size="xs" />}
                      </div>
                      <div className="flex items-center gap-3 mt-0.5">
                        {c.email ? (
                          <span className="flex items-center gap-1 text-xs text-slate-500">
                            <Mail size={10} /> {c.email}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400 italic">Pas d'email</span>
                        )}
                        {c.club_name && <span className="text-xs text-slate-400">{c.club_name}</span>}
                        {c.license_no && <span className="text-xs text-slate-400">{c.license_no}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {c.invitation_sent ? (
                        <span className="flex items-center gap-1 text-xs text-green-600 bg-green-50 px-2 py-0.5 rounded-full border border-green-200">
                          <CheckCircle2 size={11} /> Invité
                        </span>
                      ) : c.email ? (
                        <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">En attente</span>
                      ) : null}
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${statusCfg.bg} ${statusCfg.color}`}>
                        {statusCfg.label}
                      </span>
                      <select
                        value={c.candidate_status}
                        onChange={(e) => handleUpdateStatus(c.id, e.target.value as CandidateStatus)}
                        className="text-xs border border-slate-200 rounded-lg px-1.5 py-0.5 bg-white focus:outline-none focus:ring-1 focus:ring-[#1e3a5f]"
                      >
                        {Object.entries(CANDIDATE_STATUS_CONFIG).map(([k, v]) => (
                          <option key={k} value={k}>{v.label}</option>
                        ))}
                      </select>
                      <button onClick={() => handleRemoveCandidate(c.id)} className="p-1 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function BeltExamSchedulingPage() {
  useStaffGuard();
  const supabase = createClient();
  const [sessions, setSessions] = useState<BeltExamSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterBelt, setFilterBelt] = useState('');
  const [filterAge, setFilterAge] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editSession, setEditSession] = useState<Partial<BeltExamSession> | null>(null);
  const [viewCandidates, setViewCandidates] = useState<BeltExamSession | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('belt_exam_sessions')
      .select('*')
      .order('exam_date', { ascending: true });

    if (data) {
      // Load candidate counts
      const sessionsWithCounts = await Promise.all(
        data.map(async (s) => {
          const { count } = await supabase
            .from('belt_exam_candidates')
            .select('*', { count: 'exact', head: true })
            .eq('session_id', s.id);
          return { ...s, candidate_count: count ?? 0 };
        })
      );
      setSessions(sessionsWithCounts);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => { loadSessions(); }, [loadSessions]);

  const handleDelete = async (id: string) => {
    await supabase.from('belt_exam_sessions').delete().eq('id', id);
    setDeleteId(null);
    loadSessions();
  };

  const filtered = sessions.filter((s) => {
    const matchSearch = !search || s.title.toLowerCase().includes(search.toLowerCase()) || (s.location ?? '').toLowerCase().includes(search.toLowerCase());
    const matchBelt = !filterBelt || s.target_belt_id === filterBelt;
    const matchAge = !filterAge || s.age_category === filterAge;
    const matchStatus = !filterStatus || s.status === filterStatus;
    return matchSearch && matchBelt && matchAge && matchStatus;
  });

  // Stats
  const totalSessions = sessions.length;
  const upcoming = sessions.filter((s) => s.status === 'planifié').length;
  const totalCandidates = sessions.reduce((acc, s) => acc + (s.candidate_count ?? 0), 0);
  const completed = sessions.filter((s) => s.status === 'terminé').length;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* Header */}
        <div className="flex items-start justify-between mb-8">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#1e3a5f] to-[#2d5a8e] flex items-center justify-center shadow-lg">
                <Award size={20} className="text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-slate-800">Examens de Passage de Ceinture</h1>
                <p className="text-sm text-slate-500">Planification, candidats et convocations automatiques</p>
              </div>
            </div>
          </div>
          <button
            onClick={() => { setEditSession(null); setShowForm(true); }}
            className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e] text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity shadow-md"
          >
            <Plus size={16} /> Planifier un examen
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Total examens', value: totalSessions, icon: Award, color: 'from-[#1e3a5f] to-[#2d5a8e]', textColor: 'text-blue-600' },
            { label: 'Planifiés', value: upcoming, icon: Calendar, color: 'from-blue-500 to-blue-600', textColor: 'text-blue-600' },
            { label: 'Candidats inscrits', value: totalCandidates, icon: Users, color: 'from-teal-500 to-teal-600', textColor: 'text-teal-600' },
            { label: 'Terminés', value: completed, icon: CheckCircle2, color: 'from-green-500 to-green-600', textColor: 'text-green-600' },
          ].map((kpi) => (
            <div key={kpi.label} className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${kpi.color} flex items-center justify-center`}>
                  <kpi.icon size={15} className="text-white" />
                </div>
              </div>
              <p className={`text-3xl font-bold ${kpi.textColor}`}>{kpi.value}</p>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 mb-6">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-48">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher un examen..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 focus:border-[#1e3a5f]"
              />
            </div>
            <select
              value={filterBelt}
              onChange={(e) => setFilterBelt(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 bg-white text-slate-600"
            >
              <option value="">Toutes ceintures</option>
              {BELT_LEVELS.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
            </select>
            <select
              value={filterAge}
              onChange={(e) => setFilterAge(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 bg-white text-slate-600"
            >
              <option value="">Toutes catégories d'âge</option>
              {AGE_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1e3a5f]/20 bg-white text-slate-600"
            >
              <option value="">Tous statuts</option>
              <option value="planifié">Planifié</option>
              <option value="en_cours">En cours</option>
              <option value="terminé">Terminé</option>
              <option value="annulé">Annulé</option>
            </select>
            <button onClick={loadSessions} className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">
              <RefreshCw size={16} />
            </button>
          </div>
        </div>

        {/* Sessions Grid */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 size={32} className="animate-spin text-[#1e3a5f]" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-2xl border border-slate-100">
            <Award size={48} className="mx-auto text-slate-200 mb-4" />
            <p className="text-slate-500 font-medium">Aucun examen trouvé</p>
            <p className="text-sm text-slate-400 mt-1">Planifiez votre premier examen de passage de ceinture</p>
            <button
              onClick={() => { setEditSession(null); setShowForm(true); }}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-[#1e3a5f] text-white text-sm font-semibold rounded-xl hover:opacity-90 transition-opacity"
            >
              <Plus size={15} /> Planifier un examen
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filtered.map((session) => {
              const statusCfg = SESSION_STATUS_CONFIG[session.status];
              const ageCat = AGE_CATEGORIES.find((c) => c.id === session.age_category);
              const examDateObj = new Date(session.exam_date);
              const isPast = examDateObj < new Date();
              const daysUntil = Math.ceil((examDateObj.getTime() - Date.now()) / (1000 * 60 * 60 * 24));

              return (
                <div key={session.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm hover:shadow-md transition-shadow overflow-hidden">
                  {/* Card top accent */}
                  <div className="h-1.5 bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e]" />

                  <div className="p-5">
                    {/* Status & Belt */}
                    <div className="flex items-center justify-between mb-3">
                      <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${statusCfg.color} ${statusCfg.bg} ${statusCfg.border}`}>
                        {statusCfg.label}
                      </span>
                      <BeltBadge beltId={session.target_belt_id} size="sm" />
                    </div>

                    {/* Title */}
                    <h3 className="text-base font-bold text-slate-800 mb-3 leading-tight">{session.title}</h3>

                    {/* Details */}
                    <div className="space-y-2 mb-4">
                      <div className="flex items-center gap-2 text-sm text-slate-600">
                        <Calendar size={14} className="text-[#1e3a5f] shrink-0" />
                        <span className="font-medium">
                          {examDateObj.toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}
                        </span>
                        {!isPast && session.status === 'planifié' && (
                          <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${daysUntil <= 7 ? 'bg-amber-100 text-amber-700' : 'bg-blue-50 text-blue-600'}`}>
                            J-{daysUntil}
                          </span>
                        )}
                      </div>
                      {session.exam_time && (
                        <div className="flex items-center gap-2 text-sm text-slate-500">
                          <Clock size={14} className="text-slate-400 shrink-0" />
                          {session.exam_time}
                        </div>
                      )}
                      {session.location && (
                        <div className="flex items-center gap-2 text-sm text-slate-500">
                          <MapPin size={14} className="text-slate-400 shrink-0" />
                          <span className="truncate">{session.location}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-2 text-sm text-slate-500">
                        <Users size={14} className="text-slate-400 shrink-0" />
                        <span>{session.candidate_count ?? 0} / {session.max_candidates} candidats</span>
                        <div className="flex-1 bg-slate-100 rounded-full h-1.5 ml-1">
                          <div
                            className="bg-gradient-to-r from-[#1e3a5f] to-[#2d5a8e] h-1.5 rounded-full transition-all"
                            style={{ width: `${Math.min(100, ((session.candidate_count ?? 0) / session.max_candidates) * 100)}%` }}
                          />
                        </div>
                      </div>
                      {ageCat && (
                        <div className="flex items-center gap-2 text-sm text-slate-500">
                          <Shield size={14} className="text-slate-400 shrink-0" />
                          {ageCat.label}
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                      <button
                        onClick={() => setViewCandidates(session)}
                        className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-[#1e3a5f] bg-blue-50 hover:bg-blue-100 rounded-xl transition-colors border border-blue-200"
                      >
                        <Users size={13} /> Candidats
                      </button>
                      <button
                        onClick={() => { setEditSession(session); setShowForm(true); }}
                        className="p-2 text-slate-400 hover:text-[#1e3a5f] hover:bg-slate-100 rounded-xl transition-colors"
                      >
                        <Edit2 size={15} />
                      </button>
                      <button
                        onClick={() => setDeleteId(session.id)}
                        className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-colors"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Session Form Modal */}
      {showForm && (
        <SessionFormModal
          session={editSession}
          onClose={() => { setShowForm(false); setEditSession(null); }}
          onSave={() => { setShowForm(false); setEditSession(null); loadSessions(); }}
        />
      )}

      {/* Candidates Panel */}
      {viewCandidates && (
        <CandidatesPanel
          session={viewCandidates}
          onClose={() => setViewCandidates(null)}
        />
      )}

      {/* Delete Confirm */}
      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-100 flex items-center justify-center">
                <AlertCircle size={20} className="text-red-600" />
              </div>
              <div>
                <h3 className="font-bold text-slate-800">Supprimer l'examen</h3>
                <p className="text-xs text-slate-500">Cette action est irréversible</p>
              </div>
            </div>
            <p className="text-sm text-slate-600 mb-5">Tous les candidats associés seront également supprimés.</p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteId(null)} className="flex-1 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition-colors">
                Annuler
              </button>
              <button onClick={() => handleDelete(deleteId)} className="flex-1 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors">
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

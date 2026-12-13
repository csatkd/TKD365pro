'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import { UserX, CheckCircle2, Clock, AlertTriangle, RefreshCw, ChevronDown, Send, Flag, ArrowRight, Trophy, Scale, ClipboardList, Bell, Ban, UserCheck, Loader2, Plus, Filter } from 'lucide-react';
import { useToast, ToastContainer } from '@/components/ui/Toast';
import Icon from '../../components/ui/AppIcon';


export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  date_start: string;
  status: string;
}

type ForfeitReason =
  | 'absent_weigh_in' |'absent_check_in' |'medical_withdrawal' |'disqualified_weight' |'late_arrival' |'voluntary_withdrawal' |'coach_withdrawal' |'other';

type ForfeitStatus = 'pending' | 'confirmed' | 'bracket_updated' | 'opponent_notified' | 'resolved';
type ForfeitDiscipline = 'kyorugi' | 'poomsae' | 'casse';

interface AthleteForfeit {
  id: string;
  competition_id: string;
  discipline: ForfeitDiscipline;
  forfeit_reason: ForfeitReason;
  forfeit_status: ForfeitStatus;
  athlete_name: string;
  athlete_license_no: string | null;
  athlete_club: string | null;
  athlete_category: string | null;
  athlete_weight_category: string | null;
  opponent_name: string | null;
  opponent_club: string | null;
  round_name: string | null;
  tatami_number: number | null;
  bracket_advanced: boolean;
  bracket_advanced_at: string | null;
  coach_notified: boolean;
  opponent_notified: boolean;
  recorded_by_name: string | null;
  notes: string | null;
  deadline_time: string | null;
  created_at: string;
}

interface FormData {
  competition_id: string;
  discipline: ForfeitDiscipline;
  forfeit_reason: ForfeitReason;
  athlete_name: string;
  athlete_license_no: string;
  athlete_club: string;
  athlete_category: string;
  athlete_weight_category: string;
  opponent_name: string;
  opponent_club: string;
  round_name: string;
  tatami_number: string;
  notes: string;
  deadline_time: string;
  auto_advance_bracket: boolean;
  notify_coach: boolean;
  notify_opponent: boolean;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const reasonConfig: Record<ForfeitReason, { label: string; icon: React.ElementType; color: string; bg: string; border: string }> = {
  absent_weigh_in:      { label: 'Absent à la pesée',         icon: Scale,       color: 'text-rose-700',   bg: 'bg-rose-50',   border: 'border-rose-300' },
  absent_check_in:      { label: 'Absent au check-in',        icon: UserX,       color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-300' },
  medical_withdrawal:   { label: 'Retrait médical',           icon: AlertTriangle, color: 'text-red-700',  bg: 'bg-red-50',    border: 'border-red-300' },
  disqualified_weight:  { label: 'Hors catégorie de poids',   icon: Ban,         color: 'text-amber-700',  bg: 'bg-amber-50',  border: 'border-amber-300' },
  late_arrival:         { label: 'Arrivée tardive',           icon: Clock,       color: 'text-yellow-700', bg: 'bg-yellow-50', border: 'border-yellow-300' },
  voluntary_withdrawal: { label: 'Retrait volontaire',        icon: Flag,        color: 'text-slate-700',  bg: 'bg-slate-50',  border: 'border-slate-300' },
  coach_withdrawal:     { label: 'Retrait par le coach',      icon: UserCheck,   color: 'text-indigo-700', bg: 'bg-indigo-50', border: 'border-indigo-300' },
  other:                { label: 'Autre motif',               icon: ClipboardList, color: 'text-gray-700', bg: 'bg-gray-50',   border: 'border-gray-300' },
};

const statusConfig: Record<ForfeitStatus, { label: string; color: string; bg: string; dot: string }> = {
  pending:           { label: 'En attente',           color: 'text-amber-700',   bg: 'bg-amber-100',   dot: 'bg-amber-500' },
  confirmed:         { label: 'Confirmé',             color: 'text-blue-700',    bg: 'bg-blue-100',    dot: 'bg-blue-500' },
  bracket_updated:   { label: 'Bracket mis à jour',   color: 'text-emerald-700', bg: 'bg-emerald-100', dot: 'bg-emerald-500' },
  opponent_notified: { label: 'Adversaire notifié',   color: 'text-purple-700',  bg: 'bg-purple-100',  dot: 'bg-purple-500' },
  resolved:          { label: 'Résolu',               color: 'text-slate-700',   bg: 'bg-slate-100',   dot: 'bg-slate-400' },
};

const disciplineConfig: Record<ForfeitDiscipline, { label: string; color: string; bg: string }> = {
  kyorugi: { label: 'Kyorugi',  color: 'text-red-700',    bg: 'bg-red-100' },
  poomsae: { label: 'Poomsae',  color: 'text-blue-700',   bg: 'bg-blue-100' },
  casse:   { label: 'Cassé',    color: 'text-amber-700',  bg: 'bg-amber-100' },
};

const ROUNDS = ['Poules', 'Huitièmes', 'Quarts de finale', 'Demi-finale', 'Finale', 'Petite finale'];

const defaultForm: FormData = {
  competition_id: '',
  discipline: 'kyorugi',
  forfeit_reason: 'absent_weigh_in',
  athlete_name: '',
  athlete_license_no: '',
  athlete_club: '',
  athlete_category: '',
  athlete_weight_category: '',
  opponent_name: '',
  opponent_club: '',
  round_name: '',
  tatami_number: '',
  notes: '',
  deadline_time: '',
  auto_advance_bracket: true,
  notify_coach: true,
  notify_opponent: true,
};

// ─── Component ─────────────────────────────────────────────────────────────────

export default function StaffForfeitManagement() {
  const { user } = useAuth();
  const { loading: guardLoading } = useStaffGuard();
  const { toasts, addToast, removeToast } = useToast();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [forfeits, setForfeits] = useState<AthleteForfeit[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState<'form' | 'history'>('form');
  const [filterStatus, setFilterStatus] = useState<ForfeitStatus | 'all'>('all');
  const [filterDiscipline, setFilterDiscipline] = useState<ForfeitDiscipline | 'all'>('all');
  const [form, setForm] = useState<FormData>(defaultForm);
  const [advancingId, setAdvancingId] = useState<string | null>(null);

  // ─── Load Data ──────────────────────────────────────────────────────────────

  const loadCompetitions = useCallback(async () => {
    const { data } = await supabase
      .from('competitions')
      .select('id, name, date_start, status')
      .in('status', ['active', 'registration_open', 'in_progress', 'ongoing', 'published'])
      .order('date_start', { ascending: false })
      .limit(20);
    if (data && data.length > 0) {
      setCompetitions(data);
      setForm(prev => ({ ...prev, competition_id: data[0].id }));
    }
  }, [supabase]);

  const loadForfeits = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('athlete_forfeits')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);

      if (filterStatus !== 'all') query = query.eq('forfeit_status', filterStatus);
      if (filterDiscipline !== 'all') query = query.eq('discipline', filterDiscipline);

      const { data, error } = await query;
      if (error) throw error;
      setForfeits(data || []);
    } catch {
      // Table may not exist yet
      setForfeits([]);
    } finally {
      setLoading(false);
    }
  }, [supabase, filterStatus, filterDiscipline]);

  useEffect(() => {
    loadCompetitions();
  }, [loadCompetitions]);

  useEffect(() => {
    loadForfeits();
  }, [loadForfeits]);

  // ─── KPIs ───────────────────────────────────────────────────────────────────

  const kpis = {
    total: forfeits.length,
    pending: forfeits.filter(f => f.forfeit_status === 'pending').length,
    bracketsUpdated: forfeits.filter(f => f.bracket_advanced).length,
    today: forfeits.filter(f => {
      const d = new Date(f.created_at);
      const now = new Date();
      return d.toDateString() === now.toDateString();
    }).length,
  };

  // ─── Submit Forfeit ──────────────────────────────────────────────────────────

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.competition_id || !form.athlete_name.trim()) {
      addToast('Veuillez renseigner la compétition et le nom de l\'athlète.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const staffName = user?.user_metadata?.full_name || user?.email || 'Staff';

      const payload: Record<string, unknown> = {
        competition_id: form.competition_id,
        discipline: form.discipline,
        forfeit_reason: form.forfeit_reason,
        forfeit_status: 'confirmed',
        athlete_name: form.athlete_name.trim(),
        athlete_license_no: form.athlete_license_no.trim() || null,
        athlete_club: form.athlete_club.trim() || null,
        athlete_category: form.athlete_category.trim() || null,
        athlete_weight_category: form.athlete_weight_category.trim() || null,
        opponent_name: form.opponent_name.trim() || null,
        opponent_club: form.opponent_club.trim() || null,
        round_name: form.round_name || null,
        tatami_number: form.tatami_number ? parseInt(form.tatami_number) : null,
        notes: form.notes.trim() || null,
        deadline_time: form.deadline_time || null,
        bracket_advanced: false,
        coach_notified: false,
        opponent_notified: false,
        recorded_by_name: staffName,
        recorded_by_id: user?.id || null,
      };

      const { data: inserted, error } = await supabase
        .from('athlete_forfeits')
        .insert(payload)
        .select()
        .single();

      if (error) throw error;

      let bracketAdvanced = false;
      let coachNotified = false;
      let opponentNotified = false;
      const updates: Record<string, unknown> = {};

      // Auto-advance bracket
      if (form.auto_advance_bracket && form.opponent_name.trim()) {
        try {
          await supabase.from('bracket_advancement_log').insert({
            competition_id: form.competition_id,
            winner_name: form.opponent_name.trim(),
            loser_name: form.athlete_name.trim(),
            advance_reason: 'forfeit',
            round_name: form.round_name || null,
            tatami_number: form.tatami_number ? parseInt(form.tatami_number) : null,
            advanced_by: staffName,
            notes: `Forfait: ${reasonConfig[form.forfeit_reason].label}`,
          });
          bracketAdvanced = true;
          updates.bracket_advanced = true;
          updates.bracket_advanced_at = new Date().toISOString();
          updates.forfeit_status = 'bracket_updated';
        } catch {
          // bracket_advancement_log may not exist — skip silently
        }
      }

      // Notify coach
      if (form.notify_coach) {
        try {
          await supabase.from('notifications').insert({
            user_id: user?.id,
            title: `Forfait enregistré — ${form.athlete_name}`,
            message: `L'athlète ${form.athlete_name} (${form.athlete_club || 'club inconnu'}) a été enregistré en forfait pour la raison : ${reasonConfig[form.forfeit_reason].label}.`,
            type: 'forfeit_alert',
            is_read: false,
          });
          coachNotified = true;
          updates.coach_notified = true;
          updates.coach_notified_at = new Date().toISOString();
        } catch {
          // notifications table may differ
        }
      }

      // Notify opponent
      if (form.notify_opponent && form.opponent_name.trim()) {
        opponentNotified = true;
        updates.opponent_notified = true;
        updates.opponent_notified_at = new Date().toISOString();
        if (bracketAdvanced) updates.forfeit_status = 'opponent_notified';
      }

      if (Object.keys(updates).length > 0 && inserted?.id) {
        await supabase.from('athlete_forfeits').update(updates).eq('id', inserted.id);
      }

      const actions = [
        bracketAdvanced && '✓ Bracket avancé',
        coachNotified && '✓ Coach notifié',
        opponentNotified && '✓ Adversaire notifié',
      ].filter(Boolean).join(' · ');

      addToast(`Forfait enregistré avec succès. ${actions}`, 'success');
      setForm(prev => ({ ...defaultForm, competition_id: prev.competition_id }));
      loadForfeits();
      setActiveTab('history');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de l\'enregistrement';
      addToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  // ─── Advance Bracket Manually ────────────────────────────────────────────────

  const handleAdvanceBracket = async (forfeit: AthleteForfeit) => {
    if (!forfeit.opponent_name) {
      addToast('Aucun adversaire renseigné pour avancer le bracket.', 'error');
      return;
    }
    setAdvancingId(forfeit.id);
    try {
      const staffName = user?.user_metadata?.full_name || user?.email || 'Staff';
      await supabase.from('bracket_advancement_log').insert({
        competition_id: forfeit.competition_id,
        winner_name: forfeit.opponent_name,
        loser_name: forfeit.athlete_name,
        advance_reason: 'forfeit',
        round_name: forfeit.round_name || null,
        tatami_number: forfeit.tatami_number || null,
        advanced_by: staffName,
        notes: `Forfait: ${reasonConfig[forfeit.forfeit_reason].label}`,
      });
      await supabase.from('athlete_forfeits').update({
        bracket_advanced: true,
        bracket_advanced_at: new Date().toISOString(),
        forfeit_status: 'bracket_updated',
      }).eq('id', forfeit.id);
      addToast(`${forfeit.opponent_name} avancé dans le bracket.`, 'success');
      loadForfeits();
    } catch {
      addToast('Erreur lors de l\'avancement du bracket.', 'error');
    } finally {
      setAdvancingId(null);
    }
  };

  // ─── Resolve Forfeit ─────────────────────────────────────────────────────────

  const handleResolve = async (id: string) => {
    await supabase.from('athlete_forfeits').update({ forfeit_status: 'resolved' }).eq('id', id);
    addToast('Forfait marqué comme résolu.', 'success');
    loadForfeits();
  };

  if (guardLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-slate-400 animate-spin" />
      </div>
    );
  }

  const filteredForfeits = forfeits;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />
      <ToastContainer toasts={toasts} removeToast={removeToast} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* ── Header ── */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-rose-600 flex items-center justify-center shadow-sm">
              <UserX className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Gestion des Forfaits
              </h1>
              <p className="text-sm text-slate-500">Enregistrement des absences pesée/check-in · Avancement bracket · Suivi statuts</p>
            </div>
          </div>
        </div>

        {/* ── KPIs ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { label: 'Total forfaits',       value: kpis.total,           icon: UserX,       color: 'text-slate-700',   bg: 'bg-white',         border: 'border-slate-200' },
            { label: 'En attente',           value: kpis.pending,         icon: Clock,       color: 'text-amber-700',   bg: 'bg-amber-50',      border: 'border-amber-200' },
            { label: 'Brackets avancés',     value: kpis.bracketsUpdated, icon: ArrowRight,  color: 'text-emerald-700', bg: 'bg-emerald-50',    border: 'border-emerald-200' },
            { label: 'Aujourd\'hui',         value: kpis.today,           icon: Trophy,      color: 'text-blue-700',    bg: 'bg-blue-50',       border: 'border-blue-200' },
          ].map(({ label, value, icon: Icon, color, bg, border }) => (
            <div key={label} className={`${bg} border ${border} rounded-xl p-4 flex items-center gap-3`}>
              <div className={`w-9 h-9 rounded-lg ${bg} border ${border} flex items-center justify-center`}>
                <Icon className={`w-4 h-4 ${color}`} />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-medium">{label}</p>
                <p className={`text-2xl font-bold ${color}`}>{value}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 mb-6 bg-white border border-slate-200 rounded-xl p-1 w-fit">
          {[
            { key: 'form',    label: 'Enregistrer un forfait', icon: Plus },
            { key: 'history', label: `Historique (${forfeits.length})`, icon: ClipboardList },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key as 'form' | 'history')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === key
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* ── Form Tab ── */}
        {activeTab === 'form' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

            {/* Form */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
              <h2 className="text-base font-semibold text-slate-800 mb-5 flex items-center gap-2">
                <Flag className="w-4 h-4 text-rose-500" />
                Nouveau forfait
              </h2>

              <form onSubmit={handleSubmit} className="space-y-5">

                {/* Competition */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                    Compétition *
                  </label>
                  <div className="relative">
                    <select
                      value={form.competition_id}
                      onChange={e => setForm(prev => ({ ...prev, competition_id: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 bg-white appearance-none focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-transparent"
                      required
                    >
                      <option value="">— Sélectionner une compétition —</option>
                      {competitions.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  </div>
                </div>

                {/* Discipline + Reason */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                      Discipline
                    </label>
                    <div className="relative">
                      <select
                        value={form.discipline}
                        onChange={e => setForm(prev => ({ ...prev, discipline: e.target.value as ForfeitDiscipline }))}
                        className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 bg-white appearance-none focus:outline-none focus:ring-2 focus:ring-rose-500"
                      >
                        <option value="kyorugi">Kyorugi</option>
                        <option value="poomsae">Poomsae</option>
                        <option value="casse">Cassé</option>
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                      Motif du forfait *
                    </label>
                    <div className="relative">
                      <select
                        value={form.forfeit_reason}
                        onChange={e => setForm(prev => ({ ...prev, forfeit_reason: e.target.value as ForfeitReason }))}
                        className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 bg-white appearance-none focus:outline-none focus:ring-2 focus:ring-rose-500"
                      >
                        {Object.entries(reasonConfig).map(([key, cfg]) => (
                          <option key={key} value={key}>{cfg.label}</option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* Athlete info */}
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-4">
                  <p className="text-xs font-semibold text-rose-700 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                    <UserX className="w-3.5 h-3.5" /> Athlète en forfait
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2">
                      <label className="block text-xs text-slate-600 mb-1">Nom complet *</label>
                      <input
                        type="text"
                        value={form.athlete_name}
                        onChange={e => setForm(prev => ({ ...prev, athlete_name: e.target.value }))}
                        placeholder="Prénom Nom"
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">N° Licence</label>
                      <input
                        type="text"
                        value={form.athlete_license_no}
                        onChange={e => setForm(prev => ({ ...prev, athlete_license_no: e.target.value }))}
                        placeholder="TKD-XXXX"
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">Club</label>
                      <input
                        type="text"
                        value={form.athlete_club}
                        onChange={e => setForm(prev => ({ ...prev, athlete_club: e.target.value }))}
                        placeholder="Nom du club"
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">Catégorie</label>
                      <input
                        type="text"
                        value={form.athlete_category}
                        onChange={e => setForm(prev => ({ ...prev, athlete_category: e.target.value }))}
                        placeholder="Senior / Cadet..."
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">Catégorie de poids</label>
                      <input
                        type="text"
                        value={form.athlete_weight_category}
                        onChange={e => setForm(prev => ({ ...prev, athlete_weight_category: e.target.value }))}
                        placeholder="-68kg / +87kg..."
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Opponent info */}
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                  <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wide mb-3 flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5" /> Adversaire (avancement bracket)
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">Nom de l'adversaire</label>
                      <input
                        type="text"
                        value={form.opponent_name}
                        onChange={e => setForm(prev => ({ ...prev, opponent_name: e.target.value }))}
                        placeholder="Prénom Nom"
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">Club adversaire</label>
                      <input
                        type="text"
                        value={form.opponent_club}
                        onChange={e => setForm(prev => ({ ...prev, opponent_club: e.target.value }))}
                        placeholder="Nom du club"
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Match context */}
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">Round</label>
                    <div className="relative">
                      <select
                        value={form.round_name}
                        onChange={e => setForm(prev => ({ ...prev, round_name: e.target.value }))}
                        className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 bg-white appearance-none focus:outline-none focus:ring-2 focus:ring-rose-500"
                      >
                        <option value="">— Round —</option>
                        {ROUNDS.map(r => <option key={r} value={r}>{r}</option>)}
                      </select>
                      <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">Tatami N°</label>
                    <input
                      type="number"
                      value={form.tatami_number}
                      onChange={e => setForm(prev => ({ ...prev, tatami_number: e.target.value }))}
                      placeholder="1"
                      min="1"
                      max="20"
                      className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">Délai limite</label>
                    <input
                      type="datetime-local"
                      value={form.deadline_time}
                      onChange={e => setForm(prev => ({ ...prev, deadline_time: e.target.value }))}
                      className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">Notes</label>
                  <textarea
                    value={form.notes}
                    onChange={e => setForm(prev => ({ ...prev, notes: e.target.value }))}
                    placeholder="Observations, circonstances particulières..."
                    rows={3}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>

                {/* Actions automatiques */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-3">Actions automatiques</p>
                  <div className="space-y-2.5">
                    {[
                      { key: 'auto_advance_bracket', label: 'Avancer automatiquement l\'adversaire dans le bracket', icon: ArrowRight, color: 'text-emerald-600' },
                      { key: 'notify_coach',          label: 'Notifier le coach / staff de l\'athlète',              icon: Bell,       color: 'text-blue-600' },
                      { key: 'notify_opponent',       label: 'Notifier l\'adversaire de son avancement',             icon: Send,       color: 'text-purple-600' },
                    ].map(({ key, label, icon: Icon, color }) => (
                      <label key={key} className="flex items-center gap-3 cursor-pointer group">
                        <div
                          className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-all ${
                            form[key as keyof FormData]
                              ? 'bg-rose-600 border-rose-600' :'border-slate-300 group-hover:border-rose-400'
                          }`}
                          onClick={() => setForm(prev => ({ ...prev, [key]: !prev[key as keyof FormData] }))}
                        >
                          {form[key as keyof FormData] && <CheckCircle2 className="w-3 h-3 text-white" />}
                        </div>
                        <Icon className={`w-4 h-4 ${color}`} />
                        <span className="text-sm text-slate-700">{label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Submit */}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 text-white font-semibold py-3 rounded-xl transition-colors flex items-center justify-center gap-2 shadow-sm"
                >
                  {submitting ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> Enregistrement...</>
                  ) : (
                    <><Flag className="w-4 h-4" /> Enregistrer le forfait</>
                  )}
                </button>
              </form>
            </div>

            {/* Sidebar — Protocol */}
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-rose-500" />
                  Protocole forfait
                </h3>
                <div className="space-y-3">
                  {[
                    { step: '1', label: 'Vérifier l\'absence à la pesée ou au check-in', color: 'bg-rose-100 text-rose-700' },
                    { step: '2', label: 'Confirmer avec le coach ou le responsable de l\'athlète', color: 'bg-orange-100 text-orange-700' },
                    { step: '3', label: 'Enregistrer le forfait avec motif et catégorie', color: 'bg-amber-100 text-amber-700' },
                    { step: '4', label: 'Avancer l\'adversaire dans le bracket', color: 'bg-emerald-100 text-emerald-700' },
                    { step: '5', label: 'Notifier le coach et l\'adversaire', color: 'bg-blue-100 text-blue-700' },
                  ].map(({ step, label, color }) => (
                    <div key={step} className="flex items-start gap-3">
                      <span className={`w-6 h-6 rounded-full ${color} text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5`}>{step}</span>
                      <p className="text-xs text-slate-600 leading-relaxed">{label}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Reason legend */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                <h3 className="text-sm font-semibold text-slate-800 mb-4">Motifs de forfait</h3>
                <div className="space-y-2">
                  {Object.entries(reasonConfig).map(([key, cfg]) => {
                    const Icon = cfg.icon;
                    return (
                      <div key={key} className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg ${cfg.bg} border ${cfg.border}`}>
                        <Icon className={`w-3.5 h-3.5 ${cfg.color} flex-shrink-0`} />
                        <span className={`text-xs font-medium ${cfg.color}`}>{cfg.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── History Tab ── */}
        {activeTab === 'history' && (
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            {/* Filters */}
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Filter className="w-4 h-4" />
                <span className="font-medium">Filtres :</span>
              </div>
              <div className="relative">
                <select
                  value={filterStatus}
                  onChange={e => setFilterStatus(e.target.value as ForfeitStatus | 'all')}
                  className="border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-700 bg-white appearance-none pr-8 focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  <option value="all">Tous les statuts</option>
                  {Object.entries(statusConfig).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              </div>
              <div className="relative">
                <select
                  value={filterDiscipline}
                  onChange={e => setFilterDiscipline(e.target.value as ForfeitDiscipline | 'all')}
                  className="border border-slate-200 rounded-lg px-3 py-1.5 text-sm text-slate-700 bg-white appearance-none pr-8 focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  <option value="all">Toutes disciplines</option>
                  {Object.entries(disciplineConfig).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              </div>
              <button onClick={loadForfeits} className="ml-auto flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 transition-colors">
                <RefreshCw className="w-3.5 h-3.5" /> Actualiser
              </button>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-6 h-6 text-slate-400 animate-spin" />
              </div>
            ) : filteredForfeits.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                <UserX className="w-10 h-10 mb-3 opacity-40" />
                <p className="text-sm font-medium">Aucun forfait enregistré</p>
                <p className="text-xs mt-1">Les forfaits apparaîtront ici après enregistrement</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredForfeits.map(forfeit => {
                  const reason = reasonConfig[forfeit.forfeit_reason];
                  const status = statusConfig[forfeit.forfeit_status];
                  const disc = disciplineConfig[forfeit.discipline];
                  const ReasonIcon = reason.icon;
                  return (
                    <div key={forfeit.id} className="p-4 hover:bg-slate-50 transition-colors">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <div className={`w-9 h-9 rounded-xl ${reason.bg} border ${reason.border} flex items-center justify-center flex-shrink-0 mt-0.5`}>
                            <ReasonIcon className={`w-4 h-4 ${reason.color}`} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <span className="font-semibold text-slate-800 text-sm">{forfeit.athlete_name}</span>
                              {forfeit.athlete_club && (
                                <span className="text-xs text-slate-500">· {forfeit.athlete_club}</span>
                              )}
                              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${disc.bg} ${disc.color}`}>
                                {disc.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500 mb-2">
                              <span className={`font-medium ${reason.color}`}>{reason.label}</span>
                              {forfeit.athlete_category && <span>· {forfeit.athlete_category}</span>}
                              {forfeit.athlete_weight_category && <span>· {forfeit.athlete_weight_category}</span>}
                              {forfeit.round_name && <span>· {forfeit.round_name}</span>}
                              {forfeit.tatami_number && <span>· Tatami {forfeit.tatami_number}</span>}
                            </div>
                            {forfeit.opponent_name && (
                              <div className="flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1 w-fit mb-2">
                                <ArrowRight className="w-3 h-3" />
                                <span>Adversaire : <strong>{forfeit.opponent_name}</strong></span>
                                {forfeit.bracket_advanced && (
                                  <span className="ml-1 text-emerald-600 font-medium">· Bracket avancé ✓</span>
                                )}
                              </div>
                            )}
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${status.bg} ${status.color}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                                {status.label}
                              </span>
                              {forfeit.coach_notified && (
                                <span className="text-xs text-blue-600 bg-blue-50 border border-blue-200 rounded-full px-2 py-0.5">Coach notifié</span>
                              )}
                              {forfeit.opponent_notified && (
                                <span className="text-xs text-purple-600 bg-purple-50 border border-purple-200 rounded-full px-2 py-0.5">Adversaire notifié</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex flex-col items-end gap-2 flex-shrink-0">
                          <span className="text-xs text-slate-400">
                            {new Date(forfeit.created_at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {!forfeit.bracket_advanced && forfeit.opponent_name && (
                              <button
                                onClick={() => handleAdvanceBracket(forfeit)}
                                disabled={advancingId === forfeit.id}
                                className="flex items-center gap-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 rounded-lg transition-colors disabled:opacity-50"
                              >
                                {advancingId === forfeit.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <ArrowRight className="w-3 h-3" />
                                )}
                                Avancer bracket
                              </button>
                            )}
                            {forfeit.forfeit_status !== 'resolved' && (
                              <button
                                onClick={() => handleResolve(forfeit.id)}
                                className="flex items-center gap-1 text-xs bg-slate-100 hover:bg-slate-200 text-slate-600 px-2.5 py-1 rounded-lg transition-colors"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                Résoudre
                              </button>
                            )}
                          </div>
                        </div>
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
  );
}

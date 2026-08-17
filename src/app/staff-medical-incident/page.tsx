'use client';
import React, { useState, useEffect, useCallback } from 'react';
import TopBar from '@/components/TopBar';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffGuard } from '@/hooks/useStaffGuard';
import {
  AlertTriangle, Activity, CheckCircle2, XCircle, Clock, User, Shield,
  Stethoscope, Trophy, ChevronDown, Send, RefreshCw, FileText, Bell,
  ArrowRight, Siren, Heart, Ban, Flag
} from 'lucide-react';

export const dynamic = 'force-dynamic';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Competition {
  id: string;
  name: string;
  date_start: string;
  status: string;
}

interface MedicalIncident {
  id: string;
  competition_id: string;
  tatami_number: number;
  match_id: string | null;
  incident_type: 'injury' | 'disqualification' | 'abandonment';
  incident_status: 'reported' | 'medical_notified' | 'bracket_advanced' | 'resolved';
  affected_athlete_name: string;
  opponent_athlete_name: string | null;
  category_name: string | null;
  round_name: string | null;
  discipline: string;
  description: string;
  medical_notes: string | null;
  reported_by_name: string | null;
  medical_team_notified: boolean;
  bracket_advanced: boolean;
  winner_athlete_name: string | null;
  created_at: string;
}

interface FormData {
  competition_id: string;
  tatami_number: string;
  incident_type: 'injury' | 'disqualification' | 'abandonment';
  affected_athlete_name: string;
  opponent_athlete_name: string;
  category_name: string;
  round_name: string;
  discipline: string;
  description: string;
  medical_notes: string;
  notify_medical_team: boolean;
  auto_advance_bracket: boolean;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const incidentTypeConfig = {
  injury: {
    label: 'Blessure',
    icon: Heart,
    color: 'text-rose-700',
    bg: 'bg-rose-50',
    border: 'border-rose-300',
    badge: 'bg-rose-100 text-rose-800',
    description: 'Athlète blessé, incapable de continuer le match',
  },
  disqualification: {
    label: 'Disqualification',
    icon: Ban,
    color: 'text-orange-700',
    bg: 'bg-orange-50',
    border: 'border-orange-300',
    badge: 'bg-orange-100 text-orange-800',
    description: 'Athlète disqualifié par décision arbitrale ou médicale',
  },
  abandonment: {
    label: 'Abandon',
    icon: Flag,
    color: 'text-amber-700',
    bg: 'bg-amber-50',
    border: 'border-amber-300',
    badge: 'bg-amber-100 text-amber-800',
    description: 'Athlète abandonne volontairement le match',
  },
};

const statusConfig = {
  reported: { label: 'Signalé', color: 'text-slate-700', bg: 'bg-slate-100', dot: 'bg-slate-500' },
  medical_notified: { label: 'Équipe médicale notifiée', color: 'text-blue-700', bg: 'bg-blue-100', dot: 'bg-blue-500' },
  bracket_advanced: { label: 'Bracket avancé', color: 'text-emerald-700', bg: 'bg-emerald-100', dot: 'bg-emerald-500' },
  resolved: { label: 'Résolu', color: 'text-purple-700', bg: 'bg-purple-100', dot: 'bg-purple-500' },
};

const disciplineOptions = ['kyorugi', 'poomsae', 'casse'];
const roundOptions = ['Poules', 'Huitièmes', 'Quarts de finale', 'Demi-finales', 'Finale', 'Petite finale'];

// ─── Component ────────────────────────────────────────────────────────────────

export default function StaffMedicalIncidentPage() {
  useStaffGuard();
  const { user } = useAuth();
  const supabase = createClient();

  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [incidents, setIncidents] = useState<MedicalIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'form' | 'history'>('form');

  const [form, setForm] = useState<FormData>({
    competition_id: '',
    tatami_number: '1',
    incident_type: 'injury',
    affected_athlete_name: '',
    opponent_athlete_name: '',
    category_name: '',
    round_name: '',
    discipline: 'kyorugi',
    description: '',
    medical_notes: '',
    notify_medical_team: true,
    auto_advance_bracket: true,
  });

  // ─── Data Fetching ──────────────────────────────────────────────────────────

  const fetchCompetitions = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('competitions')
        .select('id, name, date_start, status')
        .in('status', ['active', 'ongoing', 'in_progress', 'published'])
        .order('date_start', { ascending: false })
        .limit(20);

      if (error) {
        if (error.code?.startsWith('42')) throw error;
        console.log('Competitions fetch error:', error.message);
        return;
      }
      setCompetitions(data || []);
      if (data && data.length > 0 && !form.competition_id) {
        setForm(prev => ({ ...prev, competition_id: data[0].id }));
      }
    } catch (err: any) {
      console.error('Schema error:', err.message);
    }
  }, [supabase]);

  const fetchIncidents = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('medical_incidents')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) {
        if (error.code?.startsWith('42')) throw error;
        console.log('Incidents fetch error:', error.message);
        return;
      }
      setIncidents(data || []);
    } catch (err: any) {
      console.error('Schema error:', err.message);
    }
  }, [supabase]);

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await Promise.all([fetchCompetitions(), fetchIncidents()]);
      setLoading(false);
    };
    init();
  }, [fetchCompetitions, fetchIncidents]);

  // ─── Submit ─────────────────────────────────────────────────────────────────

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.affected_athlete_name.trim() || !form.description.trim()) {
      setSubmitError('Veuillez remplir tous les champs obligatoires.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      const now = new Date().toISOString();
      const incidentStatus = form.auto_advance_bracket
        ? 'bracket_advanced'
        : form.notify_medical_team
        ? 'medical_notified'
        : 'reported';

      const payload = {
        competition_id: form.competition_id || null,
        tatami_number: parseInt(form.tatami_number, 10),
        incident_type: form.incident_type,
        incident_status: incidentStatus,
        affected_athlete_name: form.affected_athlete_name.trim(),
        opponent_athlete_name: form.opponent_athlete_name.trim() || null,
        category_name: form.category_name.trim() || null,
        round_name: form.round_name || null,
        discipline: form.discipline,
        description: form.description.trim(),
        medical_notes: form.medical_notes.trim() || null,
        reported_by: user?.id || null,
        reported_by_name: user?.email || 'Staff',
        medical_team_notified: form.notify_medical_team,
        notification_sent_at: form.notify_medical_team ? now : null,
        bracket_advanced: form.auto_advance_bracket,
        bracket_advanced_at: form.auto_advance_bracket ? now : null,
        winner_athlete_name: form.auto_advance_bracket
          ? (form.opponent_athlete_name.trim() || null)
          : null,
      };

      const { error } = await supabase.from('medical_incidents').insert(payload);

      if (error) {
        if (error.code?.startsWith('42')) throw error;
        setSubmitError(`Erreur lors de la soumission : ${error.message}`);
        return;
      }

      // Insert notification if medical team should be notified
      if (form.notify_medical_team) {
        await supabase.from('notifications').insert({
          type: 'medical_alert',
          title: `🚨 Incident médical — Tatami ${form.tatami_number}`,
          message: `${incidentTypeConfig[form.incident_type].label} : ${form.affected_athlete_name} — ${form.description}`,
          is_read: false,
          created_at: now,
        }).select();
      }

      setSubmitSuccess(true);
      await fetchIncidents();

      // Reset form
      setForm(prev => ({
        ...prev,
        affected_athlete_name: '',
        opponent_athlete_name: '',
        category_name: '',
        round_name: '',
        description: '',
        medical_notes: '',
        notify_medical_team: true,
        auto_advance_bracket: true,
      }));

      setTimeout(() => setSubmitSuccess(false), 4000);
    } catch (err: any) {
      console.error('Schema error:', err.message);
      setSubmitError('Erreur système. Veuillez réessayer.');
    } finally {
      setSubmitting(false);
    }
  };

  // ─── Stats ──────────────────────────────────────────────────────────────────

  const stats = {
    total: incidents.length,
    injuries: incidents.filter(i => i.incident_type === 'injury').length,
    disqualifications: incidents.filter(i => i.incident_type === 'disqualification').length,
    abandonments: incidents.filter(i => i.incident_type === 'abandonment').length,
    bracketAdvanced: incidents.filter(i => i.bracket_advanced).length,
  };

  // ─── Render ─────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <TopBar />
        <div className="flex items-center justify-center h-[calc(100vh-64px)]">
          <div className="flex flex-col items-center gap-3">
            <RefreshCw className="w-8 h-8 text-rose-500 animate-spin" />
            <p className="text-slate-600 font-medium">Chargement...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar />

      <div className="max-w-6xl mx-auto px-4 py-8">

        {/* ── Header ── */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-rose-600 flex items-center justify-center shadow-sm">
              <Stethoscope className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                Incidents Médicaux — Tatami
              </h1>
              <p className="text-sm text-slate-500">Signalement blessure, disqualification, abandon · Notification équipe médicale · Avancement bracket</p>
            </div>
          </div>
        </div>

        {/* ── KPI Row ── */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-8">
          {[
            { label: 'Total incidents', value: stats.total, icon: Activity, color: 'text-slate-700', bg: 'bg-white', border: 'border-slate-200' },
            { label: 'Blessures', value: stats.injuries, icon: Heart, color: 'text-rose-700', bg: 'bg-rose-50', border: 'border-rose-200' },
            { label: 'Disqualifications', value: stats.disqualifications, icon: Ban, color: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200' },
            { label: 'Abandons', value: stats.abandonments, icon: Flag, color: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
            { label: 'Brackets avancés', value: stats.bracketAdvanced, icon: Trophy, color: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
          ].map((kpi) => (
            <div key={kpi.label} className={`${kpi.bg} border ${kpi.border} rounded-xl p-4 flex items-center gap-3`}>
              <kpi.icon className={`w-5 h-5 ${kpi.color} flex-shrink-0`} />
              <div>
                <p className={`text-2xl font-bold ${kpi.color}`}>{kpi.value}</p>
                <p className="text-xs text-slate-500 leading-tight">{kpi.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 mb-6 bg-white border border-slate-200 rounded-xl p-1 w-fit">
          {[
            { key: 'form', label: 'Signaler un incident', icon: Siren },
            { key: 'history', label: 'Historique', icon: FileText },
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as 'form' | 'history')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                activeTab === tab.key
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Form Tab ── */}
        {activeTab === 'form' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

            {/* Form */}
            <div className="lg:col-span-2">
              <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 bg-slate-50">
                  <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-500" />
                    Nouveau signalement d'incident médical
                  </h2>
                </div>

                <div className="p-6 space-y-5">

                  {/* Competition + Tatami */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
                        Compétition
                      </label>
                      <div className="relative">
                        <select
                          value={form.competition_id}
                          onChange={e => setForm(prev => ({ ...prev, competition_id: e.target.value }))}
                          className="w-full appearance-none bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400 focus:border-transparent pr-8"
                        >
                          <option value="">— Sélectionner —</option>
                          {competitions.map(c => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                        <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
                        Numéro de tatami <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="20"
                        value={form.tatami_number}
                        onChange={e => setForm(prev => ({ ...prev, tatami_number: e.target.value }))}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400 focus:border-transparent"
                        required
                      />
                    </div>
                  </div>

                  {/* Incident Type */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-2 uppercase tracking-wide">
                      Type d'incident <span className="text-rose-500">*</span>
                    </label>
                    <div className="grid grid-cols-3 gap-3">
                      {(Object.entries(incidentTypeConfig) as [keyof typeof incidentTypeConfig, typeof incidentTypeConfig[keyof typeof incidentTypeConfig]][]).map(([key, cfg]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setForm(prev => ({ ...prev, incident_type: key }))}
                          className={`flex flex-col items-center gap-2 p-3 rounded-xl border-2 transition-all text-center ${
                            form.incident_type === key
                              ? `${cfg.border} ${cfg.bg} shadow-sm`
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <cfg.icon className={`w-5 h-5 ${form.incident_type === key ? cfg.color : 'text-slate-400'}`} />
                          <span className={`text-xs font-semibold ${form.incident_type === key ? cfg.color : 'text-slate-500'}`}>
                            {cfg.label}
                          </span>
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5">
                      {incidentTypeConfig[form.incident_type].description}
                    </p>
                  </div>

                  {/* Athletes */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
                        Athlète concerné <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input
                          type="text"
                          value={form.affected_athlete_name}
                          onChange={e => setForm(prev => ({ ...prev, affected_athlete_name: e.target.value }))}
                          placeholder="Nom de l'athlète"
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400 focus:border-transparent"
                          required
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
                        Adversaire (bénéficiaire)
                      </label>
                      <div className="relative">
                        <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input
                          type="text"
                          value={form.opponent_athlete_name}
                          onChange={e => setForm(prev => ({ ...prev, opponent_athlete_name: e.target.value }))}
                          placeholder="Nom de l'adversaire"
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400 focus:border-transparent"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Category + Round + Discipline */}
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
                        Catégorie
                      </label>
                      <input
                        type="text"
                        value={form.category_name}
                        onChange={e => setForm(prev => ({ ...prev, category_name: e.target.value }))}
                        placeholder="Ex: -68kg Senior"
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400 focus:border-transparent"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
                        Round
                      </label>
                      <div className="relative">
                        <select
                          value={form.round_name}
                          onChange={e => setForm(prev => ({ ...prev, round_name: e.target.value }))}
                          className="w-full appearance-none bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400 focus:border-transparent pr-8"
                        >
                          <option value="">— Round —</option>
                          {roundOptions.map(r => (
                            <option key={r} value={r}>{r}</option>
                          ))}
                        </select>
                        <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
                        Discipline
                      </label>
                      <div className="relative">
                        <select
                          value={form.discipline}
                          onChange={e => setForm(prev => ({ ...prev, discipline: e.target.value }))}
                          className="w-full appearance-none bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400 focus:border-transparent pr-8"
                        >
                          {disciplineOptions.map(d => (
                            <option key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</option>
                          ))}
                        </select>
                        <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      </div>
                    </div>
                  </div>

                  {/* Description */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
                      Description de l'incident <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      value={form.description}
                      onChange={e => setForm(prev => ({ ...prev, description: e.target.value }))}
                      placeholder="Décrivez précisément l'incident survenu sur le tatami..."
                      rows={3}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400 focus:border-transparent resize-none"
                      required
                    />
                  </div>

                  {/* Medical Notes */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">
                      Notes médicales (optionnel)
                    </label>
                    <textarea
                      value={form.medical_notes}
                      onChange={e => setForm(prev => ({ ...prev, medical_notes: e.target.value }))}
                      placeholder="Observations médicales initiales, premiers soins administrés..."
                      rows={2}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400 focus:border-transparent resize-none"
                    />
                  </div>

                  {/* Actions */}
                  <div className="space-y-3 pt-1">
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">
                      Actions automatiques
                    </label>

                    <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer hover:bg-blue-50 hover:border-blue-200 transition-colors">
                      <input
                        type="checkbox"
                        checked={form.notify_medical_team}
                        onChange={e => setForm(prev => ({ ...prev, notify_medical_team: e.target.checked }))}
                        className="mt-0.5 w-4 h-4 rounded accent-blue-600"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <Bell className="w-4 h-4 text-blue-600" />
                          <span className="text-sm font-semibold text-slate-800">Notifier l'équipe médicale</span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">Envoie une alerte immédiate à l'équipe médicale de permanence</p>
                      </div>
                    </label>

                    <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer hover:bg-emerald-50 hover:border-emerald-200 transition-colors">
                      <input
                        type="checkbox"
                        checked={form.auto_advance_bracket}
                        onChange={e => setForm(prev => ({ ...prev, auto_advance_bracket: e.target.checked }))}
                        className="mt-0.5 w-4 h-4 rounded accent-emerald-600"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <ArrowRight className="w-4 h-4 text-emerald-600" />
                          <span className="text-sm font-semibold text-slate-800">Avancer automatiquement l'adversaire dans le bracket</span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {form.opponent_athlete_name
                            ? `"${form.opponent_athlete_name}" sera qualifié(e) pour le prochain tour`
                            : "L'adversaire sera qualifié(e) pour le prochain tour"}
                        </p>
                      </div>
                    </label>
                  </div>

                  {/* Feedback */}
                  {submitSuccess && (
                    <div className="flex items-center gap-3 p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-emerald-800">Incident signalé avec succès</p>
                        <p className="text-xs text-emerald-600">
                          {form.notify_medical_team && 'Équipe médicale notifiée. '}
                          {form.auto_advance_bracket && 'Bracket mis à jour.'}
                        </p>
                      </div>
                    </div>
                  )}

                  {submitError && (
                    <div className="flex items-center gap-3 p-3 bg-rose-50 border border-rose-200 rounded-xl">
                      <XCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
                      <p className="text-sm text-rose-700">{submitError}</p>
                    </div>
                  )}

                  {/* Submit */}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full flex items-center justify-center gap-2 bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 text-white font-semibold py-3 px-6 rounded-xl transition-colors shadow-sm"
                  >
                    {submitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        Enregistrement...
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        Soumettre le signalement
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>

            {/* Side Panel */}
            <div className="space-y-4">

              {/* Quick Guide */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-slate-500" />
                  Protocole d'urgence
                </h3>
                <ol className="space-y-2.5">
                  {[
                    { step: '1', text: 'Sécuriser le tatami et appeler le médecin', color: 'bg-rose-100 text-rose-700' },
                    { step: '2', text: 'Remplir ce formulaire immédiatement', color: 'bg-orange-100 text-orange-700' },
                    { step: '3', text: 'Notifier l\'équipe médicale via le système', color: 'bg-blue-100 text-blue-700' },
                    { step: '4', text: 'Avancer l\'adversaire dans le bracket', color: 'bg-emerald-100 text-emerald-700' },
                    { step: '5', text: 'Informer le directeur de compétition', color: 'bg-purple-100 text-purple-700' },
                  ].map(item => (
                    <li key={item.step} className="flex items-start gap-2.5">
                      <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5 ${item.color}`}>
                        {item.step}
                      </span>
                      <span className="text-xs text-slate-600">{item.text}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Recent incidents */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
                <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-500" />
                  Incidents récents
                </h3>
                {incidents.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4">Aucun incident signalé</p>
                ) : (
                  <div className="space-y-2">
                    {incidents.slice(0, 5).map(incident => {
                      const cfg = incidentTypeConfig[incident.incident_type];
                      return (
                        <div key={incident.id} className={`p-2.5 rounded-lg border ${cfg.border} ${cfg.bg}`}>
                          <div className="flex items-center justify-between mb-1">
                            <span className={`text-xs font-semibold ${cfg.color}`}>{cfg.label}</span>
                            <span className="text-xs text-slate-400">Tatami {incident.tatami_number}</span>
                          </div>
                          <p className="text-xs text-slate-700 font-medium truncate">{incident.affected_athlete_name}</p>
                          <p className="text-xs text-slate-400 truncate">{incident.description}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── History Tab ── */}
        {activeTab === 'history' && (
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
                <FileText className="w-4 h-4 text-slate-500" />
                Historique des incidents ({incidents.length})
              </h2>
              <button
                onClick={fetchIncidents}
                className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Actualiser
              </button>
            </div>

            {incidents.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                <Activity className="w-10 h-10 mb-3 opacity-30" />
                <p className="text-sm font-medium">Aucun incident enregistré</p>
                <p className="text-xs mt-1">Les incidents signalés apparaîtront ici</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {incidents.map(incident => {
                  const cfg = incidentTypeConfig[incident.incident_type];
                  const statusCfg = statusConfig[incident.incident_status];
                  return (
                    <div key={incident.id} className="px-6 py-4 hover:bg-slate-50 transition-colors">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <div className={`w-9 h-9 rounded-xl ${cfg.bg} border ${cfg.border} flex items-center justify-center flex-shrink-0`}>
                            <cfg.icon className={`w-4 h-4 ${cfg.color}`} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${cfg.badge}`}>
                                {cfg.label}
                              </span>
                              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${statusCfg.bg} ${statusCfg.color}`}>
                                {statusCfg.label}
                              </span>
                              <span className="text-xs text-slate-400">Tatami {incident.tatami_number}</span>
                              {incident.discipline && (
                                <span className="text-xs text-slate-400 capitalize">{incident.discipline}</span>
                              )}
                            </div>
                            <p className="text-sm font-semibold text-slate-800 truncate">
                              {incident.affected_athlete_name}
                              {incident.opponent_athlete_name && (
                                <span className="text-slate-400 font-normal"> vs {incident.opponent_athlete_name}</span>
                              )}
                            </p>
                            {incident.category_name && (
                              <p className="text-xs text-slate-500">{incident.category_name} {incident.round_name && `· ${incident.round_name}`}</p>
                            )}
                            <p className="text-xs text-slate-500 mt-1 line-clamp-2">{incident.description}</p>
                            <div className="flex items-center gap-3 mt-2">
                              {incident.medical_team_notified && (
                                <span className="flex items-center gap-1 text-xs text-blue-600">
                                  <Bell className="w-3 h-3" />
                                  Médical notifié
                                </span>
                              )}
                              {incident.bracket_advanced && (
                                <span className="flex items-center gap-1 text-xs text-emerald-600">
                                  <ArrowRight className="w-3 h-3" />
                                  Bracket avancé
                                  {incident.winner_athlete_name && ` → ${incident.winner_athlete_name}`}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="text-xs text-slate-400">
                            {new Date(incident.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}
                          </p>
                          <p className="text-xs text-slate-400">
                            {new Date(incident.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                          </p>
                          {incident.reported_by_name && (
                            <p className="text-xs text-slate-400 mt-1 truncate max-w-24">{incident.reported_by_name}</p>
                          )}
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
